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
[Route("api/v1/menu-items")]
[Authorize]
public class MenuItemsController : ControllerBase
{
    private static readonly HashSet<string> WriteAllowedRoles = new(StringComparer.OrdinalIgnoreCase)
    {
        "PlatformSuperAdmin",
        "Super Admin",
        "SuperAdmin",
        "Admin",
        "RestaurantOwner",
        "RestaurantAdmin",
        "Branch Manager",
        "Manager"
    };

    private static readonly HashSet<string> OperationalRoles = new(WriteAllowedRoles, StringComparer.OrdinalIgnoreCase)
    {
        "Kitchen",
        "Kitchen KOT",
        "Head Chef",
        "Sous Chef",
        "Chef",
        "Cashier",
        "POS Cashier",
        "User POS",
        "Waiter",
        "Waitstaff",
        "Staff"
    };

    private readonly MenuItemService _menuItemService;
    private readonly WorkspaceContextService _workspaceContext;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly ILogger<MenuItemsController> _logger;

    public MenuItemsController(
        MenuItemService menuItemService,
        WorkspaceContextService workspaceContext,
        IRealtimeSyncService realtimeSync,
        ILogger<MenuItemsController> logger)
    {
        _menuItemService = menuItemService;
        _workspaceContext = workspaceContext;
        _realtimeSync = realtimeSync;
        _logger = logger;
    }

    private bool HasRoleIn(HashSet<string> allowedRoles)
    {
        if (allowedRoles.Any(r => User.IsInRole(r)))
        {
            return true;
        }

        string? roleClaim = User.FindFirstValue(ClaimTypes.Role) ?? User.FindFirstValue("roleName") ?? User.FindFirstValue("role");
        return !string.IsNullOrWhiteSpace(roleClaim) && allowedRoles.Contains(roleClaim.Trim());
    }

    private (bool Valid, long? RestaurantId, long? BranchId, string? ErrorMessage) ReadExplicitWorkspaceSelectors(long? explicitBranchId = null)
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

        long? requestedBranchId = explicitBranchId;
        if (!string.IsNullOrWhiteSpace(rawBranch))
        {
            if (!long.TryParse(rawBranch.Trim(), out long parsedBranch) || parsedBranch <= 0)
            {
                return (false, null, null, "Invalid branchId selector.");
            }

            if (requestedBranchId.HasValue && requestedBranchId.Value != parsedBranch)
            {
                return (false, null, null, "Conflicting branchId selectors provided.");
            }

            requestedBranchId = parsedBranch;
        }

        if (requestedBranchId.HasValue && requestedBranchId.Value <= 0)
        {
            return (false, null, null, "Invalid branchId selector.");
        }

