using System;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Threading;
using System.Threading.Tasks;
using HMS.Controllers;
using HMS.Data;
using HMS.DTOs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging.Abstractions;

namespace HMS.Tests;

public static class TenantSettingsIsolationTests
{
    private sealed class RecordingRealtimeSync : IRealtimeSyncService
    {
        public List<RealtimeEvent> PublishedEvents { get; } = new();

        public int ActiveConnectionCount => 0;

        public Task PublishAsync(RealtimeEvent evt, EventScope scope = EventScope.Restaurant, string? targetRoleOrStation = null)
        {
            PublishedEvents.Add(evt);
            return Task.CompletedTask;
        }

        public IReadOnlyList<RealtimeEvent> GetMissedEvents(long? branchId, string? lastEventId, int maxCount = 50) =>
            PublishedEvents.Where(e => !branchId.HasValue || e.BranchId == branchId.Value).Take(maxCount).ToList();

        public IReadOnlyList<RealtimeEvent> GetRecentEvents(long? branchId, int maxCount = 50) =>
            PublishedEvents.Where(e => !branchId.HasValue || e.BranchId == branchId.Value).Take(maxCount).ToList();

        public void TrackConnection(string connectionId, string? userId, string? role, long? branchId) { }

        public void UntrackConnection(string connectionId) { }

        public IReadOnlyDictionary<string, object> GetDiagnostics() => new Dictionary<string, object>();
    }

    private sealed class NoOpEmailService : IEmailService
    {
        public Task SendEmailAsync(string recipientEmail, string subject, string htmlBody, string plainTextBody, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
    }

