namespace HMS.Tests;

using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Reflection;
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
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.IdentityModel.Tokens;

public static class Phase379SessionSecurityTests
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

    private static ClaimsPrincipal BuildPrincipal(long userId, string username, string role, string? sid = null, bool authenticated = true)
    {
        if (!authenticated)
        {
            return new ClaimsPrincipal(new ClaimsIdentity());
        }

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

    private static async Task<(bool Valid, string? FailureReason)> ValidateJwtThroughPipelineAsync(
        DbContextOptions<AppDbContext> dbOptions,
        IConfiguration config,
        string rawJwtToken)
    {
        string jwtKey = config["Jwt:Key"]!;
        var handler = new JwtSecurityTokenHandler();
        var parameters = new TokenValidationParameters
        {
            ValidateIssuer = true,
            ValidateAudience = true,
            ValidateLifetime = true,
            ValidateIssuerSigningKey = true,
            ValidIssuer = config["Jwt:Issuer"],
            ValidAudience = config["Jwt:Audience"],
            IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
            ClockSkew = TimeSpan.Zero
        };

        ClaimsPrincipal principal;
        SecurityToken validatedToken;
        try
        {
            principal = handler.ValidateToken(rawJwtToken, parameters, out validatedToken);
        }
        catch (Exception ex)
        {
            return (false, ex.Message);
        }

        var services = new ServiceCollection();
        services.AddScoped(_ => new AppDbContext(dbOptions));
        await using var provider = services.BuildServiceProvider();
        using var scope = provider.CreateScope();
        var httpContext = new DefaultHttpContext { RequestServices = scope.ServiceProvider };

        var scheme = new AuthenticationScheme(JwtBearerDefaults.AuthenticationScheme, "Bearer", typeof(JwtBearerHandler));
        var options = new JwtBearerOptions();
        var ctx = new TokenValidatedContext(httpContext, scheme, options)
        {
            Principal = principal,
            SecurityToken = validatedToken
        };

        await SessionSecurityService.ValidateStaffJwtSessionAsync(ctx);
        if (ctx.Result != null && ctx.Result.Failure != null)
        {
            return (false, ctx.Result.Failure.Message);
        }
        return (true, null);
    }

    public static async Task<int> RunAsync(string[]? args = null)
    {
        Console.WriteLine("=======================================================================");
        Console.WriteLine("  STARTING PHASE 3.79 SESSION MANAGEMENT & JWT REVOCATION TESTS");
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

        var dbName = $"pirnav_379_sessions_{Guid.NewGuid():N}";
        var dbOptions = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        var config = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Jwt:Key"] = "PirnavSuperSecretPhase379SessionSecurityTestKey2026!",
                ["Jwt:Issuer"] = "pirnav-test",
                ["Jwt:Audience"] = "pirnav-clients",
                ["Jwt:ExpiryMinutes"] = "60",
            })
            .Build();

        await using var db = new AppDbContext(dbOptions);

        var saRole = new Role { RoleId = 10, RoleName = "PlatformSuperAdmin", IsActive = true };
        var ownerRole = new Role { RoleId = 11, RoleName = "RestaurantOwner", IsActive = true };
        db.Roles.AddRange(saRole, ownerRole);

        var org1 = new Organization { OrganizationId = 1, Name = "Coastal Group", Slug = "coastal", Status = "Active" };
        var org2 = new Organization { OrganizationId = 2, Name = "Urban Bistro", Slug = "urban", Status = "Active" };
        db.Organizations.AddRange(org1, org2);

        var rest1 = new Restaurant { RestaurantId = 10, OrganizationId = 1, Name = "Coastal Spice", Code = "coastal-spice", Status = "Active" };
        var rest2 = new Restaurant { RestaurantId = 20, OrganizationId = 2, Name = "Urban Wok", Code = "urban-wok", Status = "Active" };
        db.Restaurants.AddRange(rest1, rest2);

        var br1 = new Branch { BranchId = 100, RestaurantId = 10, BranchName = "Jubilee", BranchCode = "jubilee", IsActive = true };
        var br2 = new Branch { BranchId = 200, RestaurantId = 20, BranchName = "Indiranagar", BranchCode = "indira", IsActive = true };
        db.Branches.AddRange(br1, br2);

        var saUser = new User
        {
            UserId = 99,
            RoleId = 10,
            UserName = "platform_root",
            FullName = "Platform Root",
            Email = "root@pirnav.test",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("RootPass#2026"),
            IsActive = true,
            Role = saRole
        };
        var owner1 = new User
        {
            UserId = 101,
            RoleId = 11,
            BranchId = 100,
            UserName = "owner_coastal",
            FullName = "Ananya Rao",
            Email = "ananya@coastal.test",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("OwnerPass#2026"),
            IsActive = true,
            Role = ownerRole
        };
        var owner2 = new User
        {
            UserId = 102,
            RoleId = 11,
            BranchId = 200,
            UserName = "owner_urban",
            FullName = "Vikram Mehta",
            Email = "vikram@urban.test",
            PasswordHash = BCrypt.Net.BCrypt.HashPassword("UrbanPass#2026"),
            IsActive = true,
            Role = ownerRole
        };
        db.Users.AddRange(saUser, owner1, owner2);
        db.UserWorkspaceAccesses.AddRange(
            new UserWorkspaceAccess { UserWorkspaceAccessId = 1, UserId = 101, OrganizationId = 1, RestaurantId = 10, BranchId = 100, ScopeRole = "RestaurantOwner", IsDefault = true, IsActive = true },
            new UserWorkspaceAccess { UserWorkspaceAccessId = 2, UserId = 102, OrganizationId = 2, RestaurantId = 20, BranchId = 200, ScopeRole = "RestaurantOwner", IsDefault = true, IsActive = true }
        );
        await db.SaveChangesAsync();

        var sp = new SpService(db);
        var authService = new AuthService(sp, config, new StubEmailService(), NullLogger<AuthService>.Instance, db);
        var loginMgmt = new LoginManagementService(sp);
        var custAuth = new CustomerAuthService(db, sp, config, new Microsoft.Extensions.Hosting.Internal.HostingEnvironment(), new AuthRateLimiter(), new CustomerNotificationService(new StubEmailService(), NullLogger<CustomerNotificationService>.Instance), NullLogger<CustomerAuthService>.Instance);

        string saToken = string.Empty;
        string owner1TokenA = string.Empty;
        string owner1TokenB = string.Empty;
        string owner2Token = string.Empty;
        long owner1SessionAId = 0;
        long owner1SessionBId = 0;
        long owner2SessionId = 0;
        long expiredSessionId = 0;
        string expiredJwt = string.Empty;

        SuperAdminController CreateSaController(string? currentSid = null) => new SuperAdminController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = BuildPrincipal(99, "platform_root", "PlatformSuperAdmin", currentSid)
                }
            }
        };

        await RunTest("Login creates persisted UserSession with sid claim, IP, and parsed device summary", async () =>
        {
            var saLogin = await authService.LoginAsync(
                new LoginRequestDto { UsernameOrEmail = "platform_root", Password = "RootPass#2026" },
                "203.0.113.10",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/125.0.0.0 Safari/537.36");
            if (!saLogin.Success || string.IsNullOrWhiteSpace(saLogin.Token))
                throw new Exception("Super Admin login failed.");
            saToken = saLogin.Token;

            var login1A = await authService.LoginAsync(
                new LoginRequestDto { UsernameOrEmail = "owner_coastal", Password = "OwnerPass#2026" },
                "198.51.100.21",
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Edg/125.0.0.0");
            var login1B = await authService.LoginAsync(
                new LoginRequestDto { UsernameOrEmail = "owner_coastal", Password = "OwnerPass#2026" },
                "198.51.100.22",
                "Mozilla/5.0 (X11; Linux x86_64) Gecko/20100101 Firefox/126.0");
            var login2 = await authService.LoginAsync(
                new LoginRequestDto { UsernameOrEmail = "owner_urban", Password = "UrbanPass#2026" },
                "198.51.100.55",
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/125.0.0.0");

            if (!login1A.Success || !login1B.Success || !login2.Success)
                throw new Exception("Owner logins failed.");

            owner1TokenA = login1A.Token!;
            owner1TokenB = login1B.Token!;
            owner2Token = login2.Token!;

            var jwt1A = new JwtSecurityTokenHandler().ReadJwtToken(owner1TokenA);
            string? sid1A = jwt1A.Claims.FirstOrDefault(c => c.Type == "sid")?.Value;
            if (string.IsNullOrWhiteSpace(sid1A) || sid1A.Length != 64)
                throw new Exception($"Expected 64-char cryptographically secure sid claim, got '{sid1A}'.");

            var s1A = await db.UserSessions.FirstAsync(s => s.SessionKey == sid1A);
            owner1SessionAId = s1A.UserSessionId;
            if (s1A.DeviceSummary != "Edge on macOS" || s1A.IpAddress != "198.51.100.21" || s1A.OrganizationId != 1)
                throw new Exception($"Unexpected session metadata: {s1A.DeviceSummary}, {s1A.IpAddress}, org={s1A.OrganizationId}");
            if (Math.Abs((jwt1A.ValidTo - s1A.ExpiresAt).TotalSeconds) > 2)
                throw new Exception($"JWT expiry ({jwt1A.ValidTo:O}) and persisted UserSession.ExpiresAt ({s1A.ExpiresAt:O}) diverged.");

            var jwt1B = new JwtSecurityTokenHandler().ReadJwtToken(owner1TokenB);
            string sid1B = jwt1B.Claims.First(c => c.Type == "sid").Value;
            owner1SessionBId = (await db.UserSessions.FirstAsync(s => s.SessionKey == sid1B)).UserSessionId;

            var jwt2 = new JwtSecurityTokenHandler().ReadJwtToken(owner2Token);
            string sid2 = jwt2.Claims.First(c => c.Type == "sid").Value;
            owner2SessionId = (await db.UserSessions.FirstAsync(s => s.SessionKey == sid2)).UserSessionId;
        });

        await RunTest("Listing, filtering, pagination, and session details expose safe metadata without tokens/hashes", async () =>
        {
            // Seed an expired session for filtering/expiration tests
            expiredJwt = authService.GenerateJwtToken(owner1, ipAddress: "198.51.100.99", userAgent: "curl/8.4.0");
            var expiredSid = new JwtSecurityTokenHandler().ReadJwtToken(expiredJwt).Claims.First(c => c.Type == "sid").Value;
            var expiredEntity = await db.UserSessions.FirstAsync(s => s.SessionKey == expiredSid);
            expiredEntity.ExpiresAt = DateTime.UtcNow.AddMinutes(-5);
            await db.SaveChangesAsync();
            expiredSessionId = expiredEntity.UserSessionId;

            var saJwt = new JwtSecurityTokenHandler().ReadJwtToken(saToken);
            string saSid = saJwt.Claims.First(c => c.Type == "sid").Value;
            var ctrl = CreateSaController(saSid);

            var listRes = await ctrl.GetSessions(page: 1, pageSize: 2);
            if (GetStatusCode(listRes) != 200) throw new Exception("GetSessions failed.");
            string rawJson = JsonSerializer.Serialize(((ObjectResult)listRes).Value);
            if (rawJson.Contains(saToken, StringComparison.Ordinal) ||
                rawJson.Contains(owner1TokenA, StringComparison.Ordinal) ||
                rawJson.Contains("PasswordHash", StringComparison.OrdinalIgnoreCase))
            {
                throw new Exception("Sensitive token or password hash leaked in GetSessions response.");
            }

            using (var doc = JsonDocument.Parse(rawJson))
            {
                var data = doc.RootElement.GetProperty("data");
                if (data.GetProperty("totalCount").GetInt32() != 5)
                    throw new Exception($"Expected 5 total sessions, got {data.GetProperty("totalCount").GetInt32()}");
                if (data.GetProperty("activeCount").GetInt32() != 4 || data.GetProperty("expiredCount").GetInt32() != 1)
                    throw new Exception("Unexpected active/expired session counts.");
                if (data.GetProperty("totalPages").GetInt32() != 3)
                    throw new Exception("Unexpected pagination totalPages.");
            }

            var page2 = await ctrl.GetSessions(page: 2, pageSize: 2);
            using var p1Doc = ParseResponse(listRes);
            using var p2Doc = ParseResponse(page2);
            var p1Ids = p1Doc.RootElement.GetProperty("data").GetProperty("items").EnumerateArray().Select(x => x.GetProperty("sessionId").GetInt64()).ToHashSet();
            var p2Ids = p2Doc.RootElement.GetProperty("data").GetProperty("items").EnumerateArray().Select(x => x.GetProperty("sessionId").GetInt64()).ToHashSet();
            if (p1Ids.Count != 2 || p2Ids.Count != 2 || p1Ids.Overlaps(p2Ids))
                throw new Exception("Session pagination overlapped or returned wrong count.");

            var expiredFilter = await ctrl.GetSessions(status: "Expired");
            using (var expDoc = ParseResponse(expiredFilter))
            {
                var items = expDoc.RootElement.GetProperty("data").GetProperty("items");
                if (items.GetArrayLength() != 1 || items[0].GetProperty("sessionId").GetInt64() != expiredSessionId)
                    throw new Exception("Expired status filter did not return expected session.");
            }

            var detailRes = await ctrl.GetSessionById(owner1SessionAId);
            if (GetStatusCode(detailRes) != 200) throw new Exception("GetSessionById failed.");
            using (var detDoc = ParseResponse(detailRes))
            {
                if (detDoc.RootElement.GetProperty("data").GetProperty("deviceSummary").GetString() != "Edge on macOS")
                    throw new Exception("Session detail missing deviceSummary.");
            }
        });

        await RunTest("Individual session revocation enforces reason, updates audit metadata, and immediately rejects revoked JWT", async () =>
        {
            var ctrl = CreateSaController();

            // Active token succeeds before revocation
            var preCheck = await ValidateJwtThroughPipelineAsync(dbOptions, config, owner1TokenA);
            if (!preCheck.Valid) throw new Exception($"Active JWT should pass validation before revocation: {preCheck.FailureReason}");

            var emptyReason = await ctrl.RevokeSession(owner1SessionAId, new SuperAdminController.SessionRevokeDto { Reason = " " });
            if (GetStatusCode(emptyReason) != 400) throw new Exception($"Expected 400 for missing revocation reason, got {GetStatusCode(emptyReason)}");

            var revokeRes = await ctrl.RevokeSession(owner1SessionAId, new SuperAdminController.SessionRevokeDto
            {
                Reason = "Suspicious unrecognized workstation"
            });
            if (GetStatusCode(revokeRes) != 200) throw new Exception($"Expected 200 on RevokeSession, got {GetStatusCode(revokeRes)}");

            using (var doc = ParseResponse(revokeRes))
            {
                var data = doc.RootElement.GetProperty("data");
                if (data.GetProperty("status").GetString() != "Revoked" ||
                    data.GetProperty("revokedByUserId").GetInt64() != 99 ||
                    data.GetProperty("revocationReason").GetString() != "Suspicious unrecognized workstation")
                {
                    throw new Exception("Revocation metadata not recorded.");
                }
            }

            // CRITICAL: Revoked JWT MUST now fail pipeline validation
            var postCheck = await ValidateJwtThroughPipelineAsync(dbOptions, config, owner1TokenA);
            if (postCheck.Valid) throw new Exception("CRITICAL FAILURE: Revoked JWT was still accepted!");

            // Duplicate revocation returns 409 Conflict
            var dupRevoke = await ctrl.RevokeSession(owner1SessionAId, new SuperAdminController.SessionRevokeDto { Reason = "Retry" });
            if (GetStatusCode(dupRevoke) != 409) throw new Exception($"Expected 409 on already-revoked session, got {GetStatusCode(dupRevoke)}");

            // Expired session JWT is also rejected
            var expiredCheck = await ValidateJwtThroughPipelineAsync(dbOptions, config, expiredJwt);
            if (expiredCheck.Valid) throw new Exception("Expired session JWT should be rejected.");
        });

        await RunTest("Revoke-all sessions for user revokes remaining active sessions while leaving other users active", async () =>
        {
            var ctrl = CreateSaController();
            var revokeAll = await ctrl.RevokeAllUserSessions(101, new SuperAdminController.RevokeUserSessionsDto
            {
                Reason = "Compromised credential rotation"
            });
            if (GetStatusCode(revokeAll) != 200) throw new Exception($"Expected 200 on RevokeAllUserSessions, got {GetStatusCode(revokeAll)}");

            using (var doc = ParseResponse(revokeAll))
            {
                if (doc.RootElement.GetProperty("data").GetProperty("revokedCount").GetInt32() != 1)
                    throw new Exception("Expected 1 remaining active session revoked for owner 101.");
            }

            var checkB = await ValidateJwtThroughPipelineAsync(dbOptions, config, owner1TokenB);
            if (checkB.Valid) throw new Exception("Revoke-all did not invalidate owner1TokenB!");

            var checkOtherUser = await ValidateJwtThroughPipelineAsync(dbOptions, config, owner2Token);
            if (!checkOtherUser.Valid) throw new Exception($"Other user's session should remain active: {checkOtherUser.FailureReason}");
        });

        await RunTest("Logout endpoint revokes caller session JWT immediately", async () =>
        {
            var freshLogin = await authService.LoginAsync(
                new LoginRequestDto { UsernameOrEmail = "owner_coastal", Password = "OwnerPass#2026" },
                "198.51.100.77",
                "Chrome/125.0");
            string token = freshLogin.Token!;
            string sid = new JwtSecurityTokenHandler().ReadJwtToken(token).Claims.First(c => c.Type == "sid").Value;

            var authCtrl = new AuthController(authService, loginMgmt, custAuth, NullLogger<AuthController>.Instance, db)
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = BuildPrincipal(101, "owner_coastal", "RestaurantOwner", sid)
                    }
                }
            };

            var logoutRes = await authCtrl.Logout();
            if (GetStatusCode(logoutRes) != 200) throw new Exception("Logout failed.");

            var postLogoutCheck = await ValidateJwtThroughPipelineAsync(dbOptions, config, token);
            if (postLogoutCheck.Valid) throw new Exception("Logged-out JWT must be rejected immediately.");
        });

        await RunTest("Legacy JWT without sid claim is rejected by staff session validator", async () =>
        {
            var handler = new JwtSecurityTokenHandler();
            var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["Jwt:Key"]!));
            var legacyToken = handler.WriteToken(new JwtSecurityToken(
                issuer: config["Jwt:Issuer"],
                audience: config["Jwt:Audience"],
                claims: new[]
                {
                    new Claim("userId", "99"),
                    new Claim(ClaimTypes.Role, "PlatformSuperAdmin")
                },
                expires: DateTime.UtcNow.AddMinutes(30),
                signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256)));

            var check = await ValidateJwtThroughPipelineAsync(dbOptions, config, legacyToken);
            if (check.Valid) throw new Exception("JWT without sid claim should be rejected.");
        });

        await RunTest("Cross-tenant session access/revocation returns 403 and missing IDs return 404", async () =>
        {
            var ctrl = CreateSaController();

            var org1Only = await ctrl.GetSessions(organizationId: 1);
            using (var doc = ParseResponse(org1Only))
            {
                foreach (var item in doc.RootElement.GetProperty("data").GetProperty("items").EnumerateArray())
                {
                    if (item.GetProperty("organizationId").GetInt64() != 1)
                        throw new Exception("Cross-tenant session leaked into organizationId=1 filter.");
                }
            }

            var crossGet = await ctrl.GetSessionById(owner2SessionId, organizationId: 1);
            if (GetStatusCode(crossGet) != 403) throw new Exception($"Expected 403 on cross-tenant GET session, got {GetStatusCode(crossGet)}");

            var crossRevoke = await ctrl.RevokeSession(owner2SessionId, new SuperAdminController.SessionRevokeDto { Reason = "Cross-tenant test" }, organizationId: 1);
            if (GetStatusCode(crossRevoke) != 403) throw new Exception($"Expected 403 on cross-tenant REVOKE session, got {GetStatusCode(crossRevoke)}");

            var crossRevokeAll = await ctrl.RevokeAllUserSessions(102, new SuperAdminController.RevokeUserSessionsDto { Reason = "Cross-tenant test" }, organizationId: 1);
            if (GetStatusCode(crossRevokeAll) != 403) throw new Exception($"Expected 403 on cross-tenant REVOKE-ALL user, got {GetStatusCode(crossRevokeAll)}");

            var get404 = await ctrl.GetSessionById(999999);
            if (GetStatusCode(get404) != 404) throw new Exception($"Expected 404 on missing session GET, got {GetStatusCode(get404)}");

            var rev404 = await ctrl.RevokeSession(999999, new SuperAdminController.SessionRevokeDto { Reason = "Missing test" });
            if (GetStatusCode(rev404) != 404) throw new Exception($"Expected 404 on missing session REVOKE, got {GetStatusCode(rev404)}");

            var user404 = await ctrl.RevokeAllUserSessions(999999, new SuperAdminController.RevokeUserSessionsDto { Reason = "Missing user test" });
            if (GetStatusCode(user404) != 404) throw new Exception($"Expected 404 on missing user REVOKE-ALL, got {GetStatusCode(user404)}");
        });

        await RunTest("Unauthorized roles and anonymous callers fail PlatformSuperAdmin authorization on session endpoints", async () =>
        {
            var controllerAttr = typeof(SuperAdminController).GetCustomAttribute<AuthorizeAttribute>();
            if (controllerAttr == null || controllerAttr.Roles != "PlatformSuperAdmin")
                throw new Exception("SuperAdminController missing [Authorize(Roles = \"PlatformSuperAdmin\")].");

            foreach (string methodName in new[]
            {
                nameof(SuperAdminController.GetSessions),
                nameof(SuperAdminController.GetSessionById),
                nameof(SuperAdminController.RevokeSession),
                nameof(SuperAdminController.RevokeAllUserSessions),
            })
            {
                var method = typeof(SuperAdminController).GetMethod(methodName)
                    ?? throw new Exception($"Missing method {methodName}");
                if (method.GetCustomAttribute<AllowAnonymousAttribute>() != null)
                    throw new Exception($"{methodName} must NOT allow anonymous access.");
            }

            var services = new ServiceCollection();
            services.AddLogging();
            services.AddAuthorization();
            using var provider = services.BuildServiceProvider();
            var authz = provider.GetRequiredService<IAuthorizationService>();
            var policy = new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .RequireRole("PlatformSuperAdmin")
                .Build();

            foreach (string forbiddenRole in new[] { "RestaurantOwner", "Manager", "BranchManager", "Cashier", "Customer", "Admin" })
            {
                var principal = BuildPrincipal(50, forbiddenRole.ToLowerInvariant(), forbiddenRole, authenticated: true);
                var result = await authz.AuthorizeAsync(principal, null, policy);
                if (result.Succeeded)
                    throw new Exception($"Role '{forbiddenRole}' should be denied (403 Forbidden).");
            }

            var anonResult = await authz.AuthorizeAsync(BuildPrincipal(0, "", "", authenticated: false), null, policy);
            if (anonResult.Succeeded)
                throw new Exception("Anonymous principal must fail authorization (401 Unauthorized).");
        });

        await RunTest("Workspace switching preserves session key, refreshes tenant claims, and rejects revoked sessions", async () =>
        {
            var br1B = new Branch { BranchId = 101, RestaurantId = 10, BranchName = "Banjara Hills", BranchCode = "banjara", IsActive = true };
            db.Branches.Add(br1B);
            db.UserWorkspaceAccesses.Add(new UserWorkspaceAccess
            {
                UserWorkspaceAccessId = 3,
                UserId = 101,
                OrganizationId = 1,
                RestaurantId = 10,
                BranchId = 101,
                ScopeRole = "RestaurantOwner",
                IsDefault = false,
                IsActive = true
            });
            await db.SaveChangesAsync();

            var loginRes = await authService.LoginAsync(
                new LoginRequestDto { UsernameOrEmail = "owner_coastal", Password = "OwnerPass#2026" },
                "198.51.100.88",
                "Chrome/126.0");
            if (!loginRes.Success || string.IsNullOrWhiteSpace(loginRes.Token))
                throw new Exception("Login for workspace switch test failed.");

            var origJwt = new JwtSecurityTokenHandler().ReadJwtToken(loginRes.Token);
            string origSid = origJwt.Claims.First(c => c.Type == "sid").Value;
            int sessionCountBefore = await db.UserSessions.CountAsync(s => s.SessionKey == origSid);

            var wsCtrl = new TenantWorkspaceController(db, new WorkspaceContextService(db, new WorkspaceSelectionStore()), authService)
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = BuildPrincipal(101, "owner_coastal", "RestaurantOwner", origSid)
                    }
                }
            };

            var switchRes = await wsCtrl.SwitchWorkspaceContext(new TenantWorkspaceController.SwitchWorkspaceRequestDto
            {
                OrganizationId = 1,
                RestaurantId = 10,
                BranchId = 101
            });
            if (GetStatusCode(switchRes) != 200)
                throw new Exception($"Expected 200 on SwitchWorkspaceContext, got {GetStatusCode(switchRes)}");

            using var swDoc = ParseResponse(switchRes);
            string reissuedToken = swDoc.RootElement.GetProperty("data").GetProperty("token").GetString()!;
            var switchedJwt = new JwtSecurityTokenHandler().ReadJwtToken(reissuedToken);
            string switchedSid = switchedJwt.Claims.First(c => c.Type == "sid").Value;
            string switchedBranch = switchedJwt.Claims.First(c => c.Type == "branchId").Value;

            if (switchedSid != origSid)
                throw new Exception($"Workspace switch changed sid from '{origSid}' to '{switchedSid}'.");
            if (switchedBranch != "101")
                throw new Exception($"Expected refreshed branchId=101, got '{switchedBranch}'.");
            if (await db.UserSessions.CountAsync(s => s.SessionKey == origSid) != sessionCountBefore)
                throw new Exception("Workspace switch created a duplicate UserSession row.");

            var switchedCheck = await ValidateJwtThroughPipelineAsync(dbOptions, config, reissuedToken);
            if (!switchedCheck.Valid)
                throw new Exception($"Switched session JWT should remain valid: {switchedCheck.FailureReason}");

            int revokedCount = await SessionSecurityService.RevokeUserSessionsAsync(db, 101, 101, "Password reset via OTP");
            if (revokedCount < 1)
                throw new Exception("Expected active session to be revoked on password reset/change.");

            var postRevokeCheck = await ValidateJwtThroughPipelineAsync(dbOptions, config, reissuedToken);
            if (postRevokeCheck.Valid)
                throw new Exception("Session JWT must be rejected after password reset/change revocation.");

            var switchAfterRevoke = await wsCtrl.SwitchWorkspaceContext(new TenantWorkspaceController.SwitchWorkspaceRequestDto
            {
                OrganizationId = 1,
                RestaurantId = 10,
                BranchId = 100
            });
            if (GetStatusCode(switchAfterRevoke) != 401)
                throw new Exception($"Expected 401 switching workspace on revoked session, got {GetStatusCode(switchAfterRevoke)}");
        });

        await RunTest("Session persistence failure aborts login without issuing an untracked JWT", async () =>
        {
            var failingDb = new AppDbContext(new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase($"failing_sessions_{Guid.NewGuid():N}")
                .Options);
            failingDb.Roles.Add(new Role { RoleId = 10, RoleName = "PlatformSuperAdmin", IsActive = true });
            failingDb.Users.Add(new User
            {
                UserId = 500,
                RoleId = 10,
                UserName = "fail_sa",
                Email = "fail_sa@pirnav.test",
                PasswordHash = BCrypt.Net.BCrypt.HashPassword("FailPass#2026"),
                IsActive = true
            });
            await failingDb.SaveChangesAsync();

            var failingAuth = new AuthService(new SpService(failingDb), config, new StubEmailService(), NullLogger<AuthService>.Instance, failingDb);
            await failingDb.DisposeAsync();

            var failLogin = await failingAuth.LoginAsync(new LoginRequestDto
            {
                UsernameOrEmail = "fail_sa",
                Password = "FailPass#2026"
            });
            if (failLogin.Success || !string.IsNullOrEmpty(failLogin.Token))
                throw new Exception("Login must fail without returning a JWT when UserSession persistence fails.");
        });

        Console.WriteLine("=======================================================================");
        Console.WriteLine($"  RESULT: {passed} passed, {failed} failed");
        Console.WriteLine("=======================================================================");
        return failed == 0 ? 0 : 1;
    }
}
