using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using HMS.DTOs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1/restaurant-settings")]
[Authorize]
[Tags("Admin", "RestaurantSettings")]
public class RestaurantSettingsController : ControllerBase
{
    private static readonly HashSet<string> WriteAllowedRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "PlatformSuperAdmin",
        "Super Admin",
        "SuperAdmin",
        "Admin",
        "RestaurantOwner",
        "Branch Manager",
        "Manager"
    };

    private readonly RestaurantSettingsService _settingsService;
    private readonly WorkspaceContextService _workspaceContext;
    private readonly ILogger<RestaurantSettingsController> _logger;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly ISseBroadcaster _sseBroadcaster;

    public RestaurantSettingsController(
        RestaurantSettingsService settingsService,
        WorkspaceContextService workspaceContext,
        ILogger<RestaurantSettingsController> logger,
        IRealtimeSyncService realtimeSync,
        ISseBroadcaster sseBroadcaster)
    {
        _settingsService = settingsService;
        _workspaceContext = workspaceContext;
        _logger = logger;
        _realtimeSync = realtimeSync;
        _sseBroadcaster = sseBroadcaster;
    }

    private bool HasWriteRole()
    {
        if (WriteAllowedRoles.Any(r => User.IsInRole(r)))
        {
            return true;
        }

        string? roleClaim = User.FindFirstValue(ClaimTypes.Role) ?? User.FindFirstValue("roleName");
        return !string.IsNullOrWhiteSpace(roleClaim) && WriteAllowedRoles.Contains(roleClaim.Trim());
    }

    private (bool Valid, long? RestaurantId, long? BranchId, string? ErrorMessage) ReadExplicitWorkspaceSelectors()
    {
        string? rawRest = Request?.Headers["X-Restaurant-Id"].FirstOrDefault()
            ?? Request?.Query["restaurantId"].FirstOrDefault();
        string? rawBranch = Request?.Headers["X-Branch-Id"].FirstOrDefault()
            ?? Request?.Query["branchId"].FirstOrDefault();

        long? requestedRestId = null;
        if (!string.IsNullOrWhiteSpace(rawRest))
        {
            if (!WorkspaceContextService.TryParseRestaurantId(rawRest, out requestedRestId) || !requestedRestId.HasValue)
            {
                return (false, null, null, "Invalid restaurantId selector.");
            }
        }

        long? requestedBranchId = null;
        if (!string.IsNullOrWhiteSpace(rawBranch))
        {
            if (!long.TryParse(rawBranch.Trim(), out long parsedBranch) || parsedBranch <= 0)
            {
                return (false, null, null, "Invalid branchId selector.");
            }
            requestedBranchId = parsedBranch;
        }

        return (true, requestedRestId, requestedBranchId, null);
    }

    /// <summary>
    /// Retrieves restaurant details & brand identity strictly scoped to the caller's authorized active workspace.
    /// </summary>
    [HttpGet]
    public async Task<IActionResult> GetSettings()
    {
        try
        {
            var selectors = ReadExplicitWorkspaceSelectors();
            if (!selectors.Valid)
            {
                return BadRequest(new { success = false, message = selectors.ErrorMessage });
            }

            var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(
                User,
                selectors.RestaurantId,
                selectors.BranchId);

            if (!resolution.Success || resolution.Scope == null)
            {
                return StatusCode(resolution.StatusCode, new
                {
                    success = false,
                    message = resolution.ErrorMessage ?? "Unauthorized workspace access."
                });
            }

            var scope = resolution.Scope;
            var settings = await _settingsService.GetSettingsAsync(scope.RestaurantKey, scope.BranchId, scope);

            return Ok(new
            {
                success = true,
                message = "Restaurant settings retrieved successfully.",
                data = settings
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error occurred in GET restaurant-settings.");
            return StatusCode(500, new
            {
                success = false,
                message = "An error occurred while retrieving restaurant settings.",
                error = ex.Message
            });
        }
    }

    /// <summary>
    /// Updates restaurant details & brand identity strictly scoped to the caller's authorized active workspace.
    /// </summary>
    [HttpPut]
    public async Task<IActionResult> UpdateSettings([FromBody] RestaurantSettingsDto? dto)
    {
        try
        {
            if (User?.Identity?.IsAuthenticated != true)
            {
                return Unauthorized(new { success = false, message = "Authenticated user claim required." });
            }

            if (!HasWriteRole())
            {
                return StatusCode(403, new
                {
                    success = false,
                    message = "You do not have permission to update restaurant settings."
                });
            }

            if (dto == null)
            {
                return BadRequest(new
                {
                    success = false,
                    message = "Invalid request payload. Settings data is required."
                });
            }

            if (string.IsNullOrWhiteSpace(dto.RestaurantName))
            {
                return BadRequest(new
                {
                    success = false,
                    message = "Restaurant Name is required."
                });
            }

            var selectors = ReadExplicitWorkspaceSelectors();
            if (!selectors.Valid)
            {
                return BadRequest(new { success = false, message = selectors.ErrorMessage });
            }

            var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(
                User,
                selectors.RestaurantId,
                selectors.BranchId);

            if (!resolution.Success || resolution.Scope == null)
            {
                return StatusCode(resolution.StatusCode, new
                {
                    success = false,
                    message = resolution.ErrorMessage ?? "Unauthorized workspace access."
                });
            }

            var scope = resolution.Scope;

            // Never trust client-supplied RestaurantId as proof of access: reject mismatches with 403
            if (!string.IsNullOrWhiteSpace(dto.RestaurantId))
            {
                if (!WorkspaceContextService.TryParseRestaurantId(dto.RestaurantId, out long? bodyRestId) ||
                    !bodyRestId.HasValue ||
                    bodyRestId.Value != scope.RestaurantId)
                {
                    _logger.LogWarning(
                        "Cross-tenant settings write blocked: user {UserId} active restaurant {ActiveRestId} tried to write {TargetRestId}.",
                        scope.UserId, scope.RestaurantId, dto.RestaurantId);

                    return StatusCode(403, new
                    {
                        success = false,
                        message = "You are not authorized to modify settings for the specified restaurantId."
                    });
                }
            }

            if (dto.BranchId.HasValue && dto.BranchId.Value > 0 && scope.BranchId > 0 && dto.BranchId.Value != scope.BranchId)
            {
                return StatusCode(403, new
                {
                    success = false,
                    message = "You are not authorized to modify settings for the specified branchId."
                });
            }

            string? updatedBy = User.FindFirstValue(ClaimTypes.Name)
                ?? User.FindFirstValue("fullName")
                ?? scope.UserId.ToString();

            var savedSettings = await _settingsService.SaveSettingsAsync(
                dto,
                scope.RestaurantKey,
                scope.BranchId,
                scope.OrganizationId,
                updatedBy);

            // Tenant/branch-scoped real-time notifications ONLY (never broadcast unscoped/global BranchId=1)
            if (scope.BranchId > 0)
            {
                await _realtimeSync.PublishAsync(new RealtimeEvent
                {
                    EventType = "restaurantSetting:updated",
                    Module = "Settings",
                    Action = "updated",
                    BranchId = scope.BranchId,
                    RecordId = scope.RestaurantKey,
                    Data = savedSettings
                });

                await _sseBroadcaster.BroadcastAsync("restaurantSetting:updated", savedSettings, scope.BranchId);
                await _sseBroadcaster.BroadcastAsync("SYNC", new Dictionary<string, object?>
                {
                    { "gourmet_pos_settings_v1", savedSettings },
                    { "restaurantSettings", savedSettings },
                    { "restaurant_settings", savedSettings }
                }, scope.BranchId);
            }

            return Ok(new
            {
                success = true,
                message = "Restaurant settings saved successfully.",
                data = savedSettings
            });
        }
        catch (ArgumentException aex)
        {
            _logger.LogWarning(aex, "Validation failure in PUT restaurant-settings: {Message}", aex.Message);
            return BadRequest(new
            {
                success = false,
                message = aex.Message
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error occurred in PUT restaurant-settings.");
            return StatusCode(500, new
            {
                success = false,
                message = "Failed to update restaurant settings in MySQL database.",
                error = ex.Message
            });
        }
    }
}