    public static async Task<int> RunAsync(string[] args)
    {
        Console.WriteLine("=== Running Tenant Settings Isolation Verification Suite ===");
        var failures = new List<string>();

        void AssertTrue(bool condition, string message)
        {
            if (!condition) failures.Add($"ASSERTION FAILED: {message}");
            else Console.WriteLine($"  [PASS] {message}");
        }

        try
        {
            var options = new DbContextOptionsBuilder<AppDbContext>()
                .UseInMemoryDatabase($"TenantSettingsIsolation_{Guid.NewGuid()}")
                .Options;

            await using var db = new AppDbContext(options);

            // Seed Roles, Organizations, Restaurants, Branches, Users, WorkspaceAccess, and Settings
            var ownerRole = new Role { RoleId = 11, RoleName = "RestaurantOwner", Description = "Owner" };
            var customerRole = new Role { RoleId = 20, RoleName = "Customer", Description = "Customer" };
            var cashierRole = new Role { RoleId = 3, RoleName = "POS Cashier", Description = "Cashier" };
            db.Roles.AddRange(ownerRole, customerRole, cashierRole);

            var org1 = new Organization { OrganizationId = 1, Name = "Alpha Group", Slug = "alpha", Gstin = "36ALPHA1111A1Z1", Status = "Active" };
            var org2 = new Organization { OrganizationId = 2, Name = "Rustic Hospitality", Slug = "rustic", Gstin = "36RUSTIC2222B1Z2", Status = "Active" };
            var org3 = new Organization { OrganizationId = 3, Name = "Spice Hospitality", Slug = "spice", Gstin = "29SPICE3333C1Z3", Status = "Active" };
            db.Organizations.AddRange(org1, org2, org3);

            var rest1 = new Restaurant { RestaurantId = 1, OrganizationId = 1, Name = "Alpha Bistro", Code = "alpha-bistro", BrandTagline = "Fresh Daily", Status = "Active" };
            var rest2 = new Restaurant { RestaurantId = 2, OrganizationId = 2, Name = "The Rustic Spin", Code = "rustic-spin", BrandTagline = "Fine Dining.", Status = "Active" };
            var rest3 = new Restaurant { RestaurantId = 3, OrganizationId = 3, Name = "Spice Symphony", Code = "spice-symphony", BrandTagline = "Royal Curries", Status = "Active" };
            db.Restaurants.AddRange(rest1, rest2, rest3);

            var branch1 = new Branch { BranchId = 1, RestaurantId = 1, BranchName = "Alpha Indiranagar", BranchCode = "alpha-ind", Phone = "9000000001", Address = "100ft Rd", IsActive = true };
            var branch4 = new Branch { BranchId = 4, RestaurantId = 2, BranchName = "Madhapur", BranchCode = "madhapur", Phone = "7702631537", Address = "Pangaveedhi 1-80a", IsActive = true };
            var branch5 = new Branch { BranchId = 5, RestaurantId = 3, BranchName = "Indiranagar", BranchCode = "spice-ind", Phone = "9876501234", Address = "100ft Road, Indiranagar", IsActive = true };
            db.Branches.AddRange(branch1, branch4, branch5);

            var userA = new User { UserId = 101, RoleId = 11, BranchId = 1, UserName = "ownerA", Email = "a@alpha.com", PasswordHash = "x", FullName = "Owner A", IsActive = true };
            var userB = new User { UserId = 102, RoleId = 11, BranchId = 4, UserName = "ownerB", Email = "b@rustic.com", PasswordHash = "x", FullName = "Owner B", IsActive = true };
            var userMulti = new User { UserId = 103, RoleId = 11, BranchId = 4, UserName = "multiOwner", Email = "multi@group.com", PasswordHash = "x", FullName = "Multi Owner", IsActive = true };
            var customerUser = new User { UserId = 104, RoleId = 20, BranchId = 1, UserName = "cust1", Email = "cust@test.com", PasswordHash = "x", FullName = "Customer", IsActive = true };
            var cashierA = new User { UserId = 105, RoleId = 3, BranchId = 1, UserName = "cashierA", Email = "cash@alpha.com", PasswordHash = "x", FullName = "Cashier A", IsActive = true };
            db.Users.AddRange(userA, userB, userMulti, customerUser, cashierA);

            db.UserWorkspaceAccesses.AddRange(
                new UserWorkspaceAccess { UserWorkspaceAccessId = 1, UserId = 101, OrganizationId = 1, RestaurantId = 1, BranchId = 1, ScopeRole = "Owner", IsDefault = true, IsActive = true },
                new UserWorkspaceAccess { UserWorkspaceAccessId = 2, UserId = 102, OrganizationId = 2, RestaurantId = 2, BranchId = 4, ScopeRole = "Owner", IsDefault = true, IsActive = true },
                new UserWorkspaceAccess { UserWorkspaceAccessId = 3, UserId = 103, OrganizationId = 2, RestaurantId = 2, BranchId = 4, ScopeRole = "Owner", IsDefault = true, IsActive = true },
                new UserWorkspaceAccess { UserWorkspaceAccessId = 4, UserId = 103, OrganizationId = 3, RestaurantId = 3, BranchId = 5, ScopeRole = "Owner", IsDefault = false, IsActive = true },
                new UserWorkspaceAccess { UserWorkspaceAccessId = 5, UserId = 105, OrganizationId = 1, RestaurantId = 1, BranchId = 1, ScopeRole = "Staff", IsDefault = true, IsActive = true }
            );

            // Seed settings ONLY for restaurant_1 and restaurant_2; deliberately leave restaurant_3 unconfigured!
            db.RestaurantSettings.AddRange(
                new RestaurantSetting
                {
                    Id = 1,
                    RestaurantId = "restaurant_1",
                    RestaurantName = "Alpha Bistro Official",
                    Tagline = "Fresh Daily",
                    ContactNumber = "9000000001",
                    Gstin = "36ALPHA1111A1Z1",
                    RestaurantLogo = "data:image/png;base64,ALPHA_SECRET_LOGO"
                },
                new RestaurantSetting
                {
                    Id = 2,
                    RestaurantId = "restaurant_2",
                    RestaurantName = "The Rustic Spin",
                    Tagline = "Fine Dining.",
                    ContactNumber = "7702631537",
                    Gstin = "36RUSTIC2222B1Z2",
                    RestaurantLogo = "data:image/png;base64,RUSTIC_SECRET_LOGO"
                });

            await db.SaveChangesAsync();

            var config = new ConfigurationBuilder()
                .AddInMemoryCollection(new Dictionary<string, string?>
                {
                    { "Jwt:Key", "PirnavTenantIsolationTestKeyAtLeast32CharsLong!" },
                    { "Jwt:Issuer", "HMS" },
                    { "Jwt:Audience", "HMS" },
                    { "Jwt:ExpiryMinutes", "60" }
                })
                .Build();

            var spService = new SpService(db);
            var selectionStore = new WorkspaceSelectionStore();
            var workspaceContext = new WorkspaceContextService(db, selectionStore);
            var settingsService = new RestaurantSettingsService(db, spService, NullLogger<RestaurantSettingsService>.Instance);
            var sseBroadcaster = new SseBroadcaster(NullLogger<SseBroadcaster>.Instance);
            var realtimeSync = new RecordingRealtimeSync();
            var authService = new AuthService(spService, config, new NoOpEmailService(), NullLogger<AuthService>.Instance, db);

            RestaurantSettingsController CreateSettingsController(ClaimsPrincipal principal, (string key, string val)? header = null)
            {
                var ctrl = new RestaurantSettingsController(
                    settingsService,
                    workspaceContext,
                    NullLogger<RestaurantSettingsController>.Instance,
                    realtimeSync,
                    sseBroadcaster);

                var http = new DefaultHttpContext { User = principal };
                if (header.HasValue)
                {
                    http.Request.Headers[header.Value.key] = header.Value.val;
                }
                ctrl.ControllerContext = new ControllerContext { HttpContext = http };
                return ctrl;
            }

            ClaimsPrincipal BuildPrincipal(long userId, string userName, string roleName, long orgId, long restId, long branchId, bool authenticated = true)
            {
                var claims = new List<Claim>
                {
                    new Claim("userId", userId.ToString()),
                    new Claim(ClaimTypes.Name, userName),
                    new Claim(ClaimTypes.Role, roleName),
                    new Claim("roleName", roleName),
                    new Claim("organizationId", orgId.ToString()),
                    new Claim("restaurantId", restId.ToString()),
                    new Claim("branchId", branchId.ToString())
                };
                var identity = authenticated ? new ClaimsIdentity(claims, "Bearer") : new ClaimsIdentity();
                return new ClaimsPrincipal(identity);
            }

            ClaimsPrincipal BuildPrincipalFromJwt(string jwtToken)
            {
                var jwt = new JwtSecurityTokenHandler().ReadJwtToken(jwtToken);
                return new ClaimsPrincipal(new ClaimsIdentity(jwt.Claims, "Bearer"));
            }

            // ------------------------------------------------------------------
            // 1. Anonymous GET/PUT & Customer rejection
            // ------------------------------------------------------------------
            var ctrlType = typeof(RestaurantSettingsController);
            AssertTrue(ctrlType.GetCustomAttribute<AuthorizeAttribute>() != null, "RestaurantSettingsController has [Authorize] at class level");
            AssertTrue(ctrlType.GetMethod(nameof(RestaurantSettingsController.GetSettings))!.GetCustomAttribute<AllowAnonymousAttribute>() == null, "GetSettings does NOT have [AllowAnonymous]");
            AssertTrue(ctrlType.GetMethod(nameof(RestaurantSettingsController.UpdateSettings))!.GetCustomAttribute<AllowAnonymousAttribute>() == null, "UpdateSettings does NOT have [AllowAnonymous]");

            var anonPrincipal = new ClaimsPrincipal(new ClaimsIdentity());
            var anonGet = await CreateSettingsController(anonPrincipal).GetSettings() as ObjectResult;
            var anonPut = await CreateSettingsController(anonPrincipal).UpdateSettings(new RestaurantSettingsDto { RestaurantName = "Hacked" }) as ObjectResult;
            AssertTrue(anonGet?.StatusCode == 401, "Anonymous GET /api/v1/restaurant-settings returns 401 Unauthorized");
            AssertTrue(anonPut?.StatusCode == 401, "Anonymous PUT /api/v1/restaurant-settings returns 401 Unauthorized");

            var customerPrincipal = BuildPrincipal(104, "cust1", "Customer", 1, 1, 1);
            var custGet = await CreateSettingsController(customerPrincipal).GetSettings() as ObjectResult;
            AssertTrue(custGet?.StatusCode == 403, "Customer GET /api/v1/restaurant-settings returns 403 Forbidden");

            var cashierPrincipal = BuildPrincipal(105, "cashierA", "POS Cashier", 1, 1, 1);
            var cashierGet = await CreateSettingsController(cashierPrincipal).GetSettings() as OkObjectResult;
            var cashierPut = await CreateSettingsController(cashierPrincipal).UpdateSettings(new RestaurantSettingsDto { RestaurantName = "Cashier Hack" }) as ObjectResult;
            AssertTrue(cashierGet?.StatusCode == 200, "Cashier GET active restaurant settings succeeds (200)");
            AssertTrue(cashierPut?.StatusCode == 403, "Cashier PUT /api/v1/restaurant-settings blocked with 403 Forbidden");

            // ------------------------------------------------------------------
            // 2. Cross-tenant isolation: Restaurant A vs Restaurant B
            // ------------------------------------------------------------------
            var principalA = BuildPrincipal(101, "ownerA", "RestaurantOwner", 1, 1, 1);
            var principalB = BuildPrincipal(102, "ownerB", "RestaurantOwner", 2, 2, 4);

            var getA = await CreateSettingsController(principalA).GetSettings() as OkObjectResult;
            dynamic? getAData = getA?.Value?.GetType().GetProperty("data")?.GetValue(getA.Value);
            AssertTrue((getAData as RestaurantSettingsDto)?.RestaurantName == "Alpha Bistro Official", "Restaurant A GET returns Alpha Bistro Official only");

            var spoofHeaderGet = await CreateSettingsController(principalA, ("X-Restaurant-Id", "2")).GetSettings() as ObjectResult;
            AssertTrue(spoofHeaderGet?.StatusCode == 403, "Restaurant A GET with X-Restaurant-Id: 2 returns 403 Forbidden");

            var spoofBranchGet = await CreateSettingsController(principalA, ("X-Branch-Id", "4")).GetSettings() as ObjectResult;
            AssertTrue(spoofBranchGet?.StatusCode == 403, "Restaurant A GET with X-Branch-Id: 4 returns 403 Forbidden");

            var spoofBodyPut = await CreateSettingsController(principalA).UpdateSettings(new RestaurantSettingsDto
            {
                RestaurantId = "restaurant_2",
                RestaurantName = "Pwned Rustic"
            }) as ObjectResult;
            AssertTrue(spoofBodyPut?.StatusCode == 403, "Restaurant A PUT with body.restaurantId = restaurant_2 returns 403 Forbidden");

            var rest2RowAfterSpoof = await db.RestaurantSettings.AsNoTracking().FirstAsync(r => r.RestaurantId == "restaurant_2");
            AssertTrue(rest2RowAfterSpoof.RestaurantName == "The Rustic Spin", "Restaurant B settings untouched after Restaurant A spoof attempt");

            // ------------------------------------------------------------------
            // 3. Workspace switching persistence + reissued JWT scoping
            // ------------------------------------------------------------------
            var multiPrincipal = BuildPrincipal(103, "multiOwner", "RestaurantOwner", 2, 2, 4);
            var initialMultiGet = await CreateSettingsController(multiPrincipal).GetSettings() as OkObjectResult;
            var initialMultiDto = initialMultiGet?.Value?.GetType().GetProperty("data")?.GetValue(initialMultiGet.Value) as RestaurantSettingsDto;
            AssertTrue(initialMultiDto?.RestaurantId == "restaurant_2", "Multi-workspace user initially resolves default restaurant_2");

            var workspaceCtrl = new TenantWorkspaceController(db, workspaceContext, authService, selectionStore)
            {
                ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext { User = multiPrincipal } }
            };

            // Unauthorized switch attempt to Org 1 / Rest 1 / Branch 1 must fail with 403
            var unauthorizedSwitch = await workspaceCtrl.SwitchWorkspaceContext(new TenantWorkspaceController.SwitchWorkspaceRequestDto
            {
                OrganizationId = 1,
                RestaurantId = 1,
                BranchId = 1
            }) as ObjectResult;
            AssertTrue(unauthorizedSwitch?.StatusCode == 403, "Unauthorized workspace switch to Restaurant 1 rejected with 403");

            // Authorized switch to Org 3 / Rest 3 / Branch 5 succeeds, updates is_default, and reissues JWT
            var authorizedSwitch = await workspaceCtrl.SwitchWorkspaceContext(new TenantWorkspaceController.SwitchWorkspaceRequestDto
            {
                OrganizationId = 3,
                RestaurantId = 3,
                BranchId = 5
            }) as OkObjectResult;
            AssertTrue(authorizedSwitch?.StatusCode == 200, "Authorized switch-context to Restaurant 3 returns 200 OK");

            var switchDataObj = authorizedSwitch?.Value?.GetType().GetProperty("data")?.GetValue(authorizedSwitch.Value);
            string? reissuedToken = switchDataObj?.GetType().GetProperty("token")?.GetValue(switchDataObj) as string;
            AssertTrue(!string.IsNullOrWhiteSpace(reissuedToken), "switch-context issues a fresh scoped JWT token");

            var dbDefaultRow = await db.UserWorkspaceAccesses.AsNoTracking().FirstAsync(w => w.UserId == 103 && w.RestaurantId == 3);
            var dbOldRow = await db.UserWorkspaceAccesses.AsNoTracking().FirstAsync(w => w.UserId == 103 && w.RestaurantId == 2);
            AssertTrue(dbDefaultRow.IsDefault && !dbOldRow.IsDefault, "switch-context persists is_default in user_workspace_access");

            // Subsequent GET with reissued token AND with original token both resolve restaurant_3!
            var switchedJwtPrincipal = BuildPrincipalFromJwt(reissuedToken!);
            var switchedGetNewToken = await CreateSettingsController(switchedJwtPrincipal).GetSettings() as OkObjectResult;
            var switchedDtoNew = switchedGetNewToken?.Value?.GetType().GetProperty("data")?.GetValue(switchedGetNewToken.Value) as RestaurantSettingsDto;
            AssertTrue(switchedDtoNew?.RestaurantId == "restaurant_3", "Subsequent GET with reissued token resolves restaurant_3");

            var switchedGetOldToken = await CreateSettingsController(multiPrincipal).GetSettings() as OkObjectResult;
            var switchedDtoOld = switchedGetOldToken?.Value?.GetType().GetProperty("data")?.GetValue(switchedGetOldToken.Value) as RestaurantSettingsDto;
            AssertTrue(switchedDtoOld?.RestaurantId == "restaurant_3", "Subsequent GET with prior token also respects persisted switch to restaurant_3");

            // ------------------------------------------------------------------
            // 4. Unconfigured restaurant gets safe tenant-specific defaults (zero Rustic Spin leakage)
            // ------------------------------------------------------------------
            AssertTrue(switchedDtoNew?.IsConfigured == false, "Unconfigured restaurant_3 reports isConfigured = false");
            AssertTrue(switchedDtoNew?.RestaurantName == "Spice Symphony", "Unconfigured restaurant_3 uses its own name ('Spice Symphony')");
            AssertTrue(switchedDtoNew?.RestaurantLogo == null, "Unconfigured restaurant_3 returns null logo (no Rustic Spin / Alpha logo leak)");
            AssertTrue(switchedDtoNew?.Gstin == "29SPICE3333C1Z3", "Unconfigured restaurant_3 derives GSTIN from its own Organization");
            AssertTrue(switchedDtoNew?.ContactNumber == "9876501234", "Unconfigured restaurant_3 derives contactNumber from Branch 5");
            AssertTrue(!await db.RestaurantSettings.AnyAsync(r => r.RestaurantId == "restaurant_3"), "GET unconfigured restaurant does NOT silently write a row");

            // ------------------------------------------------------------------
            // 5. Settings updates & SSE / SignalR notifications do not leak across tenants
            // ------------------------------------------------------------------
            using var cts = new CancellationTokenSource(TimeSpan.FromSeconds(5));
            var branch1Events = new List<string>();
            var branch4Events = new List<string>();
            var unscopedEvents = new List<string>();

            var enumB1 = sseBroadcaster.SubscribeAsync(cts.Token, authorizedBranchId: 1).GetAsyncEnumerator(cts.Token);
            var enumB4 = sseBroadcaster.SubscribeAsync(cts.Token, authorizedBranchId: 4).GetAsyncEnumerator(cts.Token);
            var enumNull = sseBroadcaster.SubscribeAsync(cts.Token, authorizedBranchId: null).GetAsyncEnumerator(cts.Token);

            // Force subscription registration up to first await inside async iterator
            var readB1 = Task.Run(async () => { while (await enumB1.MoveNextAsync()) branch1Events.Add(enumB1.Current); });
            var readB4 = Task.Run(async () => { while (await enumB4.MoveNextAsync()) branch4Events.Add(enumB4.Current); });
            var readNull = Task.Run(async () => { while (await enumNull.MoveNextAsync()) unscopedEvents.Add(enumNull.Current); });

            await Task.Delay(120);

            var updateB = await CreateSettingsController(principalB).UpdateSettings(new RestaurantSettingsDto
            {
                RestaurantId = "restaurant_2",
                RestaurantName = "The Rustic Spin - Madhapur",
                Tagline = "Crafted Fine Dining"
            }) as OkObjectResult;

            AssertTrue(updateB?.StatusCode == 200, "Restaurant B PUT for its own workspace returns 200 OK");

            await Task.Delay(150);
            cts.Cancel();
            try { await Task.WhenAll(readB1, readB4, readNull); } catch (OperationCanceledException) { }

            var branch1Broadcasts = branch1Events.Where(e => !e.Contains("\"type\":\"connected\"")).ToList();
            var branch4Broadcasts = branch4Events.Where(e => !e.Contains("\"type\":\"connected\"")).ToList();
            var unscopedBroadcasts = unscopedEvents.Where(e => !e.Contains("\"type\":\"connected\"")).ToList();

            AssertTrue(branch4Broadcasts.Count >= 2 && branch4Broadcasts.Any(e => e.Contains("The Rustic Spin - Madhapur")), "Branch 4 SSE client receives Restaurant B update notifications");
            AssertTrue(branch1Broadcasts.Count == 0, "Branch 1 SSE client receives ZERO broadcast notifications for Restaurant B update");
            AssertTrue(unscopedBroadcasts.Count == 0, "Unscoped SSE client (AuthorizedBranchId=null) receives ZERO broadcast notifications for branch-scoped settings update");
            AssertTrue(realtimeSync.PublishedEvents.Count == 1 && realtimeSync.PublishedEvents[0].BranchId == 4 && realtimeSync.PublishedEvents[0].RecordId == "restaurant_2",
                "SignalR RealtimeSyncService publishes strictly to BranchId = 4 (not hardcoded BranchId = 1)");
        }
        catch (Exception ex)
        {
            failures.Add($"Unhandled exception: {ex}");
        }

        if (failures.Count > 0)
        {
            Console.WriteLine("FAILED:");
            foreach (var f in failures) Console.WriteLine($"  {f}");
            return 1;
        }

        Console.WriteLine("=== All Tenant Settings Isolation Tests PASSED ===");
        return 0;
    }
}
