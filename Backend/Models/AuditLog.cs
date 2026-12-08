using System.ComponentModel.DataAnnotations;
using System.ComponentModel.DataAnnotations.Schema;

namespace HMS.Models;

/// <summary>
/// Canonical audit trail entity mapped to the existing `audit_logs` table.
/// Used across authentication security events and Super Admin actions.
/// </summary>
[Table("audit_logs")]
public class AuditLog
{
    [Key]
    [Column("log_id")]
    public long LogId { get; set; }

    [Column("user_id")]
    public long? UserId { get; set; }

    [Column("username")]
    [MaxLength(100)]
    public string? Username { get; set; }

    [Required]
    [Column("action")]
    [MaxLength(100)]
    public string Action { get; set; } = string.Empty;

    [Required]
    [Column("table_name")]
    [MaxLength(100)]
    public string TableName { get; set; } = string.Empty;

    [Column("record_id")]
    [MaxLength(100)]
    public string? RecordId { get; set; }

    [Column("old_value")]
    public string? OldValue { get; set; }

    [Column("new_value")]
    public string? NewValue { get; set; }

    [Column("ip_address")]
    [MaxLength(50)]
    public string? IpAddress { get; set; }

    [Required]
    [Column("severity")]
    [MaxLength(20)]
    public string Severity { get; set; } = "INFO";

    [Column("created_at")]
    public DateTime CreatedAt { get; set; } = DateTime.UtcNow;
}
