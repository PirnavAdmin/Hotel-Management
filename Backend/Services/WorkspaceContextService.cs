using System.Collections.Concurrent;
using System.Security.Claims;
using HMS.Data;
using HMS.Models;
using Microsoft.EntityFrameworkCore;

namespace HMS.Services;

public sealed record ActiveWorkspaceSelection(
    long OrganizationId,
    long RestaurantId,
    long BranchId,
    long SwitchedAtTicks);

public interface IWorkspaceSelectionStore
{
    void Set(long userId, ActiveWorkspaceSelection selection);
    ActiveWorkspaceSelection? Get(long userId);
}

/// <summary>
/// Thread-safe server-side store recording recent switch-context selections so callers
/// without branch-specific user_workspace_access rows (such as PlatformSuperAdmin) also retain
/// their selected active workspace across requests until the next switch.
/// </summary>
public sealed class WorkspaceSelectionStore : IWorkspaceSelectionStore
{
    private readonly ConcurrentDictionary<long, ActiveWorkspaceSelection> _selections = new();

    public void Set(long userId, ActiveWorkspaceSelection selection)
    {
        if (userId > 0)
        {
            _selections[userId] = selection;
        }
    }

    public ActiveWorkspaceSelection? Get(long userId)
    {
        return userId > 0 && _selections.TryGetValue(userId, out var selection)
            ? selection
            : null;
    }
}

public sealed record ResolvedWorkspaceScope(
    long UserId,
    long OrganizationId,
    string OrganizationName,
    long RestaurantId,
    string RestaurantKey,
    string RestaurantName,
    string? RestaurantTagline,
    long BranchId,
    string BranchName,
    string? BranchCode,
    string? BranchPhone,
    string? BranchAddress,
    string? EffectiveGstin);

public sealed record WorkspaceResolutionResult(
    bool Success,
    int StatusCode,
    string? ErrorMessage,
    ResolvedWorkspaceScope? Scope,
    List<Organization> Organizations)
{
    public static WorkspaceResolutionResult Fail(int statusCode, string message) =>
        new(false, statusCode, message, null, new List<Organization>());
}

/// <summary>
/// Resolves verified active tenant workspaces and validates explicit restaurant/branch overrides
/// against the authenticated user's authorized hierarchy.
/// </summary>
public class WorkspaceContextService
{
    private readonly AppDbContext _context;
    private readonly IWorkspaceSelectionStore? _selectionStore;

    public WorkspaceContextService(AppDbContext context, IWorkspaceSelectionStore? selectionStore = null)
    {
        _context = context;
        _selectionStore = selectionStore;
    }

    public static long? GetCurrentUserId(ClaimsPrincipal? principal)
    {
        string? raw = principal?.FindFirstValue("userId") ?? principal?.FindFirstValue(ClaimTypes.NameIdentifier);
        return long.TryParse(raw, out long uid) && uid > 0 ? uid : null;
    }

    public static long? GetClaimLong(ClaimsPrincipal? principal, string claimType)
    {
        string? raw = principal?.FindFirstValue(claimType);
        return long.TryParse(raw, out long val) && val > 0 ? val : null;
    }

    public static bool IsPlatformSuperAdmin(ClaimsPrincipal? principal) =>
        principal != null &&
        (principal.IsInRole("PlatformSuperAdmin") ||
         string.Equals(principal.FindFirstValue(ClaimTypes.Role), "PlatformSuperAdmin", StringComparison.OrdinalIgnoreCase));

    public async Task<bool> HasActiveBranchAccessAsync(
        long userId,
        long organizationId,
        long restaurantId,
        long branchId)
    {
        if (userId <= 0 || organizationId <= 0 || restaurantId <= 0 || branchId <= 0)
        {
            return false;
        }

        var hasWorkspaceAccess = await _context.UserWorkspaceAccesses
            .AsNoTracking()
            .AnyAsync(access =>
                access.UserId == userId &&
                access.OrganizationId == organizationId &&
                access.RestaurantId == restaurantId &&
                access.BranchId == branchId &&
                access.IsActive);

        if (!hasWorkspaceAccess)
        {
            return false;
        }

        return await _context.Branches
            .AsNoTracking()
            .AnyAsync(branch =>
                branch.BranchId == branchId &&
                branch.RestaurantId == restaurantId &&
                branch.IsActive &&
                branch.DeletedAt == null &&
                branch.Restaurant != null &&
                branch.Restaurant.OrganizationId == organizationId &&
                branch.Restaurant.DeletedAt == null &&
                branch.Restaurant.Status == "Active");
    }

