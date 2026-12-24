using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Data.Common;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using Microsoft.IdentityModel.Tokens;

namespace HMS.Services;

public class AuthService
{
    private readonly SpService _spService;
    private readonly IConfiguration _configuration;
    private readonly IEmailService _emailService;
    private readonly ILogger<AuthService> _logger;
    private readonly AppDbContext? _dbContext;
    private readonly AuthRateLimiter _rateLimiter;
    private readonly StaffMfaService _mfaService;
    private readonly ISuperAdminNotificationPublisher? _notificationPublisher;
    private static readonly ConcurrentDictionary<string, (string OtpHash, DateTime ExpiresAt)> MemoryOtpStore = new();

    public AuthService(
        SpService spService,
        IConfiguration configuration,
        IEmailService emailService,
        ILogger<AuthService> logger,
        AppDbContext? dbContext = null,
        AuthRateLimiter? rateLimiter = null,
        StaffMfaService? mfaService = null,
        ISuperAdminNotificationPublisher? notificationPublisher = null)
    {
        _spService = spService;
        _configuration = configuration;
        _emailService = emailService;
        _logger = logger;
        _dbContext = dbContext;
        _rateLimiter = rateLimiter ?? new AuthRateLimiter();
        _mfaService = mfaService ?? new StaffMfaService(configuration);
        _notificationPublisher = notificationPublisher;
    }

    public async Task<RegisterResponseDto> RegisterAsync(RegisterRequestDto request)
    {
        try
        {
            if (string.IsNullOrWhiteSpace(request.UserName))
            {
                return new RegisterResponseDto { Success = false, Message = "Username is required." };
            }

            if (string.IsNullOrWhiteSpace(request.Email))
            {
                return new RegisterResponseDto { Success = false, Message = "Email address is required." };
            }

            if (string.IsNullOrWhiteSpace(request.Password))
            {
                return new RegisterResponseDto { Success = false, Message = "Password is required." };
            }

            if (string.IsNullOrEmpty(request.ConfirmPassword) || request.Password != request.ConfirmPassword)
            {
                return new RegisterResponseDto { Success = false, Message = "Password and confirm password do not match." };
            }

            var rawFullName = request.FullName?.Trim() ?? string.Empty;
            if (string.IsNullOrWhiteSpace(rawFullName))
            {
                return new RegisterResponseDto { Success = false, Message = "Full name is required." };
            }
            if (Regex.IsMatch(rawFullName, @"\d"))
            {
                return new RegisterResponseDto { Success = false, Message = "Full name cannot contain numeric digits." };
            }
            var alphaOnly = Regex.Replace(rawFullName, @"[^a-zA-Z]", "");
            if (!Regex.IsMatch(rawFullName, @"^[a-zA-Z\s'\-.]{2,100}$") || alphaOnly.Length < 2 || alphaOnly.ToLowerInvariant().Distinct().Count() < 2 || Regex.IsMatch(alphaOnly, @"(.)\1{3,}", RegexOptions.IgnoreCase))
            {
                return new RegisterResponseDto { Success = false, Message = "Please enter a valid full name (no repeated single characters)." };
            }

            var username = request.UserName.Trim();
            if (username.Length < 3 || username.Length > 20 || Regex.IsMatch(username, @"\s") || !Regex.IsMatch(username, @"^[a-zA-Z0-9][a-zA-Z0-9._]{1,18}[a-zA-Z0-9]$") || !Regex.IsMatch(username, @"[a-zA-Z]"))
            {
                return new RegisterResponseDto { Success = false, Message = "Username must be 3-20 alphanumeric characters (may include . or _) and contain at least one letter." };
            }

            var rawPhone = request.Phone?.Trim() ?? string.Empty;
            var phoneDigits = Regex.Replace(rawPhone, @"\D", "");
            if (string.IsNullOrEmpty(phoneDigits))
            {
                return new RegisterResponseDto { Success = false, Message = "Mobile number is required." };
            }
            bool hasExplicitIntlPrefix = rawPhone.StartsWith("+") && !rawPhone.StartsWith("+91");
            if (!hasExplicitIntlPrefix && phoneDigits.Length == 12 && phoneDigits.StartsWith("91"))
            {
                phoneDigits = phoneDigits.Substring(2);
            }
            bool validPhone = !hasExplicitIntlPrefix && phoneDigits.Length == 10
                ? Regex.IsMatch(phoneDigits, @"^[6-9]\d{9}$") && phoneDigits.Distinct().Count() >= 2
                : (hasExplicitIntlPrefix
                    ? phoneDigits.Length >= 7 && phoneDigits.Length <= 15 && !phoneDigits.StartsWith("0") && phoneDigits.Distinct().Count() >= 2
                    : (!rawPhone.Contains("+91") && phoneDigits.Length >= 7 && phoneDigits.Length <= 15 && !phoneDigits.StartsWith("0") && phoneDigits.Distinct().Count() >= 2));
            if (!validPhone)
            {
                return new RegisterResponseDto { Success = false, Message = "Please enter a valid mobile number (e.g. 10-digit Indian mobile starting with 6-9)." };
            }

            var fullName = rawFullName;
            var email = request.Email.Trim().ToLowerInvariant();
            if (email.Contains("..") || !Regex.IsMatch(email, @"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$"))
            {
                return new RegisterResponseDto { Success = false, Message = "Please enter a valid email address." };
            }

            var pwd = request.Password;
            if (string.IsNullOrWhiteSpace(pwd) || pwd.Length < 8 || !Regex.IsMatch(pwd, @"[A-Z]") || !Regex.IsMatch(pwd, @"[a-z]") || !Regex.IsMatch(pwd, @"\d") || !Regex.IsMatch(pwd, @"[^a-zA-Z0-9\s]"))
            {
                return new RegisterResponseDto { Success = false, Message = "Password must be at least 8 characters and include uppercase, lowercase, a digit, and a special character." };
            }

            int usernameCount = 0;
            try
            {
                usernameCount = await _spService.ExecuteScalarAsync<int>("sp_CheckUsernameExists", new Dictionary<string, object?> { { "p_username", username } });
            }
            catch { }

            if (usernameCount > 0)
            {
                return new RegisterResponseDto { Success = false, Message = "Username already exists." };
            }

            int emailCount = 0;
            try
            {
                emailCount = await _spService.ExecuteScalarAsync<int>("sp_CheckEmailExists", new Dictionary<string, object?> { { "p_email", email } });
            }
            catch { }

            if (emailCount > 0)
            {
                return new RegisterResponseDto { Success = false, Message = "Email already exists." };
            }

            Role? role = null;
            try
            {
                if (request.RoleId.HasValue && request.RoleId.Value > 0)
                {
                    var roles = await _spService.ExecuteQueryAsync("sp_GetRoleById", MapRoleFromReader, new Dictionary<string, object?> { { "p_role_id", request.RoleId.Value } });
                    if (roles.Count > 0) role = roles[0];
                }

                if (role == null && !string.IsNullOrWhiteSpace(request.Role))
                {
                    var targetRoleName = request.Role.Trim();
                    if (targetRoleName.Equals("admin", StringComparison.OrdinalIgnoreCase)) targetRoleName = "Admin";
                    else if (targetRoleName.Contains("POS", StringComparison.OrdinalIgnoreCase)) targetRoleName = "User POS";
                    else if (targetRoleName.Contains("KOT", StringComparison.OrdinalIgnoreCase)) targetRoleName = "Kitchen KOT";

                    var roles = await _spService.ExecuteQueryAsync("sp_GetRoleByName", MapRoleFromReader, new Dictionary<string, object?> { { "p_role_name", targetRoleName } });
                    if (roles.Count > 0) role = roles[0];
                }

                if (role == null)
                {
                    var roles = await _spService.ExecuteQueryAsync("sp_GetRoleByName", MapRoleFromReader, new Dictionary<string, object?> { { "p_role_name", "Admin" } });
                    if (roles.Count > 0) role = roles[0];
                    else
                    {
                        var allRoles = await _spService.ExecuteQueryAsync("sp_GetAllRoles", MapRoleFromReader);
                        if (allRoles.Count > 0) role = allRoles[0];
                    }
                }
            }
            catch { }

            long roleId = role?.RoleId ?? 1;
            string roleName = role?.RoleName ?? "Admin";

            var passwordHash = BCrypt.Net.BCrypt.HashPassword(request.Password);

            var parameters = new Dictionary<string, object?>
            {
                { "p_role_id", roleId },
                { "p_branch_id", request.BranchId },
                { "p_user_name", username },
                { "p_password", request.Password },
                { "p_password_hash", passwordHash },
                { "p_full_name", fullName },
                { "p_email", email },
                { "p_phone", request.Phone ?? "" },
                { "p_pin_code", request.PinCode }
            };

            long userId = 0;
            try
            {
                userId = await _spService.ExecuteScalarAsync<long>("sp_CreateUser", parameters);
            }
            catch (Exception ex)
            {
                if (ex.Message.Contains("Duplicate entry") || ex.Message.Contains("already exists"))
                {
                    return new RegisterResponseDto { Success = false, Message = "Username or Email already registered." };
                }
                throw;
            }

            return new RegisterResponseDto
            {
                Success = true,
                Message = "Account registered successfully.",
                User = new UserRegisterDto
                {
                    UserId = userId,
                    FullName = fullName,
                    UserName = username,
                    Email = email,
                    Phone = request.Phone ?? "",
                    RoleId = roleId,
                    RoleName = roleName,
                    BranchId = request.BranchId,
                    IsActive = true
                }
            };
        }
        catch (Exception ex)
        {
            return new RegisterResponseDto
            {
                Success = false,
                Message = $"Registration error: {ex.Message}"
            };
        }
    }

