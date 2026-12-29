using System;
using System.Collections.Generic;
using System.Data.Common;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using HMS.Data;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace HMS.Controllers;

[ApiController]
[Route("api/v1/employees/attendance")]
[Route("api/v1/attendance")]
public class AttendanceController : ControllerBase
{
    private const int StandardShiftMinutes = 540; // 9 hours
    private readonly SpService _spService;
    private readonly IRealtimeSyncService _realtimeSync;
    private readonly AppDbContext? _context;

    public AttendanceController(SpService spService, IRealtimeSyncService realtimeSync, AppDbContext? context = null)
    {
        _spService = spService;
        _realtimeSync = realtimeSync;
        _context = context;
    }

    private long? ResolveBranchId()
    {
        var claim = User?.FindFirstValue("branchId") ?? User?.FindFirstValue("BranchId");
        return long.TryParse(claim, out var id) && id > 0 ? id : null;
    }

    private long? ResolveUserId()
    {
        var claim = User?.FindFirstValue("userId") ?? User?.FindFirstValue(ClaimTypes.NameIdentifier) ?? User?.FindFirstValue("sub");
        return long.TryParse(claim, out var id) && id > 0 ? id : null;
    }

    private static void RecalculateMinutes(Attendance row)
    {
        if (!row.CheckOut.HasValue)
        {
            row.NetMinutes = 0;
            row.OvertimeMinutes = 0;
            return;
        }
        var total = (int)Math.Max(0, (row.CheckOut.Value - row.CheckIn).TotalMinutes);
        var net = Math.Max(0, total - Math.Max(0, row.BreakMinutes));
        row.NetMinutes = net;
        row.OvertimeMinutes = Math.Max(0, net - StandardShiftMinutes);
    }

    [AllowAnonymous]
    [HttpGet]
    public async Task<IActionResult> GetAttendanceLogs([FromQuery] long? staffId)
    {
        var parameters = new Dictionary<string, object?> { { "p_staff_id", staffId ?? 0 } };
        var logs = await _spService.ExecuteQueryAsync("sp_GetAttendances", MapAttendanceFromReader, parameters);

        return Ok(new
        {
            success = true,
            message = "Attendance logs retrieved successfully.",
            count = logs.Count,
            data = logs
        });
    }

