namespace HMS.Controllers;

using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using HMS.Data;
using HMS.DTOs;
using HMS.Hubs;
using HMS.Models;
using HMS.Services;

[ApiController]
[Route("api/v1/kitchen")]
public class KitchenController : ControllerBase
{
    private readonly AppDbContext _context;
    private readonly IHubContext<PosHub> _hubContext;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly ISelfServiceNotificationService? _selfServiceNotificationService;

    public KitchenController(
        AppDbContext context,
        IHubContext<PosHub> hubContext,
        IRealtimeSyncService realtimeSync,
        ISelfServiceNotificationService? selfServiceNotificationService = null)
    {
        _context = context;
        _hubContext = hubContext;
        _realtimeSync = realtimeSync;
        _selfServiceNotificationService = selfServiceNotificationService;
    }

    [HttpGet("active-tickets")]
    public async Task<IActionResult> GetActiveTickets()
    {
        var orders = await _context.Orders
            .Include(o => o.Items)
            .Where(o =>
                o.IsActive &&
                !o.IsDeleted &&
                o.Status != "Cancelled" && o.Status != "cancelled" &&
                (o.FulfillmentStatus == null || (o.FulfillmentStatus != "Cancelled" && o.FulfillmentStatus != "cancelled")) &&
                (o.Status == "Active" ||
                 o.Status == "active" ||
                 o.Status == "Billed" ||
                 o.Status == "billed" ||
                 ((o.OrderType == "Takeaway" || o.OrderType == "SelfService") && o.Status == "Settled" &&
                  o.Items.Any(i => i.IsActive && !i.IsDeleted && i.KotId.HasValue && i.KotId.Value > 0 &&
                                   (i.KotStatus == "Queued" || i.KotStatus == "queued" ||
                                   i.KotStatus == "Cooking" || i.KotStatus == "cooking" ||
                                   i.KotStatus == "Ready" || i.KotStatus == "ready")))) &&
                o.Items.Any(i =>
                    i.IsActive &&
                    !i.IsDeleted &&
                    i.KotId.HasValue &&
                    i.KotId.Value > 0 &&
                    (i.KotStatus == "Queued" ||
                     i.KotStatus == "queued" ||
                     i.KotStatus == "Cooking" ||
                     i.KotStatus == "cooking" ||
                     i.KotStatus == "Ready" ||
                     i.KotStatus == "ready")))
            .ToListAsync();

        var barMenuItemIds = await OrderItemRouting.GetBarMenuItemIdsAsync(
            _context,
            orders.SelectMany(order => order.Items).Select(item => item.MenuItemId));
        var kotIds = orders
            .SelectMany(order => order.Items)
            .Where(item => item.KotId.HasValue && item.KotId.Value > 0)
            .Select(item => item.KotId!.Value)
            .Distinct()
            .ToList();
        var kotTimes = await _context.KitchenOrderTickets
            .AsNoTracking()
            .Where(ticket => kotIds.Contains(ticket.Id) && ticket.IsActive && !ticket.IsDeleted)
            .ToDictionaryAsync(ticket => ticket.Id, ticket => new
            {
                ticket.CookingStartedAt,
                ticket.CompletedAt
            });
        var deletedTableIds = await _context.DiningTables.AsNoTracking()
            .Where(d => d.IsDeleted || !d.IsActive)
            .Select(d => d.Id)
            .ToListAsync();

        orders = orders
            .Where(o =>
                string.Equals(o.OrderType, "Takeaway", StringComparison.OrdinalIgnoreCase) ||
                string.Equals(o.OrderType, "SelfService", StringComparison.OrdinalIgnoreCase) ||
                !o.TableId.HasValue ||
                !deletedTableIds.Contains(o.TableId.Value))
            .ToList();

        var tickets = new List<KotTicketDto>();

        foreach (var order in orders)
        {
            await PopulateTableDetailsAsync(order);
            bool isSelfService = string.Equals(order.OrderType, "SelfService", StringComparison.OrdinalIgnoreCase);
            var (kitchenItems, _) = await OrderItemRouting.ClassifyOrderItemsAsync(_context, order.Items);
            var candidateItems = isSelfService
                ? order.Items.Where(i => i.IsActive && !i.IsDeleted && i.KotId.HasValue && i.KotId.Value > 0).ToList()
                : kitchenItems;

            var batches = candidateItems
                .Where(i =>
                    i.IsActive && !i.IsDeleted &&
                    !string.Equals(i.KotStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) &&
                    (isSelfService || (!barMenuItemIds.Contains(i.MenuItemId) && !OrderItemRouting.IsBarItem(i.Name))) &&
                    (i.BotId == null || i.BotId == 0) &&
                    (i.KotStatus == "Queued" ||
                     i.KotStatus == "queued" ||
                     i.KotStatus == "Cooking" ||
                     i.KotStatus == "cooking" ||
                     i.KotStatus == "Ready" ||
                     i.KotStatus == "ready"))
                .GroupBy(i => i.KotBatch);

            foreach (var batch in batches)
            {
                var batchItems = batch.ToList();
                var batchKotId = batchItems.First().KotId;
                kotTimes.TryGetValue(batchKotId.GetValueOrDefault(), out var kotTime);

                string overallStatus = "ready";

                if (batchItems.Any(i =>
                    i.KotStatus == "Queued" ||
                    i.KotStatus == "queued"))
                {
                    overallStatus = "queued";
                }
                else if (batchItems.Any(i =>
                    i.KotStatus == "Cooking" ||
                    i.KotStatus == "cooking"))
                {
                    overallStatus = "cooking";
                }

                tickets.Add(new KotTicketDto
                {
                    TicketId = order.Id,

                    OrderId = order.Id,

                    OrderNumber = order.OrderNumber,

                    DailyOrderNumber = order.DailyOrderNumber,

                    OrderType = order.OrderType,

                    TableId = order.TableId ?? 0,

                    TableName = order.OrderType == "Takeaway"
                        ? "Takeaway"
                        : (isSelfService ? "Self Service" : order.TableName),

                    Section = order.OrderType == "Takeaway"
                        ? "Takeaway"
                        : (isSelfService ? "Self Service" : order.Section),

                    ServerName = order.ServerName,

                    Guests = order.Guests,

                    CustomerName = order.CustomerName,

                    CustomerPhone = order.CustomerPhone,

                    PaymentStatus = order.PaymentStatus,

                    KotBatch = batch.Key,

                    OrderTime = DateTime.SpecifyKind(order.CreatedAt, DateTimeKind.Utc),

                    CookingStartedAt = kotTime?.CookingStartedAt.HasValue == true
                        ? DateTime.SpecifyKind(kotTime.CookingStartedAt.Value, DateTimeKind.Utc)
                        : null,

                    CompletedAt = kotTime?.CompletedAt.HasValue == true
                        ? DateTime.SpecifyKind(kotTime.CompletedAt.Value, DateTimeKind.Utc)
                        : null,

                    TicketStatus = overallStatus,

                    Items = batchItems
                        .GroupBy(i => new { i.MenuItemId, Name = (i.Name ?? "").Trim().ToLowerInvariant(), Status = (i.KotStatus ?? "").ToLowerInvariant(), i.KotBatch })
                        .Select(g =>
                        {
                            var first = g.First();
                            return new OrderItemDto
                            {
                                Id = first.Id,
                                OrderId = first.OrderId,
                                KotId = first.KotId,
                                BotId = first.BotId,
                                IsBarItem = false,
                                MenuItemId = first.MenuItemId,
                                Name = first.Name,
                                Price = first.Price,
                                Quantity = g.Sum(x => x.Quantity),
                                Notes = string.Join(", ", g.Select(x => x.Notes).Where(n => !string.IsNullOrWhiteSpace(n)).Distinct()),
                                KotStatus = first.KotStatus,
                                KotBatch = first.KotBatch
                            };
                        })
                        .ToList()
                });
            }
        }

        return Ok(
            tickets.OrderBy(t => t.OrderTime));
    }


