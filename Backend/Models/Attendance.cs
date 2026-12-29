using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace HMS.Models;

[Table("attendances")]
public class Attendance
{
    [Key]
    [Column("attendance_id")]
    public long AttendanceId { get; set; }

    [Column("staff_id")]
    public long StaffId { get; set; }

    [Column("branch_id")]
    public long? BranchId { get; set; }

    [Column("check_in")]
    public DateTime CheckIn { get; set; } = DateTime.UtcNow;

    [Column("check_out")]
    public DateTime? CheckOut { get; set; }

    [Column("break_start")]
    public DateTime? BreakStart { get; set; }

    [Column("break_end")]
    public DateTime? BreakEnd { get; set; }

    [Column("break_minutes")]
    public int BreakMinutes { get; set; } = 0;

    [Column("net_minutes")]
    public int NetMinutes { get; set; } = 0;

    [Column("overtime_minutes")]
    public int OvertimeMinutes { get; set; } = 0;

    [Required]
    [MaxLength(20)]
    [Column("status")]
    public string Status { get; set; } = "PRESENT"; // "PRESENT", "ABSENT", "LATE", "HALF_DAY", "LEAVE"

    [MaxLength(50)]
    [Column("shift")]
    public string? Shift { get; set; }

    [Column("edited_by_user_id")]
    public long? EditedByUserId { get; set; }

    [Column("edited_at")]
    public DateTime? EditedAt { get; set; }

    [MaxLength(300)]
    [Column("edit_reason")]
    public string? EditReason { get; set; }
}