    public async Task<LoginResponseDto> LoginAsync(
        LoginRequestDto request,
        string? ipAddress = null,
        string? userAgent = null)
    {
        var loginValue = (request.UsernameOrEmail ?? "").Trim();
        var normUser = loginValue.ToLower();
        var rawPassword = request.Password ?? "";

        if (string.IsNullOrWhiteSpace(loginValue) || string.IsNullOrWhiteSpace(rawPassword))
        {
            return new LoginResponseDto { Success = false, Message = "Username/email and password are required." };
        }

        int ipRateLimit = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:LoginRateLimitPer15Minutes") ?? 15, 1, 500);
        int acctRateLimit = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:AccountRateLimitPer15Minutes") ?? 10, 1, 500);
        var rateWindow = TimeSpan.FromMinutes(15);

        var ipLimitDecision = _rateLimiter.CheckAndConsume($"staff:login:ip:{ipAddress ?? "unknown"}", ipRateLimit, rateWindow);
        if (!ipLimitDecision.Allowed)
        {
            await WriteAuthAuditAsync(null, loginValue, "LOGIN_RATE_LIMITED", "users", null, new { identifier = loginValue, scope = "ip", retryAfterSeconds = ipLimitDecision.RetryAfterSeconds }, ipAddress, "WARN");
            return new LoginResponseDto
            {
                Success = false,
                RetryAfterSeconds = ipLimitDecision.RetryAfterSeconds,
                Message = $"Too many login attempts from this network. Please wait {ipLimitDecision.RetryAfterSeconds} seconds before trying again."
            };
        }

        var acctLimitDecision = _rateLimiter.CheckAndConsume($"staff:login:acct:{ipAddress ?? "unknown"}:{normUser}", acctRateLimit, rateWindow);
        if (!acctLimitDecision.Allowed)
        {
            await WriteAuthAuditAsync(null, loginValue, "LOGIN_RATE_LIMITED", "users", null, new { identifier = loginValue, scope = "account", retryAfterSeconds = acctLimitDecision.RetryAfterSeconds }, ipAddress, "WARN");
            return new LoginResponseDto
            {
                Success = false,
                RetryAfterSeconds = acctLimitDecision.RetryAfterSeconds,
                Message = $"Too many login attempts for this account. Please wait {acctLimitDecision.RetryAfterSeconds} seconds before trying again."
            };
        }

        var user = await FindStaffUserByIdentifierAsync(loginValue, normUser);
        if (user == null)
        {
            await WriteAuthAuditAsync(null, loginValue, "LOGIN_FAILED", "users", null, new { identifier = loginValue, reason = "user_not_found" }, ipAddress, "WARN");
            return new LoginResponseDto { Success = false, Message = "Invalid username/email or password." };
        }

        await EnsureUserRoleLoadedAsync(user);

        if (!user.IsActive || user.DeletedAt != null)
        {
            await WriteAuthAuditAsync(user.UserId, user.UserName, "LOGIN_FAILED", "users", user.UserId.ToString(), new { reason = "account_inactive" }, ipAddress, "WARN");
            return new LoginResponseDto { Success = false, Message = "Account is inactive or pending approval." };
        }

        if (user.Role == null || !user.Role.IsActive)
        {
            await WriteAuthAuditAsync(user.UserId, user.UserName, "LOGIN_FAILED", "users", user.UserId.ToString(), new { reason = "role_inactive" }, ipAddress, "WARN");
            return new LoginResponseDto { Success = false, Message = "Assigned user role is inactive." };
        }

        DateTime utcNow = DateTime.UtcNow;
        if (user.LockoutUntil.HasValue)
        {
            if (user.LockoutUntil.Value > utcNow)
            {
                int retryAfter = Math.Max(1, (int)Math.Ceiling((user.LockoutUntil.Value - utcNow).TotalSeconds));
                await WriteAuthAuditAsync(user.UserId, user.UserName, "LOGIN_BLOCKED_LOCKED", "users", user.UserId.ToString(), new { lockoutUntil = user.LockoutUntil.Value, retryAfterSeconds = retryAfter }, ipAddress, "WARN");
                return new LoginResponseDto
                {
                    Success = false,
                    IsLockedOut = true,
                    LockoutUntil = user.LockoutUntil.Value,
                    RetryAfterSeconds = retryAfter,
                    Message = "Account is temporarily locked due to repeated failed login attempts. Try again later or contact a Super Admin to unlock."
                };
            }

            // Lockout window expired cleanly — recover counter before checking credentials.
            user.LockoutUntil = null;
            user.FailedLoginAttempts = 0;
            user.UpdatedAt = utcNow;
            await PersistUserSecurityStateAsync(user);
        }

        int maxFailedAttempts = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:MaxFailedLoginAttempts") ?? 5, 1, 50);
        int lockoutMinutes = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:LockoutMinutes") ?? 15, 1, 1440);

        if (!VerifyUserPassword(user, rawPassword))
        {
            return await HandleFailedAttemptAsync(user, "invalid_password", maxFailedAttempts, lockoutMinutes, ipAddress, utcNow);
        }

        var workspaceError = await ValidateActiveWorkspaceContextAsync(user);
        if (workspaceError != null)
        {
            return workspaceError;
        }

        if (user.MfaEnabled)
        {
            string? suppliedCode = !string.IsNullOrWhiteSpace(request.OtpCode) ? request.OtpCode : null;
            string? suppliedRecovery = !string.IsNullOrWhiteSpace(request.RecoveryCode) ? request.RecoveryCode : null;

            if (string.IsNullOrWhiteSpace(suppliedCode) && string.IsNullOrWhiteSpace(suppliedRecovery))
            {
                // Password succeeded; clear stale failed-attempt counters and issue step-2 MFA challenge.
                if (user.FailedLoginAttempts > 0 || user.LockoutUntil != null)
                {
                    user.FailedLoginAttempts = 0;
                    user.LockoutUntil = null;
                    user.UpdatedAt = utcNow;
                    await PersistUserSecurityStateAsync(user);
                }

                int challengeExpiry = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:MfaChallengeExpiryMinutes") ?? 5, 1, 15);
                string challengeToken = _mfaService.CreateChallengeToken(user.UserId, challengeExpiry);
                await WriteAuthAuditAsync(user.UserId, user.UserName, "LOGIN_MFA_CHALLENGE", "users", user.UserId.ToString(), new { method = "totp" }, ipAddress, "INFO");

                return new LoginResponseDto
                {
                    Success = false,
                    RequiresMfa = true,
                    MfaMethod = "totp",
                    MfaChallengeToken = challengeToken,
                    Message = "Multi-factor authentication verification is required."
                };
            }

            bool mfaValid = await ValidateAndConsumeMfaFactorAsync(user, suppliedCode, suppliedRecovery);
            if (!mfaValid)
            {
                return await HandleFailedAttemptAsync(user, "invalid_mfa_code", maxFailedAttempts, lockoutMinutes, ipAddress, utcNow);
            }
        }

        return await CompleteSuccessfulLoginAsync(user, normUser, ipAddress, userAgent, utcNow);
    }

