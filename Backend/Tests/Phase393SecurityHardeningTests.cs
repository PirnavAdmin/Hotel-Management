namespace HMS.Tests;

using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using HMS.Controllers;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.IdentityModel.Tokens;

public static class Phase393SecurityHardeningTests
{
    private sealed class StubEmailService : IEmailService
    {
        public Task SendEmailAsync(
            string recipientEmail,
            string subject,
            string htmlBody,
            string plainTextBody,
            CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private static ClaimsPrincipal BuildPrincipal(long userId, string username, string role, string? sid = null)
    {
        var claims = new List<Claim>
        {
            new Claim("userId", userId.ToString()),
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim("username", username),
            new Claim(ClaimTypes.Name, username),
            new Claim(ClaimTypes.Role, role),
        };
        if (!string.IsNullOrWhiteSpace(sid))
        {
            claims.Add(new Claim("sid", sid));
        }
        return new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"));
    }

    private static int GetStatusCode(IActionResult result)
    {
        return result switch
        {
            ObjectResult obj => obj.StatusCode ?? 200,
            StatusCodeResult sc => sc.StatusCode,
            _ => 200
        };
    }

    private static JsonDocument ParseResponse(IActionResult result)
    {
        object? value = result is ObjectResult obj ? obj.Value : null;
        string json = JsonSerializer.Serialize(value);
        return JsonDocument.Parse(json);
    }

    private static string ExtractSidFromJwt(string rawJwtToken)
    {
        var jwt = new JwtSecurityTokenHandler().ReadJwtToken(rawJwtToken);
        return jwt.Claims.First(c => c.Type == "sid").Value;
    }

    private static async Task<bool> ValidateJwtSessionAsync(
        DbContextOptions<AppDbContext> dbOptions,
        IConfiguration config,
        string rawJwtToken)
    {
        var handler = new JwtSecurityTokenHandler();
        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = config["Jwt:Issuer"],
            ValidAudience = config["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Jwt:Key"]!)),
            ClockSkew = TimeSpan.Zero
        };

        ClaimsPrincipal principal;
        SecurityToken validatedToken;
        try
        {
            principal = handler.ValidateToken(rawJwtToken, parameters, out validatedToken);
        }
        catch
        {
            return false;
        }

        var services = new ServiceCollection();
        services.AddScoped(_ => new AppDbContext(dbOptions));
        await using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        var httpContext = new DefaultHttpContext { RequestServices = scope.ServiceProvider };
        var scheme = new AuthenticationScheme(JwtBearerDefaults.AuthenticationScheme, "Bearer", typeof(JwtBearerHandler));
        var ctx = new TokenValidatedContext(httpContext, scheme, new JwtBearerOptions())
        {
            Principal = principal,
            SecurityToken = validatedToken
        };

