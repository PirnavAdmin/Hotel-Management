namespace HMS.DTOs;

public class MfaEnrollVerifyRequestDto
{
    public string Code { get; set; } = string.Empty;
    public string? OtpCode { get; set; }
    public string? EnrollmentToken { get; set; }
}

public class MfaLoginVerifyRequestDto
{
    public string MfaChallengeToken { get; set; } = string.Empty;
    public string? OtpCode { get; set; }
    public string? Code { get; set; }
    public string? RecoveryCode { get; set; }
}

public class MfaDisableRequestDto
{
    public string Password { get; set; } = string.Empty;
    public string? OtpCode { get; set; }
    public string? Code { get; set; }
    public string? RecoveryCode { get; set; }
}

public class SuperAdminUnlockUserRequestDto
{
    public string Reason { get; set; } = string.Empty;
}
