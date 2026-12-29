using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace HMS.Services;

public class TableService
{
    private readonly SpService _spService;
    private readonly ILogger<TableService> _logger;
    private readonly AppDbContext? _context;

    public TableService(SpService spService, ILogger<TableService> logger, AppDbContext? context = null)
    {
        _spService = spService;
        _logger = logger;
        _context = context;
    }

    private static long EnsureValidBranchId(long branchId)
    {
        if (branchId <= 0)
        {
            throw new ArgumentException("A valid branchId (> 0) is required for table operations.", nameof(branchId));
        }

        return branchId;
    }

    public async Task<List<TableResponseDto>> GetTablesAsync(long branchId, string? section = null, string? status = null)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        _logger.LogInformation("GetTablesAsync executing: BranchId={BranchId}, Section={Section}, Status={Status}", targetBranch, section, status);

        var parameters = new Dictionary<string, object?>
        {
            { "p_action", "GET_BY_BRANCH" },
            { "p_table_id", null },
            { "p_branch_id", targetBranch },
            { "p_table_number", null },
            { "p_table_name", null },
            { "p_capacity", null },
            { "p_location", null },
            { "p_qr_code_url", null },
            { "p_status", null },
            { "p_assigned_server_id", null }
        };

        var tables = await _spService.ExecuteQueryAsync("sp_manage_restaurant_tables", MapFromReader, parameters);
        tables = tables.Where(t => t.BranchId == targetBranch).ToList();

        if (!string.IsNullOrWhiteSpace(section))
        {
            tables = tables.Where(t => 
                t.SectionArea.Equals(section, StringComparison.OrdinalIgnoreCase) ||
                t.Location.Equals(section, StringComparison.OrdinalIgnoreCase)).ToList();
        }

        if (!string.IsNullOrWhiteSpace(status))
        {
            tables = tables.Where(t => t.Status.Equals(status, StringComparison.OrdinalIgnoreCase)).ToList();
        }

