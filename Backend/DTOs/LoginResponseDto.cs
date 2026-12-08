namespace HMS.DTOs;

public class LoginResponseDto
{
    public bool Success { get; set; }

    public string Message { get; set; } = string.Empty;

    public string? Token { get; set; }

    public UserLoginDto? User { get; set; }

    public bool RequiresMfa { get; set; }

    public string? MfaChallengeToken { get; set; }

    public string? MfaMethod { get; set; }

    public bool IsLockedOut { get; set; }

    public DateTime? LockoutUntil { get; set; }

    public int? RetryAfterSeconds { get; set; }

    public int? RemainingAttempts { get; set; }
}

public class UserLoginDto
{
    public long UserId { get; set; }

    public string FullName { get; set; } = string.Empty;

    public string UserName { get; set; } = string.Empty;

    public string Email { get; set; } = string.Empty;

    public string? Phone { get; set; }

    public long RoleId { get; set; }

    public string RoleName { get; set; } = string.Empty;

    public long? BranchId { get; set; }
}