    [HttpPatch("items/{itemId}/status")]
    public async Task<IActionResult> UpdateItemStatus(
        long itemId,
        [FromBody] UpdateItemStatusRequest request)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.Status))
        {
            return BadRequest(new { success = false, message = "Status string is required." });
        }

        var rawStatus = request.Status.Trim();
        string cleanStatus;
        if (rawStatus.Equals("PREPARATION COMPLETED", StringComparison.OrdinalIgnoreCase) || rawStatus.Equals("READY", StringComparison.OrdinalIgnoreCase))
        {
            cleanStatus = "ready";
        }
        else if (rawStatus.Equals("COOKING", StringComparison.OrdinalIgnoreCase) || rawStatus.Equals("IN PREPARATION", StringComparison.OrdinalIgnoreCase) || rawStatus.Equals("IN PREP", StringComparison.OrdinalIgnoreCase))
        {
            cleanStatus = "cooking";
        }
        else
        {
            cleanStatus = rawStatus.ToLowerInvariant();
        }

        if (cleanStatus is not ("queued" or "cooking" or "ready"))
        {
            return BadRequest(new { success = false, message = "Status must be queued, cooking, or ready." });
        }

        try
        {
            var item = await _context.OrderItems
                .Include(i => i.Order)
                .FirstOrDefaultAsync(i =>
                    i.Id == itemId &&
                    i.IsActive &&
                    !i.IsDeleted &&
                    i.KotId.HasValue &&
                    i.KotId.Value > 0 &&
                    (i.BotId == null || i.BotId == 0));

            if (item == null)
            {
                return NotFound(new { success = false, message = "Order item not found." });
            }

            if (item.IsDeleted || !item.IsActive ||
                string.Equals(item.KotStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
                (item.Order != null && (item.Order.IsDeleted || !item.Order.IsActive ||
                 string.Equals(item.Order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
                 string.Equals(item.Order.FulfillmentStatus, "Cancelled", StringComparison.OrdinalIgnoreCase))))
            {
                return Conflict(new { success = false, message = "Cannot update kitchen item status for a cancelled or deleted order." });
            }

            string? previousFulfillment = item.Order?.FulfillmentStatus;
            item.KotStatus = cleanStatus;
            var transitionTime = DateTime.UtcNow;
            item.UpdatedAt = transitionTime;

            var ticketItems = await _context.OrderItems
                .Where(i => i.OrderId == item.OrderId &&
                    i.KotId == item.KotId &&
                    i.KotBatch == item.KotBatch &&
                    i.IsActive && !i.IsDeleted &&
                    (i.BotId == null || i.BotId == 0) &&
                    !string.Equals(i.KotStatus, "Cancelled", StringComparison.OrdinalIgnoreCase))
                .ToListAsync();
            var kitchenTicket = await _context.KitchenOrderTickets
                .FirstOrDefaultAsync(ticket => ticket.Id == item.KotId.GetValueOrDefault() && ticket.IsActive && !ticket.IsDeleted);
            if (kitchenTicket != null && ticketItems.Count > 0)
            {
                if (ticketItems.All(i => string.Equals(i.KotStatus, "ready", StringComparison.OrdinalIgnoreCase) ||
                                         string.Equals(i.KotStatus, "served", StringComparison.OrdinalIgnoreCase) ||
                                         string.Equals(i.KotStatus, "completed", StringComparison.OrdinalIgnoreCase)))
                {
                    kitchenTicket.Status = "Ready";
                    kitchenTicket.CompletedAt ??= transitionTime;
                }
                else if (ticketItems.Any(i => string.Equals(i.KotStatus, "cooking", StringComparison.OrdinalIgnoreCase)))
                {
                    kitchenTicket.Status = "Cooking";
                    kitchenTicket.CookingStartedAt ??= transitionTime;
                    kitchenTicket.CompletedAt = null;
                }
                else
                {
                    kitchenTicket.Status = "Queued";
                    if (ticketItems.All(i => string.Equals(i.KotStatus, "queued", StringComparison.OrdinalIgnoreCase)))
                    {
                        kitchenTicket.CookingStartedAt = null;
                    }
                    kitchenTicket.CompletedAt = null;
                }
                kitchenTicket.UpdatedAt = transitionTime;
            }

            await _context.SaveChangesAsync();
            await TakeawayStatusSyncHelper.SyncTakeawayFromItemsAsync(_context, item.OrderId);
            if (item.Order != null) await PopulateTableDetailsAsync(item.Order);

            SelfServiceReadyNotificationResult? readyNotification = null;
            if (item.Order != null &&
                string.Equals(item.Order.OrderType, "SelfService", StringComparison.OrdinalIgnoreCase) &&
                string.Equals(item.Order.FulfillmentStatus, "Ready", StringComparison.OrdinalIgnoreCase) &&
                !string.Equals(previousFulfillment, "Ready", StringComparison.OrdinalIgnoreCase) &&
                _selfServiceNotificationService != null)
            {
                var branchName = await ResolveBranchNameAsync(item.Order);
                readyNotification = await _selfServiceNotificationService.NotifyOrderReadyAsync(item.Order, branchName);
            }

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "kot:itemUpdated",
                Module = "Kitchen",
                Action = "itemUpdated",
                BranchId = item.Order?.OutletId > 0 ? item.Order.OutletId : 1,
                RecordId = item.Id.ToString(),
                Data = new
                {
                    itemId = item.Id,
                    orderId = item.OrderId,
                    dishName = item.Name,
                    kotStatus = item.KotStatus,
                    tableId = item.Order?.TableId,
                    tableName = item.Order?.TableName
                }
            }, EventScope.Station, "kitchen");

            if (item.Order != null)
            {
                await _hubContext.Clients
                    .Group("floor")
                    .SendAsync(
                        "KitchenStatusAlert",
                        new
                        {
                            type =
                                cleanStatus.Equals(
                                    "ready",
                                    StringComparison.OrdinalIgnoreCase)
                                    ? "cooking_completed"
                                    : "cooking_started",

                            title =
                                $"Item {item.Name} status updated",

                            message =
                                $"{item.Name} for " +
                                $"{item.Order.TableName} " +
                                $"is now {item.KotStatus}.",

                            tableId = item.Order.TableId,
                            tableName = item.Order.TableName,
                            itemId = item.Id,
                            kotStatus = item.KotStatus
                        });
            }

            return Ok(new
            {
                success = true,
                message = "Item status updated successfully.",
                data = item,
                notification = readyNotification
            });
        }
        catch (Exception ex)
        {
            var innerMsg = ex.InnerException != null ? ex.InnerException.Message : ex.Message;
            return StatusCode(500, new { success = false, message = "An error occurred while updating item status: " + innerMsg });
        }
    }


    [HttpPost("tickets/{ticketId}/start-cooking")]
    public async Task<IActionResult> StartCooking(
        long ticketId,
        [FromQuery] int batch = 1)
    {
        var order = await _context.Orders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == ticketId);

        if (order == null)
        {
            return NotFound(new
            {
                message = "Order/Ticket not found."
            });
        }

        if (order.IsDeleted || !order.IsActive ||
            string.Equals(order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(order.FulfillmentStatus, "Cancelled", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Cannot start cooking a cancelled or deleted order." });
        }

        bool isSelfService = string.Equals(order.OrderType, "SelfService", StringComparison.OrdinalIgnoreCase);
        var barMenuItemIds = await OrderItemRouting.GetBarMenuItemIdsAsync(
            _context,
            order.Items.Select(item => item.MenuItemId));

        var (kitchenItems, _) = await OrderItemRouting.ClassifyOrderItemsAsync(_context, order.Items);
        var candidateItems = isSelfService
            ? order.Items.Where(i => i.IsActive && !i.IsDeleted).ToList()
            : kitchenItems;

        var itemsToUpdate = candidateItems
            .Where(i =>
                i.IsActive && !i.IsDeleted &&
                !string.Equals(i.KotStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) &&
                (i.KotBatch == batch || batch == 0) &&
                (isSelfService || (!barMenuItemIds.Contains(i.MenuItemId) && !OrderItemRouting.IsBarItem(i.Name))) &&
                (i.BotId == null || i.BotId == 0) &&
                (i.KotStatus == "Queued" ||
                 i.KotStatus == "queued" ||
                 i.KotStatus == "Cooking" ||
                 i.KotStatus == "cooking"))
            .ToList();

        var transitionTime = DateTime.UtcNow;
        foreach (var item in itemsToUpdate)
        {
            item.KotStatus = "cooking";
            item.UpdatedAt = transitionTime;
        }

        var kotTickets = await _context.KitchenOrderTickets
            .Where(k => k.OrderId == order.Id && k.IsActive && !k.IsDeleted && k.Status == "Queued")
            .ToListAsync();
        foreach (var kt in kotTickets)
        {
            kt.Status = "Cooking";
            kt.CookingStartedAt ??= transitionTime;
            kt.CompletedAt = null;
            kt.UpdatedAt = transitionTime;
        }

        await _context.SaveChangesAsync();
        await TakeawayStatusSyncHelper.SyncTakeawayFromItemsAsync(_context, order.Id);
        await PopulateTableDetailsAsync(order);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "kot:statusChanged",
            Module = "Kitchen",
            Action = "startCooking",
            BranchId = order.OutletId > 0 ? order.OutletId : 1,
            RecordId = order.Id.ToString(),
            Data = new
            {
                orderId = order.Id,
                batch = batch,
                tableId = order.TableId,
                tableName = order.TableName,
                status = "cooking"
            }
        }, EventScope.Station, "kitchen");

        await _hubContext.Clients
            .Group("floor")
            .SendAsync(
                "KitchenStatusAlert",
                new
                {
                    type = "cooking_started",

                    title =
                        string.IsNullOrWhiteSpace(order.TableName)
                            ? "Cooking Started"
                            : $"Cooking Started ({order.TableName})",

                    message =
                        string.IsNullOrWhiteSpace(order.TableName)
                            ? $"Chef has started preparing order (Batch #{batch})."
                            : $"Chef has started preparing order for {order.TableName} (Batch #{batch}).",

                    tableId = order.TableId,

                    tableName = order.TableName
                });

        return Ok(new
        {
            message =
                "Ticket status updated to cooking."
        });
    }


    [HttpPost("tickets/{ticketId}/complete")]
    public async Task<IActionResult> CompleteTicket(
        long ticketId,
        [FromQuery] int batch = 1)
    {
        var order = await _context.Orders
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == ticketId);

        if (order == null)
        {
            return NotFound(new
            {
                message = "Order/Ticket not found."
            });
        }

        if (order.IsDeleted || !order.IsActive ||
            string.Equals(order.Status, "Cancelled", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(order.FulfillmentStatus, "Cancelled", StringComparison.OrdinalIgnoreCase))
        {
            return Conflict(new { success = false, message = "Cannot complete a cancelled or deleted order." });
        }

        bool isSelfService = string.Equals(order.OrderType, "SelfService", StringComparison.OrdinalIgnoreCase);
        var barMenuItemIds = await OrderItemRouting.GetBarMenuItemIdsAsync(
            _context,
            order.Items.Select(item => item.MenuItemId));

        var (kitchenItems, _) = await OrderItemRouting.ClassifyOrderItemsAsync(_context, order.Items);
        var candidateItems = isSelfService
            ? order.Items.Where(i => i.IsActive && !i.IsDeleted).ToList()
            : kitchenItems;

        var itemsToUpdate = candidateItems
            .Where(i =>
                i.IsActive && !i.IsDeleted &&
                !string.Equals(i.KotStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) &&
                (i.KotBatch == batch || batch == 0) &&
                (isSelfService || (!barMenuItemIds.Contains(i.MenuItemId) && !OrderItemRouting.IsBarItem(i.Name))) &&
                (i.BotId == null || i.BotId == 0) &&
                (i.KotStatus == "Queued" ||
                 i.KotStatus == "queued" ||
                 i.KotStatus == "Cooking" ||
                 i.KotStatus == "cooking"))
            .ToList();

        var transitionTime = DateTime.UtcNow;
        foreach (var item in itemsToUpdate)
        {
            item.KotStatus = "ready";
            item.UpdatedAt = transitionTime;
        }

        var kotTickets = await _context.KitchenOrderTickets
            .Where(k => k.OrderId == order.Id && k.IsActive && !k.IsDeleted && k.Status != "Served" && k.Status != "Cancelled")
            .ToListAsync();
        foreach (var kt in kotTickets)
        {
            kt.Status = "Ready";
            kt.CompletedAt ??= transitionTime;
            kt.UpdatedAt = transitionTime;
        }

        await _context.SaveChangesAsync();
        await TakeawayStatusSyncHelper.SyncTakeawayFromItemsAsync(_context, order.Id);
        await PopulateTableDetailsAsync(order);

        SelfServiceReadyNotificationResult? readyNotification = null;
        if (isSelfService && _selfServiceNotificationService != null)
        {
            var branchName = await ResolveBranchNameAsync(order);
            readyNotification = await _selfServiceNotificationService.NotifyOrderReadyAsync(order, branchName);
        }

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "kot:statusChanged",
            Module = "Kitchen",
            Action = "cookingCompleted",
            BranchId = order.OutletId > 0 ? order.OutletId : 1,
            RecordId = order.Id.ToString(),
            Data = new
            {
                orderId = order.Id,
                batch = batch,
                tableId = order.TableId,
                tableName = order.TableName,
                status = "ready"
            }
        }, EventScope.Station, "kitchen");

        await _hubContext.Clients
            .Group("floor")
            .SendAsync(
                "KitchenStatusAlert",
                new
                {
                    type = "cooking_completed",

                    title =
                        string.IsNullOrWhiteSpace(order.TableName)
                            ? "Food Ready to Serve!"
                            : $"Food Ready to Serve! ({order.TableName})",

                    message =
                        string.IsNullOrWhiteSpace(order.TableName)
                            ? $"All dishes (Batch #{batch}) are ready on the pass!"
                            : $"All dishes for {order.TableName} (Batch #{batch}) are ready on the pass!",

                    tableId = order.TableId,

                    tableName = order.TableName
                });

        return Ok(new
        {
            message = "Ticket marked as ready.",
            notification = readyNotification
        });
    }

    private async Task<string?> ResolveBranchNameAsync(Order order)
    {
        var branchId = order.BranchId ?? order.OutletId;
        var key = $"restaurant_{branchId}";
        var setting = await _context.RestaurantSettings.AsNoTracking()
            .FirstOrDefaultAsync(s => s.RestaurantId == key || s.Id == branchId);
        if (!string.IsNullOrWhiteSpace(setting?.RestaurantName))
        {
            return setting.RestaurantName.Trim();
        }
        var branch = await _context.Branches.AsNoTracking()
            .FirstOrDefaultAsync(b => b.BranchId == branchId);
        return branch?.BranchName;
    }

    private async Task PopulateTableDetailsAsync(Order order)
    {
        if (order == null) return;
        if (string.Equals(order.OrderType, "Takeaway", StringComparison.OrdinalIgnoreCase))
        {
            order.TableName = "Takeaway";
            order.Section = "Takeaway";
            order.ServerName = "Takeaway Counter";
            return;
        }
        if (string.Equals(order.OrderType, "SelfService", StringComparison.OrdinalIgnoreCase))
        {
            order.TableName = "Self Service";
            order.Section = "Self Service";
            order.ServerName = "Self Service Kiosk";
            return;
        }

        if (order.TableId.HasValue && order.TableId.Value > 0)
        {
            var dt = await _context.DiningTables.AsNoTracking().FirstOrDefaultAsync(d => d.Id == order.TableId.Value);
            var rt = await _context.RestaurantTables.AsNoTracking().FirstOrDefaultAsync(r => r.TableId == order.TableId.Value && r.DeletedAt == null);
            order.TableName = dt?.Name ?? rt?.TableName ?? rt?.TableNumber ?? $"Table {order.TableId.Value}";
            if (dt != null)
            {
                var sec = await _context.DiningSections.AsNoTracking().FirstOrDefaultAsync(s => s.Id == dt.SectionId);
                order.Section = sec?.SectionName ?? rt?.SectionArea ?? rt?.Location ?? "Main Hall";
            }
            else
            {
                order.Section = rt?.SectionArea ?? rt?.Location ?? "Main Hall";
            }
            if (string.IsNullOrWhiteSpace(order.ServerName) && dt?.AssignedWaiterId.HasValue == true)
            {
                var waiter = await _context.Staff.AsNoTracking().FirstOrDefaultAsync(s => s.Id == dt.AssignedWaiterId.Value);
                if (waiter != null) order.ServerName = waiter.Name;
            }
        }
        if (string.IsNullOrWhiteSpace(order.TableName))
        {
            order.TableName = $"Table {order.TableId?.ToString() ?? "1"}";
        }
    }
}
