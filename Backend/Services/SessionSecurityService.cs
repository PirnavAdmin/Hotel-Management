using System;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using HMS.Data;
using HMS.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace HMS.Services;

/// <summary>
/// Centralizes server-side UserSession lifecycle, JWT sid claim enforcement,
/// session revocation on logout/password change, and reliable User-Agent parsing.
/// </summary>
public static class SessionSecurityService
{
    public static string? Truncate(string? value, int maxLength)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        string trimmed = value.Trim();
        return trimmed.Length <= maxLength ? trimmed : trimmed.Substring(0, maxLength);
    }

    public static string? ParseDeviceSummary(string? userAgent)
    {
        if (string.IsNullOrWhiteSpace(userAgent))
        {
            return null;
        }

        string ua = userAgent.Trim();

        string browser =
            ua.Contains("Edg/", StringComparison.OrdinalIgnoreCase) ? "Edge" :
            ua.Contains("OPR/", StringComparison.OrdinalIgnoreCase) || ua.Contains("Opera", StringComparison.OrdinalIgnoreCase) ? "Opera" :
            ua.Contains("Chrome/", StringComparison.OrdinalIgnoreCase) && !ua.Contains("Edg/", StringComparison.OrdinalIgnoreCase) ? "Chrome" :
            ua.Contains("Firefox/", StringComparison.OrdinalIgnoreCase) ? "Firefox" :
            ua.Contains("Safari/", StringComparison.OrdinalIgnoreCase) && !ua.Contains("Chrome/", StringComparison.OrdinalIgnoreCase) ? "Safari" :
            ua.Contains("PostmanRuntime", StringComparison.OrdinalIgnoreCase) ? "Postman" :
            ua.Contains("curl/", StringComparison.OrdinalIgnoreCase) ? "curl" :
            ua.Contains("Playwright", StringComparison.OrdinalIgnoreCase) ? "Playwright" :
            "Browser / Client";

        string os =
            ua.Contains("Windows", StringComparison.OrdinalIgnoreCase) ? "Windows" :
            ua.Contains("iPhone", StringComparison.OrdinalIgnoreCase) || ua.Contains("iPad", StringComparison.OrdinalIgnoreCase) ? "iOS" :
            ua.Contains("Android", StringComparison.OrdinalIgnoreCase) ? "Android" :
            ua.Contains("Mac OS X", StringComparison.OrdinalIgnoreCase) || ua.Contains("Macintosh", StringComparison.OrdinalIgnoreCase) ? "macOS" :
            ua.Contains("Linux", StringComparison.OrdinalIgnoreCase) ? "Linux" :
            string.Empty;

        string summary = string.IsNullOrEmpty(os) ? browser : $"{browser} on {os}";
        return Truncate(summary, 160);
    }

    public static string ComputeEffectiveStatus(UserSession session, DateTime utcNow)
    {
        if (session.RevokedAt != null || string.Equals(session.Status, "Revoked", StringComparison.OrdinalIgnoreCase))
        {
            return "Revoked";
        }
        if (session.ExpiresAt <= utcNow || string.Equals(session.Status, "Expired", StringComparison.OrdinalIgnoreCase))
        {
            return "Expired";
        }
        return "Active";
    }

    public static async Task ValidateStaffJwtSessionAsync(TokenValidatedContext context)
    {
        if (string.Equals(context.Principal?.Identity?.AuthenticationType, "MockBearer", StringComparison.OrdinalIgnoreCase))
        {
            return;
        }

        string? sid = context.Principal?.FindFirstValue("sid");
        string? rawUid = context.Principal?.FindFirstValue("userId")
            ?? context.Principal?.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? context.Principal?.FindFirstValue("sub");

        if (string.IsNullOrWhiteSpace(sid) || !long.TryParse(rawUid, out long userId) || userId <= 0)
        {
            context.HttpContext.Items["SessionRevokedMessage"] = "Invalid or missing session identifier. Please sign in again.";
            context.Fail("Invalid or missing session identifier (sid).");
            return;
        }

        var db = context.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
        DateTime utcNow = DateTime.UtcNow;

        var session = await db.UserSessions
            .FirstOrDefaultAsync(s => s.SessionKey == sid && s.UserId == userId);

        if (session == null)
        {
            context.HttpContext.Items["SessionRevokedMessage"] = "Session not found or invalidated. Please sign in again.";
            context.Fail("Session record not found.");
            return;
        }

        if (session.RevokedAt != null || !string.Equals(session.Status, "Active", StringComparison.OrdinalIgnoreCase))
        {
            context.HttpContext.Items["SessionRevokedMessage"] = "Your session has been revoked. Please sign in again.";
            context.Fail("Session revoked.");
            return;
        }

        if (session.ExpiresAt <= utcNow)
        {
            context.HttpContext.Items["SessionRevokedMessage"] = "Your session has expired. Please sign in again.";
            context.Fail("Session expired.");
            return;
        }

        var user = await db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserId == userId);

        if (user == null || user.DeletedAt != null || !user.IsActive || (user.Role != null && !user.Role.IsActive))
        {
            context.HttpContext.Items["SessionRevokedMessage"] = "User account is inactive or disabled.";
            context.Fail("User account inactive.");
            return;
        }

        if ((utcNow - session.LastActivityAt) >= TimeSpan.FromMinutes(1))
        {
            session.LastActivityAt = utcNow;
            session.UpdatedAt = utcNow;
            await db.SaveChangesAsync();
        }
    }

    public static async Task<int> RevokeUserSessionsAsync(
        AppDbContext db,
        long userId,
        long? revokedByUserId,
        string reason,
        string? excludeSessionKey = null)
    {
        DateTime utcNow = DateTime.UtcNow;
        var query = db.UserSessions
            .Where(s => s.UserId == userId && s.RevokedAt == null && s.Status == "Active" && s.ExpiresAt > utcNow);

        if (!string.IsNullOrWhiteSpace(excludeSessionKey))
        {
            string keep = excludeSessionKey.Trim();
            query = query.Where(s => s.SessionKey != keep);
        }

        var sessions = await query.ToListAsync();
        if (sessions.Count == 0)
        {
            return 0;
        }

        string safeReason = Truncate(reason, 500) ?? "Revoked by administrator";
        foreach (var s in sessions)
        {
            s.Status = "Revoked";
            s.RevokedAt = utcNow;
            s.RevokedByUserId = revokedByUserId;
            s.RevocationReason = safeReason;
            s.UpdatedAt = utcNow;
        }

        await db.SaveChangesAsync();
        return sessions.Count;
    }

    public static async Task<bool> RevokeSessionByKeyAsync(
        AppDbContext db,
        string sessionKey,
        long? userId,
        long? revokedByUserId,
        string reason)
    {
        if (string.IsNullOrWhiteSpace(sessionKey))
        {
            return false;
        }

        string key = sessionKey.Trim();
        var session = await db.UserSessions.FirstOrDefaultAsync(s =>
            s.SessionKey == key && (!userId.HasValue || s.UserId == userId.Value));

        if (session == null || session.RevokedAt != null || string.Equals(session.Status, "Revoked", StringComparison.OrdinalIgnoreCase))
        {
            return false;
        }

        DateTime utcNow = DateTime.UtcNow;
        session.Status = "Revoked";
        session.RevokedAt = utcNow;
        session.RevokedByUserId = revokedByUserId;
        session.RevocationReason = Truncate(reason, 500) ?? "User logout";
        session.UpdatedAt = utcNow;
        await db.SaveChangesAsync();
        return true;
    }
}
