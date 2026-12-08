namespace HMS.Tests;

using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using HMS.Controllers;
using HMS.Data;
using HMS.Hubs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

public static class Phase395RealtimeNotificationsTests
{
    public sealed record RecordedPush(string? GroupName, bool IsCaller, bool IsAll, string Method, object?[] Args);

    private sealed class RecordingClientProxy : IClientProxy
    {
        private readonly string? _groupName;
        private readonly bool _isCaller;
        private readonly bool _isAll;
        private readonly List<RecordedPush> _sink;

        public RecordingClientProxy(string? groupName, bool isCaller, bool isAll, List<RecordedPush> sink)
        {
            _groupName = groupName;
            _isCaller = isCaller;
            _isAll = isAll;
            _sink = sink;
        }

        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            lock (_sink)
            {
                _sink.Add(new RecordedPush(_groupName, _isCaller, _isAll, method, args));
            }
            return Task.CompletedTask;
        }
    }

    private sealed class StubHubClients : IHubClients
    {
        public List<RecordedPush> Pushes { get; } = new();

        public IClientProxy All => new RecordingClientProxy(null, false, true, Pushes);
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => All;
        public IClientProxy Client(string connectionId) => new RecordingClientProxy($"client:{connectionId}", false, false, Pushes);
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => new RecordingClientProxy("clients", false, false, Pushes);
        public IClientProxy Group(string groupName) => new RecordingClientProxy(groupName, false, false, Pushes);
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => new RecordingClientProxy(groupName, false, false, Pushes);
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => new RecordingClientProxy(string.Join(",", groupNames), false, false, Pushes);
        public IClientProxy User(string userId) => new RecordingClientProxy($"user:{userId}", false, false, Pushes);
        public IClientProxy Users(IReadOnlyList<string> userIds) => new RecordingClientProxy("users", false, false, Pushes);
    }

    private sealed class StubHubCallerClients : IHubCallerClients
    {
        private readonly List<RecordedPush> _sink;
        public StubHubCallerClients(List<RecordedPush> sink) => _sink = sink;

        public IClientProxy Caller => new RecordingClientProxy(null, true, false, _sink);
        public IClientProxy Others => new RecordingClientProxy("others", false, false, _sink);
        public IClientProxy OthersInGroup(string groupName) => new RecordingClientProxy(groupName, false, false, _sink);
        public IClientProxy All => new RecordingClientProxy(null, false, true, _sink);
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => All;
        public IClientProxy Client(string connectionId) => new RecordingClientProxy($"client:{connectionId}", false, false, _sink);
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => new RecordingClientProxy("clients", false, false, _sink);
        public IClientProxy Group(string groupName) => new RecordingClientProxy(groupName, false, false, _sink);
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => new RecordingClientProxy(groupName, false, false, _sink);
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => new RecordingClientProxy(string.Join(",", groupNames), false, false, _sink);
        public IClientProxy User(string userId) => new RecordingClientProxy($"user:{userId}", false, false, _sink);
        public IClientProxy Users(IReadOnlyList<string> userIds) => new RecordingClientProxy("users", false, false, _sink);
    }

    private sealed class StubGroupManager : IGroupManager
    {
        public List<(string ConnectionId, string GroupName)> Added { get; } = new();
        public List<(string ConnectionId, string GroupName)> Removed { get; } = new();

        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            Added.Add((connectionId, groupName));
            return Task.CompletedTask;
        }

        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default)
        {
            Removed.Add((connectionId, groupName));
            return Task.CompletedTask;
        }
    }

    private sealed class StubHubCallerContext : HubCallerContext
    {
        public bool WasAborted { get; private set; }
        public override string ConnectionId { get; }
        public override string? UserIdentifier { get; }
        public override ClaimsPrincipal? User { get; }
        public override IDictionary<object, object?> Items { get; } = new Dictionary<object, object?>();
        public override IFeatureCollection Features { get; } = new FeatureCollection();
        public override CancellationToken ConnectionAborted => CancellationToken.None;

        public StubHubCallerContext(string connectionId, ClaimsPrincipal? user)
        {
            ConnectionId = connectionId;
            User = user;
            UserIdentifier = user?.FindFirstValue(ClaimTypes.NameIdentifier);
        }

        public override void Abort() => WasAborted = true;
    }

    private sealed class StubHubContext : IHubContext<SuperAdminNotificationHub>
    {
        private readonly StubHubClients _clients;
        private readonly StubGroupManager _groups;

        public StubHubContext(StubHubClients clients, StubGroupManager groups)
        {
            _clients = clients;
            _groups = groups;
        }

        public IHubClients Clients => _clients;
        public IGroupManager Groups => _groups;
    }

    private static ClaimsPrincipal BuildPrincipal(long userId, string username, string role, bool authenticated = true, string? tokenType = null)
    {
        if (!authenticated)
        {
            return new ClaimsPrincipal(new ClaimsIdentity());
        }

        var claims = new List<Claim>
        {
            new Claim("userId", userId.ToString()),
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim(ClaimTypes.Name, username),
            new Claim(ClaimTypes.Role, role),
            new Claim("roleName", role),
        };
        if (!string.IsNullOrWhiteSpace(tokenType))
        {
            claims.Add(new Claim("token_type", tokenType));
        }

        return new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"));
    }

    private static int GetStatusCode(IActionResult result) => result switch
    {
        ObjectResult obj => obj.StatusCode ?? 200,
        StatusCodeResult sc => sc.StatusCode,
        _ => 200
    };

    public static async Task<int> RunAsync(string[]? args = null)
    {
        Console.WriteLine("=======================================================================");
        Console.WriteLine("  STARTING PHASE 3.95 SUPER ADMIN REAL-TIME NOTIFICATIONS TESTS");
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

        var dbName = $"pirnav_395_realtime_{Guid.NewGuid():N}";
        var dbOptions = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase(dbName)
            .Options;

        var services = new ServiceCollection();
        services.AddScoped(_ => new AppDbContext(dbOptions));
        await using var provider = services.BuildServiceProvider();

        await using (var seedDb = new AppDbContext(dbOptions))
        {
            seedDb.Roles.AddRange(
                new Role { RoleId = 1, RoleName = "PlatformSuperAdmin", IsActive = true },
                new Role { RoleId = 2, RoleName = "RestaurantOwner", IsActive = true }
            );
            seedDb.Organizations.AddRange(
                new Organization { OrganizationId = 10, Name = "Oceanic Dine", Slug = "oceanic", Status = "Active" },
                new Organization { OrganizationId = 20, Name = "Alpine Cafe", Slug = "alpine", Status = "Active" }
            );
            seedDb.TenantSubscriptions.AddRange(
                new TenantSubscription
                {
                    TenantSubscriptionId = 500,
                    OrganizationId = 20,
                    PlanKey = "pro",
                    PlanName = "Pro Plan",
                    Status = "Active"
                }
            );
            seedDb.Users.AddRange(
                new User { UserId = 1, RoleId = 1, UserName = "sa_primary", Email = "sa1@pirnav.com", IsActive = true, PasswordHash = "x", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                new User { UserId = 2, RoleId = 1, UserName = "sa_secondary", Email = "sa2@pirnav.com", IsActive = true, PasswordHash = "x", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow },
                new User { UserId = 3, RoleId = 2, UserName = "tenant_owner", Email = "owner@oceanic.test", IsActive = true, PasswordHash = "x", CreatedAt = DateTime.UtcNow, UpdatedAt = DateTime.UtcNow }
            );
            await seedDb.SaveChangesAsync();
        }

        var hubClients = new StubHubClients();
        var hubGroups = new StubGroupManager();
        var hubContext = new StubHubContext(hubClients, hubGroups);
        var publisher = new SuperAdminNotificationRealtimeService(hubContext, NullLogger<SuperAdminNotificationRealtimeService>.Instance);
        var scopeFactory = provider.GetRequiredService<IServiceScopeFactory>();

        SuperAdminNotificationHub CreateHubInstance(string connectionId, ClaimsPrincipal? user)
        {
            var hub = new SuperAdminNotificationHub(publisher, scopeFactory, NullLogger<SuperAdminNotificationHub>.Instance);
            typeof(Hub).GetProperty("Context")!.SetValue(hub, new StubHubCallerContext(connectionId, user));
            typeof(Hub).GetProperty("Clients")!.SetValue(hub, new StubHubCallerClients(hubClients.Pushes));
            typeof(Hub).GetProperty("Groups")!.SetValue(hub, hubGroups);
            return hub;
        }

        await using var ctrlDb = new AppDbContext(dbOptions);
        SuperAdminController CreateSaController(long userId = 1, string username = "sa_primary") => new(ctrlDb, null, null, null, null, publisher)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = BuildPrincipal(userId, username, "PlatformSuperAdmin")
                }
            }
        };

        await RunTest("1. Hub class authorization and SuperAdmin connection joins isolated groups", async () =>
        {
            var authAttr = typeof(SuperAdminNotificationHub).GetCustomAttribute<AuthorizeAttribute>();
            if (authAttr == null || !string.Equals(authAttr.Roles, "PlatformSuperAdmin", StringComparison.Ordinal))
                throw new Exception("SuperAdminNotificationHub must declare [Authorize(Roles = \"PlatformSuperAdmin\")].");

            var hub = CreateHubInstance("conn-sa-1", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin"));
            var ctx = (StubHubCallerContext)hub.Context;
            await hub.OnConnectedAsync();

            if (ctx.WasAborted) throw new Exception("Valid SuperAdmin should not be aborted.");
            if (publisher.ActiveConnectionCount != 1) throw new Exception($"Expected ActiveConnectionCount=1, got {publisher.ActiveConnectionCount}.");

            bool inPlatformGroup = hubGroups.Added.Any(g => g.ConnectionId == "conn-sa-1" && g.GroupName == SuperAdminNotificationRealtimeService.PlatformAdminsGroup);
            bool inUserGroup = hubGroups.Added.Any(g => g.ConnectionId == "conn-sa-1" && g.GroupName == SuperAdminNotificationRealtimeService.GetUserGroupName(1));
            bool gotHandshake = hubClients.Pushes.Any(p => p.IsCaller && p.Method == "Connected");
            if (!inPlatformGroup || !inUserGroup || !gotHandshake)
                throw new Exception("Authorized SuperAdmin failed to join expected groups or receive Connected handshake.");
        });

        await RunTest("2. Unauthorized and customer connections are rejected immediately", async () =>
        {
            hubGroups.Added.Clear();
            var anonHub = CreateHubInstance("conn-anon", BuildPrincipal(0, "", "", authenticated: false));
            await anonHub.OnConnectedAsync();
            if (!((StubHubCallerContext)anonHub.Context).WasAborted)
                throw new Exception("Unauthenticated connection must be aborted.");

            var custHub = CreateHubInstance("conn-cust", BuildPrincipal(1, "cust_1", "PlatformSuperAdmin", authenticated: true, tokenType: "customer"));
            await custHub.OnConnectedAsync();
            if (!((StubHubCallerContext)custHub.Context).WasAborted)
                throw new Exception("Customer token connection must be aborted.");

            if (hubGroups.Added.Count != 0)
                throw new Exception("Rejected connections must not join any notification group.");
        });

        await RunTest("3. Tenant/staff user connection is rejected even with valid DB user", async () =>
        {
            hubGroups.Added.Clear();
            var tenantHub = CreateHubInstance("conn-tenant", BuildPrincipal(3, "tenant_owner", "RestaurantOwner"));
            await tenantHub.OnConnectedAsync();
            if (!((StubHubCallerContext)tenantHub.Context).WasAborted)
                throw new Exception("Tenant user must be rejected from SuperAdminNotificationHub.");

            // Claim spoofing test: JWT claims say PlatformSuperAdmin for userId=3 whose DB role is RestaurantOwner
            var spoofHub = CreateHubInstance("conn-spoof", BuildPrincipal(3, "tenant_owner", "PlatformSuperAdmin"));
            await spoofHub.OnConnectedAsync();
            if (!((StubHubCallerContext)spoofHub.Context).WasAborted)
                throw new Exception("DB-role mismatch must abort connection even if claim is forged.");

            if (hubGroups.Added.Count != 0)
                throw new Exception("Tenant or spoofed connections must join zero groups.");
        });

        long createdId = 0;

        await RunTest("4. CreateNotification broadcasts safely post-commit & scopes user-targeted pushes", async () =>
        {
            hubClients.Pushes.Clear();
            var saCtrl = CreateSaController(1, "sa_primary");

            var createRes = await saCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "High CPU Alert",
                Message = "Worker queue latency exceeded threshold.",
                Category = "System",
                Severity = "CRITICAL",
                Scope = "Platform",
                DedupeKey = "phase395-cpu-1"
            });

            if (GetStatusCode(createRes) != 201)
                throw new Exception($"Expected 201 Created, got {GetStatusCode(createRes)}.");

            var pushes = hubClients.Pushes.Where(p => p.Method == "NotificationCreated").ToList();
            if (pushes.Count != 1) throw new Exception($"Expected 1 NotificationCreated push, got {pushes.Count}.");
            if (pushes[0].GroupName != SuperAdminNotificationRealtimeService.PlatformAdminsGroup || pushes[0].IsAll)
                throw new Exception("Platform notification must broadcast strictly to platform-super-admins group.");

            string json = JsonSerializer.Serialize(pushes[0].Args[0]);
            if (json.Contains("PasswordHash", StringComparison.OrdinalIgnoreCase) || json.Contains("secret", StringComparison.OrdinalIgnoreCase))
                throw new Exception("Push payload must never expose sensitive credential fields.");

            using var doc = JsonDocument.Parse(json);
            createdId = doc.RootElement.GetProperty("notification").GetProperty("notificationId").GetInt64();

            // User-targeted notification must only push to super-admin-user:2, NOT platform-super-admins
            hubClients.Pushes.Clear();
            var targetedRes = await saCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Admin #2 Private Review",
                Message = "Assigned review task.",
                Category = "Security",
                Severity = "INFO",
                Scope = "Platform",
                TargetUserId = 2
            });
            if (GetStatusCode(targetedRes) != 201) throw new Exception("Targeted notification creation failed.");

            var targetedPushes = hubClients.Pushes.Where(p => p.Method == "NotificationCreated").ToList();
            if (targetedPushes.Count != 1 || targetedPushes[0].GroupName != SuperAdminNotificationRealtimeService.GetUserGroupName(2))
                throw new Exception("Targeted notification leaked outside target user's dedicated SignalR group.");
        });

        await RunTest("5. Duplicate retries and duplicate publish dispatches are suppressed", async () =>
        {
            hubClients.Pushes.Clear();
            var saCtrl = CreateSaController(1, "sa_primary");

            // API retry with same DedupeKey must deduplicate and emit 0 SignalR pushes
            var retryRes = await saCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "High CPU Alert",
                Message = "Worker queue latency exceeded threshold.",
                Category = "System",
                Severity = "CRITICAL",
                Scope = "Platform",
                DedupeKey = "phase395-cpu-1"
            });
            if (GetStatusCode(retryRes) != 200) throw new Exception("Expected 200 deduplicated response.");
            if (hubClients.Pushes.Count != 0) throw new Exception("Deduplicated retry must emit zero SignalR pushes.");

            // Direct duplicate publisher call with identical notification UpdatedAt must also suppress
            var entity = await ctrlDb.PlatformNotifications.AsNoTracking().FirstAsync(n => n.NotificationId == createdId);
            await publisher.PublishNotificationCreatedAsync(entity);
            int beforeCount = hubClients.Pushes.Count;
            await publisher.PublishNotificationCreatedAsync(entity);
            if (hubClients.Pushes.Count != beforeCount)
                throw new Exception("Duplicate SignalR dispatch with identical event key should be suppressed.");
        });

        await RunTest("6. MarkRead, Archive & MarkAllRead broadcast live updates strictly when changed", async () =>
        {
            hubClients.Pushes.Clear();
            var saCtrl = CreateSaController(1, "sa_primary");

            var readRes = await saCtrl.MarkNotificationRead(createdId);
            if (GetStatusCode(readRes) != 200) throw new Exception("MarkNotificationRead failed.");
            if (hubClients.Pushes.Count(p => p.Method == "NotificationRead") != 1)
                throw new Exception("Expected NotificationRead SignalR event.");

            // Idempotent repeat read must not emit duplicate event
            hubClients.Pushes.Clear();
            await saCtrl.MarkNotificationRead(createdId);
            if (hubClients.Pushes.Count != 0) throw new Exception("Repeat MarkNotificationRead must not emit duplicate broadcast.");

            var archRes = await saCtrl.ArchiveNotification(createdId);
            if (GetStatusCode(archRes) != 200) throw new Exception("ArchiveNotification failed.");
            if (hubClients.Pushes.Count(p => p.Method == "NotificationArchived") != 1)
                throw new Exception("Expected NotificationArchived SignalR event.");

            // Create new unread & test MarkAllRead broadcast
            await saCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Billing Sync",
                Message = "Invoice batch ready.",
                Category = "Billing",
                Severity = "INFO",
                Scope = "Tenant",
                OrganizationId = 10
            });
            hubClients.Pushes.Clear();
            var readAllRes = await saCtrl.MarkAllNotificationsRead(null, organizationId: 10);
            if (GetStatusCode(readAllRes) != 200) throw new Exception("MarkAllNotificationsRead failed.");
            if (hubClients.Pushes.Count(p => p.Method == "NotificationsAllRead") != 1)
                throw new Exception("Expected NotificationsAllRead SignalR event.");
        });

        await RunTest("7. Cross-tenant creation failure aborts before broadcast & reconnection restores tracking", async () =>
        {
            hubClients.Pushes.Clear();
            var saCtrl = CreateSaController(1, "sa_primary");

            // Org 10 notification referencing Org 20 subscription (500) must fail 403 and emit 0 SignalR pushes
            var crossRes = await saCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Cross-tenant mismatch",
                Message = "Should be blocked",
                Category = "Subscriptions",
                Severity = "WARNING",
                Scope = "Tenant",
                OrganizationId = 10,
                ActionModule = "subscriptions",
                ActionRecordId = 500
            });
            if (GetStatusCode(crossRes) != 403)
                throw new Exception($"Expected 403 cross-tenant rejection, got {GetStatusCode(crossRes)}.");
            if (hubClients.Pushes.Count != 0)
                throw new Exception("Rejected transaction must never broadcast over SignalR.");

            // Disconnect + Reconnect lifecycle check
            var hub1 = CreateHubInstance("conn-sa-1", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin"));
            await hub1.OnDisconnectedAsync(null);
            if (publisher.ActiveConnectionCount != 0)
                throw new Exception($"Expected ActiveConnectionCount=0 after disconnect, got {publisher.ActiveConnectionCount}.");

            hubGroups.Added.Clear();
            var hubReconnect = CreateHubInstance("conn-sa-2", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin"));
            await hubReconnect.OnConnectedAsync();
            if (publisher.ActiveConnectionCount != 1 ||
                !hubGroups.Added.Any(g => g.ConnectionId == "conn-sa-2" && g.GroupName == SuperAdminNotificationRealtimeService.PlatformAdminsGroup))
                throw new Exception("Reconnected SuperAdmin must restore connection count and group membership.");
        });

        Console.WriteLine("-----------------------------------------------------------------------");
        Console.WriteLine($"PHASE 3.95 SUMMARY: {passed} PASSED, {failed} FAILED");
        Console.WriteLine("=======================================================================");
        return failed == 0 ? 0 : 1;
    }
}
