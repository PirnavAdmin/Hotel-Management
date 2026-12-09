using System;
using System.Security.Claims;
using System.Threading.Tasks;
using HMS.Data;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;

namespace HMS.Hubs;

/// <summary>
/// Dedicated SignalR hub for real-time Super Admin platform notification delivery.
/// Strictly restricted to active, authenticated PlatformSuperAdmin accounts.
/// </summary>
[Authorize(Roles = "PlatformSuperAdmin")]
public class SuperAdminNotificationHub : Hub
{
    private readonly ISuperAdminNotificationPublisher _publisher;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<SuperAdminNotificationHub> _logger;

    public SuperAdminNotificationHub(
        ISuperAdminNotificationPublisher publisher,
        IServiceScopeFactory scopeFactory,
        ILogger<SuperAdminNotificationHub> logger)
    {
        _publisher = publisher;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public override async Task OnConnectedAsync()
    {
        var validation = await ValidateAuthorizedSuperAdminSessionAsync();
        if (!validation.IsValid)
        {
            Context.Abort();
            return;
        }

        await Groups.AddToGroupAsync(Context.ConnectionId, SuperAdminNotificationRealtimeService.PlatformAdminsGroup);
        await Groups.AddToGroupAsync(Context.ConnectionId, SuperAdminNotificationRealtimeService.GetUserGroupName(validation.UserId));
        var callerContext = Context;
        _publisher.TrackConnection(
            Context.ConnectionId,
            validation.UserId,
            validation.SessionKey,
            validation.ExpiresAtUtc,
            () => callerContext.Abort());

        await Clients.Caller.SendAsync("Connected", new
        {
            connectionId = Context.ConnectionId,
            authenticated = true,
            userId = validation.UserId,
            timestamp = DateTime.UtcNow
        });

        await base.OnConnectedAsync();
    }

    public async Task<bool> VerifySessionAsync()
    {
        var validation = await ValidateAuthorizedSuperAdminSessionAsync();
        if (validation.IsValid)
        {
            return true;
        }

        _publisher.UntrackConnection(Context.ConnectionId);
        if (validation.UserId > 0)
        {
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, SuperAdminNotificationRealtimeService.PlatformAdminsGroup);
            await Groups.RemoveFromGroupAsync(Context.ConnectionId, SuperAdminNotificationRealtimeService.GetUserGroupName(validation.UserId));
        }

        await Clients.Caller.SendAsync("SessionRevoked", new
        {
            reason = validation.Reason ?? "Session expired or revoked.",
            timestamp = DateTime.UtcNow
        });
        Context.Abort();
        return false;
    }

    private async Task<(bool IsValid, long UserId, string? SessionKey, DateTime? ExpiresAtUtc, string? Reason)> ValidateAuthorizedSuperAdminSessionAsync()
    {
        var user = Context.User;
        if (user?.Identity?.IsAuthenticated != true ||
            string.Equals(user.Identity.AuthenticationType, "MockBearer", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(user.FindFirstValue("token_type"), "customer", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(user.FindFirstValue("tokenScope"), CustomerAuthService.CustomerAuthScope, StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning("Rejecting unauthenticated, mock, or customer connection to SuperAdminNotificationHub: {ConnectionId}", Context.ConnectionId);
            return (false, 0, null, null, "Authentication required.");
        }

        string? rawUserId = user.FindFirstValue("userId")
            ?? user.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? user.FindFirstValue("sub");
        string? claimRole = user.FindFirstValue(ClaimTypes.Role)
            ?? user.FindFirstValue("roleName")
            ?? user.FindFirstValue("role");
        string? sessionKey = user.FindFirstValue("sid");

        if (!long.TryParse(rawUserId, out long userId) ||
            userId <= 0 ||
            !string.Equals(claimRole, "PlatformSuperAdmin", StringComparison.OrdinalIgnoreCase) ||
            string.IsNullOrWhiteSpace(sessionKey))
        {
            _logger.LogWarning(
                "Rejecting unauthorized role/user/session connection to SuperAdminNotificationHub: userId={UserId}, role={Role}, hasSid={HasSid}",
                rawUserId, claimRole, !string.IsNullOrWhiteSpace(sessionKey));
            return (false, 0, null, null, "PlatformSuperAdmin role and valid session required.");
        }

        DateTime utcNow = DateTime.UtcNow;
        DateTime? jwtExpiresAtUtc = null;
        string? rawExp = user.FindFirstValue("exp");
        if (long.TryParse(rawExp, out long expUnixSeconds))
        {
            jwtExpiresAtUtc = DateTimeOffset.FromUnixTimeSeconds(expUnixSeconds).UtcDateTime;
            if (jwtExpiresAtUtc.Value <= utcNow)
            {
                _logger.LogWarning("Rejecting expired JWT connection for user {UserId} on SuperAdminNotificationHub.", userId);
                return (false, userId, sessionKey, jwtExpiresAtUtc, "JWT token expired.");
            }
        }

        using var scope = _scopeFactory.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var dbUser = await db.Users
            .AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);

        if (dbUser == null ||
            !dbUser.IsActive ||
            dbUser.Role == null ||
            !dbUser.Role.IsActive ||
            !string.Equals(dbUser.Role.RoleName, "PlatformSuperAdmin", StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogWarning("Rejecting non-PlatformSuperAdmin or inactive DB account {UserId} on SuperAdminNotificationHub.", userId);
            return (false, userId, sessionKey, jwtExpiresAtUtc, "Account is inactive or lacks PlatformSuperAdmin role.");
        }

        string cleanSid = sessionKey.Trim();
        var dbSession = await db.UserSessions
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.SessionKey == cleanSid && s.UserId == userId);

        if (dbSession == null ||
            dbSession.RevokedAt != null ||
            !string.Equals(dbSession.Status, "Active", StringComparison.OrdinalIgnoreCase) ||
            dbSession.ExpiresAt <= utcNow)
        {
            _logger.LogWarning("Rejecting revoked, missing, or expired session {SessionKey} for user {UserId} on SuperAdminNotificationHub.", cleanSid, userId);
            return (false, userId, cleanSid, jwtExpiresAtUtc, "Session revoked or expired.");
        }

        DateTime effectiveExpiry = jwtExpiresAtUtc.HasValue && jwtExpiresAtUtc.Value < dbSession.ExpiresAt
            ? jwtExpiresAtUtc.Value
            : dbSession.ExpiresAt;

        return (true, userId, cleanSid, effectiveExpiry, null);
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        _publisher.UntrackConnection(Context.ConnectionId);
        await base.OnDisconnectedAsync(exception);
    }
}