    public static bool TryParseRestaurantId(string? raw, out long? restaurantId)
    {
        restaurantId = null;
        if (string.IsNullOrWhiteSpace(raw))
        {
            return true;
        }

        string trimmed = raw.Trim();
        if (trimmed.StartsWith("restaurant_", StringComparison.OrdinalIgnoreCase))
        {
            trimmed = trimmed.Substring("restaurant_".Length);
        }

        if (long.TryParse(trimmed, out long parsed) && parsed > 0)
        {
            restaurantId = parsed;
            return true;
        }

        return false;
    }

    public async Task<List<Organization>> LoadAuthorizedHierarchyAsync(ClaimsPrincipal principal, long userId)
    {
        if (IsPlatformSuperAdmin(principal))
        {
            return await _context.Organizations
                .AsNoTracking()
                .Where(o => o.DeletedAt == null && o.Status == "Active")
                .Include(o => o.Restaurants.Where(r => r.DeletedAt == null && r.Status == "Active"))
                .ThenInclude(r => r.Branches.Where(b => b.DeletedAt == null && b.IsActive))
                .OrderBy(o => o.OrganizationId)
                .ToListAsync();
        }

        var accesses = await _context.UserWorkspaceAccesses
            .AsNoTracking()
            .Where(w => w.UserId == userId && w.IsActive)
            .ToListAsync();

        var allowedOrgIds = accesses.Select(a => a.OrganizationId).Distinct().ToList();
        var allowedRestIds = accesses.Select(a => a.RestaurantId).Distinct().ToList();
        var allowedBranchIds = accesses.Where(a => a.BranchId.HasValue).Select(a => a.BranchId!.Value).Distinct().ToList();

        if (allowedOrgIds.Count == 0)
        {
            var user = await _context.Users
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);

            if (user?.BranchId != null)
            {
                var branch = await _context.Branches
                    .AsNoTracking()
                    .Include(b => b.Restaurant)
                    .FirstOrDefaultAsync(b => b.BranchId == user.BranchId.Value && b.DeletedAt == null);

                if (branch?.Restaurant != null)
                {
                    allowedOrgIds.Add(branch.Restaurant.OrganizationId);
                    allowedRestIds.Add(branch.RestaurantId!.Value);
                    allowedBranchIds.Add(branch.BranchId);
                }
            }
            else
            {
                long? claimOrg = GetClaimLong(principal, "organizationId");
                TryParseRestaurantId(principal?.FindFirstValue("restaurantId"), out long? claimRest);
                long? claimBranch = GetClaimLong(principal, "branchId");
                if (claimOrg.HasValue) allowedOrgIds.Add(claimOrg.Value);
                if (claimRest.HasValue) allowedRestIds.Add(claimRest.Value);
                if (claimBranch.HasValue) allowedBranchIds.Add(claimBranch.Value);
            }
        }

        if (allowedOrgIds.Count == 0)
        {
            return new List<Organization>();
        }

        var orgs = await _context.Organizations
            .AsNoTracking()
            .Where(o => o.DeletedAt == null && o.Status == "Active" && allowedOrgIds.Contains(o.OrganizationId))
            .Include(o => o.Restaurants)
            .ThenInclude(r => r.Branches)
            .OrderBy(o => o.OrganizationId)
            .ToListAsync();