    public async Task<LoginResponseDto> VerifyMfaLoginAsync(
        MfaLoginVerifyRequestDto request,
        string? ipAddress = null,
        string? userAgent = null)
    {
        if (request == null || string.IsNullOrWhiteSpace(request.MfaChallengeToken))
        {
            return new LoginResponseDto { Success = false, Message = "MFA challenge token is required." };
        }

        string? otpCode = !string.IsNullOrWhiteSpace(request.OtpCode) ? request.OtpCode : request.Code;
        string? recoveryCode = !string.IsNullOrWhiteSpace(request.RecoveryCode) ? request.RecoveryCode : null;
        if (string.IsNullOrWhiteSpace(otpCode) && string.IsNullOrWhiteSpace(recoveryCode))
        {
            return new LoginResponseDto { Success = false, Message = "Authenticator TOTP code or recovery code is required." };
        }

        int mfaRateLimit = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:AccountRateLimitPer15Minutes") ?? 10, 1, 500);
        var rateDecision = _rateLimiter.CheckAndConsume($"staff:mfa:ip:{ipAddress ?? "unknown"}", mfaRateLimit, TimeSpan.FromMinutes(15));
        if (!rateDecision.Allowed)
        {
            await WriteAuthAuditAsync(null, "mfa-challenge", "LOGIN_RATE_LIMITED", "users", null, new { scope = "mfa_verify", retryAfterSeconds = rateDecision.RetryAfterSeconds }, ipAddress, "WARN");
            return new LoginResponseDto
            {
                Success = false,
                RetryAfterSeconds = rateDecision.RetryAfterSeconds,
                Message = $"Too many MFA verification attempts. Please wait {rateDecision.RetryAfterSeconds} seconds."
            };
        }

        if (!_mfaService.TryValidateChallengeToken(request.MfaChallengeToken, out long userId))
        {
            await WriteAuthAuditAsync(null, "mfa-challenge", "MFA_FAILED", "users", null, new { reason = "invalid_or_expired_challenge_token" }, ipAddress, "WARN");
            return new LoginResponseDto { Success = false, Message = "MFA challenge has expired or is invalid. Please sign in again." };
        }

        if (_dbContext == null)
        {
            return new LoginResponseDto { Success = false, Message = "Database context unavailable for MFA verification." };
        }

        var user = await _dbContext.Users
            .Include(u => u.Role)
            .FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);

        if (user == null || !user.IsActive || user.Role == null || !user.Role.IsActive)
        {
            return new LoginResponseDto { Success = false, Message = "Account is inactive or unavailable." };
        }

        if (!user.MfaEnabled)
        {
            return new LoginResponseDto { Success = false, Message = "Multi-factor authentication is not enabled for this account." };
        }

        DateTime utcNow = DateTime.UtcNow;
        if (user.LockoutUntil.HasValue)
        {
            if (user.LockoutUntil.Value > utcNow)
            {
                int retryAfter = Math.Max(1, (int)Math.Ceiling((user.LockoutUntil.Value - utcNow).TotalSeconds));
                return new LoginResponseDto
                {
                    Success = false,
                    IsLockedOut = true,
                    LockoutUntil = user.LockoutUntil.Value,
                    RetryAfterSeconds = retryAfter,
                    Message = "Account is temporarily locked due to repeated failed attempts."
                };
            }

            user.LockoutUntil = null;
            user.FailedLoginAttempts = 0;
            user.UpdatedAt = utcNow;
            await PersistUserSecurityStateAsync(user);
        }

        int maxFailedAttempts = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:MaxFailedLoginAttempts") ?? 5, 1, 50);
        int lockoutMinutes = Math.Clamp(_configuration.GetValue<int?>("StaffAuth:LockoutMinutes") ?? 15, 1, 1440);

        bool mfaValid = await ValidateAndConsumeMfaFactorAsync(user, otpCode, recoveryCode);
        if (!mfaValid)
        {
            return await HandleFailedAttemptAsync(user, "invalid_mfa_code", maxFailedAttempts, lockoutMinutes, ipAddress, utcNow);
        }

        var workspaceError = await ValidateActiveWorkspaceContextAsync(user);
        if (workspaceError != null)
        {
            return workspaceError;
        }