        _logger.LogInformation("GetTablesAsync returned {Count} tables for branch {BranchId}", tables.Count, targetBranch);
        return tables;
    }

    public async Task<TableSummaryDto> GetTableSummaryAsync(long branchId)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        var tables = await GetTablesAsync(targetBranch);

        int totalTables = tables.Count;
        int totalChairs = tables.Sum(t => t.CapacityChairs > 0 ? t.CapacityChairs : t.Capacity);

        static bool IsOccupiedStatus(string? status) =>
            string.Equals(status, "occupied", StringComparison.OrdinalIgnoreCase) ||
            string.Equals(status, "dining", StringComparison.OrdinalIgnoreCase);

        static bool IsBilledStatus(string? status) =>
            string.Equals(status, "billed", StringComparison.OrdinalIgnoreCase);

        int totalGuests = 0;
        decimal runningTotal = 0m;
        var activeTableIds = new HashSet<long>();

        if (_context != null && tables.Count > 0)
        {
            var tableIds = tables.Select(t => t.TableId).ToList();
            var activeOrders = await _context.Orders
                .AsNoTracking()
                .Include(o => o.Items)
                .Where(o => o.IsActive && !o.IsDeleted &&
                    o.TableId.HasValue && tableIds.Contains(o.TableId.Value) &&
                    (o.Status == "Active" || o.Status == "active" || o.Status == "Billed" || o.Status == "billed"))
                .ToListAsync();

            totalGuests = activeOrders.Sum(o => Math.Max(0, o.Guests));
            runningTotal = activeOrders.Sum(o => o.Items
                .Where(i => i.IsActive && !i.IsDeleted &&
                    !string.Equals(i.KotStatus, "Cancelled", StringComparison.OrdinalIgnoreCase) &&
                    !string.Equals(i.KotStatus, "Canceled", StringComparison.OrdinalIgnoreCase))
                .Sum(i => i.TotalPrice > 0 ? i.TotalPrice : i.Price * i.Quantity));

            foreach (var o in activeOrders)
            {
                if (o.TableId.HasValue)
                {
                    activeTableIds.Add(o.TableId.Value);
                }
            }
        }

        int billedTables = tables.Count(t => IsBilledStatus(t.Status));

        bool TableIsDining(TableResponseDto t) =>
            IsOccupiedStatus(t.Status) || IsBilledStatus(t.Status) || activeTableIds.Contains(t.TableId);

        int diningTables = tables.Count(TableIsDining);
        int vacantTables = Math.Max(0, totalTables - diningTables);
        int occupiedChairs = tables
            .Where(TableIsDining)
            .Sum(t => t.CapacityChairs > 0 ? t.CapacityChairs : t.Capacity);
        int availableChairs = Math.Max(0, totalChairs - occupiedChairs);

        var defaultSections = new[] { "Main Hall", "Window Side", "Garden Terrace", "VIP Lounge" };
        var sectionNames = new List<string>(defaultSections);
        var seenSections = new HashSet<string>(defaultSections, StringComparer.OrdinalIgnoreCase);

        foreach (var t in tables)
        {
            var sec = !string.IsNullOrWhiteSpace(t.SectionArea) ? t.SectionArea.Trim() : t.Location?.Trim();
            if (!string.IsNullOrWhiteSpace(sec) && seenSections.Add(sec))
            {
                sectionNames.Add(sec);
            }
        }

        var sections = sectionNames.Select(sec =>
        {
            var inSection = tables.Where(t =>
                string.Equals(t.SectionArea, sec, StringComparison.OrdinalIgnoreCase) ||
                string.Equals(t.Location, sec, StringComparison.OrdinalIgnoreCase)).ToList();
            int secDining = inSection.Count(TableIsDining);
            return new TableSectionSummaryDto
            {
                Section = sec,
                Total = inSection.Count,
                Dining = secDining,
                Vacant = Math.Max(0, inSection.Count - secDining)
            };
        }).ToList();

        return new TableSummaryDto
        {
            TotalTables = totalTables,
            VacantTables = vacantTables,
            DiningTables = diningTables,
            BilledTables = billedTables,
            TotalChairs = totalChairs,
            OccupiedChairs = occupiedChairs,
            AvailableChairs = availableChairs,
            TotalGuests = totalGuests,
            RunningTotal = runningTotal,
            Sections = sections
        };
    }

    public async Task<TableResponseDto?> GetTableByIdAsync(long id, long branchId)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        var tables = await GetTablesAsync(targetBranch);
        return tables.FirstOrDefault(t => t.TableId == id);
    }

    public async Task<TableResponseDto> CreateTableAsync(CreateTableDto dto, long branchId)
    {
        var resolvedNumber = !string.IsNullOrWhiteSpace(dto.TableNumber) ? dto.TableNumber.Trim() : (dto.Number?.Trim() ?? string.Empty);
        var resolvedName = !string.IsNullOrWhiteSpace(dto.TableName) ? dto.TableName.Trim() : (!string.IsNullOrWhiteSpace(dto.Name) ? dto.Name.Trim() : resolvedNumber);

        if (string.IsNullOrWhiteSpace(resolvedNumber))
        {
            _logger.LogWarning("CreateTableAsync rejected: Table Number is required and cannot be empty.");
            throw new ArgumentException("Table Number / Identifier is required and cannot be empty.");
        }

        if (resolvedNumber.Length > 50)
        {
            _logger.LogWarning("CreateTableAsync rejected: Table Number '{TableNumber}' exceeds 50 characters.", resolvedNumber);
            throw new ArgumentException("Table Number / Identifier must not exceed 50 characters.");
        }

        long targetBranch = EnsureValidBranchId(branchId);

        // Validate Branch existence in database
        var branchCount = await _spService.ExecuteSqlScalarAsync<long>(
            "SELECT COUNT(*) FROM branches WHERE branch_id = @bid",
            new Dictionary<string, object?> { { "bid", targetBranch } });
        if (branchCount == 0)
        {
            _logger.LogWarning("CreateTableAsync rejected: BranchId {BranchId} does not exist in branches table.", targetBranch);
            throw new ArgumentException($"Branch with ID {targetBranch} does not exist.");
        }

        // Resolve Assigned Server
        long? resolvedServerId = null;
        if (dto.AssignedServerId.HasValue && dto.AssignedServerId.Value > 0)
        {
            var serverCount = await _spService.ExecuteSqlScalarAsync<long>(
                "SELECT COUNT(*) FROM staff_persons WHERE staff_id = @sid AND deleted_at IS NULL",
                new Dictionary<string, object?> { { "sid", dto.AssignedServerId.Value } });
            if (serverCount > 0)
            {
                resolvedServerId = dto.AssignedServerId.Value;
            }
            else
            {
                _logger.LogWarning("CreateTableAsync rejected: Assigned server ID {ServerId} does not exist in staff_persons.", dto.AssignedServerId.Value);
                throw new ArgumentException($"Assigned server with ID {dto.AssignedServerId.Value} does not exist.");
            }
        }
        else
        {
            var serverName = !string.IsNullOrWhiteSpace(dto.Server) ? dto.Server.Trim() : (!string.IsNullOrWhiteSpace(dto.AssignedServerName) ? dto.AssignedServerName.Trim() : null);
            if (!string.IsNullOrWhiteSpace(serverName))
            {
                var foundIds = await _spService.ExecuteSqlQueryAsync(
                    "SELECT staff_id FROM staff_persons WHERE LOWER(full_name) = LOWER(@name) AND deleted_at IS NULL LIMIT 1",
                    r => Convert.ToInt64(r["staff_id"]),
                    new Dictionary<string, object?> { { "name", serverName } });
                if (foundIds.Count > 0)
                {
                    resolvedServerId = foundIds[0];
                }
            }
        }

        int capacity = dto.Capacity > 0 ? dto.Capacity : (dto.CapacityChairs > 0 ? dto.CapacityChairs : 4);
        string location = !string.IsNullOrWhiteSpace(dto.Location) 
            ? dto.Location.Trim() 
            : (!string.IsNullOrWhiteSpace(dto.SectionArea) ? dto.SectionArea.Trim() : "Main Hall");
        string status = !string.IsNullOrWhiteSpace(dto.Status) ? dto.Status.Trim().ToLower() : "available";

        _logger.LogInformation("CreateTableAsync initiating: TableNumber='{TableNumber}', TableName='{TableName}', BranchId={BranchId}, Capacity={Capacity}, Location='{Location}', Status='{Status}', AssignedServerId={AssignedServerId}",
            resolvedNumber, dto.TableName, targetBranch, capacity, location, status, resolvedServerId);

        var parameters = new Dictionary<string, object?>
        {
            { "p_action", "CREATE" },
            { "p_table_id", null },
            { "p_branch_id", targetBranch },
            { "p_table_number", resolvedNumber },
            { "p_table_name", resolvedName },
            { "p_capacity", capacity },
            { "p_location", location },
            { "p_qr_code_url", dto.QrCodeUrl },
            { "p_status", status },
            { "p_assigned_server_id", resolvedServerId }
        };

        var results = await _spService.ExecuteQueryAsync("sp_manage_restaurant_tables", MapSpOperationResult, parameters);
        var result = results.Count > 0 ? results[0] : null;

        if (result != null && result.StatusCode == 409)
        {
            _logger.LogWarning("CreateTableAsync duplicate detected: {Message}", result.Message);
            throw new DuplicateTableException(result.Message);
        }

        if (result != null && result.DataId.HasValue && (result.StatusCode == 201 || result.StatusCode == 200))
        {
            _logger.LogInformation("CreateTableAsync successful: DataId={DataId}, Message='{Message}'", result.DataId.Value, result.Message);

            try
            {
                await _spService.ExecuteSqlNonQueryAsync(
                    "INSERT INTO dining_tables (dining_table_id, section_id, table_number, seating_capacity, status, is_active, is_deleted, created_at, updated_at, branch_id, outlet_id) VALUES (@tid, 1, @tnum, @cap, @stat, 1, 0, NOW(), NOW(), @bid, 1) ON DUPLICATE KEY UPDATE table_number = VALUES(table_number), seating_capacity = VALUES(seating_capacity), status = VALUES(status);",
                    new Dictionary<string, object?> { { "tid", result.DataId.Value }, { "tnum", resolvedNumber }, { "cap", capacity }, { "stat", status }, { "bid", targetBranch } });
            }
            catch { }

            var created = await GetTableByIdAsync(result.DataId.Value, targetBranch);
            if (created != null) return created;
        }

        _logger.LogError("CreateTableAsync failed: StatusCode={StatusCode}, Message='{Message}'", result?.StatusCode, result?.Message);
        throw new InvalidOperationException(result?.Message ?? "Failed to create table in database.");
    }

    public async Task<TableResponseDto?> UpdateTableAsync(long id, UpdateTableDto dto, long branchId)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        var existing = await GetTableByIdAsync(id, targetBranch);
        if (existing == null)
        {
            _logger.LogWarning("UpdateTableAsync: Table with ID {TableId} not found in branch {BranchId}.", id, targetBranch);
            return null;
        }

        var resolvedNumber = !string.IsNullOrWhiteSpace(dto.TableNumber) ? dto.TableNumber.Trim() : existing.TableNumber;
        var resolvedName = !string.IsNullOrWhiteSpace(dto.TableName) ? dto.TableName.Trim() : (!string.IsNullOrWhiteSpace(dto.Name) ? dto.Name.Trim() : existing.TableName);

        if (resolvedNumber.Length > 50)
        {
            _logger.LogWarning("UpdateTableAsync rejected: Table Number '{TableNumber}' exceeds 50 characters.", resolvedNumber);
            throw new ArgumentException("Table Number / Identifier must not exceed 50 characters.");
        }

        // Resolve Assigned Server
        long? resolvedServerId = existing.AssignedServerId;
        var requestedServerName = !string.IsNullOrWhiteSpace(dto.Server) 
            ? dto.Server.Trim() 
            : (!string.IsNullOrWhiteSpace(dto.AssignedServerName) ? dto.AssignedServerName.Trim() : null);

        if (!string.IsNullOrWhiteSpace(requestedServerName))
        {
            var foundIds = await _spService.ExecuteSqlQueryAsync(
                "SELECT staff_id FROM staff_persons WHERE LOWER(TRIM(full_name)) = LOWER(@name) AND deleted_at IS NULL LIMIT 1",
                r => Convert.ToInt64(r["staff_id"]),
                new Dictionary<string, object?> { { "name", requestedServerName } });
            if (foundIds.Count > 0)
            {
                resolvedServerId = foundIds[0];
            }
            else if (dto.AssignedServerId.HasValue && dto.AssignedServerId.Value > 0)
            {
                resolvedServerId = dto.AssignedServerId.Value;
            }
        }
        else if (dto.AssignedServerId.HasValue)
        {
            if (dto.AssignedServerId.Value > 0)
            {
                var serverCount = await _spService.ExecuteSqlScalarAsync<long>(
                    "SELECT COUNT(*) FROM staff_persons WHERE staff_id = @sid AND deleted_at IS NULL",
                    new Dictionary<string, object?> { { "sid", dto.AssignedServerId.Value } });
                if (serverCount > 0)
                {
                    resolvedServerId = dto.AssignedServerId.Value;
                }
            }
            else
            {
                resolvedServerId = null;
            }
        }

        int capacity = dto.Capacity > 0 ? dto.Capacity : (dto.CapacityChairs > 0 ? dto.CapacityChairs : existing.CapacityChairs);
        string location = !string.IsNullOrWhiteSpace(dto.Location) ? dto.Location.Trim() : (!string.IsNullOrWhiteSpace(dto.SectionArea) ? dto.SectionArea.Trim() : existing.SectionArea);

        _logger.LogInformation("UpdateTableAsync initiating: TableId={TableId}, TableNumber='{TableNumber}', BranchId={BranchId}, Capacity={Capacity}, Location='{Location}', AssignedServerId={AssignedServerId}",
            id, resolvedNumber, targetBranch, capacity, location, resolvedServerId);

        var parameters = new Dictionary<string, object?>
        {
            { "p_action", "UPDATE_DETAILS" },
            { "p_table_id", id },
            { "p_branch_id", targetBranch },
            { "p_table_number", resolvedNumber },
            { "p_table_name", resolvedName },
            { "p_capacity", capacity },
            { "p_location", location },
            { "p_qr_code_url", dto.QrCodeUrl },
            { "p_status", null },
            { "p_assigned_server_id", resolvedServerId }
        };

        var results = await _spService.ExecuteQueryAsync("sp_manage_restaurant_tables", MapSpOperationResult, parameters);
        var result = results.Count > 0 ? results[0] : null;

        if (result != null && result.StatusCode == 409)
        {
            _logger.LogWarning("UpdateTableAsync duplicate detected: {Message}", result.Message);
            throw new DuplicateTableException(result.Message);
        }

        if (dto.OccupiedChairs.HasValue)
        {
            await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE restaurant_tables SET occupied_chairs = @occupied, updated_at = NOW() WHERE table_id = @tid AND branch_id = @bid;",
                new Dictionary<string, object?> { { "occupied", Math.Max(0, dto.OccupiedChairs.Value) }, { "tid", id }, { "bid", targetBranch } });
        }

        try
        {
            await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE dining_tables SET table_number = @tnum, seating_capacity = @cap, updated_at = NOW() WHERE dining_table_id = @tid AND branch_id = @bid;",
                new Dictionary<string, object?> { { "tnum", resolvedNumber }, { "cap", capacity }, { "tid", id }, { "bid", targetBranch } });
            await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE restaurant_tables SET assigned_server_id = @sid, updated_at = NOW() WHERE table_id = @tid AND branch_id = @bid;",
                new Dictionary<string, object?> { { "sid", resolvedServerId }, { "tid", id }, { "bid", targetBranch } });
        }
        catch { }

        if (!string.IsNullOrWhiteSpace(dto.Status))
        {
            await UpdateTableStatusAsync(id, dto.Status, targetBranch);
        }

        return await GetTableByIdAsync(id, targetBranch);
    }

    public async Task<TableResponseDto?> UpdateTableStatusAsync(long id, string status, long branchId)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        var existing = await GetTableByIdAsync(id, targetBranch);
        if (existing == null)
        {
            return null;
        }

        _logger.LogInformation("UpdateTableStatusAsync: TableId={TableId}, BranchId={BranchId}, Status='{Status}'", id, targetBranch, status);
        var parameters = new Dictionary<string, object?>
        {
            { "p_action", "UPDATE_STATUS" },
            { "p_table_id", id },
            { "p_branch_id", targetBranch },
            { "p_table_number", null },
            { "p_table_name", null },
            { "p_capacity", null },
            { "p_location", null },
            { "p_qr_code_url", null },
            { "p_status", status.Trim().ToLower() },
            { "p_assigned_server_id", null }
        };

        await _spService.ExecuteQueryAsync("sp_manage_restaurant_tables", MapSpOperationResult, parameters);
        try
        {
            var normalizedStatus = status.Trim().ToLowerInvariant();
            var clearsOccupancy = normalizedStatus is "available" or "vacant" or "free";
            var tableUpdateSql = clearsOccupancy
                ? "UPDATE restaurant_tables SET status = @stat, occupied_chairs = 0, updated_at = NOW() WHERE table_id = @tid AND branch_id = @bid;"
                : "UPDATE restaurant_tables SET status = @stat, updated_at = NOW() WHERE table_id = @tid AND branch_id = @bid;";
            await _spService.ExecuteSqlNonQueryAsync(
                tableUpdateSql,
                new Dictionary<string, object?> { { "stat", normalizedStatus == "free" ? "available" : normalizedStatus }, { "tid", id }, { "bid", targetBranch } });
        }
        catch { }

        return await GetTableByIdAsync(id, targetBranch);
    }

    public async Task<bool> DeleteTableAsync(long id, long branchId)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        _logger.LogInformation("DeleteTableAsync initiating: TableId={TableId}, BranchId={BranchId}", id, targetBranch);
        var existing = await GetTableByIdAsync(id, targetBranch);
        if (existing == null)
        {
            return false;
        }

        string? tableName = existing.TableName;
        string? tableNumber = existing.TableNumber;

        bool spDeleted = false;
        try
        {
            var parameters = new Dictionary<string, object?>
            {
                { "p_action", "DELETE" },
                { "p_table_id", id },
                { "p_branch_id", targetBranch },
                { "p_table_number", null },
                { "p_table_name", null },
                { "p_capacity", null },
                { "p_location", null },
                { "p_qr_code_url", null },
                { "p_status", null },
                { "p_assigned_server_id", null }
            };

            var results = await _spService.ExecuteQueryAsync("sp_manage_restaurant_tables", MapSpOperationResult, parameters);
            var result = results.Count > 0 ? results[0] : null;
            _logger.LogInformation("DeleteTableAsync sp_manage_restaurant_tables: TableId={TableId}, BranchId={BranchId}, StatusCode={StatusCode}", id, targetBranch, result?.StatusCode);
            if (result != null && result.StatusCode == 200)
            {
                spDeleted = true;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "sp_manage_restaurant_tables threw for TableId={TableId}, BranchId={BranchId}. Proceeding with scoped soft-delete.", id, targetBranch);
        }

        // Scoped database soft-delete fallback to guarantee table is marked inactive/deleted within branch
        bool directDeleted = false;
        try
        {
            var affected = await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE restaurant_tables SET deleted_at = NOW(), status = 'inactive' WHERE table_id = @id AND branch_id = @bid AND deleted_at IS NULL;",
                new Dictionary<string, object?> { { "id", id }, { "bid", targetBranch } });

            await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE dining_tables SET is_deleted = 1, is_active = 0, updated_at = NOW() WHERE branch_id = @bid AND (dining_table_id = @tid OR (@tnum IS NOT NULL AND table_number = @tnum));",
                new Dictionary<string, object?> { { "bid", targetBranch }, { "tid", id }, { "tnum", tableNumber ?? tableName } });

            if (affected > 0)
            {
                directDeleted = true;
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Scoped soft-delete failed for TableId={TableId}, BranchId={BranchId}", id, targetBranch);
        }

        // Verify if table is now inactive/deleted in restaurant_tables within branch
        try
        {
            var activeCount = await _spService.ExecuteSqlScalarAsync<long>(
                "SELECT COUNT(*) FROM restaurant_tables WHERE table_id = @id AND branch_id = @bid AND deleted_at IS NULL",
                new Dictionary<string, object?> { { "id", id }, { "bid", targetBranch } });
            if (activeCount == 0)
            {
                return true;
            }
        }
        catch { }

        return spDeleted || directDeleted;
    }

    public async Task<TableResponseDto?> GetTableByIdOrIdentifierAsync(string identifier, long branchId)
    {
        if (string.IsNullOrWhiteSpace(identifier)) return null;
        long targetBranch = EnsureValidBranchId(branchId);
        var cleanIdentifier = identifier.Trim();

        // 1. If numeric, check if table exists with table_id = numericId in target branch
        if (long.TryParse(cleanIdentifier, out var numericId) && numericId > 0)
        {
            var byId = await GetTableByIdAsync(numericId, targetBranch);
            if (byId != null) return byId;
        }

        // 2. Look up by table_number or table_name within target branch
        var allTables = await GetTablesAsync(targetBranch);
        var match = allTables.FirstOrDefault(t => 
            t.TableId.ToString() == cleanIdentifier ||
            t.TableNumber.Equals(cleanIdentifier, StringComparison.OrdinalIgnoreCase) ||
            t.TableName.Equals(cleanIdentifier, StringComparison.OrdinalIgnoreCase) ||
            cleanIdentifier.Equals($"Table {t.TableNumber}", StringComparison.OrdinalIgnoreCase) ||
            cleanIdentifier.Equals($"Table-{t.TableNumber}", StringComparison.OrdinalIgnoreCase) ||
            cleanIdentifier.Equals($"T-{t.TableNumber}", StringComparison.OrdinalIgnoreCase) ||
            cleanIdentifier.Equals($"T{t.TableNumber}", StringComparison.OrdinalIgnoreCase) ||
            t.TableNumber.Equals(cleanIdentifier.Replace("Table ", "").Trim(), StringComparison.OrdinalIgnoreCase) ||
            t.TableNumber.Equals(cleanIdentifier.Replace("T-", "").Trim(), StringComparison.OrdinalIgnoreCase));

        if (match != null) return match;

        // 3. Normalized alphanumeric match (e.g. "Spin - 5" matches "Spin 5", "Spin-5", "5")
        var normalizedInput = new string(cleanIdentifier.Where(char.IsLetterOrDigit).ToArray()).ToLowerInvariant();
        match = allTables.FirstOrDefault(t => {
            var normNum = new string((t.TableNumber ?? "").Where(char.IsLetterOrDigit).ToArray()).ToLowerInvariant();
            var normName = new string((t.TableName ?? "").Where(char.IsLetterOrDigit).ToArray()).ToLowerInvariant();
            return (!string.IsNullOrEmpty(normNum) && (normNum == normalizedInput || normNum.EndsWith(normalizedInput) || normalizedInput.EndsWith(normNum))) ||
                   (!string.IsNullOrEmpty(normName) && (normName == normalizedInput || normName.EndsWith(normalizedInput) || normalizedInput.EndsWith(normName)));
        });

        if (match != null) return match;

        // 4. Scoped fallback search in dining_tables within target branch
        try
        {
            var dtMatches = await _spService.ExecuteSqlQueryAsync(
                "SELECT dining_table_id FROM dining_tables WHERE branch_id = @bid AND (dining_table_id = @num OR table_number = @ident OR LOWER(table_number) = LOWER(@ident)) AND is_deleted = 0 LIMIT 1",
                r => Convert.ToInt64(r["dining_table_id"]),
                new Dictionary<string, object?> { { "bid", targetBranch }, { "num", long.TryParse(cleanIdentifier, out var nid) ? nid : 0 }, { "ident", cleanIdentifier } });
            if (dtMatches.Count > 0)
            {
                var dtId = dtMatches[0];
                var byDtId = await GetTableByIdAsync(dtId, targetBranch);
                if (byDtId != null) return byDtId;
            }
        }
        catch { }

        return null;
    }

    public async Task<bool> DeleteTableByIdOrIdentifierAsync(string identifier, long branchId)
    {
        if (string.IsNullOrWhiteSpace(identifier)) return false;
        long targetBranch = EnsureValidBranchId(branchId);

        var match = await GetTableByIdOrIdentifierAsync(identifier, targetBranch);
        if (match != null)
        {
            return await DeleteTableAsync(match.TableId, targetBranch);
        }

        // Scoped soft-delete by table_name or table_number within target branch
        try
        {
            var clean = identifier.Trim();
            var affected = await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE restaurant_tables SET deleted_at = NOW(), status = 'inactive' WHERE branch_id = @bid AND (table_name = @ident OR table_number = @ident) AND deleted_at IS NULL;",
                new Dictionary<string, object?> { { "bid", targetBranch }, { "ident", clean } });
            await _spService.ExecuteSqlNonQueryAsync(
                "UPDATE dining_tables SET is_deleted = 1, is_active = 0, updated_at = NOW() WHERE branch_id = @bid AND (table_number = @ident) AND is_deleted = 0;",
                new Dictionary<string, object?> { { "bid", targetBranch }, { "ident", clean } });
            return affected > 0;
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to delete table by identifier {Identifier} in branch {BranchId}", identifier, targetBranch);
            return false;
        }
    }

    public async Task<(bool Success, string Message)> TransferTableAsync(long sourceTableId, long targetTableId, long branchId)
    {
        long targetBranch = EnsureValidBranchId(branchId);
        if (sourceTableId == targetTableId)
        {
            return (false, "Source and target table cannot be the same.");
        }

        var sourceTable = await GetTableByIdAsync(sourceTableId, targetBranch);
        if (sourceTable == null)
        {
            return (false, $"Source table {sourceTableId} was not found in the active branch.");
        }

        var targetTable = await GetTableByIdAsync(targetTableId, targetBranch);
        if (targetTable == null)
        {
            return (false, $"Target table {targetTableId} was not found in the active branch.");
        }

        try
        {
            var parameters = new Dictionary<string, object?>
            {
                { "p_source_table_id", sourceTableId },
                { "p_target_table_id", targetTableId }
            };

            await _spService.ExecuteNonQueryAsync("sp_TransferTable", parameters);
            return (true, $"Order successfully transferred from Table {sourceTableId} to Table {targetTableId}.");
        }
        catch (Exception ex)
        {
            return (false, $"Failed to transfer table: {ex.Message}");
        }
    }

    private static TableResponseDto MapFromReader(DbDataReader reader)
    {
        var serverIdOrd = HasColumn(reader, "assigned_server_id") ? reader.GetOrdinal("assigned_server_id") : -1;
        var serverNameOrd = HasColumn(reader, "server_name") ? reader.GetOrdinal("server_name") : -1;
        var serverRoleOrd = HasColumn(reader, "server_role") ? reader.GetOrdinal("server_role") : -1;
        var branchIdOrd = HasColumn(reader, "branch_id") ? reader.GetOrdinal("branch_id") : -1;
        var tableNumOrd = HasColumn(reader, "table_number") ? reader.GetOrdinal("table_number") : -1;
        var locationOrd = HasColumn(reader, "location") ? reader.GetOrdinal("location") : -1;
        var qrCodeOrd = HasColumn(reader, "qr_code_url") ? reader.GetOrdinal("qr_code_url") : -1;
        var activeOrd = HasColumn(reader, "active_order_number") ? reader.GetOrdinal("active_order_number") : -1;
        var capacityOrd = HasColumn(reader, "capacity") ? reader.GetOrdinal("capacity") : -1;
        var capacityChairsOrd = HasColumn(reader, "capacity_chairs") ? reader.GetOrdinal("capacity_chairs") : -1;
        var occupiedChairsOrd = HasColumn(reader, "occupied_chairs") ? reader.GetOrdinal("occupied_chairs") : -1;

        var tableId = Convert.ToInt64(reader["table_id"]);

        var rawTableNum = tableNumOrd >= 0 && !reader.IsDBNull(tableNumOrd) ? reader.GetString(tableNumOrd).Trim() : string.Empty;
        var rawTableName = HasColumn(reader, "table_name") && !reader.IsDBNull(reader.GetOrdinal("table_name")) ? reader.GetString(reader.GetOrdinal("table_name")).Trim() : string.Empty;

        var tableNumber = !string.IsNullOrWhiteSpace(rawTableNum) ? rawTableNum : (!string.IsNullOrWhiteSpace(rawTableName) ? rawTableName : $"T-{tableId}");
        var tableName = !string.IsNullOrWhiteSpace(rawTableName) ? rawTableName : tableNumber;

        var sectionArea = HasColumn(reader, "section_area") && !reader.IsDBNull(reader.GetOrdinal("section_area"))
            ? reader.GetString(reader.GetOrdinal("section_area"))
            : (locationOrd >= 0 && !reader.IsDBNull(locationOrd) ? reader.GetString(locationOrd) : "Main Hall");

        var location = locationOrd >= 0 && !reader.IsDBNull(locationOrd)
            ? reader.GetString(locationOrd)
            : sectionArea;

        int capacity = capacityOrd >= 0 && !reader.IsDBNull(capacityOrd)
            ? Convert.ToInt32(reader[capacityOrd])
            : (capacityChairsOrd >= 0 && !reader.IsDBNull(capacityChairsOrd) ? Convert.ToInt32(reader[capacityChairsOrd]) : 4);

        int capacityChairs = capacityChairsOrd >= 0 && !reader.IsDBNull(capacityChairsOrd)
            ? Convert.ToInt32(reader[capacityChairsOrd])
            : capacity;

        return new TableResponseDto
        {
            TableId = tableId,
            BranchId = branchIdOrd >= 0 && !reader.IsDBNull(branchIdOrd) ? Convert.ToInt64(reader[branchIdOrd]) : 0,
            TableName = tableName,
            TableNumber = tableNumber,
            SectionArea = sectionArea,
            Location = location,
            Capacity = capacity,
            CapacityChairs = capacityChairs,
            OccupiedChairs = occupiedChairsOrd >= 0 && !reader.IsDBNull(occupiedChairsOrd) ? Convert.ToInt32(reader[occupiedChairsOrd]) : 0,
            Status = reader["status"]?.ToString() ?? "available",
            QrCodeUrl = qrCodeOrd >= 0 && !reader.IsDBNull(qrCodeOrd) ? reader.GetString(qrCodeOrd) : null,
            ActiveOrderNumber = activeOrd >= 0 && !reader.IsDBNull(activeOrd) ? reader.GetString(activeOrd) : null,
            AssignedServerId = serverIdOrd >= 0 && !reader.IsDBNull(serverIdOrd) ? Convert.ToInt64(reader[serverIdOrd]) : null,
            AssignedServerName = serverNameOrd >= 0 && !reader.IsDBNull(serverNameOrd) ? reader.GetString(serverNameOrd) : null,
            AssignedServerRole = serverRoleOrd >= 0 && !reader.IsDBNull(serverRoleOrd) ? reader.GetString(serverRoleOrd) : null,
            CreatedAt = reader["created_at"] is DateTime dt ? dt : DateTime.UtcNow
        };
    }

    private static SpOperationResult MapSpOperationResult(DbDataReader reader)
    {
        return new SpOperationResult
        {
            Status = reader["status"]?.ToString() ?? "ERROR",
            StatusCode = Convert.ToInt32(reader["status_code"]),
            Message = reader["message"]?.ToString() ?? string.Empty,
            DataId = reader["data_id"] != DBNull.Value ? Convert.ToInt64(reader["data_id"]) : null
        };
    }

    private static bool HasColumn(DbDataReader reader, string columnName)
    {
        for (int i = 0; i < reader.FieldCount; i++)
        {
            if (reader.GetName(i).Equals(columnName, StringComparison.OrdinalIgnoreCase))
                return true;
        }
        return false;
    }
}