    [AllowAnonymous]
    [HttpPost("check-in")]
    public async Task<IActionResult> CheckIn([FromBody] CheckInRequest request)
    {
        if (request.StaffId <= 0)
        {
            return BadRequest(new { success = false, message = "Valid Staff ID is required." });
        }

        var shift = string.IsNullOrWhiteSpace(request.Shift) ? "Morning Shift" : request.Shift.Trim();

        var parameters = new Dictionary<string, object?>
        {
            { "p_staff_id", request.StaffId },
            { "p_shift", shift }
        };

        long id = await _spService.ExecuteScalarAsync<long>("sp_CheckInAttendance", parameters);
        var branchId = ResolveBranchId();

        var attendance = new Attendance
        {
            AttendanceId = id,
            StaffId = request.StaffId,
            BranchId = branchId,
            CheckIn = DateTime.UtcNow,
            Status = "PRESENT",
            Shift = shift
        };

        if (_context != null && id > 0 && branchId.HasValue)
        {
            var existing = await _context.Attendances.FirstOrDefaultAsync(a => a.AttendanceId == id);
            if (existing != null)
            {
                existing.BranchId = branchId.Value;
                await _context.SaveChangesAsync();
                attendance = existing;
            }
        }

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "attendance:checkedIn",
            Module = "Attendance",
            Action = "checkedIn",
            BranchId = branchId ?? 1,
            RecordId = id.ToString(),
            Data = attendance
        });

        return Ok(new
        {
            success = true,
            message = "Employee checked in successfully.",
            data = attendance
        });
    }

    [AllowAnonymous]
    [HttpPost("check-out")]
    public async Task<IActionResult> CheckOut([FromBody] CheckOutRequest request)
    {
        var parameters = new Dictionary<string, object?>
        {
            { "p_attendance_id", request.AttendanceId },
            { "p_staff_id", request.StaffId }
        };

        await _spService.ExecuteNonQueryAsync("sp_CheckOutAttendance", parameters);

        var checkOutTime = DateTime.UtcNow;
        var resolvedBranchId = ResolveBranchId();
        object checkOutData = new { attendanceId = request.AttendanceId, staffId = request.StaffId, checkOut = checkOutTime };

        if (_context != null)
        {
            Attendance? row = null;
            if (request.AttendanceId > 0)
            {
                row = await _context.Attendances.FirstOrDefaultAsync(a => a.AttendanceId == request.AttendanceId);
            }
            if (row == null && request.StaffId > 0)
            {
                row = await _context.Attendances
                    .Where(a => a.StaffId == request.StaffId)
                    .OrderByDescending(a => a.CheckIn)
                    .FirstOrDefaultAsync();
            }
            if (row != null)
            {
                if (!row.CheckOut.HasValue)
                {
                    row.CheckOut = checkOutTime;
                }
                if (!row.BranchId.HasValue && resolvedBranchId.HasValue)
                {
                    row.BranchId = resolvedBranchId.Value;
                }
                RecalculateMinutes(row);
                await _context.SaveChangesAsync();
                resolvedBranchId = row.BranchId ?? resolvedBranchId;
                checkOutData = row;
            }
        }

        await _realtimeSync.PublishAsync(new RealtimeEvent
        {
            EventType = "attendance:checkedOut",
            Module = "Attendance",
            Action = "checkedOut",
            BranchId = resolvedBranchId ?? 1,
            RecordId = request.AttendanceId.ToString(),
            Data = checkOutData
        });

        return Ok(new
        {
            success = true,
            message = "Employee checked out successfully.",
            data = checkOutData
        });
    }

    private static Attendance MapAttendanceFromReader(DbDataReader reader)
    {
        var coOrd = reader.GetOrdinal("check_out");
        var statusOrd = reader.GetOrdinal("status");
        var shiftOrd = reader.GetOrdinal("shift");

        return new Attendance
        {
            AttendanceId = reader.GetInt64(reader.GetOrdinal("attendance_id")),
            StaffId = reader.GetInt64(reader.GetOrdinal("staff_id")),
            CheckIn = reader.GetDateTime(reader.GetOrdinal("check_in")),
            CheckOut = reader.IsDBNull(coOrd) ? null : reader.GetDateTime(coOrd),
            Status = reader.IsDBNull(statusOrd) ? "PRESENT" : reader.GetString(statusOrd),
            Shift = reader.IsDBNull(shiftOrd) ? "General Shift" : reader.GetString(shiftOrd)
        };
    }
    [Authorize]
    [HttpPost("break-start")]
    public async Task<IActionResult> BreakStart([FromBody] BreakActionRequest? request)
    {
        if (_context == null) return StatusCode(500, new { success = false, message = "Database context unavailable." });
        long staffId = request?.StaffId > 0 ? request.StaffId : (ResolveUserId() ?? 0);
        if (staffId <= 0) return BadRequest(new { success = false, message = "Valid staffId is required." });

        var branchId = ResolveBranchId();
        var active = await _context.Attendances
            .Where(a => a.StaffId == staffId && a.CheckOut == null && (!branchId.HasValue || a.BranchId == branchId || a.BranchId == null))
            .OrderByDescending(a => a.CheckIn)
            .FirstOrDefaultAsync();
        if (active == null) return NotFound(new { success = false, message = "No active check-in found." });

        active.BreakStart = DateTime.UtcNow;
        active.BreakEnd = null;
        await _context.SaveChangesAsync();
        return Ok(new { success = true, message = "Break started.", data = active });
    }

    [Authorize]
    [HttpPost("break-end")]
    public async Task<IActionResult> BreakEnd([FromBody] BreakActionRequest? request)
    {
        if (_context == null) return StatusCode(500, new { success = false, message = "Database context unavailable." });
        long staffId = request?.StaffId > 0 ? request.StaffId : (ResolveUserId() ?? 0);
        if (staffId <= 0) return BadRequest(new { success = false, message = "Valid staffId is required." });

        var branchId = ResolveBranchId();
        var active = await _context.Attendances
            .Where(a => a.StaffId == staffId && a.CheckOut == null && (!branchId.HasValue || a.BranchId == branchId || a.BranchId == null))
            .OrderByDescending(a => a.CheckIn)
            .FirstOrDefaultAsync();
        if (active == null || !active.BreakStart.HasValue)
            return BadRequest(new { success = false, message = "No active break found." });

        var now = DateTime.UtcNow;
        active.BreakEnd = now;
        active.BreakMinutes += (int)Math.Max(0, (now - active.BreakStart.Value).TotalMinutes);
        await _context.SaveChangesAsync();
        return Ok(new { success = true, message = "Break ended.", data = active });
    }

    [Authorize]
    [HttpGet("my")]
    public async Task<IActionResult> GetMyAttendance([FromQuery] string range = "week")
    {
        if (_context == null) return StatusCode(500, new { success = false, message = "Database context unavailable." });
        long staffId = ResolveUserId() ?? 0;
        if (staffId <= 0) return Unauthorized(new { success = false, message = "Valid userId claim required." });

        var now = DateTime.UtcNow;
        var start = range?.ToLowerInvariant() switch
        {
            "day" => now.Date,
            "month" => new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc),
            _ => now.Date.AddDays(-6)
        };

        var rows = await _context.Attendances.AsNoTracking()
            .Where(a => a.StaffId == staffId && a.CheckIn >= start)
            .OrderByDescending(a => a.CheckIn)
            .ToListAsync();

        return Ok(new
        {
            success = true,
            data = new
            {
                range,
                items = rows,
                totalNetMinutes = rows.Sum(r => r.NetMinutes),
                totalOvertimeMinutes = rows.Sum(r => r.OvertimeMinutes),
                totalBreakMinutes = rows.Sum(r => r.BreakMinutes),
            }
        });
    }

    [Authorize(Roles = "Admin,SuperAdmin,PlatformSuperAdmin,RestaurantOwner,RestaurantAdmin,BranchManager,Manager")]
    [HttpPut("{id:long}")]
    public async Task<IActionResult> AdminEditAttendance(long id, [FromBody] AdminAttendanceEditDto? dto)
    {
        if (_context == null) return StatusCode(500, new { success = false, message = "Database context unavailable." });
        if (dto == null || string.IsNullOrWhiteSpace(dto.EditReason))
            return BadRequest(new { success = false, message = "editReason is required for audit trail." });

        var branchId = ResolveBranchId();
        var row = await _context.Attendances.FirstOrDefaultAsync(a => a.AttendanceId == id && (!branchId.HasValue || a.BranchId == branchId || a.BranchId == null));
        if (row == null) return NotFound(new { success = false, message = "Attendance record not found." });

        if (dto.CheckIn.HasValue) row.CheckIn = dto.CheckIn.Value;
        if (dto.CheckOut.HasValue) row.CheckOut = dto.CheckOut.Value;
        if (dto.BreakMinutes.HasValue) row.BreakMinutes = Math.Max(0, dto.BreakMinutes.Value);
        if (!string.IsNullOrWhiteSpace(dto.Status)) row.Status = dto.Status.Trim().ToUpperInvariant();

        RecalculateMinutes(row);
        row.EditedByUserId = ResolveUserId();
        row.EditedAt = DateTime.UtcNow;
        row.EditReason = dto.EditReason.Trim();

        await _context.SaveChangesAsync();
        return Ok(new { success = true, message = "Attendance updated.", data = row });
    }
}

public class BreakActionRequest
{
    public long StaffId { get; set; }
}

public class AdminAttendanceEditDto
{
    public DateTime? CheckIn { get; set; }
    public DateTime? CheckOut { get; set; }
    public int? BreakMinutes { get; set; }
    public string? Status { get; set; }
    public string EditReason { get; set; } = string.Empty;
}

public class CheckInRequest
{
    public long StaffId { get; set; }
    public string? Shift { get; set; }
}

public class CheckOutRequest
{
    public long AttendanceId { get; set; }
    public long StaffId { get; set; }
}
