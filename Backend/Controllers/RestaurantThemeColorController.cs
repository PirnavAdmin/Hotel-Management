using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Hubs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1/settings/theme")]
[Route("api/settings/theme")]
[Route("api/v1/restaurant-settings/theme")]
[Produces("application/json")]
public sealed class RestaurantThemeColorController : ControllerBase
{
    private static readonly Regex HexColorPattern = new(@"^#[0-9a-fA-F]{6}$", RegexOptions.Compiled | RegexOptions.CultureInvariant);
    private static readonly HashSet<string> ThemeUpdateAllowedRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "Admin",
        "SuperAdmin",
        "Super Admin",
        "PlatformSuperAdmin",
        "RestaurantOwner",
        "RestaurantAdmin",
        "BranchManager",
        "Branch Manager",
        "Manager"
    };

    private readonly RestaurantThemeColorService _themeService;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly IHubContext<PosHub> _hubContext;
    private readonly ISseBroadcaster _sseBroadcaster;
    private readonly AppDbContext _db;
    private readonly IConfiguration _configuration;
    private readonly ILogger<RestaurantThemeColorController> _logger;

    public RestaurantThemeColorController(
        RestaurantThemeColorService themeService,
        IRealtimeSyncService realtimeSync,
        IHubContext<PosHub> hubContext,
        ISseBroadcaster sseBroadcaster,
        AppDbContext db,
        IConfiguration configuration,
        ILogger<RestaurantThemeColorController> logger)
    {
        _themeService = themeService;
        _realtimeSync = realtimeSync;
        _hubContext = hubContext;
        _sseBroadcaster = sseBroadcaster;
        _db = db;
        _configuration = configuration;
        _logger = logger;
    }

    [HttpGet]
    [Authorize]
    [ProducesResponseType(typeof(RestaurantThemeColorEnvelope), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(object), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(object), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(object), StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> GetTheme()
    {
        try
        {
            if (!HasStaffRole())
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { success = false, message = "Staff authentication is required." });
            }

            if (!TryGetRestaurantId(out var restaurantId))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { success = false, message = "The authenticated account has no restaurant/branch context." });
            }

            var defaultColor = _configuration["ThemeSettings:DefaultAccentColor"]
                            ?? _configuration["DefaultTheme:AccentColor"]
                            ?? RestaurantThemeColorService.DefaultAccentColor;

            var saved = await _themeService.GetAsync(restaurantId);

            string? resolvedColor = saved?.AccentColor;
            if (string.IsNullOrWhiteSpace(resolvedColor))
            {
                var restaurantKey = $"restaurant_{restaurantId}";
                var restaurantIdText = restaurantId.ToString();
                var setting = await _db.RestaurantSettings.AsNoTracking()
                    .FirstOrDefaultAsync(s => s.RestaurantId == restaurantKey || s.RestaurantId == restaurantIdText || s.Id == (int)restaurantId);
                if (!string.IsNullOrWhiteSpace(setting?.AccentColor))
                {
                    resolvedColor = setting.AccentColor;
                }
            }

            return Ok(new RestaurantThemeColorEnvelope
            {
                Success = true,
                Message = "Restaurant theme retrieved successfully.",
                Data = new RestaurantThemeColorResponse
                {
                    RestaurantId = restaurantId,
                    AccentColor = resolvedColor ?? defaultColor,
                    CreatedAt = saved?.CreatedAt,
                    UpdatedAt = saved?.UpdatedAt,
                    UpdatedBy = saved?.UpdatedBy
                }
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error retrieving restaurant theme color.");
            return StatusCode(StatusCodes.Status500InternalServerError, new
            {
                success = false,
                message = "An error occurred while retrieving restaurant theme.",
                error = ex.Message
            });
        }
    }

    [HttpPut]
    [Authorize]
    [ProducesResponseType(typeof(RestaurantThemeColorEnvelope), StatusCodes.Status200OK)]
    [ProducesResponseType(typeof(object), StatusCodes.Status400BadRequest)]
    [ProducesResponseType(typeof(object), StatusCodes.Status401Unauthorized)]
    [ProducesResponseType(typeof(object), StatusCodes.Status403Forbidden)]
    [ProducesResponseType(typeof(object), StatusCodes.Status500InternalServerError)]
    public async Task<IActionResult> UpdateTheme([FromBody] UpdateRestaurantThemeColorRequest? request)
    {
        try
        {
            if (!CanUpdateTheme())
            {
                _logger.LogWarning("Unauthorized theme update attempt by user '{User}'.", User.Identity?.Name);
                return StatusCode(StatusCodes.Status403Forbidden, new
                {
                    success = false,
                    message = "Only authorized Admin users can update the restaurant theme."
                });
            }

            if (request == null || string.IsNullOrWhiteSpace(request.AccentColor))
            {
                return BadRequest(new { success = false, message = "accentColor is required." });
            }

            var accentColor = request.AccentColor.Trim();
            if (!HexColorPattern.IsMatch(accentColor))
            {
                return BadRequest(new { success = false, message = "accentColor must be a HEX value in #RRGGBB format." });
            }

            if (!TryGetRestaurantId(out var restaurantId))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { success = false, message = "The authenticated account has no restaurant/branch context." });
            }

            if (!TryGetUserId(out var adminId))
            {
                return StatusCode(StatusCodes.Status403Forbidden, new { success = false, message = "The authenticated Admin account has no valid user ID." });
            }

            _logger.LogInformation("Admin theme update received. RestaurantId={RestaurantId}, AdminId={AdminId}, AccentColor={AccentColor}", restaurantId, adminId, accentColor);
            var saved = await _themeService.SaveAsync(restaurantId, accentColor, adminId);
            _logger.LogInformation("Theme database transaction committed. RestaurantId={RestaurantId}, AccentColor={AccentColor}", restaurantId, saved.AccentColor);

            // Also keep restaurant_settings table in sync if it exists
            try
            {
                var restaurantKey = $"restaurant_{restaurantId}";
                var restaurantIdText = restaurantId.ToString();
                var rSetting = await _db.RestaurantSettings.FirstOrDefaultAsync(s =>
                    s.RestaurantId == restaurantKey || s.RestaurantId == restaurantIdText || s.Id == (int)restaurantId);
                if (rSetting != null)
                {
                    rSetting.AccentColor = saved.AccentColor;
                    rSetting.UpdatedBy = adminId.ToString();
                    rSetting.UpdatedAt = DateTime.UtcNow;
                    await _db.SaveChangesAsync();
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Failed to secondary sync theme to restaurant_settings table for restaurant {RestaurantId}", restaurantId);
            }

            var eventData = new
            {
                restaurantId,
                accentColor = saved.AccentColor,
                updatedAt = saved.UpdatedAt,
                updatedBy = saved.UpdatedBy
            };

            try
            {
                await _realtimeSync.PublishAsync(new RealtimeEvent
                {
                    EventType = "restaurantSetting:updated",
                    Module = "Settings",
                    Action = "updated",
                    BranchId = restaurantId,
                    RecordId = restaurantId.ToString(),
                    TriggeredBy = adminId.ToString(),
                    Data = eventData
                }, EventScope.Restaurant);

                _logger.LogInformation("Theme event dispatch requested. RestaurantId={RestaurantId}, AccentColor={AccentColor}", restaurantId, saved.AccentColor);
            }
            catch (Exception syncEx)
            {
                _logger.LogWarning(syncEx, "Non-blocking error publishing realtime theme update event.");
            }

            return Ok(new RestaurantThemeColorEnvelope
            {
                Success = true,
                Message = "Restaurant theme updated successfully",
                Data = new RestaurantThemeColorResponse
                {
                    RestaurantId = restaurantId,
                    AccentColor = saved.AccentColor,
                    CreatedAt = saved.CreatedAt,
                    UpdatedAt = saved.UpdatedAt,
                    UpdatedBy = saved.UpdatedBy
                }
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error occurred in PUT settings/theme.");
            return StatusCode(StatusCodes.Status500InternalServerError, new
            {
                success = false,
                message = "An error occurred while updating the restaurant theme color.",
                error = ex.Message
            });
        }
    }

    private bool HasStaffRole()
    {
        var role = User.FindFirstValue("roleName") ?? User.FindFirstValue(ClaimTypes.Role) ?? User.FindFirstValue("role");
        return !string.IsNullOrWhiteSpace(role) && !string.Equals(role, "Customer", StringComparison.OrdinalIgnoreCase);
    }

    private bool HasAdminRole()
    {
        var role = (User.FindFirstValue(ClaimTypes.Role) ?? User.FindFirstValue("roleName") ?? User.FindFirstValue("role") ?? string.Empty).Trim();
        var allowedRoles = new[]
        {
            "Admin",
            "SuperAdmin",
            "Super Admin",
            "PlatformSuperAdmin",
            "RestaurantOwner",
            "Branch Manager",
            "Manager"
        };
        foreach (var allowed in allowedRoles)
        {
            if (User.IsInRole(allowed) || string.Equals(role, allowed, StringComparison.OrdinalIgnoreCase))
            {
                return true;
            }
        }
        return string.Equals(role, "admin", StringComparison.OrdinalIgnoreCase);
    }

    private bool CanUpdateTheme()
    {
        var roleClaimTypes = new[] { ClaimTypes.Role, "roleName", "role" };
        if (roleClaimTypes
            .SelectMany(roleClaimType => User.FindAll(roleClaimType))
            .Any(claim => ThemeUpdateAllowedRoles.Contains(claim.Value.Trim())))
        {
            return true;
        }

        return User.FindAll("permissions")
            .Concat(User.FindAll("permission"))
            .Any(claim => string.Equals(claim.Value.Trim(), "settings.edit", StringComparison.OrdinalIgnoreCase));
    }

    private bool TryGetRestaurantId(out long restaurantId)
    {
        restaurantId = 0;
        var claim = User.FindFirstValue("branchId") 
                 ?? User.FindFirstValue("restaurantId") 
                 ?? User.FindFirstValue("branch_id") 
                 ?? User.FindFirstValue("restaurant_id");

        if (!string.IsNullOrWhiteSpace(claim))
        {
            var cleaned = claim.Replace("restaurant_", "", StringComparison.OrdinalIgnoreCase).Trim();
            if (long.TryParse(cleaned, out restaurantId) && restaurantId > 0)
            {
                return true;
            }
        }

        // For Admin users with default context, resolve to branch 1
        if (HasAdminRole())
        {
            restaurantId = 1;
            return true;
        }

        return false;
    }

    private bool TryGetUserId(out long userId)
    {
        userId = 0;
        var claim = User.FindFirstValue("userId") 
                 ?? User.FindFirstValue(ClaimTypes.NameIdentifier) 
                 ?? User.FindFirstValue("id")
                 ?? User.FindFirstValue("sub");

        if (!string.IsNullOrWhiteSpace(claim))
        {
            var cleaned = claim.Replace("user_", "", StringComparison.OrdinalIgnoreCase).Trim();
            if (long.TryParse(cleaned, out userId) && userId > 0)
            {
                return true;
            }
        }

        if (HasAdminRole())
        {
            userId = 1;
            return true;
        }

        return false;
    }
}