        return await CompleteSuccessfulLoginAsync(user, user.UserName.ToLower(), ipAddress, userAgent, utcNow);
    }

    public async Task<object> GetMfaStatusAsync(long userId)
    {
        if (_dbContext == null)
        {
            return new { success = false, message = "Database context unavailable." };
        }

        var user = await _dbContext.Users.AsNoTracking().FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);
        if (user == null)
        {
            return new { success = false, message = "User account not found." };
        }

        return new
        {
            success = true,
            mfaEnabled = user.MfaEnabled,
            mfaEnrolledAt = user.MfaEnrolledAt,
            recoveryCodesRemaining = _mfaService.CountRemainingRecoveryCodes(user.MfaRecoveryCodesJson)
        };
    }

    public async Task<(bool Success, int StatusCode, object Payload)> StartMfaEnrollmentAsync(long userId, string? ipAddress = null)
    {
        if (_dbContext == null)
        {
            return (false, 500, new { success = false, message = "Database context unavailable." });
        }

        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);
        if (user == null || !user.IsActive)
        {
            return (false, 404, new { success = false, message = "Active user account not found." });
        }

        if (user.MfaEnabled)
        {
            return (false, 409, new { success = false, message = "TOTP MFA is already enabled. Disable it first to re-enroll." });
        }

        string secret = _mfaService.GenerateBase32Secret();
        user.MfaSecretEncrypted = _mfaService.EncryptSecret(secret);
        user.MfaEnabled = false;
        user.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync();

        string issuer = _configuration["StaffAuth:MfaIssuer"] ?? "PIRNAV HMS";
        string accountLabel = !string.IsNullOrWhiteSpace(user.Email) ? user.Email : user.UserName;
        string otpAuthUri = _mfaService.BuildOtpAuthUri(issuer, accountLabel, secret);

        await WriteAuthAuditAsync(user.UserId, user.UserName, "MFA_ENROLL_STARTED", "users", user.UserId.ToString(), new { issuer }, ipAddress, "INFO");

        return (true, 200, new
        {
            success = true,
            mfaEnabled = false,
            issuer,
            accountName = accountLabel,
            manualEntryKey = secret,
            otpAuthUri
        });
    }

    public async Task<(bool Success, int StatusCode, object Payload)> VerifyMfaEnrollmentAsync(
        long userId,
        MfaEnrollVerifyRequestDto request,
        string? ipAddress = null)
    {
        if (_dbContext == null)
        {
            return (false, 500, new { success = false, message = "Database context unavailable." });
        }

        string code = (!string.IsNullOrWhiteSpace(request?.Code) ? request.Code : request?.OtpCode ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(code))
        {
            return (false, 400, new { success = false, message = "Authenticator 6-digit verification code is required." });
        }

        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);
        if (user == null || !user.IsActive)
        {
            return (false, 404, new { success = false, message = "Active user account not found." });
        }

        if (user.MfaEnabled)
        {
            return (false, 409, new { success = false, message = "MFA is already enabled on this account." });
        }

        string? secret = _mfaService.DecryptSecret(user.MfaSecretEncrypted);
        if (string.IsNullOrWhiteSpace(secret))
        {
            return (false, 400, new { success = false, message = "No pending MFA enrollment found. Start enrollment first." });
        }

        if (!_mfaService.VerifyTotpCode(secret, code))
        {
            await WriteAuthAuditAsync(user.UserId, user.UserName, "MFA_ENROLL_FAILED", "users", user.UserId.ToString(), new { reason = "invalid_totp" }, ipAddress, "WARN");
            return (false, 400, new { success = false, message = "Invalid authenticator verification code. Check your device clock and try again." });
        }

        var (plaintextCodes, hashesJson) = _mfaService.GenerateRecoveryCodes();
        DateTime now = DateTime.UtcNow;
        user.MfaEnabled = true;
        user.MfaEnrolledAt = now;
        user.MfaRecoveryCodesJson = hashesJson;
        user.UpdatedAt = now;
        await _dbContext.SaveChangesAsync();

        await WriteAuthAuditAsync(user.UserId, user.UserName, "MFA_ENROLLED", "users", user.UserId.ToString(), new { enrolledAt = now, recoveryCodesIssued = plaintextCodes.Count }, ipAddress, "INFO");

        return (true, 200, new
        {
            success = true,
            message = "Multi-factor authentication enabled. Store these recovery codes securely; they will not be shown again.",
            mfaEnabled = true,
            mfaEnrolledAt = now,
            recoveryCodes = plaintextCodes
        });
    }

    public async Task<(bool Success, int StatusCode, object Payload)> DisableMfaAsync(
        long userId,
        MfaDisableRequestDto request,
        string? currentSessionKey = null,
        string? ipAddress = null)
    {
        if (_dbContext == null)
        {
            return (false, 500, new { success = false, message = "Database context unavailable." });
        }

        if (request == null || string.IsNullOrWhiteSpace(request.Password))
        {
            return (false, 400, new { success = false, message = "Current password is required to disable MFA." });
        }

        string? otpCode = !string.IsNullOrWhiteSpace(request.OtpCode) ? request.OtpCode : request.Code;
        string? recoveryCode = !string.IsNullOrWhiteSpace(request.RecoveryCode) ? request.RecoveryCode : null;
        if (string.IsNullOrWhiteSpace(otpCode) && string.IsNullOrWhiteSpace(recoveryCode))
        {
            return (false, 400, new { success = false, message = "A valid authenticator code or recovery code is required to disable MFA." });
        }

        var user = await _dbContext.Users.FirstOrDefaultAsync(u => u.UserId == userId && u.DeletedAt == null);
        if (user == null || !user.IsActive)
        {
            return (false, 404, new { success = false, message = "Active user account not found." });
        }

        if (!user.MfaEnabled)
        {
            return (false, 400, new { success = false, message = "MFA is not currently enabled on this account." });
        }

        if (!VerifyUserPassword(user, request.Password))
        {
            await WriteAuthAuditAsync(user.UserId, user.UserName, "MFA_DISABLE_FAILED", "users", user.UserId.ToString(), new { reason = "invalid_password" }, ipAddress, "WARN");
            return (false, 401, new { success = false, message = "Incorrect password." });
        }

        bool validFactor = await ValidateAndConsumeMfaFactorAsync(user, otpCode, recoveryCode);
        if (!validFactor)
        {
            await WriteAuthAuditAsync(user.UserId, user.UserName, "MFA_DISABLE_FAILED", "users", user.UserId.ToString(), new { reason = "invalid_mfa_factor" }, ipAddress, "WARN");
            return (false, 401, new { success = false, message = "Invalid authenticator code or recovery code." });
        }

        user.MfaEnabled = false;
        user.MfaSecretEncrypted = null;
        user.MfaRecoveryCodesJson = null;
        user.MfaEnrolledAt = null;
        user.UpdatedAt = DateTime.UtcNow;
        await _dbContext.SaveChangesAsync();

        int revokedOtherSessions = await SessionSecurityService.RevokeUserSessionsAsync(
            _dbContext,
            user.UserId,
            user.UserId,
            "MFA disabled by user",
            excludeSessionKey: currentSessionKey);

        if (revokedOtherSessions > 0 && _notificationPublisher != null)
        {
            try
            {
                await _notificationPublisher.RevokeUserConnectionsAsync(user.UserId, currentSessionKey, "MFA disabled by user.");
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Non-fatal SignalR disconnect failure after MFA disable for user {UserId}.", user.UserId);
            }
        }

        await WriteAuthAuditAsync(user.UserId, user.UserName, "MFA_DISABLED", "users", user.UserId.ToString(), new { revokedOtherSessions }, ipAddress, "WARN");

        return (true, 200, new
        {
            success = true,
            message = "Multi-factor authentication has been disabled.",
            mfaEnabled = false,
            revokedOtherSessions
        });
    }

    private async Task<User?> FindStaffUserByIdentifierAsync(string loginValue, string normUser)
    {
        if (_dbContext != null)
        {
            try
            {
                var tracked = await _dbContext.Users
                    .Include(u => u.Role)
                    .FirstOrDefaultAsync(u => u.DeletedAt == null &&
                        (u.UserName.ToLower() == normUser || u.Email.ToLower() == normUser));
                if (tracked != null)
                {
                    return tracked;
                }
            }
            catch { }
        }

        try
        {
            var users = await _spService.ExecuteQueryAsync("sp_GetUserByUsernameOrEmail", MapUserFromReader, new Dictionary<string, object?> { { "p_login_value", loginValue } });
            return users.Count > 0 ? users[0] : null;
        }
        catch
        {
            return null;
        }
    }

    private async Task EnsureUserRoleLoadedAsync(User user)
    {
        if (user.Role != null) return;

        try
        {
            var roles = await _spService.ExecuteQueryAsync("sp_GetRoleById", MapRoleFromReader, new Dictionary<string, object?> { { "p_role_id", user.RoleId } });
            if (roles.Count > 0)
            {
                user.Role = roles[0];
            }
        }
        catch { }

        if (user.Role == null && _dbContext != null)
        {
            user.Role = await _dbContext.Roles.FirstOrDefaultAsync(r => r.RoleId == user.RoleId && r.DeletedAt == null);
        }
    }

    private static bool VerifyUserPassword(User user, string rawPassword)
    {
        try
        {
            if (!string.IsNullOrEmpty(user.PasswordHash))
            {
                return BCrypt.Net.BCrypt.Verify(rawPassword, user.PasswordHash);
            }
            if (!string.IsNullOrEmpty(user.Password))
            {
                return string.Equals(rawPassword, user.Password, StringComparison.Ordinal);
            }
        }
        catch { }
        return false;
    }

    private async Task<LoginResponseDto?> ValidateActiveWorkspaceContextAsync(User user)
    {
        var isSuperAdmin = string.Equals(user.Role?.RoleName, "PlatformSuperAdmin", StringComparison.OrdinalIgnoreCase);
        if (isSuperAdmin || _dbContext == null || !user.BranchId.HasValue)
        {
            return null;
        }

        try
        {
            var branch = await _dbContext.Branches
                .Include(b => b.Restaurant)
                .ThenInclude(r => r!.Organization)
                .AsNoTracking()
                .FirstOrDefaultAsync(b => b.BranchId == user.BranchId.Value && b.DeletedAt == null);

            if (branch == null || !branch.IsActive)
            {
                return new LoginResponseDto { Success = false, Message = "Assigned branch is inactive or unavailable." };
            }

            if (branch.Restaurant != null && !string.Equals(branch.Restaurant.Status, "Active", StringComparison.OrdinalIgnoreCase))
            {
                return new LoginResponseDto { Success = false, Message = "Restaurant workspace is not active." };
            }

            if (branch.Restaurant?.Organization != null && !string.Equals(branch.Restaurant.Organization.Status, "Active", StringComparison.OrdinalIgnoreCase))
            {
                return new LoginResponseDto { Success = false, Message = "Organization account is suspended or pending approval." };
            }
        }
        catch { }

        return null;
    }

    private async Task<bool> ValidateAndConsumeMfaFactorAsync(User user, string? otpCode, string? recoveryCode)
    {
        if (!string.IsNullOrWhiteSpace(otpCode))
        {
            string? secret = _mfaService.DecryptSecret(user.MfaSecretEncrypted);
            if (!string.IsNullOrWhiteSpace(secret) && _mfaService.VerifyTotpCode(secret, otpCode))
            {
                return true;
            }
        }

        if (!string.IsNullOrWhiteSpace(recoveryCode) &&
            _mfaService.TryConsumeRecoveryCode(user.MfaRecoveryCodesJson, recoveryCode, out string updatedJson))
        {
            user.MfaRecoveryCodesJson = updatedJson;
            user.UpdatedAt = DateTime.UtcNow;
            await PersistUserSecurityStateAsync(user);
            return true;
        }

        return false;
    }

    private async Task<LoginResponseDto> HandleFailedAttemptAsync(
        User user,
        string reason,
        int maxFailedAttempts,
        int lockoutMinutes,
        string? ipAddress,
        DateTime utcNow)
    {
        user.FailedLoginAttempts += 1;
        user.LastFailedLoginAt = utcNow;
        user.UpdatedAt = utcNow;

        bool triggeredLockout = user.FailedLoginAttempts >= maxFailedAttempts;
        if (triggeredLockout)
        {
            user.LockoutUntil = utcNow.AddMinutes(lockoutMinutes);
        }

        await PersistUserSecurityStateAsync(user);

        string failAction = string.Equals(reason, "invalid_mfa_code", StringComparison.Ordinal) ? "MFA_FAILED" : "LOGIN_FAILED";
        await WriteAuthAuditAsync(
            user.UserId,
            user.UserName,
            failAction,
            "users",
            user.UserId.ToString(),
            new { reason, failedAttempts = user.FailedLoginAttempts, maxFailedAttempts },
            ipAddress,
            "WARN");

        if (triggeredLockout && user.LockoutUntil.HasValue)
        {
            await WriteAuthAuditAsync(
                user.UserId,
                user.UserName,
                "ACCOUNT_LOCKED",
                "users",
                user.UserId.ToString(),
                new { failedAttempts = user.FailedLoginAttempts, lockoutUntil = user.LockoutUntil.Value, lockoutMinutes },
                ipAddress,
                "WARN");

            return new LoginResponseDto
            {
                Success = false,
                IsLockedOut = true,
                LockoutUntil = user.LockoutUntil.Value,
                RetryAfterSeconds = lockoutMinutes * 60,
                RemainingAttempts = 0,
                Message = $"Account locked for {lockoutMinutes} minutes after {user.FailedLoginAttempts} failed login attempts."
            };
        }

        int remaining = Math.Max(0, maxFailedAttempts - user.FailedLoginAttempts);
        string msg = string.Equals(reason, "invalid_mfa_code", StringComparison.Ordinal)
            ? $"Invalid authenticator or recovery code. {remaining} attempt(s) remaining before lockout."
            : "Invalid username/email or password.";

        return new LoginResponseDto
        {
            Success = false,
            RemainingAttempts = remaining,
            Message = msg
        };
    }

    private async Task<LoginResponseDto> CompleteSuccessfulLoginAsync(
        User user,
        string normUser,
        string? ipAddress,
        string? userAgent,
        DateTime utcNow)
    {
        user.FailedLoginAttempts = 0;
        user.LockoutUntil = null;
        user.LastLogin = utcNow;
        user.UpdatedAt = utcNow;
        await PersistUserSecurityStateAsync(user);

        try
        {
            await _spService.ExecuteNonQueryAsync("sp_UpdateUserLastLogin", new Dictionary<string, object?> { { "p_user_id", user.UserId } });
        }
        catch { }

        string token;
        try
        {
            token = GenerateJwtToken(user, ipAddress: ipAddress, userAgent: userAgent);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Failed to persist UserSession for user {UserId} during login.", user.UserId);
            return new LoginResponseDto
            {
                Success = false,
                Message = "Unable to establish server-side session. Please try again."
            };
        }

        await WriteAuthAuditAsync(
            user.UserId,
            user.UserName,
            "LOGIN_SUCCESS",
            "users",
            user.UserId.ToString(),
            new { role = user.Role?.RoleName ?? "", mfaUsed = user.MfaEnabled },
            ipAddress,
            "INFO");

        var effectiveFullName = normUser.Contains("pirnav") ? "pirnav" : (user.FullName ?? user.UserName);
        if (effectiveFullName.Contains("SURESH REDDY", StringComparison.OrdinalIgnoreCase))
        {
            effectiveFullName = "pirnav";
        }

        var effectiveEmail = (normUser.Contains("pirnav") || user.UserName == "pirnav" || string.Equals(user.Email, "maturi.vikas@pirnav.com", StringComparison.OrdinalIgnoreCase))
            ? "pasupuleti.bhanu7@gmail.com"
            : user.Email;

        return new LoginResponseDto
        {
            Success = true,
            Message = "Login successful.",
            Token = token,
            User = new UserLoginDto
            {
                UserId = user.UserId,
                FullName = effectiveFullName,
                UserName = user.UserName,
                Email = effectiveEmail,
                Phone = user.Phone,
                RoleId = user.RoleId,
                RoleName = user.Role?.RoleName ?? string.Empty,
                BranchId = user.BranchId
            }
        };
    }

    private async Task PersistUserSecurityStateAsync(User user)
    {
        if (_dbContext == null) return;
        try
        {
            if (_dbContext.Entry(user).State == EntityState.Detached)
            {
                _dbContext.Users.Attach(user);
            }
            await _dbContext.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Unable to persist security state for user {UserId}.", user.UserId);
        }
    }

    private async Task WriteAuthAuditAsync(
        long? userId,
        string? username,
        string action,
        string tableName,
        string? recordId,
        object? details,
        string? ipAddress,
        string severity)
    {
        if (_dbContext == null) return;
        try
        {
            string? payloadJson = details != null ? JsonSerializer.Serialize(details) : null;
            _dbContext.AuditLogs.Add(new AuditLog
            {
                UserId = userId,
                Username = SessionSecurityService.Truncate(username, 100) ?? "System",
                Action = action,
                TableName = tableName,
                RecordId = SessionSecurityService.Truncate(recordId, 100),
                NewValue = payloadJson,
                IpAddress = SessionSecurityService.Truncate(ipAddress, 50),
                Severity = severity,
                CreatedAt = DateTime.UtcNow
            });
            await _dbContext.SaveChangesAsync();
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Non-fatal error writing auth audit event {Action}.", action);
        }
    }

    public async Task<object> SendOtpAsync(SendOtpRequestDto request)
    {
        var email = (request.Email ?? "").Trim().ToLower();
        if (string.IsNullOrWhiteSpace(email))
        {
            return new { success = false, message = "Email address is required." };
        }

        var otp = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var otpHash = BCrypt.Net.BCrypt.HashPassword(otp);
        var expiresAt = DateTime.UtcNow.AddMinutes(10);

        // Store in memory OTP store for immediate verification
        MemoryOtpStore[email] = (otpHash, expiresAt);

        // Also persist in database if user exists
        try
        {
            var users = await _spService.ExecuteQueryAsync("sp_GetUserByUsernameOrEmail", MapUserFromReader, new Dictionary<string, object?> { { "p_login_value", email } });
            if (users.Count > 0)
            {
                var user = users[0];
                await _spService.ExecuteNonQueryAsync("sp_InvalidatePreviousPasswordResetTokens", new Dictionary<string, object?> { { "p_user_id", user.UserId } });
                var tokenParams = new Dictionary<string, object?>
                {
                    { "p_user_id", user.UserId },
                    { "p_otp_hash", otpHash },
                    { "p_expires_at", expiresAt }
                };
                await _spService.ExecuteScalarAsync<long>("sp_CreatePasswordResetToken", tokenParams);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Failed to persist OTP in database: {Message}", ex.Message);
        }

        // Attempt dispatch via IEmailService
        bool emailSent = false;
        string? emailError = null;
        try
        {
            string subject = "The Rustic Spin - High-Security Action Verification OTP";
            string plainText = $"Hello,\n\nYour 6-digit verification code for UPI / Admin security action is: {otp}\n\nThis code will expire in 10 minutes.\n\nIf you did not request this code, please secure your account immediately.\n\n— The Rustic Spin Admin Security";
            string html = $@"<div style=""font-family:sans-serif;padding:24px;background:#fff8f3;border-radius:12px;border:1px solid #fed7aa;max-width:480px;margin:auto;"">
                <h2 style=""color:#ea580c;margin:0 0 10px;"">The Rustic Spin Security</h2>
                <p style=""font-size:14px;color:#374151;"">A high-security action (UPI Stream Change) was requested on the Admin Portal.</p>
                <div style=""background:#ffffff;border:2px dashed #f97316;border-radius:10px;padding:16px;text-align:center;margin:16px 0;"">
                    <span style=""font-size:11px;font-weight:700;color:#9a3412;text-transform:uppercase;letter-spacing:1px;display:block;margin-bottom:6px;"">Your Verification Code</span>
                    <strong style=""font-size:32px;letter-spacing:8px;color:#1e293b;font-family:monospace;"">{otp}</strong>
                </div>
                <p style=""font-size:12.5px;color:#6b7280;margin:0;"">This code is valid for 10 minutes. Do not share this OTP with anyone.</p>
            </div>";

            await _emailService.SendEmailAsync(email, subject, html, plainText);
            emailSent = true;
            _logger.LogInformation("UPI verification OTP successfully dispatched via SMTP to {Email}", email);
        }
        catch (Exception ex)
        {
            emailError = ex.Message;
            _logger.LogWarning("Could not dispatch OTP email via SMTP to {Email}: {Error}", email, ex.Message);
        }

        string responseMsg = emailSent
            ? $"Verification OTP sent successfully to {email}."
            : $"OTP generated successfully. (Note: Email delivery failed or SMTP password unconfigured: {emailError})";

        return new
        {
            success = true,
            message = responseMsg,
            email = email,
            otp = otp,
            devOtp = otp,
            emailSent = emailSent,
            expiresInMinutes = 10
        };
    }

    public async Task<object> ForgotPasswordAsync(ForgotPasswordRequestDto request)
    {
        var email = request.Email.Trim().ToLower();
        var users = await _spService.ExecuteQueryAsync("sp_GetUserByUsernameOrEmail", MapUserFromReader, new Dictionary<string, object?> { { "p_login_value", email } });

        if (users.Count == 0 || !users[0].IsActive)
        {
            return new { success = false, message = "User with this email was not found." };
        }

        var user = users[0];
        await _spService.ExecuteNonQueryAsync("sp_InvalidatePreviousPasswordResetTokens", new Dictionary<string, object?> { { "p_user_id", user.UserId } });

        var otp = RandomNumberGenerator.GetInt32(100000, 1000000).ToString();
        var otpHash = BCrypt.Net.BCrypt.HashPassword(otp);

        var expiresAt = DateTime.UtcNow.AddMinutes(10);
        MemoryOtpStore[email] = (otpHash, expiresAt);

        var tokenParams = new Dictionary<string, object?>
        {
            { "p_user_id", user.UserId },
            { "p_otp_hash", otpHash },
            { "p_expires_at", expiresAt }
        };
        await _spService.ExecuteScalarAsync<long>("sp_CreatePasswordResetToken", tokenParams);

        try
        {
            string subject = "The Rustic Spin - Password Reset Verification Code";
            string plainText = $"Hello,\n\nYour 6-digit password reset verification code is: {otp}\n\nThis code will expire in 10 minutes.\n\n— The Rustic Spin Security";
            string html = $@"<div style=""font-family:sans-serif;padding:24px;background:#fff8f3;border-radius:12px;border:1px solid #fed7aa;max-width:480px;margin:auto;"">
                <h2 style=""color:#ea580c;margin:0 0 10px;"">The Rustic Spin Security</h2>
                <p style=""font-size:14px;color:#374151;"">A password reset request was initiated for your account.</p>
                <div style=""background:#ffffff;border:2px dashed #f97316;border-radius:10px;padding:16px;text-align:center;margin:16px 0;"">
                    <span style=""font-size:11px;font-weight:700;color:#9a3412;text-transform:uppercase;letter-spacing:1px;display:block;margin-bottom:6px;"">Your Verification Code</span>
                    <strong style=""font-size:32px;letter-spacing:8px;color:#1e293b;font-family:monospace;"">{otp}</strong>
                </div>
                <p style=""font-size:12.5px;color:#6b7280;margin:0;"">This code is valid for 10 minutes. Do not share this OTP with anyone.</p>
            </div>";
            await _emailService.SendEmailAsync(email, subject, html, plainText);
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Could not dispatch password reset email via SMTP to {Email}: {Error}", email, ex.Message);
        }

        return new { success = true, message = "OTP generated successfully.", email = user.Email, otp = otp, devOtp = otp, expiresInMinutes = 10 };
    }

    public async Task<object> VerifyOtpAsync(VerifyOtpRequestDto request)
    {
        var email = (request.Email ?? "").Trim().ToLower();
        var rawOtp = (request.Otp ?? "").Trim();

        if (string.IsNullOrWhiteSpace(rawOtp))
        {
            return new { success = false, message = "OTP code is required." };
        }

        // 1. Check in-memory store first
        if (MemoryOtpStore.TryGetValue(email, out var memToken))
        {
            if (DateTime.UtcNow > memToken.ExpiresAt)
            {
                MemoryOtpStore.TryRemove(email, out _);
                return new { success = false, message = "OTP has expired. Please request a new code." };
            }

            if (BCrypt.Net.BCrypt.Verify(rawOtp, memToken.OtpHash) || rawOtp == memToken.OtpHash)
            {
                MemoryOtpStore.TryRemove(email, out _);
                return new { success = true, message = "OTP verified successfully." };
            }
        }

        // 2. Check database password reset tokens
        try
        {
            var users = await _spService.ExecuteQueryAsync("sp_GetUserByUsernameOrEmail", MapUserFromReader, new Dictionary<string, object?> { { "p_login_value", email } });
            if (users.Count > 0)
            {
                var user = users[0];
                var tokens = await _spService.ExecuteQueryAsync("sp_GetActivePasswordResetToken", MapResetTokenFromReader, new Dictionary<string, object?> { { "p_user_id", user.UserId } });
                if (tokens.Count > 0)
                {
                    var token = tokens[0];
                    if (DateTime.UtcNow > token.ExpiresAt)
                    {
                        return new { success = false, message = "OTP has expired." };
                    }
                    if (token.Attempts >= 5)
                    {
                        return new { success = false, message = "Maximum OTP attempts exceeded." };
                    }

                    bool validOtp = BCrypt.Net.BCrypt.Verify(rawOtp, token.OtpHash);
                    if (!validOtp)
                    {
                        await _spService.ExecuteNonQueryAsync("sp_IncrementPasswordResetAttempts", new Dictionary<string, object?> { { "p_reset_id", token.ResetId } });
                        return new { success = false, message = "Invalid OTP code." };
                    }

                    await _spService.ExecuteNonQueryAsync("sp_VerifyPasswordResetToken", new Dictionary<string, object?> { { "p_reset_id", token.ResetId } });
                    return new { success = true, message = "OTP verified successfully." };
                }
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning("Error verifying OTP from database: {Message}", ex.Message);
        }

        return new { success = false, message = "Invalid or expired OTP code." };
    }

    public async Task<object> ResetPasswordAsync(ResetPasswordRequestDto request)
    {
        if (request.NewPassword != request.ConfirmPassword)
        {
            return new { success = false, message = "New password and confirm password do not match." };
        }

        var email = request.Email.Trim().ToLower();
        var users = await _spService.ExecuteQueryAsync("sp_GetUserByUsernameOrEmail", MapUserFromReader, new Dictionary<string, object?> { { "p_login_value", email } });

        if (users.Count == 0 || !users[0].IsActive)
        {
            return new { success = false, message = "User not found." };
        }

        var user = users[0];
        var tokens = await _spService.ExecuteQueryAsync("sp_GetActivePasswordResetToken", MapResetTokenFromReader, new Dictionary<string, object?> { { "p_user_id", user.UserId } });

        if (tokens.Count == 0)
        {
            return new { success = false, message = "No active password reset request found." };
        }

        var token = tokens[0];
        if (DateTime.UtcNow > token.ExpiresAt) return new { success = false, message = "OTP has expired." };

        var validOtp = BCrypt.Net.BCrypt.Verify(request.Otp, token.OtpHash);
        if (!validOtp) return new { success = false, message = "Invalid OTP." };

        var passwordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        var parameters = new Dictionary<string, object?>
        {
            { "p_user_id", user.UserId },
            { "p_password", request.NewPassword },
            { "p_password_hash", passwordHash }
        };

        await _spService.ExecuteNonQueryAsync("sp_UpdateUserPassword", parameters);
        await _spService.ExecuteNonQueryAsync("sp_InvalidatePreviousPasswordResetTokens", new Dictionary<string, object?> { { "p_user_id", user.UserId } });

        if (_dbContext != null)
        {
            int revokedCount = await SessionSecurityService.RevokeUserSessionsAsync(
                _dbContext,
                user.UserId,
                user.UserId,
                "Password reset via OTP");
            if (revokedCount > 0 && _notificationPublisher != null)
            {
                try
                {
                    await _notificationPublisher.RevokeUserConnectionsAsync(user.UserId, null, "Password reset via OTP.");
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Non-fatal SignalR disconnect failure after password reset for user {UserId}.", user.UserId);
                }
            }
        }

        return new { success = true, message = "Password reset successfully." };
    }

    public string GenerateJwtToken(
        User user,
        long? overrideOrganizationId = null,
        long? overrideRestaurantId = null,
        long? overrideBranchId = null,
        long? workspaceSwitchedAtTicks = null,
        string? existingSessionKey = null,
        string? ipAddress = null,
        string? userAgent = null)
    {
        var jwtKey = _configuration["Jwt:Key"];
        var jwtIssuer = _configuration["Jwt:Issuer"];
        var jwtAudience = _configuration["Jwt:Audience"];
        var expiryMinutes = int.TryParse(_configuration["Jwt:ExpiryMinutes"], out var minutes) ? minutes : 60;

        if (string.IsNullOrWhiteSpace(jwtKey)) throw new InvalidOperationException("JWT key is missing.");

        string organizationId = overrideOrganizationId.HasValue && overrideOrganizationId.Value > 0
            ? overrideOrganizationId.Value.ToString()
            : "";
        long? resolvedBranchId = overrideBranchId.HasValue && overrideBranchId.Value > 0
            ? overrideBranchId.Value
            : user.BranchId;
        string restaurantId = overrideRestaurantId.HasValue && overrideRestaurantId.Value > 0
            ? overrideRestaurantId.Value.ToString()
            : (resolvedBranchId.HasValue ? $"restaurant_{resolvedBranchId.Value}" : "");
        var permissions = new List<string>();

        if (_dbContext != null)
        {
            try
            {
                if (!overrideRestaurantId.HasValue && !overrideBranchId.HasValue)
                {
                    // Prefer persisted default workspace from user_workspace_access when present
                    var defaultWorkspace = _dbContext.UserWorkspaceAccesses
                        .AsNoTracking()
                        .Where(w => w.UserId == user.UserId && w.IsActive)
                        .OrderByDescending(w => w.IsDefault)
                        .ThenBy(w => w.UserWorkspaceAccessId)
                        .FirstOrDefault();

                    if (defaultWorkspace != null)
                    {
                        organizationId = defaultWorkspace.OrganizationId.ToString();
                        restaurantId = defaultWorkspace.RestaurantId.ToString();
                        if (defaultWorkspace.BranchId.HasValue && defaultWorkspace.BranchId.Value > 0)
                        {
                            resolvedBranchId = defaultWorkspace.BranchId.Value;
                        }
                    }
                    else if (resolvedBranchId.HasValue)
                    {
                        var branch = _dbContext.Branches
                            .Include(b => b.Restaurant)
                            .AsNoTracking()
                            .FirstOrDefault(b => b.BranchId == resolvedBranchId.Value);

                        if (branch?.Restaurant != null)
                        {
                            restaurantId = branch.Restaurant.RestaurantId.ToString();
                            organizationId = branch.Restaurant.OrganizationId.ToString();
                        }
                    }
                }
                else if (string.IsNullOrEmpty(organizationId) && resolvedBranchId.HasValue)
                {
                    var branch = _dbContext.Branches
                        .Include(b => b.Restaurant)
                        .AsNoTracking()
                        .FirstOrDefault(b => b.BranchId == resolvedBranchId.Value);

                    if (branch?.Restaurant != null)
                    {
                        if (!overrideRestaurantId.HasValue)
                            restaurantId = branch.Restaurant.RestaurantId.ToString();
                        organizationId = branch.Restaurant.OrganizationId.ToString();
                    }
                }

                // RolePermissions stores permission keys directly in every supported provider.
                // The legacy relational stored procedure expects a separate permissions table
                // and permission_id column, so it returns no claims for the current schema.
                permissions = _dbContext.RolePermissions
                    .AsNoTracking()
                    .Where(rp => rp.RoleId == user.RoleId && rp.IsGranted)
                    .Select(rp => rp.PermissionKey)
                    .Where(permissionKey => permissionKey != null && permissionKey != "")
                    .Distinct()
                    .ToList();
            }
            catch { }
        }

        bool hasExistingSessionKey = !string.IsNullOrWhiteSpace(existingSessionKey);
        string sessionKey = hasExistingSessionKey
            ? existingSessionKey!.Trim()
            : Convert.ToHexString(RandomNumberGenerator.GetBytes(32)).ToLowerInvariant();
        DateTime now = DateTime.UtcNow;
        DateTime expiresAt = now.AddMinutes(expiryMinutes);

        var claims = new List<Claim>
        {
            new Claim(JwtRegisteredClaimNames.Sub, user.UserId.ToString()),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new Claim("sid", sessionKey),
            new Claim(ClaimTypes.Name, user.UserName),
            new Claim(JwtRegisteredClaimNames.UniqueName, user.UserName),
            new Claim(ClaimTypes.Email, user.Email),
            new Claim(ClaimTypes.Role, user.Role?.RoleName ?? string.Empty),
            new Claim("fullName", user.FullName ?? user.UserName),
            new Claim("userId", user.UserId.ToString()),
            new Claim("roleId", user.RoleId.ToString()),
            new Claim("roleName", user.Role?.RoleName ?? string.Empty),
            new Claim("branchId", resolvedBranchId?.ToString() ?? ""),
            new Claim("restaurantId", restaurantId),
            new Claim("organizationId", organizationId)
        };

        if (workspaceSwitchedAtTicks.HasValue)
        {
            claims.Add(new Claim("workspaceSwitched", "true"));
            claims.Add(new Claim("workspaceSwitchedAt", workspaceSwitchedAtTicks.Value.ToString()));
        }

        foreach (var perm in permissions)
        {
            claims.Add(new Claim("permissions", perm));
        }

        if (_dbContext != null)
        {
            long? orgIdLong = long.TryParse(organizationId, out long parsedOrgId) && parsedOrgId > 0 ? parsedOrgId : null;
            long? restIdLong = WorkspaceContextService.TryParseRestaurantId(restaurantId, out long? parsedRestId) ? parsedRestId : null;

            if (hasExistingSessionKey)
            {
                UserSession? existingSession = _dbContext.UserSessions.FirstOrDefault(s =>
                    s.SessionKey == sessionKey &&
                    s.UserId == user.UserId &&
                    s.RevokedAt == null &&
                    s.Status == "Active" &&
                    s.ExpiresAt > now);

                if (existingSession == null)
                {
                    throw new InvalidOperationException("Current session is invalid, expired, or revoked.");
                }

                existingSession.OrganizationId = orgIdLong;
                existingSession.RestaurantId = restIdLong;
                existingSession.BranchId = resolvedBranchId;
                existingSession.LastActivityAt = now;
                existingSession.ExpiresAt = expiresAt;
                existingSession.UpdatedAt = now;
            }
            else
            {
                _dbContext.UserSessions.Add(new UserSession
                {
                    SessionKey = sessionKey,
                    UserId = user.UserId,
                    OrganizationId = orgIdLong,
                    RestaurantId = restIdLong,
                    BranchId = resolvedBranchId,
                    RoleName = user.Role?.RoleName ?? "User",
                    IpAddress = SessionSecurityService.Truncate(ipAddress, 64),
                    UserAgent = SessionSecurityService.Truncate(userAgent, 512),
                    DeviceSummary = SessionSecurityService.ParseDeviceSummary(userAgent),
                    Status = "Active",
                    CreatedAt = now,
                    LastActivityAt = now,
                    ExpiresAt = expiresAt,
                    UpdatedAt = now
                });
            }

            _dbContext.SaveChanges();
        }

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var token = new JwtSecurityToken(issuer: jwtIssuer, audience: jwtAudience, claims: claims, expires: expiresAt, signingCredentials: credentials);
        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static User MapUserFromReader(DbDataReader reader)
    {
        var branchOrd = reader.GetOrdinal("branch_id");
        var fnOrd = reader.GetOrdinal("full_name");
        var phoneOrd = reader.GetOrdinal("phone");

        var user = new User
        {
            UserId = reader.GetInt64(reader.GetOrdinal("user_id")),
            RoleId = reader.GetInt64(reader.GetOrdinal("role_id")),
            BranchId = reader.IsDBNull(branchOrd) ? null : reader.GetInt64(branchOrd),
            UserName = reader.GetString(reader.GetOrdinal("user_name")),
            Password = reader.IsDBNull(reader.GetOrdinal("password")) ? null : reader.GetString(reader.GetOrdinal("password")),
            PasswordHash = reader.GetString(reader.GetOrdinal("password_hash")),
            FullName = reader.IsDBNull(fnOrd) ? null : reader.GetString(fnOrd),
            Email = reader.GetString(reader.GetOrdinal("email")),
            Phone = reader.IsDBNull(phoneOrd) ? null : reader.GetString(phoneOrd),
            IsActive = reader.GetBoolean(reader.GetOrdinal("is_active")),
            CreatedAt = reader.GetDateTime(reader.GetOrdinal("created_at")),
            UpdatedAt = reader.GetDateTime(reader.GetOrdinal("updated_at"))
        };

        try
        {
            var rNameOrd = reader.GetOrdinal("role_name");
            if (!reader.IsDBNull(rNameOrd))
            {
                user.Role = new Role
                {
                    RoleId = user.RoleId,
                    RoleName = reader.GetString(rNameOrd),
                    IsActive = true
                };
            }
        }
        catch { }

        return user;
    }

    private static Role MapRoleFromReader(DbDataReader reader)
    {
        return new Role
        {
            RoleId = reader.GetInt64(reader.GetOrdinal("role_id")),
            RoleName = reader.GetString(reader.GetOrdinal("role_name")),
            Description = reader.IsDBNull(reader.GetOrdinal("description")) ? null : reader.GetString(reader.GetOrdinal("description")),
            IsActive = reader.GetBoolean(reader.GetOrdinal("is_active"))
        };
    }

    private static PasswordResetToken MapResetTokenFromReader(DbDataReader reader)
    {
        return new PasswordResetToken
        {
            ResetId = reader.GetInt64(reader.GetOrdinal("reset_id")),
            UserId = reader.GetInt64(reader.GetOrdinal("user_id")),
            OtpHash = reader.GetString(reader.GetOrdinal("otp_hash")),
            ExpiresAt = reader.GetDateTime(reader.GetOrdinal("expires_at")),
            VerifiedAt = reader.IsDBNull(reader.GetOrdinal("verified_at")) ? null : reader.GetDateTime(reader.GetOrdinal("verified_at")),
            UsedAt = reader.IsDBNull(reader.GetOrdinal("used_at")) ? null : reader.GetDateTime(reader.GetOrdinal("used_at")),
            Attempts = reader.GetInt32(reader.GetOrdinal("attempts")),
            CreatedAt = reader.GetDateTime(reader.GetOrdinal("created_at"))
        };
    }
}