        await SessionSecurityService.ValidateStaffJwtSessionAsync(ctx);
        return ctx.Result?.Failure == null;
    }

    public static async Task<int> RunAsync(string[]? args = null)
    {
        Console.WriteLine("=======================================================================");
        Console.WriteLine("  STARTING PHASE 3.93 STAFF SECURITY, LOCKOUT & TOTP MFA TESTS");
        Console.WriteLine("=======================================================================");

        int passed = 0;
        int failed = 0;

        async Task RunTest(string name, Func<Task> test)
        {
            Console.Write($"[TEST] {name} ... ");
            try
            {
                await test();
                Console.WriteLine("PASSED");
                passed++;
            }
            catch (Exception ex)
            {
                Console.WriteLine($"FAILED: {ex.Message}");
                failed++;
            }
        }

        var dbName = $"pirnav_393_security_{Guid.NewGuid():N}";
        var dbOptions = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "PirnavSuperSecretPhase393SecurityHardeningTestKey2026!",
                ["Jwt:Issuer"] = "pirnav-test",
                ["Jwt:Audience"] = "pirnav-clients",
                ["Jwt:ExpiryMinutes"] = "60",
                ["Security:MfaEncryptionKey"] = "PirnavMfaAes256GcmKeyPhase393Testing2026!",
                ["StaffAuth:MaxFailedLoginAttempts"] = "3",
                ["StaffAuth:LockoutMinutes"] = "15",
                ["StaffAuth:LoginRateLimitPer15Minutes"] = "50",
                ["StaffAuth:AccountRateLimitPer15Minutes"] = "40",
                ["StaffAuth:MfaIssuer"] = "PIRNAV Test"
            })
            .Build();

        await using var db = new AppDbContext(dbOptions);

        var saRole = new Role { RoleId = 1, RoleName = "PlatformSuperAdmin", IsActive = true };
        var mgrRole = new Role { RoleId = 2, RoleName = "RestaurantAdmin", IsActive = true };
        db.Roles.AddRange(saRole, mgrRole);

        var org1 = new Organization { OrganizationId = 10, Name = "Harbor Hospitality", Slug = "harbor", Status = "Active" };
        var org2 = new Organization { OrganizationId = 20, Name = "Summit Dining", Slug = "summit", Status = "Active" };
        db.Organizations.AddRange(org1, org2);

        var rest1 = new Restaurant { RestaurantId = 100, OrganizationId = 10, Name = "Harbor Grill", Code = "harbor-grill", Status = "Active" };
        var rest2 = new Restaurant { RestaurantId = 200, OrganizationId = 20, Name = "Summit Plate", Code = "summit-plate", Status = "Active" };
        db.Restaurants.AddRange(rest1, rest2);

        var br1 = new Branch { BranchId = 1000, RestaurantId = 100, BranchName = "Marina", BranchCode = "marina", IsActive = true };
        var br2 = new Branch { BranchId = 2000, RestaurantId = 200, BranchName = "Hilltop", BranchCode = "hilltop", IsActive = true };
        db.Branches.AddRange(br1, br2);

        string passwordHash = BCrypt.Net.BCrypt.HashPassword("StrongPass!2026");

        var superAdmin = new User
        {
            UserId = 1,
            RoleId = 1,
            UserName = "superadmin_sec",
            FullName = "Super Admin",
            Email = "super_sec@pirnav.com",
            PasswordHash = passwordHash,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        var org1Staff = new User
        {
            UserId = 2,
            RoleId = 2,
            BranchId = 1000,
            UserName = "harbor_mgr",
            FullName = "Harbor Manager",
            Email = "mgr@harbor.test",
            PasswordHash = passwordHash,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };
        var org2Staff = new User
        {
            UserId = 3,
            RoleId = 2,
            BranchId = 2000,
            UserName = "summit_mgr",
            FullName = "Summit Manager",
            Email = "mgr@summit.test",
            PasswordHash = passwordHash,
            IsActive = true,
            CreatedAt = DateTime.UtcNow,
            UpdatedAt = DateTime.UtcNow
        };

        db.Users.AddRange(superAdmin, org1Staff, org2Staff);
        await db.SaveChangesAsync();

        var spService = new SpService(db);
        var rateLimiter = new AuthRateLimiter();
        var mfaService = new StaffMfaService(config);
        var authService = new AuthService(
            spService,
            config,
            new StubEmailService(),
            NullLogger<AuthService>.Instance,
            db,
            rateLimiter,
            mfaService);

        var loginMgmt = new LoginManagementService(spService);
        var customerAuth = new CustomerAuthService(
            db,
            spService,
            config,
            new Microsoft.Extensions.Hosting.Internal.HostingEnvironment(),
            new AuthRateLimiter(),
            new CustomerNotificationService(new StubEmailService(), NullLogger<CustomerNotificationService>.Instance),
            NullLogger<CustomerAuthService>.Instance);
        var authController = new AuthController(authService, loginMgmt, customerAuth, NullLogger<AuthController>.Instance, db);
        authController.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                Connection = { RemoteIpAddress = System.Net.IPAddress.Parse("10.10.10.1") }
            }
        };

        var superAdminCtrl = new SuperAdminController(db);
        superAdminCtrl.ControllerContext = new ControllerContext
        {
            HttpContext = new DefaultHttpContext
            {
                User = BuildPrincipal(superAdmin.UserId, superAdmin.UserName, "PlatformSuperAdmin"),
                Connection = { RemoteIpAddress = System.Net.IPAddress.Parse("10.10.10.1") }
            }
        };

        await RunTest("1. Failed login attempt tracking & audit events", async () =>
        {
            var r1 = await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org1Staff.UserName, Password = "wrong1" }, "10.0.0.5");
            if (r1.Success || r1.IsLockedOut) throw new Exception("First bad password should fail without lockout.");

            var reloaded = await db.Users.AsNoTracking().FirstAsync(u => u.UserId == org1Staff.UserId);
            if (reloaded.FailedLoginAttempts != 1 || reloaded.LastFailedLoginAt == null)
                throw new Exception($"Expected FailedLoginAttempts=1, got {reloaded.FailedLoginAttempts}");

            bool hasAudit = await db.AuditLogs.AnyAsync(a => a.UserId == org1Staff.UserId && a.Action == "LOGIN_FAILED");
            if (!hasAudit) throw new Exception("Expected LOGIN_FAILED audit log entry.");
        });

        await RunTest("2. Lockout enforcement blocks even valid password", async () =>
        {
            await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org1Staff.UserName, Password = "wrong2" }, "10.0.0.5");
            var lockRes = await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org1Staff.UserName, Password = "wrong3" }, "10.0.0.5");
            if (lockRes.Success || !lockRes.IsLockedOut || lockRes.LockoutUntil == null)
                throw new Exception("Expected account lockout on 3rd failed attempt.");

            // HTTP controller must return 423 Locked when account is locked out, even with right password
            var httpRes = await authController.Login(new LoginRequestDto { UsernameOrEmail = org1Staff.UserName, Password = "StrongPass!2026" });
            if (GetStatusCode(httpRes) != 423)
                throw new Exception($"Expected HTTP 423 Locked, got {GetStatusCode(httpRes)}.");

            bool hasLockAudit = await db.AuditLogs.AnyAsync(a => a.UserId == org1Staff.UserId && a.Action == "ACCOUNT_LOCKED");
            if (!hasLockAudit) throw new Exception("Expected ACCOUNT_LOCKED audit entry.");
        });

        await RunTest("3. Expired lockout recovers cleanly and clears counter on valid login", async () =>
        {
            var target = await db.Users.FirstAsync(u => u.UserId == org1Staff.UserId);
            target.LockoutUntil = DateTime.UtcNow.AddMinutes(-1);
            await db.SaveChangesAsync();

            var okRes = await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org1Staff.UserName, Password = "StrongPass!2026" }, "10.0.0.5", "Chrome/Test");
            if (!okRes.Success || string.IsNullOrWhiteSpace(okRes.Token))
                throw new Exception($"Expected successful recovery login, got: {okRes.Message}");

            var reloaded = await db.Users.AsNoTracking().FirstAsync(u => u.UserId == org1Staff.UserId);
            if (reloaded.FailedLoginAttempts != 0 || reloaded.LockoutUntil != null)
                throw new Exception("Expected FailedLoginAttempts and LockoutUntil to reset after recovery.");
        });

        await RunTest("4. Super Admin security overview, cross-tenant check & unlock flow", async () =>
        {
            // Lock org2Staff
            await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org2Staff.UserName, Password = "bad" }, "10.0.0.6");
            await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org2Staff.UserName, Password = "bad" }, "10.0.0.6");
            await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = org2Staff.UserName, Password = "bad" }, "10.0.0.6");

            var ovRes = await superAdminCtrl.GetSecurityOverview(organizationId: org2.OrganizationId, hours: 24);
            if (GetStatusCode(ovRes) != 200) throw new Exception("Overview API should return 200.");
            using var ovDoc = ParseResponse(ovRes);
            int lockedCount = ovDoc.RootElement.GetProperty("data").GetProperty("summary").GetProperty("currentlyLockedCount").GetInt32();
            if (lockedCount != 1) throw new Exception($"Expected 1 locked user in org2, got {lockedCount}.");

            // Cross-tenant unlock attempt (org2 user scoped under org1) must deny 403
            var crossRes = await superAdminCtrl.UnlockUserAccount(org2Staff.UserId, org1.OrganizationId, new SuperAdminUnlockUserRequestDto { Reason = "Cross-tenant probe" });
            if (GetStatusCode(crossRes) != 403)
                throw new Exception($"Expected 403 for cross-tenant unlock, got {GetStatusCode(crossRes)}.");

            // Empty reason must fail 400
            var noReasonRes = await superAdminCtrl.UnlockUserAccount(org2Staff.UserId, org2.OrganizationId, new SuperAdminUnlockUserRequestDto { Reason = "   " });
            if (GetStatusCode(noReasonRes) != 400)
                throw new Exception($"Expected 400 when unlock reason missing.");

            // Authorized org2 unlock succeeds & resets counter
            var unlockRes = await superAdminCtrl.UnlockUserAccount(org2Staff.UserId, org2.OrganizationId, new SuperAdminUnlockUserRequestDto { Reason = "Verified identity via phone" });
            if (GetStatusCode(unlockRes) != 200)
                throw new Exception($"Expected 200 unlock response, got {GetStatusCode(unlockRes)}.");

            var afterUnlock = await db.Users.AsNoTracking().FirstAsync(u => u.UserId == org2Staff.UserId);
            if (afterUnlock.FailedLoginAttempts != 0 || afterUnlock.LockoutUntil != null)
                throw new Exception("Unlock did not reset failed attempts / lockout timestamp.");

            bool hasUnlockAudit = await db.AuditLogs.AnyAsync(a => a.UserId == org2Staff.UserId && a.Action == "ACCOUNT_UNLOCKED");
            if (!hasUnlockAudit) throw new Exception("Expected ACCOUNT_UNLOCKED audit log.");
        });

        List<string> issuedRecoveryCodes = new();
        string enrolledPlainSecret = "";

        await RunTest("5. TOTP MFA enrollment, AES-GCM encryption, invalid & valid code", async () =>
        {
            var (startOk, _, startObj) = await authService.StartMfaEnrollmentAsync(superAdmin.UserId, "10.0.0.1");
            if (!startOk) throw new Exception("Failed to start MFA enrollment.");

            using var startJson = JsonDocument.Parse(JsonSerializer.Serialize(startObj));
            enrolledPlainSecret = startJson.RootElement.GetProperty("manualEntryKey").GetString()!;
            string uri = startJson.RootElement.GetProperty("otpAuthUri").GetString()!;
            if (string.IsNullOrWhiteSpace(enrolledPlainSecret) || !uri.StartsWith("otpauth://totp/", StringComparison.Ordinal))
                throw new Exception("Invalid otpauth provisioning URI.");

            var midUser = await db.Users.AsNoTracking().FirstAsync(u => u.UserId == superAdmin.UserId);
            if (midUser.MfaEnabled) throw new Exception("MFA must NOT be active until verification code succeeds.");
            if (string.IsNullOrWhiteSpace(midUser.MfaSecretEncrypted) || midUser.MfaSecretEncrypted.Contains(enrolledPlainSecret, StringComparison.Ordinal))
                throw new Exception("MFA secret must be encrypted at rest, never plaintext.");

            // Wrong TOTP fails
            var (badVerifyOk, _, _) = await authService.VerifyMfaEnrollmentAsync(superAdmin.UserId, new MfaEnrollVerifyRequestDto { Code = "000000" });
            if (badVerifyOk) throw new Exception("Invalid TOTP code should not verify enrollment.");

            // Valid TOTP activates MFA and returns 8 hashed recovery codes
            string validOtp = mfaService.ComputeTotpCode(enrolledPlainSecret, DateTime.UtcNow);
            var (okVerify, _, verifyObj) = await authService.VerifyMfaEnrollmentAsync(superAdmin.UserId, new MfaEnrollVerifyRequestDto { Code = validOtp });
            if (!okVerify) throw new Exception("Valid TOTP code failed to activate MFA.");

            using var verJson = JsonDocument.Parse(JsonSerializer.Serialize(verifyObj));
            issuedRecoveryCodes = verJson.RootElement.GetProperty("recoveryCodes").EnumerateArray().Select(e => e.GetString()!).ToList();
            if (issuedRecoveryCodes.Count != 8) throw new Exception($"Expected 8 recovery codes, got {issuedRecoveryCodes.Count}.");

            var afterUser = await db.Users.AsNoTracking().FirstAsync(u => u.UserId == superAdmin.UserId);
            if (!afterUser.MfaEnabled || afterUser.MfaEnrolledAt == null || (afterUser.MfaRecoveryCodesJson ?? "").Contains(issuedRecoveryCodes[0], StringComparison.OrdinalIgnoreCase))
                throw new Exception("Recovery codes must be stored hashed, not plaintext.");
        });

        string mfaSessionToken = "";

        await RunTest("6. MFA login challenge blocks password-only token & accepts valid TOTP", async () =>
        {
            var step1 = await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = superAdmin.UserName, Password = "StrongPass!2026" }, "10.0.0.1", "Edge/Test");
            if (step1.Success || !step1.RequiresMfa || string.IsNullOrWhiteSpace(step1.MfaChallengeToken) || !string.IsNullOrWhiteSpace(step1.Token))
                throw new Exception("MFA-enabled account must require MFA challenge before issuing JWT.");

            // Reject invalid challenge token or wrong OTP
            var badTokenRes = await authService.VerifyMfaLoginAsync(new MfaLoginVerifyRequestDto { MfaChallengeToken = "tampered.token", OtpCode = "123456" }, "10.0.0.1");
            if (badTokenRes.Success) throw new Exception("Tampered MFA challenge token must be rejected.");

            var badOtpRes = await authService.VerifyMfaLoginAsync(new MfaLoginVerifyRequestDto { MfaChallengeToken = step1.MfaChallengeToken, OtpCode = "999999" }, "10.0.0.1");
            if (badOtpRes.Success) throw new Exception("Incorrect TOTP must be rejected.");

            string validOtp = mfaService.ComputeTotpCode(enrolledPlainSecret, DateTime.UtcNow);
            var okRes = await authService.VerifyMfaLoginAsync(new MfaLoginVerifyRequestDto { MfaChallengeToken = step1.MfaChallengeToken, OtpCode = validOtp }, "10.0.0.1", "Edge/Test");
            if (!okRes.Success || string.IsNullOrWhiteSpace(okRes.Token))
                throw new Exception($"Valid TOTP MFA verification failed: {okRes.Message}");

            mfaSessionToken = okRes.Token!;
            if (!await ValidateJwtSessionAsync(dbOptions, config, mfaSessionToken))
                throw new Exception("Issued JWT failed session pipeline validation.");
        });

        string secondSessionToken = "";

        await RunTest("7. Single-use recovery code works once and rejects replay", async () =>
        {
            var step1 = await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = superAdmin.UserName, Password = "StrongPass!2026" }, "10.0.0.2", "Firefox/Test");
            if (!step1.RequiresMfa || string.IsNullOrWhiteSpace(step1.MfaChallengeToken))
                throw new Exception("Expected MFA challenge.");

            string singleCode = issuedRecoveryCodes[0];
            var recOk = await authService.VerifyMfaLoginAsync(new MfaLoginVerifyRequestDto { MfaChallengeToken = step1.MfaChallengeToken, RecoveryCode = singleCode }, "10.0.0.2", "Firefox/Test");
            if (!recOk.Success || string.IsNullOrWhiteSpace(recOk.Token))
                throw new Exception($"Unused recovery code should succeed: {recOk.Message}");

            secondSessionToken = recOk.Token!;

            // Replay same recovery code must fail
            var step1Again = await authService.LoginAsync(new LoginRequestDto { UsernameOrEmail = superAdmin.UserName, Password = "StrongPass!2026" }, "10.0.0.2");
            var replayFail = await authService.VerifyMfaLoginAsync(new MfaLoginVerifyRequestDto { MfaChallengeToken = step1Again.MfaChallengeToken!, RecoveryCode = singleCode }, "10.0.0.2");
            if (replayFail.Success)
                throw new Exception("Used recovery code must not be accepted a second time.");
        });

        await RunTest("8. MFA disable requires password + OTP and revokes other active sessions", async () =>
        {
            string currentSid = ExtractSidFromJwt(secondSessionToken);
            string validOtp = mfaService.ComputeTotpCode(enrolledPlainSecret, DateTime.UtcNow);

            var (wrongPwOk, _, _) = await authService.DisableMfaAsync(superAdmin.UserId, new MfaDisableRequestDto { Password = "WrongPassword", OtpCode = validOtp }, currentSid);
            if (wrongPwOk) throw new Exception("Disable MFA must fail with wrong password.");

            var (wrongOtpOk, _, _) = await authService.DisableMfaAsync(superAdmin.UserId, new MfaDisableRequestDto { Password = "StrongPass!2026", OtpCode = "000000" }, currentSid);
            if (wrongOtpOk) throw new Exception("Disable MFA must fail with wrong OTP.");

            var (okDisable, _, _) = await authService.DisableMfaAsync(superAdmin.UserId, new MfaDisableRequestDto { Password = "StrongPass!2026", OtpCode = validOtp }, currentSid, "10.0.0.2");
            if (!okDisable) throw new Exception("Valid password + OTP should disable MFA.");

            var disabledUser = await db.Users.AsNoTracking().FirstAsync(u => u.UserId == superAdmin.UserId);
            if (disabledUser.MfaEnabled || disabledUser.MfaSecretEncrypted != null || disabledUser.MfaRecoveryCodesJson != null)
                throw new Exception("MFA fields were not cleared upon disable.");

            // Session revocation regression: first session must now be revoked, while current session stays active
            bool firstStillValid = await ValidateJwtSessionAsync(dbOptions, config, mfaSessionToken);
            bool currentStillValid = await ValidateJwtSessionAsync(dbOptions, config, secondSessionToken);
            if (firstStillValid || !currentStillValid)
                throw new Exception("Disabling MFA should revoke other active sessions while preserving current session.");
        });

        await RunTest("9. Sliding-window rate limiting blocks flood and returns HTTP 429", async () =>
        {
            var tightConfig = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    ["Jwt:Key"] = "PirnavSuperSecretPhase393SecurityHardeningTestKey2026!",
                    ["Jwt:Issuer"] = "pirnav-test",
                    ["Jwt:Audience"] = "pirnav-clients",
                    ["StaffAuth:MaxFailedLoginAttempts"] = "10",
                    ["StaffAuth:LockoutMinutes"] = "15",
                    ["StaffAuth:LoginRateLimitPer15Minutes"] = "2",
                    ["StaffAuth:AccountRateLimitPer15Minutes"] = "10"
                })
                .Build();

            var tightAuth = new AuthService(
                spService,
                tightConfig,
                new StubEmailService(),
                NullLogger<AuthService>.Instance,
                db,
                new AuthRateLimiter(),
                new StaffMfaService(tightConfig));

            var tightCtrl = new AuthController(tightAuth, loginMgmt, customerAuth, NullLogger<AuthController>.Instance, db);
            tightCtrl.ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    Connection = { RemoteIpAddress = System.Net.IPAddress.Parse("192.168.55.99") }
                }
            };

            await tightCtrl.Login(new LoginRequestDto { UsernameOrEmail = org2Staff.UserName, Password = "bad" });
            await tightCtrl.Login(new LoginRequestDto { UsernameOrEmail = org2Staff.UserName, Password = "bad" });
            var limited = await tightCtrl.Login(new LoginRequestDto { UsernameOrEmail = org2Staff.UserName, Password = "bad" });

            if (GetStatusCode(limited) != 429)
                throw new Exception($"Expected HTTP 429 Too Many Requests on 3rd attempt, got {GetStatusCode(limited)}.");
        });

        Console.WriteLine("-----------------------------------------------------------------------");
        Console.WriteLine($"PHASE 3.93 SUMMARY: {passed} PASSED, {failed} FAILED");
        Console.WriteLine("=======================================================================");
        return failed == 0 ? 0 : 1;
    }
}