        foreach (var org in orgs)
        {
            org.Restaurants = org.Restaurants
                .Where(r => r.DeletedAt == null && r.Status == "Active" && (allowedRestIds.Count == 0 || allowedRestIds.Contains(r.RestaurantId)))
                .OrderBy(r => r.RestaurantId)
                .ToList();

            foreach (var rest in org.Restaurants)
            {
                bool hasOrgWideScope = accesses.Any(a => a.RestaurantId == rest.RestaurantId && a.BranchId == null);
                rest.Branches = rest.Branches
                    .Where(b => b.DeletedAt == null && b.IsActive && (hasOrgWideScope || allowedBranchIds.Count == 0 || allowedBranchIds.Contains(b.BranchId)))
                    .OrderBy(b => b.BranchId)
                    .ToList();
            }
        }

        return orgs;
    }

    public async Task<WorkspaceResolutionResult> ResolveActiveWorkspaceAsync(
        ClaimsPrincipal? principal,
        long? requestedRestaurantId = null,
        long? requestedBranchId = null)
    {
        if (principal?.Identity?.IsAuthenticated != true)
        {
            return WorkspaceResolutionResult.Fail(401, "Authenticated user claim required.");
        }

        if (principal.IsInRole("Customer") ||
            string.Equals(principal.FindFirstValue(ClaimTypes.Role), "Customer", StringComparison.OrdinalIgnoreCase))
        {
            return WorkspaceResolutionResult.Fail(403, "Customer accounts are not authorized to access Admin or POS settings.");
        }

        long? userId = GetCurrentUserId(principal);
        if (!userId.HasValue)
        {
            return WorkspaceResolutionResult.Fail(401, "Authenticated user claim required.");
        }

        var orgs = await LoadAuthorizedHierarchyAsync(principal, userId.Value);
        if (orgs.Count == 0 || orgs.All(o => o.Restaurants.Count == 0))
        {
            return WorkspaceResolutionResult.Fail(403, "No authorized restaurant workspace is assigned to this account.");
        }

        Organization? activeOrg = null;
        Restaurant? activeRest = null;
        Branch? activeBranch = null;

        if (requestedRestaurantId.HasValue || requestedBranchId.HasValue)
        {
            // Explicit header/query selector must strictly resolve inside authorized hierarchy
            foreach (var org in orgs)
            {
                foreach (var rest in org.Restaurants)
                {
                    if (requestedRestaurantId.HasValue && rest.RestaurantId != requestedRestaurantId.Value)
                    {
                        continue;
                    }

                    if (requestedBranchId.HasValue)
                    {
                        var matchedBranch = rest.Branches.FirstOrDefault(b => b.BranchId == requestedBranchId.Value);
                        if (matchedBranch != null)
                        {
                            activeOrg = org;
                            activeRest = rest;
                            activeBranch = matchedBranch;
                            break;
                        }
                    }
                    else
                    {
                        activeOrg = org;
                        activeRest = rest;
                        activeBranch = rest.Branches.FirstOrDefault();
                        break;
                    }
                }

                if (activeRest != null) break;
            }

            if (activeOrg == null || activeRest == null || (requestedBranchId.HasValue && activeBranch == null))
            {
                return WorkspaceResolutionResult.Fail(403, "You are not authorized to access the requested restaurant or branch workspace.");
            }
        }
        else
        {
            long? preferredOrgId = null;
            long? preferredRestId = null;
            long? preferredBranchId = null;

            bool jwtSwitched = string.Equals(principal.FindFirstValue("workspaceSwitched"), "true", StringComparison.OrdinalIgnoreCase);
            long.TryParse(principal.FindFirstValue("workspaceSwitchedAt"), out long jwtSwitchedTicks);

            var storedSelection = _selectionStore?.Get(userId.Value);
            var defaultAccess = await _context.UserWorkspaceAccesses
                .AsNoTracking()
                .Where(w => w.UserId == userId.Value && w.IsActive && w.IsDefault)
                .OrderByDescending(w => w.CreatedAt)
                .FirstOrDefaultAsync();

            if (storedSelection != null && (!jwtSwitched || storedSelection.SwitchedAtTicks >= jwtSwitchedTicks))
            {
                preferredOrgId = storedSelection.OrganizationId;
                preferredRestId = storedSelection.RestaurantId;
                preferredBranchId = storedSelection.BranchId;
            }
            else if (jwtSwitched)
            {
                preferredOrgId = GetClaimLong(principal, "organizationId");
                TryParseRestaurantId(principal.FindFirstValue("restaurantId"), out preferredRestId);
                preferredBranchId = GetClaimLong(principal, "branchId");
            }
            else if (defaultAccess != null)
            {
                preferredOrgId = defaultAccess.OrganizationId;
                preferredRestId = defaultAccess.RestaurantId;
                preferredBranchId = defaultAccess.BranchId;
            }
            else
            {
                preferredOrgId = GetClaimLong(principal, "organizationId");
                TryParseRestaurantId(principal.FindFirstValue("restaurantId"), out preferredRestId);
                preferredBranchId = GetClaimLong(principal, "branchId");
            }

            activeOrg = (preferredOrgId.HasValue
                ? orgs.FirstOrDefault(o => o.OrganizationId == preferredOrgId.Value)
                : null) ?? orgs.FirstOrDefault();

            if (activeOrg != null && preferredRestId.HasValue)
            {
                activeRest = orgs
                    .SelectMany(o => o.Restaurants.Select(r => new { o, r }))
                    .FirstOrDefault(x => x.r.RestaurantId == preferredRestId.Value) is { } match
                    ? match.r
                    : null;

                if (activeRest != null)
                {
                    activeOrg = orgs.First(o => o.OrganizationId == activeRest.OrganizationId);
                }
            }

            activeRest ??= activeOrg?.Restaurants.FirstOrDefault()
                ?? orgs.SelectMany(o => o.Restaurants).FirstOrDefault();

            if (activeRest != null)
            {
                activeOrg = orgs.First(o => o.OrganizationId == activeRest.OrganizationId);
                activeBranch = (preferredBranchId.HasValue
                    ? activeRest.Branches.FirstOrDefault(b => b.BranchId == preferredBranchId.Value)
                    : null) ?? activeRest.Branches.FirstOrDefault();
            }
        }

        if (activeOrg == null || activeRest == null)
        {
            return WorkspaceResolutionResult.Fail(403, "No authorized restaurant workspace could be resolved for this user.");
        }

        long resolvedBranchId = activeBranch?.BranchId ?? 0;
        string branchName = activeBranch?.BranchName ?? activeRest.Name;
        string? gstin = activeOrg.Gstin;

        var scope = new ResolvedWorkspaceScope(
            UserId: userId.Value,
            OrganizationId: activeOrg.OrganizationId,
            OrganizationName: activeOrg.Name,
            RestaurantId: activeRest.RestaurantId,
            RestaurantKey: $"restaurant_{activeRest.RestaurantId}",
            RestaurantName: activeRest.Name,
            RestaurantTagline: activeRest.BrandTagline,
            BranchId: resolvedBranchId,
            BranchName: branchName,
            BranchCode: activeBranch?.BranchCode,
            BranchPhone: activeBranch?.Phone,
            BranchAddress: activeBranch?.Address,
            EffectiveGstin: gstin);

        return new WorkspaceResolutionResult(true, 200, null, scope, orgs);
    }

    public async Task PersistDefaultWorkspaceAsync(long userId, long orgId, long restId, long branchId)
    {
        var userAccessRows = await _context.UserWorkspaceAccesses
            .Where(w => w.UserId == userId && w.IsActive)
            .ToListAsync();

        if (userAccessRows.Count > 0)
        {
            var exactMatch = userAccessRows.FirstOrDefault(w =>
                w.OrganizationId == orgId &&
                w.RestaurantId == restId &&
                w.BranchId == branchId)
                ?? userAccessRows.FirstOrDefault(w =>
                    w.OrganizationId == orgId &&
                    w.RestaurantId == restId &&
                    w.BranchId == null);

            foreach (var row in userAccessRows)
            {
                row.IsDefault = exactMatch != null && row.UserWorkspaceAccessId == exactMatch.UserWorkspaceAccessId;
            }

            await _context.SaveChangesAsync();
        }

        _selectionStore?.Set(userId, new ActiveWorkspaceSelection(
            orgId,
            restId,
            branchId,
            DateTimeOffset.UtcNow.UtcTicks));
    }
}