        return (true, requestedRestId, requestedBranchId, null);
    }

    private async Task<(IActionResult? ErrorResult, ResolvedWorkspaceScope? Scope)> ResolveAuthorizedWorkspaceAsync(long? explicitBranchId = null)
    {
        var selectors = ReadExplicitWorkspaceSelectors(explicitBranchId);
        if (!selectors.Valid)
        {
            return (BadRequest(new { success = false, message = selectors.ErrorMessage }), null);
        }

        var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(
            User,
            selectors.RestaurantId,
            selectors.BranchId);

        if (!resolution.Success || resolution.Scope == null)
        {
            return (StatusCode(resolution.StatusCode, new
            {
                success = false,
                message = resolution.ErrorMessage ?? "Unauthorized workspace access."
            }), null);
        }

        if (resolution.Scope.BranchId <= 0)
        {
            return (StatusCode(403, new
            {
                success = false,
                message = "A valid active branch workspace is required."
            }), null);
        }

        return (null, resolution.Scope);
    }

    // POST /api/v1/menu-items/upload-image or /api/v1/menu-items/upload or /api/Menu/upload-image or /api/Menu/upload
    [HttpPost("upload-image")]
    [Consumes("multipart/form-data")]
    public async Task<IActionResult> UploadImage([FromForm] ImageUploadDto dto)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to upload menu item images." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        _logger.LogInformation("Received authenticated request to upload menu item image for branch {BranchId}.", scope.BranchId);

        var file = dto?.File ?? dto?.Image ?? Request.Form.Files.FirstOrDefault();
        if (file == null || file.Length == 0)
        {
            _logger.LogWarning("Image upload rejected: No file provided.");
            return BadRequest(new { success = false, message = "Please select a valid image file (JPG, JPEG, PNG, or WebP)." });
        }

        try
        {
            var result = await _menuItemService.SaveUploadedImageAsync(file);

            var baseUrl = $"{Request.Scheme}://{Request.Host}{Request.PathBase}";
            var fullUrl = $"{baseUrl}{result.ImageUrl}";

            _logger.LogInformation("Image successfully uploaded for branch {BranchId}: {FileName}. Full URL: {Url}", scope.BranchId, result.FileName, fullUrl);

            return Ok(new
            {
                success = true,
                message = "Image uploaded successfully.",
                imageUrl = result.ImageUrl,
                url = fullUrl,
                fileName = result.FileName,
                fileSizeBytes = result.FileSizeBytes
            });
        }
        catch (ArgumentException ex)
        {
            _logger.LogWarning(ex, "Image upload validation failed: {Message}", ex.Message);
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Unexpected error occurred while uploading image.");
            return StatusCode(500, new { success = false, message = "An error occurred while uploading image. Please try again." });
        }
    }

    // GET /api/v1/menu-items or /api/Menu
    [HttpGet]
    public async Task<IActionResult> GetMenuItems(
        [FromQuery] string? search,
        [FromQuery] string? category,
        [FromQuery] string? dietaryType,
        [FromQuery] bool? isSpecial,
        [FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        try
        {
            var items = await _menuItemService.GetMenuItemsAsync(scope.BranchId, search, category, dietaryType, isSpecial);
            return Ok(new
            {
                success = true,
                message = "Menu items retrieved successfully.",
                count = items.Count,
                branchId = scope.BranchId,
                menuItems = items,
                data = items
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to retrieve menu items for branch {BranchId}.", scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to retrieve menu items.", error = ex.Message });
        }
    }

    // GET /api/v1/menu-items/specials or /api/menu-items/specials or /api/Menu/specials
    [HttpGet("specials")]
    public async Task<IActionResult> GetSpecialMenuItems([FromQuery] string? category, [FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        _logger.LogInformation("Retrieving special menu items. Category: {Category}, BranchId: {BranchId}", category, scope.BranchId);
        try
        {
            var specials = await _menuItemService.GetSpecialMenuItemsAsync(scope.BranchId, category);
            return Ok(new
            {
                success = true,
                message = "Special menu items retrieved successfully.",
                count = specials.Count,
                branchId = scope.BranchId,
                menuItems = specials,
                data = specials
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to retrieve special menu items for branch {BranchId}.", scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to retrieve special menu items.", error = ex.Message });
        }
    }

    // GET /api/v1/menu-items/categories or /api/Menu/categories
    [HttpGet("categories")]
    public async Task<IActionResult> GetCategories([FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        try
        {
            var categories = await _menuItemService.GetCategoriesAsync(scope.BranchId);
            return Ok(new
            {
                success = true,
                branchId = scope.BranchId,
                data = categories
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to retrieve menu categories for branch {BranchId}.", scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to retrieve categories.", error = ex.Message });
        }
    }

    // POST /api/v1/menu-items/categories or /api/Menu/categories
    [HttpPost("categories")]
    public async Task<IActionResult> CreateCategory([FromBody] CreateCategoryRequest request)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to create menu categories." });
        }

        if (!ModelState.IsValid)
        {
            return BadRequest(new { success = false, message = "Invalid category data.", errors = ModelState });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        try
        {
            var created = await _menuItemService.CreateCategoryAsync(request, scope.BranchId);

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "category:created",
                Module = "Menu",
                Action = "created",
                BranchId = scope.BranchId,
                RecordId = request.Name,
                Data = created
            });

            return Ok(new
            {
                success = true,
                message = "Category created successfully.",
                data = created
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to create category: {CategoryName} in branch {BranchId}", request.Name, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to create category.", error = ex.Message });
        }
    }

    // GET /api/v1/menu-items/{id}
    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetMenuItemById(long id, [FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        try
        {
            var item = await _menuItemService.GetMenuItemByIdAsync(id, scope.BranchId);
            if (item == null)
            {
                return NotFound(new { success = false, message = $"Menu item with ID {id} not found." });
            }
            return Ok(new { success = true, data = item });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to retrieve menu item by ID: {Id} in branch {BranchId}", id, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to retrieve menu item.", error = ex.Message });
        }
    }

    // POST /api/v1/menu-items or /api/Menu/items
    [HttpPost]
    public async Task<IActionResult> CreateMenuItem([FromBody] CreateMenuItemDto dto)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to create menu items." });
        }

        if (!ModelState.IsValid)
        {
            _logger.LogWarning("Invalid model state on CreateMenuItem: {Errors}", ModelState);
            return BadRequest(new { success = false, message = "Invalid menu item data.", errors = ModelState });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        try
        {
            var created = await _menuItemService.CreateMenuItemAsync(dto, scope.BranchId);

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "menu:created",
                Module = "Menu",
                Action = "created",
                BranchId = scope.BranchId,
                RecordId = created.MenuItemId.ToString(),
                Data = created
            });

            return CreatedAtAction(nameof(GetMenuItemById), new { id = created.MenuItemId }, new
            {
                success = true,
                message = "Menu item created successfully.",
                data = created
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error creating menu item: {DishName} in branch {BranchId}", dto.DishName, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to create menu item.", error = ex.Message });
        }
    }

    // PUT /api/v1/menu-items/{id} or /api/Menu/items/{id}
    [HttpPut("{id:long}")]
    public async Task<IActionResult> UpdateMenuItem(long id, [FromBody] UpdateMenuItemDto dto)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to update menu items." });
        }

        if (!ModelState.IsValid)
        {
            _logger.LogWarning("Invalid model state on UpdateMenuItem for ID {Id}: {Errors}", id, ModelState);
            return BadRequest(new { success = false, message = "Invalid menu item data.", errors = ModelState });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        try
        {
            var updated = await _menuItemService.UpdateMenuItemAsync(id, dto, scope.BranchId);
            if (updated == null)
            {
                return NotFound(new { success = false, message = $"Menu item with ID {id} not found." });
            }

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "menu:updated",
                Module = "Menu",
                Action = "updated",
                BranchId = scope.BranchId,
                RecordId = id.ToString(),
                Data = updated
            });

            return Ok(new
            {
                success = true,
                message = "Menu item updated successfully.",
                data = updated
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error updating menu item ID {Id} in branch {BranchId}: {DishName}", id, scope.BranchId, dto.DishName);
            return StatusCode(500, new { success = false, message = "Failed to update menu item.", error = ex.Message });
        }
    }

    // PATCH /api/v1/menu-items/{id}/availability or /api/Menu/items/{id}/availability
    [HttpPatch("{id}/availability")]
    public async Task<IActionResult> ToggleAvailability(string id, [FromBody] ToggleAvailabilityRequest request)
    {
        if (!HasRoleIn(OperationalRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to update menu item availability." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        try
        {
            var updated = await _menuItemService.ToggleAvailabilityAnyAsync(id ?? string.Empty, request.IsAvailable, scope.BranchId);
            if (updated == null)
            {
                return NotFound(new { success = false, message = $"Menu item '{id}' not found in the active branch." });
            }

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "menu:availabilityChanged",
                Module = "Menu",
                Action = "availabilityChanged",
                BranchId = scope.BranchId,
                RecordId = updated.MenuItemId.ToString(),
                Data = updated
            });

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "menu:updated",
                Module = "Menu",
                Action = "updated",
                BranchId = scope.BranchId,
                RecordId = updated.MenuItemId.ToString(),
                Data = updated
            });

            return Ok(new
            {
                success = true,
                message = $"Availability for menu item {id} updated to {request.IsAvailable}.",
                data = updated
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error toggling availability for menu item ID {Id} in branch {BranchId}", id, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to update availability.", error = ex.Message });
        }
    }

    // PATCH /api/v1/menu-items/{id}/special-status or /api/menu-items/{id}/special-status or /api/Menu/items/{id}/special-status
    [HttpPatch("{id}/special-status")]
    public async Task<IActionResult> ToggleSpecialStatus(string id, [FromBody] ToggleSpecialStatusRequest request)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to update menu item special status." });
        }

        if (request == null)
        {
            return BadRequest(new { success = false, message = "Request body is required." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        var targetStatus = request.GetFinalStatus();
        _logger.LogInformation("Request to toggle special status for menu item ID {Id} in branch {BranchId} to {Status}", id, scope.BranchId, targetStatus);

        try
        {
            var updated = await _menuItemService.ToggleSpecialStatusAnyAsync(id ?? string.Empty, targetStatus, scope.BranchId);
            if (updated == null)
            {
                return NotFound(new { success = false, message = $"Menu item '{id}' not found in the active branch." });
            }

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "menu:updated",
                Module = "Menu",
                Action = "specialStatusChanged",
                BranchId = scope.BranchId,
                RecordId = updated.MenuItemId.ToString(),
                Data = updated
            });

            return Ok(new
            {
                success = true,
                message = $"Special status for menu item {id} updated to {targetStatus}.",
                data = updated
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error toggling special status for menu item ID {Id} in branch {BranchId}", id, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to update special status.", error = ex.Message });
        }
    }

    // DELETE /api/v1/menu-items/{id} or /api/Menu/items/{id}
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteMenuItem(string id)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to delete menu items." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        long numericId = 0;
        if (!string.IsNullOrEmpty(id))
        {
            var cleanId = System.Text.RegularExpressions.Regex.Replace(id, @"^[^\d]+", "");
            long.TryParse(cleanId, out numericId);
        }

        if (numericId <= 0)
        {
            return BadRequest(new { success = false, message = "Invalid menu item ID." });
        }

        try
        {
            var success = await _menuItemService.DeleteMenuItemAsync(numericId, scope.BranchId);
            if (!success)
            {
                return NotFound(new { success = false, message = $"Menu item with ID {numericId} not found in the active branch." });
            }

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "menu:deleted",
                Module = "Menu",
                Action = "deleted",
                BranchId = scope.BranchId,
                RecordId = numericId.ToString(),
                Data = new { menuItemId = numericId }
            });

            return Ok(new { success = true, message = "Menu item deleted successfully." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error deleting menu item ID {Id} in branch {BranchId}", id, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to delete menu item.", error = ex.Message });
        }
    }

    // DELETE /api/v1/menu-items/categories/{name} or /api/Menu/categories/{name}
    [HttpDelete("categories/{name}")]
    public async Task<IActionResult> DeleteCategory(string name)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to delete menu categories." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        try
        {
            await _menuItemService.DeleteCategoryAsync(name, scope.BranchId);

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "category:deleted",
                Module = "Menu",
                Action = "deleted",
                BranchId = scope.BranchId,
                RecordId = name,
                Data = new { categoryName = name }
            });

            return Ok(new { success = true, message = $"Category '{name}' deleted successfully." });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error deleting category {CategoryName} in branch {BranchId}", name, scope.BranchId);
            return StatusCode(500, new { success = false, message = "Failed to delete category.", error = ex.Message });
        }
    }
}
