using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using HMS.Data;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1")]
[Authorize]
[Tags("TenantWorkspace")]
public class TenantWorkspaceController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly WorkspaceContextService _workspaceContext;
    private readonly AuthService? _authService;

    public TenantWorkspaceController(
        AppDbContext context,
        WorkspaceContextService? workspaceContext = null,
        AuthService? authService = null,
        IWorkspaceSelectionStore? selectionStore = null)
    {
        _context = context;
        _workspaceContext = workspaceContext ?? new WorkspaceContextService(context, selectionStore);
        _authService = authService;
    }

    public sealed class SwitchWorkspaceRequestDto
    {
        public long OrganizationId { get; set; }
        public long RestaurantId { get; set; }
        public long BranchId { get; set; }
    }

    [HttpGet("workspaces/authorized")]
    public async Task<IActionResult> GetAuthorizedWorkspaces()
    {
        long? userId = WorkspaceContextService.GetCurrentUserId(User);
        if (!userId.HasValue)
        {
            return Unauthorized(new { success = false, message = "Authenticated user claim required." });
        }

        var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(User);
        var orgs = resolution.Organizations.Count > 0
            ? resolution.Organizations
            : await _workspaceContext.LoadAuthorizedHierarchyAsync(User, userId.Value);

        return Ok(new
        {
            success = true,
            data = new
            {
                activeOrganizationId = resolution.Scope?.OrganizationId ?? orgs.FirstOrDefault()?.OrganizationId,
                activeRestaurantId = resolution.Scope?.RestaurantId ?? orgs.FirstOrDefault()?.Restaurants.FirstOrDefault()?.RestaurantId,
                activeBranchId = resolution.Scope?.BranchId,
                organizations = orgs.Select(o => new
                {
                    id = o.OrganizationId,
                    name = o.Name,
                    slug = o.Slug,
                    restaurants = o.Restaurants.Select(r => new
                    {
                        id = r.RestaurantId,
                        name = r.Name,
                        code = r.Code,
                        branches = r.Branches.Select(b => new
                        {
                            id = b.BranchId,
                            name = b.BranchName,
                            branchCode = b.BranchCode
                        })
                    })
                })
            }
        });
    }

    [HttpPost("workspaces/switch-context")]
    public async Task<IActionResult> SwitchWorkspaceContext([FromBody] SwitchWorkspaceRequestDto? request)
    {
        long? userId = WorkspaceContextService.GetCurrentUserId(User);
        if (!userId.HasValue)
        {
            return Unauthorized(new { success = false, message = "Authenticated user claim required." });
        }

        if (request == null || request.OrganizationId <= 0 || request.RestaurantId <= 0 || request.BranchId <= 0)
        {
            return BadRequest(new { success = false, message = "Valid organizationId, restaurantId, and branchId are required." });
        }

        var orgs = await _workspaceContext.LoadAuthorizedHierarchyAsync(User, userId.Value);
        var org = orgs.FirstOrDefault(o => o.OrganizationId == request.OrganizationId);
        var rest = org?.Restaurants.FirstOrDefault(r => r.RestaurantId == request.RestaurantId);
        var branch = rest?.Branches.FirstOrDefault(b => b.BranchId == request.BranchId);

        if (org == null || rest == null || branch == null)
        {
            return StatusCode(403, new
            {
                success = false,
                message = "You are not authorized to switch to the requested organization, restaurant, or branch."
            });
        }

        await _workspaceContext.PersistDefaultWorkspaceAsync(
            userId.Value,
            org.OrganizationId,
            rest.RestaurantId,
            branch.BranchId);

        string? reissuedToken = null;
        if (_authService != null)
        {
            var dbUser = await _context.Users
                .Include(u => u.Role)
                .AsNoTracking()
                .FirstOrDefaultAsync(u => u.UserId == userId.Value && u.DeletedAt == null);

            if (dbUser != null)
            {
                long switchedAtTicks = DateTimeOffset.UtcNow.UtcTicks;
                try
                {
                    reissuedToken = _authService.GenerateJwtToken(
                        dbUser,
                        overrideOrganizationId: org.OrganizationId,
                        overrideRestaurantId: rest.RestaurantId,
                        overrideBranchId: branch.BranchId,
                        workspaceSwitchedAtTicks: switchedAtTicks,
                        existingSessionKey: User.FindFirstValue("sid"),
                        ipAddress: HttpContext?.Connection?.RemoteIpAddress?.ToString(),
                        userAgent: Request?.Headers["User-Agent"].FirstOrDefault());
                }
                catch (InvalidOperationException ex)
                {
                    return Unauthorized(new { success = false, message = ex.Message });
                }
            }
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                token = reissuedToken,
                organizationId = org.OrganizationId,
                organizationName = org.Name,
                restaurantId = rest.RestaurantId,
                restaurantName = rest.Name,
                branchId = branch.BranchId,
                branchName = branch.BranchName,
                branchCode = branch.BranchCode
            }
        });
    }

    [HttpGet("tenant/subscription")]
    public async Task<IActionResult> GetTenantSubscription()
    {
        long? userId = WorkspaceContextService.GetCurrentUserId(User);
        if (!userId.HasValue)
        {
            return Unauthorized(new { success = false, message = "Authenticated user claim required." });
        }

        var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(User);
        long? orgId = resolution.Scope?.OrganizationId ?? WorkspaceContextService.GetClaimLong(User, "organizationId");
        if (!orgId.HasValue)
        {
            var orgs = await _workspaceContext.LoadAuthorizedHierarchyAsync(User, userId.Value);
            orgId = orgs.FirstOrDefault()?.OrganizationId;
        }

        if (!orgId.HasValue)
        {
            return NotFound(new { success = false, message = "No organization subscription found for this account." });
        }

        var sub = await _context.TenantSubscriptions
            .AsNoTracking()
            .Where(s => s.OrganizationId == orgId.Value)
            .OrderByDescending(s => s.UpdatedAt)
            .FirstOrDefaultAsync();

        if (sub == null)
        {
            return Ok(new
            {
                success = true,
                data = new
                {
                    organizationId = orgId.Value,
                    planKey = "single-outlet",
                    planName = "Standard Plan",
                    status = "Active",
                    trialStatus = "None",
                    branchLimit = 1,
                    userLimit = 15,
                    enabledModules = new[] { "Dine-In POS", "Takeaway", "Kitchen KOT", "QR Self-Service" }
                }
            });
        }

        string[] modules = new[] { "Dine-In POS", "Takeaway", "Kitchen KOT", "QR Self-Service" };
        if (!string.IsNullOrWhiteSpace(sub.EnabledModulesJson))
        {
            try
            {
                var parsed = JsonSerializer.Deserialize<string[]>(sub.EnabledModulesJson);
                if (parsed != null && parsed.Length > 0) modules = parsed;
            }
            catch { }
        }

        return Ok(new
        {
            success = true,
            data = new
            {
                organizationId = sub.OrganizationId,
                planKey = sub.PlanKey,
                planName = sub.PlanName,
                status = sub.Status,
                trialStatus = sub.TrialStatus,
                branchLimit = sub.BranchLimit,
                userLimit = sub.UserLimit,
                expiresAt = sub.CurrentPeriodEnd.ToString("yyyy-MM-dd"),
                enabledModules = modules
            }
        });
    }
}
