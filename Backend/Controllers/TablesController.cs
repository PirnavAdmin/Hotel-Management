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
[Route("api/v1/tables")]
[Route("api/[controller]")]
[Authorize]
public class TablesController : ControllerBase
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
        "Cashier",
        "POS Cashier",
        "User POS",
        "Waiter",
        "Waitstaff",
        "Kitchen",
        "Kitchen KOT",
        "Head Chef",
        "Sous Chef",
        "Chef",
        "Staff"
    };

    private readonly TableService _tableService;
    private readonly ITableLockService _tableLockService;
    private readonly ISseBroadcaster _sseBroadcaster;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly WorkspaceContextService _workspaceContext;
    private readonly ILogger<TablesController> _logger;

    public TablesController(
        TableService tableService,
        ITableLockService tableLockService,
        ISseBroadcaster sseBroadcaster,
        IRealtimeSyncService realtimeSync,
        WorkspaceContextService workspaceContext,
        ILogger<TablesController> logger)
    {
        _tableService = tableService;
        _tableLockService = tableLockService;
        _sseBroadcaster = sseBroadcaster;
        _realtimeSync = realtimeSync;
        _workspaceContext = workspaceContext;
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

    private async Task<Dictionary<string, TableLockDto>> GetScopedActiveLocksAsync(long branchId)
    {
        var tables = await _tableService.GetTablesAsync(branchId);
        var validKeys = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (var t in tables)
        {
            validKeys.Add(t.TableId.ToString());
            if (!string.IsNullOrWhiteSpace(t.TableNumber)) validKeys.Add(t.TableNumber);
            if (!string.IsNullOrWhiteSpace(t.TableName)) validKeys.Add(t.TableName);
        }

        return _tableLockService.GetAllActiveLocks()
            .Where(kvp => validKeys.Contains(kvp.Key))
            .ToDictionary(kvp => kvp.Key, kvp => kvp.Value, StringComparer.OrdinalIgnoreCase);
    }

    // GET /api/v1/tables?branchId=1&section=Main+Hall&status=available
    [HttpGet]
    public async Task<IActionResult> GetTables([FromQuery] string? section, [FromQuery] string? status, [FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        _logger.LogInformation("GET /api/v1/tables requested: branchId={BranchId}, section={Section}, status={Status}", scope.BranchId, section, status);
        var tables = await _tableService.GetTablesAsync(scope.BranchId, section, status);
        _logger.LogInformation("GET /api/v1/tables returning {Count} tables for branch {BranchId}", tables.Count, scope.BranchId);

        return Ok(new
        {
            success = true,
            message = "Tables retrieved successfully.",
            count = tables.Count,
            branchId = scope.BranchId,
            tables = tables,
            data = tables
        });
    }

    // GET /api/v1/tables/summary?branchId=1
    [HttpGet("summary")]
    public async Task<IActionResult> GetTableSummary([FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        _logger.LogInformation("GET /api/v1/tables/summary requested: branchId={BranchId}", scope.BranchId);
        var summary = await _tableService.GetTableSummaryAsync(scope.BranchId);
        return Ok(new
        {
            success = true,
            branchId = scope.BranchId,
            data = summary
        });
    }

    // GET /api/v1/tables/locks or /api/tables/locks
    [HttpGet("locks")]
    public async Task<IActionResult> GetTableLocks([FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        var locks = await GetScopedActiveLocksAsync(scope.BranchId);
        return Ok(new
        {
            success = true,
            count = locks.Count,
            branchId = scope.BranchId,
            data = locks
        });
    }

    // POST /api/v1/tables/{id}/lock or /api/tables/{id}/lock
    [HttpPost("{id}/lock")]
    public async Task<IActionResult> AcquireLock(string id, [FromBody] TableLockDto dto)
    {
        if (!HasRoleIn(OperationalRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to lock tables." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        var table = await _tableService.GetTableByIdOrIdentifierAsync(id, scope.BranchId);
        if (table == null)
        {
            return NotFound(new { success = false, message = $"Table '{id}' not found in the active branch." });
        }

        var lockKey = table.TableId.ToString();
        dto.TableId = lockKey;
        var result = _tableLockService.AcquireLock(lockKey, dto);
        if (!result.Success)
        {
            return Conflict(new
            {
                success = false,
                message = result.Message,
                lockedBy = result.LockedBy
            });
        }

        var scopedLocks = await GetScopedActiveLocksAsync(scope.BranchId);
        await _sseBroadcaster.BroadcastAsync("SYNC_TABLE_LOCKS", scopedLocks);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "tableLock:acquired",
            Module = "Tables",
            Action = "lockAcquired",
            BranchId = scope.BranchId,
            RecordId = lockKey,
            Data = result.LockedBy
        });

        return Ok(new
        {
            success = true,
            message = result.Message,
            data = result.LockedBy
        });
    }

    // POST /api/v1/tables/{id}/unlock or /api/tables/{id}/unlock
    [HttpPost("{id}/unlock")]
    public async Task<IActionResult> ReleaseLock(string id, [FromQuery] string? userId)
    {
        if (!HasRoleIn(OperationalRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to unlock tables." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        var table = await _tableService.GetTableByIdOrIdentifierAsync(id, scope.BranchId);
        if (table == null)
        {
            return NotFound(new { success = false, message = $"Table '{id}' not found in the active branch." });
        }

        var lockKey = table.TableId.ToString();
        var released = _tableLockService.ReleaseLock(lockKey, userId);
        var scopedLocks = await GetScopedActiveLocksAsync(scope.BranchId);
        await _sseBroadcaster.BroadcastAsync("SYNC_TABLE_LOCKS", scopedLocks);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "tableLock:released",
            Module = "Tables",
            Action = "lockReleased",
            BranchId = scope.BranchId,
            RecordId = lockKey,
            Data = new { tableId = lockKey, releasedBy = userId, locks = scopedLocks }
        });

        return Ok(new
        {
            success = true,
            released,
            message = "Table lock released.",
            data = scopedLocks
        });
    }

    // GET /api/v1/tables/{id}
    [HttpGet("{id:long}")]
    public async Task<IActionResult> GetTableById(long id, [FromQuery] long? branchId)
    {
        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(branchId);
        if (error != null || scope == null) return error!;

        _logger.LogInformation("GET /api/v1/tables/{Id} requested: branchId={BranchId}", id, scope.BranchId);
        var table = await _tableService.GetTableByIdAsync(id, scope.BranchId);
        if (table == null)
        {
            _logger.LogWarning("GET /api/v1/tables/{Id} not found in branch {BranchId}", id, scope.BranchId);
            return NotFound(new { success = false, message = $"Table with ID {id} not found." });
        }
        return Ok(new { success = true, data = table });
    }

    // POST /api/v1/tables
    [HttpPost]
    public async Task<IActionResult> CreateTable([FromBody] CreateTableDto dto)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to create tables." });
        }

        if (!ModelState.IsValid)
        {
            _logger.LogWarning("POST /api/v1/tables validation failed: {@Errors}", ModelState);
            return BadRequest(new { success = false, message = "Invalid table data.", errors = ModelState });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(dto.BranchId);
        if (error != null || scope == null) return error!;

        _logger.LogInformation("POST /api/v1/tables received request: TableNumber='{TableNumber}', TableName='{TableName}', Name='{Name}', BranchId={BranchId}, Capacity={Capacity}",
            dto.TableNumber, dto.TableName, dto.Name, scope.BranchId, dto.CapacityChairs);

        try
        {
            var created = await _tableService.CreateTableAsync(dto, scope.BranchId);

            _logger.LogInformation("POST /api/v1/tables completed successfully: TableId={TableId}, TableNumber='{TableNumber}', TableName='{TableName}', BranchId={BranchId}",
                created.TableId, created.TableNumber, created.TableName, created.BranchId);

            var tables = await _tableService.GetTablesAsync(scope.BranchId);
            await _sseBroadcaster.BroadcastAsync("SYNC_TABLES", tables);

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "table:created",
                Module = "Tables",
                Action = "created",
                BranchId = scope.BranchId,
                RecordId = created.TableId.ToString(),
                Data = created
            });

            return CreatedAtAction(nameof(GetTableById), new { id = created.TableId }, new
            {
                success = true,
                message = "Table added successfully.",
                data = created
            });
        }
        catch (DuplicateTableException ex)
        {
            _logger.LogWarning("POST /api/v1/tables duplicate conflict: {Message}", ex.Message);
            return Conflict(new { success = false, message = ex.Message });
        }
        catch (ArgumentException ex)
        {
            _logger.LogWarning("POST /api/v1/tables bad request: {Message}", ex.Message);
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "POST /api/v1/tables unexpected error occurred.");
            return StatusCode(500, new { success = false, message = "An internal server error occurred while creating the table." });
        }
    }

    // PUT /api/v1/tables/{id}
    [HttpPut("{id:long}")]
    public async Task<IActionResult> UpdateTable(long id, [FromBody] UpdateTableDto dto)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to update tables." });
        }

        if (!ModelState.IsValid)
        {
            _logger.LogWarning("PUT /api/v1/tables/{Id} validation failed: {@Errors}", id, ModelState);
            return BadRequest(new { success = false, message = "Invalid table data.", errors = ModelState });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync(dto.BranchId);
        if (error != null || scope == null) return error!;

        _logger.LogInformation("PUT /api/v1/tables/{Id} received request: BranchId={BranchId}, TableNumber='{TableNumber}', Status='{Status}'", id, scope.BranchId, dto.TableNumber, dto.Status);

        try
        {
            var updated = await _tableService.UpdateTableAsync(id, dto, scope.BranchId);
            if (updated == null)
            {
                _logger.LogWarning("PUT /api/v1/tables/{Id} not found in branch {BranchId}", id, scope.BranchId);
                return NotFound(new { success = false, message = $"Table with ID {id} not found." });
            }

            var tables = await _tableService.GetTablesAsync(scope.BranchId);
            await _sseBroadcaster.BroadcastAsync("SYNC_TABLES", tables);

            await _realtimeSync.PublishAsync(new RealtimeEvent
            {
                EventType = "table:updated",
                Module = "Tables",
                Action = "updated",
                BranchId = scope.BranchId,
                RecordId = updated.TableId.ToString(),
                Data = updated
            });

            return Ok(new
            {
                success = true,
                message = "Table updated successfully.",
                data = updated
            });
        }
        catch (DuplicateTableException ex)
        {
            _logger.LogWarning("PUT /api/v1/tables/{Id} duplicate conflict: {Message}", id, ex.Message);
            return Conflict(new { success = false, message = ex.Message });
        }
        catch (ArgumentException ex)
        {
            _logger.LogWarning("PUT /api/v1/tables/{Id} bad request: {Message}", id, ex.Message);
            return BadRequest(new { success = false, message = ex.Message });
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "PUT /api/v1/tables/{Id} unexpected error occurred.", id);
            return StatusCode(500, new { success = false, message = "An internal server error occurred while updating the table." });
        }
    }

    // PATCH /api/v1/tables/{id}/status OR PUT /api/v1/tables/{id}/status
    [HttpPatch("{id}/status")]
    public async Task<IActionResult> UpdateTableStatus(string id, [FromBody] UpdateTableStatusDto dto)
    {
        if (!HasRoleIn(OperationalRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to update table status." });
        }

        if (string.IsNullOrWhiteSpace(dto.Status))
        {
            return BadRequest(new { success = false, message = "Status is required." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        var table = await _tableService.GetTableByIdOrIdentifierAsync(id, scope.BranchId);
        if (table == null)
        {
            return NotFound(new { success = false, message = $"Table with identifier '{id}' not found in the active branch." });
        }

        _logger.LogInformation("Updating table {Id} ({TableName}) in branch {BranchId} status to {Status}", table.TableId, table.TableName, scope.BranchId, dto.Status);
        var updated = await _tableService.UpdateTableStatusAsync(table.TableId, dto.Status, scope.BranchId);

        if (string.Equals(dto.Status, "available", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(dto.Status, "vacant", StringComparison.OrdinalIgnoreCase))
        {
            _tableLockService.ReleaseLock(table.TableId.ToString());
        }

        var tables = await _tableService.GetTablesAsync(scope.BranchId);
        await _sseBroadcaster.BroadcastAsync("SYNC_TABLES", tables);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "table:statusChanged",
            Module = "Tables",
            Action = "statusChanged",
            BranchId = scope.BranchId,
            RecordId = table.TableId.ToString(),
            Data = updated ?? (object)new { tableId = table.TableId, status = dto.Status }
        });

        return Ok(new
        {
            success = true,
            message = "Table status updated successfully.",
            data = updated
        });
    }

    // DELETE /api/v1/tables/{id} or /api/Tables/{id}
    [HttpDelete("{id}")]
    public async Task<IActionResult> DeleteTable(string id)
    {
        if (!HasRoleIn(WriteAllowedRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to delete tables." });
        }

        if (string.IsNullOrWhiteSpace(id))
        {
            return BadRequest(new { success = false, message = "Table ID or identifier is required." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        _logger.LogInformation("DELETE /api/v1/tables/{Id} initiated for branch {BranchId}", id, scope.BranchId);
        var existing = await _tableService.GetTableByIdOrIdentifierAsync(id, scope.BranchId);
        var success = await _tableService.DeleteTableByIdOrIdentifierAsync(id, scope.BranchId);

        if (!success)
        {
            _logger.LogWarning("DELETE /api/v1/tables/{Id} failed in branch {BranchId}: Table not found or could not be marked inactive.", id, scope.BranchId);
            return NotFound(new { success = false, message = $"Table '{id}' could not be deleted or was not found." });
        }

        if (existing != null)
        {
            _tableLockService.ReleaseLock(existing.TableId.ToString());
        }

        var tables = await _tableService.GetTablesAsync(scope.BranchId);
        await _sseBroadcaster.BroadcastAsync("SYNC_TABLES", tables);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "table:deleted",
            Module = "Tables",
            Action = "deleted",
            BranchId = scope.BranchId,
            RecordId = existing?.TableId.ToString() ?? id,
            Data = new { tableId = existing?.TableId.ToString() ?? id }
        });

        return Ok(new { success = true, message = "Table removed successfully." });
    }

    // POST /api/Tables/transfer or /api/v1/tables/transfer
    [HttpPost("transfer")]
    public async Task<IActionResult> TransferTable([FromBody] TransferTableRequestDto dto)
    {
        if (!HasRoleIn(OperationalRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to transfer tables." });
        }

        if (!ModelState.IsValid)
        {
            return BadRequest(new { success = false, message = "Invalid input data.", errors = ModelState });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        _logger.LogInformation("Transferring table from {Source} to {Target} in branch {BranchId}", dto.SourceTableId, dto.TargetTableId, scope.BranchId);
        var result = await _tableService.TransferTableAsync(dto.SourceTableId, dto.TargetTableId, scope.BranchId);
        if (!result.Success)
        {
            return BadRequest(new { success = false, message = result.Message });
        }

        _tableLockService.ReleaseLock(dto.SourceTableId.ToString());
        var tables = await _tableService.GetTablesAsync(scope.BranchId);
        await _sseBroadcaster.BroadcastAsync("SYNC_TABLES", tables);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "table:statusChanged",
            Module = "Tables",
            Action = "transferred",
            BranchId = scope.BranchId,
            RecordId = dto.SourceTableId.ToString(),
            Data = new { sourceTableId = dto.SourceTableId, targetTableId = dto.TargetTableId, message = result.Message }
        });

        return Ok(new { success = true, message = result.Message });
    }

    // POST /api/v1/tables/{id}/vacate OR /api/Tables/{id}/vacate
    [HttpPost("{id}/vacate")]
    public async Task<IActionResult> VacateTable(string id)
    {
        if (!HasRoleIn(OperationalRoles))
        {
            return StatusCode(403, new { success = false, message = "You do not have permission to vacate tables." });
        }

        var (error, scope) = await ResolveAuthorizedWorkspaceAsync();
        if (error != null || scope == null) return error!;

        var existing = await _tableService.GetTableByIdOrIdentifierAsync(id, scope.BranchId);
        if (existing == null)
        {
            return NotFound(new { success = false, message = $"Table with identifier '{id}' not found in the active branch." });
        }

        _logger.LogInformation("Vacating table {Id} ({TableName}) in branch {BranchId}", existing.TableId, existing.TableName, scope.BranchId);
        var updated = await _tableService.UpdateTableStatusAsync(existing.TableId, "available", scope.BranchId);
        if (updated == null || !string.Equals(updated.Status, "available", StringComparison.OrdinalIgnoreCase))
        {
            _logger.LogError("Vacate request for table {Id} in branch {BranchId} did not persist an available status.", existing.TableId, scope.BranchId);
            return StatusCode(500, new { success = false, message = "The table status could not be confirmed as vacant." });
        }
        _tableLockService.ReleaseLock(existing.TableId.ToString());

        var tables = await _tableService.GetTablesAsync(scope.BranchId);
        await _sseBroadcaster.BroadcastAsync("SYNC_TABLES", tables);

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "table:statusChanged",
            Module = "Tables",
            Action = "vacated",
            BranchId = scope.BranchId,
            RecordId = existing.TableId.ToString(),
            Data = updated
        });

        return Ok(new
        {
            success = true,
            message = $"Table {existing.TableName} vacated successfully.",
            data = updated
        });
    }
}
