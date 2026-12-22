using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1")]
[Route("api")]
public class StateController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly SpService _spService;
    private readonly TableService _tableService;
    private readonly MenuItemService _menuItemService;
    private readonly StaffService _staffService;
    private readonly RestaurantSettingsService _settingsService;
    private readonly InventoryService _inventoryService;
    private readonly ITableLockService _tableLockService;
    private readonly ISseBroadcaster _sseBroadcaster;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly WorkspaceContextService? _workspaceContext;
    private readonly ILogger<StateController> _logger;

    public StateController(
        AppDbContext context,
        SpService spService,
        TableService tableService,
        MenuItemService menuItemService,
        StaffService staffService,
        RestaurantSettingsService settingsService,
        InventoryService inventoryService,
        ITableLockService tableLockService,
        ISseBroadcaster sseBroadcaster,
        IRealtimeSyncService realtimeSync,
        ILogger<StateController> logger,
        WorkspaceContextService? workspaceContext = null)
    {
        _context = context;
        _spService = spService;
        _tableService = tableService;
        _menuItemService = menuItemService;
        _staffService = staffService;
        _settingsService = settingsService;
        _inventoryService = inventoryService;
        _tableLockService = tableLockService;
        _sseBroadcaster = sseBroadcaster;
        _realtimeSync = realtimeSync;
        _logger = logger;
        _workspaceContext = workspaceContext;
    }

    /// <summary>
    /// Retrieves full POS runtime state (tables, active orders, past orders, categories, menu items, staff, table locks).
    /// </summary>
    [AllowAnonymous]
    [HttpGet("state")]
    public async Task<IActionResult> GetState()
    {
        try
        {
            _logger.LogInformation("Fetching complete POS state via SPs.");

            ResolvedWorkspaceScope? activeScope = null;
            if (User?.Identity?.IsAuthenticated == true && _workspaceContext != null)
            {
                var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(User);
                if (resolution.Success && resolution.Scope != null && resolution.Scope.BranchId > 0)
                {
                    activeScope = resolution.Scope;
                }
            }

            var rawTables = activeScope != null
                ? await _tableService.GetTablesAsync(activeScope.BranchId)
                : new List<TableResponseDto>();
            var tables = rawTables.ConvertAll(t => new
            {
                id = t.TableId,
                tableId = t.TableId,
                name = !string.IsNullOrWhiteSpace(t.TableNumber) ? t.TableNumber : (!string.IsNullOrWhiteSpace(t.TableName) ? t.TableName : $"Table-{t.TableId}"),
                tableName = !string.IsNullOrWhiteSpace(t.TableName) ? t.TableName : t.TableNumber,
                tableNumber = !string.IsNullOrWhiteSpace(t.TableNumber) ? t.TableNumber : t.TableName,
                branchId = t.BranchId,
                section = !string.IsNullOrWhiteSpace(t.SectionArea) ? t.SectionArea : t.Location,
                location = !string.IsNullOrWhiteSpace(t.Location) ? t.Location : t.SectionArea,
                capacity = t.CapacityChairs > 0 ? t.CapacityChairs : t.Capacity,
                status = t.Status,
                server = t.AssignedServerName ?? "Staff",
                assignedServerId = t.AssignedServerId,
                assignedServerName = t.AssignedServerName,
                assignedServerRole = t.AssignedServerRole
            });

            var categoriesList = activeScope != null
                ? await _menuItemService.GetCategoriesAsync(activeScope.BranchId)
                : new List<string>();
            var categories = categoriesList.ConvertAll(c => new { id = Guid.NewGuid().ToString(), name = c, displayOrder = 0 });

            var rawMenuItems = activeScope != null
                ? await _menuItemService.GetMenuItemsAsync(activeScope.BranchId)
                : new List<MenuItemResponseDto>();
            var menuItems = rawMenuItems.ConvertAll(m => new
            {
                id = m.MenuItemId.ToString(),
                name = m.DishName,
                category = m.Category,
                price = m.Price,
                isVeg = m.DietaryType.ToLower() == "veg",
                spiceLevel = m.SpiceLevel == 0 ? "Mild" : (m.SpiceLevel == 1 ? "Medium" : "Spicy"),
                description = m.ShortDescription,
                prepTimeMinutes = m.PrepTimeMinutes ?? 15,
                isAvailable = m.IsAvailable,
                imageUrl = m.ImageUrl
            });

            var rawStaff = await _staffService.GetStaffListAsync();
            var staff = rawStaff.ConvertAll(s => new
            {
                id = s.StaffId,
                name = s.FullName,
                role = s.RoleTitle,
                phone = s.Phone,
                shift = s.Shift,
                status = s.IsActive ? "active" : "inactive"
            });

            var rawIngredients = await _spService.ExecuteQueryAsync("sp_GetIngredients", InventoryController.MapIngredientFromReader);
            var ingredients = rawIngredients.ConvertAll(i => new
            {
                id = i.IngredientId.ToString(),
                ingredientId = i.IngredientId,
                name = i.Name,
                unit = i.Unit,
                stock = i.CurrentStock,
                currentStock = i.CurrentStock,
                minThreshold = i.MinimumThreshold,
                minimumThreshold = i.MinimumThreshold,
                mrp = i.UnitCost,
                unitCost = i.UnitCost,
                category = i.Category,
                subCategory = i.Subcategory,
                supplier = i.Supplier
            });

            // Fetch actual active and billed dining & takeaway orders from the database
            var activeOrderEntities = await _context.Orders
                .Include(o => o.Items)
                .Where(o => o.IsActive && !o.IsDeleted &&
                    (o.Status == "Active" || o.Status == "active" || o.Status == "Billed" || o.Status == "billed"))
                .OrderByDescending(o => o.CreatedAt)
                .ToListAsync();

            var activeOrders = activeOrderEntities.ConvertAll(o => (object)new
            {
                id = o.Id,
                orderId = o.Id,
                orderNumber = o.OrderNumber,
                tableId = o.TableId,
                orderType = o.OrderType,
                status = o.Status,
                guests = o.Guests,
                subtotal = o.Subtotal,
                discountPercent = o.DiscountPercent,
                discountAmount = o.DiscountAmount,
                taxAmount = o.TaxAmount,
                serviceChargeAmount = o.ServiceChargeAmount,
                grandTotal = o.GrandTotal,
                createdAt = o.CreatedAt,
                items = o.Items.Where(i => i.IsActive && !i.IsDeleted).Select(i => new
                {
                    id = i.Id,
                    orderItemId = i.Id,
                    menuItemId = i.MenuItemId,
                    name = i.Name,
                    price = i.Price,
                    quantity = i.Quantity,
                    notes = i.Notes,
                    kotStatus = i.KotStatus,
                    kotBatch = i.KotBatch,
                    kotId = i.KotId
                }).ToList()
            });

            var pastOrders = new List<object>();
            RestaurantSettingsDto? restaurantSettings = null;
            if (User?.Identity?.IsAuthenticated == true && _workspaceContext != null)
            {
                var resolution = await _workspaceContext.ResolveActiveWorkspaceAsync(User);
                if (resolution.Success && resolution.Scope != null)
                {
                    restaurantSettings = await _settingsService.GetSettingsAsync(
                        resolution.Scope.RestaurantKey,
                        resolution.Scope.BranchId,
                        resolution.Scope);
                }
            }
            var activeTableLocks = _tableLockService.GetAllActiveLocks();

            var stateData = new
            {
                tables,
                activeOrders,
                categories,
                menuItems,
                staff,
                pastOrders,
                ingredients,
                gourmet_pos_inventory_v2 = ingredients,
                gourmet_pos_inventory_v1 = ingredients,
                restaurantSettings,
                gourmet_pos_settings_v1 = restaurantSettings,
                tableLocks = activeTableLocks,
                avsr_table_locks_v1 = activeTableLocks
            };

            return Ok(new PosStateResponseDto
            {
                Success = true,
                Message = "POS state loaded successfully.",
                Tables = tables,
                ActiveOrders = activeOrders,
                Categories = categories,
                MenuItems = menuItems,
                Staff = staff,
                PastOrders = pastOrders,
                Ingredients = ingredients,
                GourmetPosInventoryV2 = ingredients,
                RestaurantSettings = restaurantSettings,
                GourmetPosSettingsV1 = restaurantSettings,
                Data = stateData
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error fetching POS state.");
            return StatusCode(500, new { success = false, message = "An error occurred while retrieving POS state." });
        }
    }

    /// <summary>
    /// Synchronizes POS client changes to the database and broadcasts to scoped branch clients.
    /// </summary>
    [Authorize]
    [HttpPost("sync")]
    public async Task<IActionResult> SyncState([FromBody] JsonElement syncPayload)
    {
        try
        {
            _logger.LogInformation("Processing POS sync payload.");

            if (_workspaceContext == null)
            {
                return StatusCode(500, new { success = false, message = "Workspace context service is unavailable." });
            }

            var workspaceResolution = await _workspaceContext.ResolveActiveWorkspaceAsync(User);
            if (!workspaceResolution.Success || workspaceResolution.Scope == null)
            {
                return StatusCode(workspaceResolution.StatusCode, new
                {
                    success = false,
                    message = workspaceResolution.ErrorMessage ?? "Unauthorized workspace access."
                });
            }

            var activeScope = workspaceResolution.Scope;

            bool hasSettings = false;
            bool hasInv = false;
            bool hasLocks = false;

            if (syncPayload.ValueKind == JsonValueKind.Object)
            {
                // 1. Restaurant Settings
                JsonElement settingsElement = default;
                hasSettings = syncPayload.TryGetProperty("gourmet_pos_settings_v1", out settingsElement) ||
                              syncPayload.TryGetProperty("restaurantSettings", out settingsElement) ||
                              syncPayload.TryGetProperty("restaurant_settings", out settingsElement);

                if (hasSettings && settingsElement.ValueKind == JsonValueKind.Object)
                {
                    var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                    var settingsDto = JsonSerializer.Deserialize<RestaurantSettingsDto>(settingsElement.GetRawText(), options);
                    if (settingsDto != null && !string.IsNullOrWhiteSpace(settingsDto.RestaurantName))
                    {
                        if (!string.IsNullOrWhiteSpace(settingsDto.RestaurantId) &&
                            (!WorkspaceContextService.TryParseRestaurantId(settingsDto.RestaurantId, out long? bodyRestId) ||
                             !bodyRestId.HasValue ||
                             bodyRestId.Value != activeScope.RestaurantId))
                        {
                            return StatusCode(403, new
                            {
                                success = false,
                                message = "You are not authorized to sync settings for the specified restaurantId."
                            });
                        }

                        _logger.LogInformation("Syncing restaurant settings via /api/sync for {RestaurantKey}.", activeScope.RestaurantKey);
                        var savedSettings = await _settingsService.SaveSettingsAsync(
                            settingsDto,
                            activeScope.RestaurantKey,
                            activeScope.BranchId,
                            activeScope.OrganizationId,
                            User.FindFirstValue(ClaimTypes.Name) ?? activeScope.UserId.ToString());

                        if (activeScope.BranchId > 0)
                        {
                            await _realtimeSync.PublishAsync(new RealtimeEvent
                            {
                                EventType = "restaurantSetting:updated",
                                Module = "Settings",
                                Action = "updated",
                                BranchId = activeScope.BranchId,
                                RecordId = activeScope.RestaurantKey,
                                Data = savedSettings
                            });
                            await _sseBroadcaster.BroadcastAsync("restaurantSetting:updated", savedSettings, activeScope.BranchId);
                        }
                    }
                }

                // 2. Inventory Items
                JsonElement invElement = default;
                hasInv = syncPayload.TryGetProperty("gourmet_pos_inventory_v2", out invElement) ||
                         syncPayload.TryGetProperty("gourmet_pos_inventory_v1", out invElement) ||
                         syncPayload.TryGetProperty("inventory", out invElement) ||
                         syncPayload.TryGetProperty("ingredients", out invElement);

                if (hasInv)
                {
                    var items = _inventoryService.ParseJsonPayload(invElement);
                    if (items.Count > 0)
                    {
                        _logger.LogInformation("Syncing {Count} inventory items via /api/sync through InventoryService.", items.Count);
                        await _inventoryService.ProcessInventorySubmissionAsync(items, atomic: false);
                    }
                }

                // 3. Table Concurrency Locks
                JsonElement locksElement = default;
                hasLocks = syncPayload.TryGetProperty("avsr_table_locks_v1", out locksElement) ||
                           syncPayload.TryGetProperty("tableLocks", out locksElement) ||
                           syncPayload.TryGetProperty("SYNC_TABLE_LOCKS", out locksElement);

                if (hasLocks && locksElement.ValueKind == JsonValueKind.Object)
                {
                    var options = new JsonSerializerOptions { PropertyNameCaseInsensitive = true };
                    var incomingLocks = JsonSerializer.Deserialize<Dictionary<string, TableLockDto>>(locksElement.GetRawText(), options);
                    if (incomingLocks != null)
                    {
                        _tableLockService.SyncLocks(incomingLocks);
                    }
                }
            }

            // Only broadcast meaningful synchronized changes (settings, locks, inventory) to the caller's branch
            if ((hasSettings || hasInv || hasLocks) && activeScope.BranchId > 0)
            {
                await _sseBroadcaster.BroadcastAsync("SYNC", syncPayload, activeScope.BranchId);
                await _realtimeSync.PublishAsync(new RealtimeEvent
                {
                    EventType = "state:synced",
                    Module = "State",
                    Action = "synced",
                    BranchId = activeScope.BranchId,
                    Data = syncPayload
                });
            }

            return Ok(new
            {
                success = true,
                message = "POS state synchronized successfully.",
                timestamp = DateTime.UtcNow
            });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error processing POS sync.");
            return StatusCode(500, new { success = false, message = "An error occurred while synchronizing POS state." });
        }
    }

    /// <summary>
    /// Server-Sent Events (SSE) stream endpoint for live real-time POS & Kitchen updates.
    /// Requires authentication and filters events strictly by the client's authorized branch.
    /// </summary>
    [HttpGet("events")]
    public async Task GetEvents(CancellationToken cancellationToken)
    {
        if (User.Identity?.IsAuthenticated != true)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            Response.ContentType = "application/json";
            await Response.WriteAsync(JsonSerializer.Serialize(new
            {
                success = false,
                message = "Authentication is required to subscribe to real-time events."
            }), cancellationToken);
            return;
        }

        // 1. Resolve user ID from JWT claims
        var rawUserId = User.FindFirstValue(ClaimTypes.NameIdentifier) ?? User.FindFirstValue("userId");
        if (!long.TryParse(rawUserId, out var userId) || userId <= 0)
        {
            Response.StatusCode = StatusCodes.Status401Unauthorized;
            Response.ContentType = "application/json";
            await Response.WriteAsync(JsonSerializer.Serialize(new
            {
                success = false,
                message = "Invalid user identity in token."
            }), cancellationToken);
            return;
        }

        // 2. Load user from database (trusted server-side record)
        var dbUser = await _context.Users.AsNoTracking()
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserId == userId, cancellationToken);

        if (dbUser == null || !dbUser.IsActive)
        {
            Response.StatusCode = StatusCodes.Status403Forbidden;
            Response.ContentType = "application/json";
            await Response.WriteAsync(JsonSerializer.Serialize(new
            {
                success = false,
                message = "Unauthorized. User account not found or deactivated."
            }), cancellationToken);
            return;
        }

        // 3. Determine role and global admin status
        var roleName = dbUser.Role?.RoleName ?? User.FindFirstValue("roleName") ?? User.FindFirstValue(ClaimTypes.Role) ?? "User";
        var normalizedRole = roleName.Trim().ToLowerInvariant();
        bool isGlobalAdmin = (normalizedRole == "admin" || normalizedRole == "superadmin" || normalizedRole == "super admin") &&
                             (!dbUser.BranchId.HasValue || dbUser.BranchId.Value <= 0);

        // 4. Parse client-requested branch from query
        long requestedBranchId = 0;
        string? queryBranch = Request.Query["branchId"].ToString();
        if (string.IsNullOrWhiteSpace(queryBranch))
        {
            queryBranch = Request.Query["restaurantId"].ToString();
        }
        if (!string.IsNullOrWhiteSpace(queryBranch))
        {
            var sanitized = queryBranch.Replace("restaurant_", "", StringComparison.OrdinalIgnoreCase).Trim();
            long.TryParse(sanitized, out requestedBranchId);
        }

        long authorizedBranchId = 0;

        if (!isGlobalAdmin)
        {
            // Non-global staff MUST have an assigned branch in the database
            if (!dbUser.BranchId.HasValue || dbUser.BranchId.Value <= 0)
            {
                Response.StatusCode = StatusCodes.Status403Forbidden;
                Response.ContentType = "application/json";
                await Response.WriteAsync(JsonSerializer.Serialize(new
                {
                    success = false,
                    message = "User is not associated with any restaurant branch. Access denied."
                }), cancellationToken);
                return;
            }

            // Cross-branch rejection: non-global staff requesting a different branch is rejected
            if (requestedBranchId > 0 && requestedBranchId != dbUser.BranchId.Value)
            {
                Response.StatusCode = StatusCodes.Status403Forbidden;
                Response.ContentType = "application/json";
                await Response.WriteAsync(JsonSerializer.Serialize(new
                {
                    success = false,
                    message = "Cross-branch access forbidden. You are not assigned to the requested branch."
                }), cancellationToken);
                return;
            }

            authorizedBranchId = dbUser.BranchId.Value;
        }
        else
        {
            // Global Admin must explicitly select a branch; NEVER silently default
            if (requestedBranchId > 0)
            {
                authorizedBranchId = requestedBranchId;
            }
            else
            {
                Response.StatusCode = StatusCodes.Status400BadRequest;
                Response.ContentType = "application/json";
                await Response.WriteAsync(JsonSerializer.Serialize(new
                {
                    success = false,
                    message = "Branch context could not be identified or is missing. Please specify a valid branch ID."
                }), cancellationToken);
                return;
            }
        }

        // 5. Verify the target branch exists and is active in the database
        var branch = await _context.Branches.AsNoTracking()
            .FirstOrDefaultAsync(b => b.BranchId == authorizedBranchId, cancellationToken);

        if (branch == null || !branch.IsActive || branch.DeletedAt != null)
        {
            Response.StatusCode = StatusCodes.Status400BadRequest;
            Response.ContentType = "application/json";
            await Response.WriteAsync(JsonSerializer.Serialize(new
            {
                success = false,
                message = $"Branch {authorizedBranchId} does not exist, is inactive, or has been deleted."
            }), cancellationToken);
            return;
        }

        Response.ContentType = "text/event-stream";
        Response.Headers.Append("Cache-Control", "no-cache");
        Response.Headers.Append("Connection", "keep-alive");

        _logger.LogInformation("Client {UserId} ({Role}) connected to SSE event stream for Branch {BranchId}.", userId, roleName, authorizedBranchId);

        try
        {
            using var linkedCts = CancellationTokenSource.CreateLinkedTokenSource(cancellationToken);

            // Periodically emit a lightweight heartbeat in the background
            _ = Task.Run(async () =>
            {
                while (!linkedCts.Token.IsCancellationRequested)
                {
                    try
                    {
                        await Task.Delay(15000, linkedCts.Token);
                        var heartbeat = JsonSerializer.Serialize(new { eventType = "heartbeat", timestamp = DateTime.UtcNow });
                        await Response.WriteAsync($"data: {heartbeat}\n\n", linkedCts.Token);
                        await Response.Body.FlushAsync(linkedCts.Token);
                    }
                    catch { break; }
                }
            }, linkedCts.Token);

            await foreach (var sseFrame in _sseBroadcaster.SubscribeAsync(cancellationToken, authorizedBranchId))
            {
                await Response.WriteAsync(sseFrame, cancellationToken);
                await Response.Body.FlushAsync(cancellationToken);
            }
        }
        catch (TaskCanceledException)
        {
            _logger.LogInformation("SSE client {UserId} disconnected from event stream.", userId);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Error in SSE event stream for client {UserId}.", userId);
        }
    }
}
