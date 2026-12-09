namespace HMS.Tests;

using System;
using System.Collections.Concurrent;
using System.Collections.Generic;
using System.IdentityModel.Tokens.Jwt;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.WebSockets;
using System.Reflection;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using HMS.Controllers;
using HMS.Data;
using HMS.Hubs;
using HMS.Models;
using HMS.Services;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Http.Features;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.IdentityModel.Tokens;

public static class Phase395RealtimeNotificationsTests
{
    public sealed record RecordedPush(string? GroupName, string? ClientId, bool IsCaller, bool IsAll, string Method, object?[] Args);

    private sealed class RecordingClientProxy : IClientProxy
    {
        private readonly string? _groupName;
        private readonly string? _clientId;
        private readonly bool _isCaller;
        private readonly bool _isAll;
        private readonly List<RecordedPush> _sink;

        public RecordingClientProxy(string? groupName, string? clientId, bool isCaller, bool isAll, List<RecordedPush> sink)
        {
            _groupName = groupName;
            _clientId = clientId;
            _isCaller = isCaller;
            _isAll = isAll;
            _sink = sink;
        }

        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
        {
            lock (_sink)
            {
                _sink.Add(new RecordedPush(_groupName, _clientId, _isCaller, _isAll, method, args));
            }
            return Task.CompletedTask;
        }
    }

    private sealed class StubHubClients : IHubClients
    {
        public List<RecordedPush> Pushes { get; } = new();

        public IClientProxy All => new RecordingClientProxy(null, null, false, true, Pushes);
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => All;
        public IClientProxy Client(string connectionId) => new RecordingClientProxy(null, connectionId, false, false, Pushes);
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => new RecordingClientProxy(null, "clients", false, false, Pushes);
        public IClientProxy Group(string groupName) => new RecordingClientProxy(groupName, null, false, false, Pushes);
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => new RecordingClientProxy(groupName, null, false, false, Pushes);
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => new RecordingClientProxy(string.Join(",", groupNames), null, false, false, Pushes);
        public IClientProxy User(string userId) => new RecordingClientProxy($"user:{userId}", null, false, false, Pushes);
        public IClientProxy Users(IReadOnlyList<string> userIds) => new RecordingClientProxy("users", null, false, false, Pushes);
    }

    private sealed class StubHubCallerClients : IHubCallerClients
    {
        private readonly List<RecordedPush> _sink;
        public StubHubCallerClients(List<RecordedPush> sink) => _sink = sink;

        public IClientProxy Caller => new RecordingClientProxy(null, null, true, false, _sink);
        public IClientProxy Others => new RecordingClientProxy("others", null, false, false, _sink);
        public IClientProxy OthersInGroup(string groupName) => new RecordingClientProxy(groupName, null, false, false, _sink);
        public IClientProxy All => new RecordingClientProxy(null, null, false, true, _sink);
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => All;
        public IClientProxy Client(string connectionId) => new RecordingClientProxy(null, connectionId, false, false, _sink);
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => new RecordingClientProxy(null, "clients", false, false, _sink);
        public IClientProxy Group(string groupName) => new RecordingClientProxy(groupName, null, false, false, _sink);
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => new RecordingClientProxy(groupName, null, false, false, _sink);
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => new RecordingClientProxy(string.Join(",", groupNames), null, false, false, _sink);
        public IClientProxy User(string userId) => new RecordingClientProxy($"user:{userId}", null, false, false, _sink);
        public IClientProxy Users(IReadOnlyList<string> userIds) => new RecordingClientProxy("users", null, false, false, _sink);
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

    private sealed class ThrowingPublisher : ISuperAdminNotificationPublisher
    {
        public int ActiveConnectionCount => 0;
        public int PublishAttemptCount { get; private set; }

        public void TrackConnection(string connectionId, long userId) { }
        public void UntrackConnection(string connectionId) { }

        public Task PublishNotificationCreatedAsync(PlatformNotification notification, CancellationToken cancellationToken = default)
        {
            PublishAttemptCount++;
            throw new InvalidOperationException("Simulated SignalR broker outage on NotificationCreated.");
        }

        public Task PublishNotificationReadAsync(PlatformNotification notification, CancellationToken cancellationToken = default)
        {
            PublishAttemptCount++;
            throw new InvalidOperationException("Simulated SignalR broker outage on NotificationRead.");
        }

        public Task PublishNotificationArchivedAsync(PlatformNotification notification, CancellationToken cancellationToken = default)
        {
            PublishAttemptCount++;
            throw new InvalidOperationException("Simulated SignalR broker outage on NotificationArchived.");
        }

        public Task PublishNotificationsAllReadAsync(long? actorUserId, long? organizationId, int updatedCount, int unreadCount, CancellationToken cancellationToken = default)
        {
            PublishAttemptCount++;
            throw new InvalidOperationException("Simulated SignalR broker outage on NotificationsAllRead.");
        }
    }

    private sealed class FailingSaveAppDbContext : AppDbContext
    {
        public FailingSaveAppDbContext(DbContextOptions<AppDbContext> options) : base(options) { }

        public override Task<int> SaveChangesAsync(CancellationToken cancellationToken = default)
        {
            throw new DbUpdateException("Simulated database write failure.");
        }
    }

    private static ClaimsPrincipal BuildPrincipal(
        long userId,
        string username,
        string role,
        bool authenticated = true,
        string? tokenType = null,
        string? sid = "sid-sa-1-active",
        string? tokenScope = null,
        string authType = "Bearer",
        DateTime? expiresAtUtc = null)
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
        if (!string.IsNullOrWhiteSpace(sid))
        {
            claims.Add(new Claim("sid", sid));
        }
        if (!string.IsNullOrWhiteSpace(tokenType))
        {
            claims.Add(new Claim("token_type", tokenType));
        }
        if (!string.IsNullOrWhiteSpace(tokenScope))
        {
            claims.Add(new Claim("tokenScope", tokenScope));
        }
        if (expiresAtUtc.HasValue)
        {
            long exp = new DateTimeOffset(expiresAtUtc.Value).ToUnixTimeSeconds();
            claims.Add(new Claim("exp", exp.ToString()));
        }

        return new ClaimsPrincipal(new ClaimsIdentity(claims, authType));
    }

    private static string CreateSignedJwt(
        string signingKey,
        string issuer,
        string audience,
        long userId,
        string username,
        string role,
        string sid,
        DateTime expiresAtUtc)
    {
        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(signingKey));
        var creds = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);
        var claims = new List<Claim>
        {
            new Claim(JwtRegisteredClaimNames.Sub, userId.ToString()),
            new Claim(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString("N")),
            new Claim("sid", sid),
            new Claim("userId", userId.ToString()),
            new Claim(ClaimTypes.Name, username),
            new Claim(ClaimTypes.Role, role),
            new Claim("roleName", role),
        };

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            notBefore: DateTime.UtcNow.AddMinutes(-1),
            expires: expiresAtUtc,
            signingCredentials: creds);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }

    private static int GetStatusCode(IActionResult result) => result switch
    {
        ObjectResult obj => obj.StatusCode ?? 200,
        StatusCodeResult sc => sc.StatusCode,
        _ => 200
    };

    private static async Task<List<JsonDocument>> ReadSignalRFramesAsync(
        ClientWebSocket ws,
        Func<List<JsonDocument>, bool> stopCondition,
        TimeSpan timeout)
    {
        var docs = new List<JsonDocument>();
        var buffer = new byte[16384];
        var sb = new StringBuilder();
        using var cts = new CancellationTokenSource(timeout);

        while (!stopCondition(docs) && ws.State == WebSocketState.Open && !cts.IsCancellationRequested)
        {
            var ms = new MemoryStream();
            WebSocketReceiveResult res;
            do
            {
                res = await ws.ReceiveAsync(new ArraySegment<byte>(buffer), cts.Token);
                if (res.MessageType == WebSocketMessageType.Close)
                {
                    return docs;
                }
                ms.Write(buffer, 0, res.Count);
            } while (!res.EndOfMessage);

            sb.Append(Encoding.UTF8.GetString(ms.ToArray()));
            string content = sb.ToString();
            int idx;
            while ((idx = content.IndexOf('\x1e')) >= 0)
            {
                string frame = content[..idx].Trim();
                content = content[(idx + 1)..];
                if (!string.IsNullOrEmpty(frame))
                {
                    docs.Add(JsonDocument.Parse(frame));
                }
            }
            sb.Clear();
            sb.Append(content);
        }

        return docs;
    }

    public static async Task<int> RunAsync(string[]? args = null)
    {
        Console.WriteLine("=======================================================================");
        Console.WriteLine("  STARTING PHASE 3.95 / 3.96 SUPER ADMIN REAL-TIME NOTIFICATIONS TESTS");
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

        DateTime utcNow = DateTime.UtcNow;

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
                new User { UserId = 1, RoleId = 1, UserName = "sa_primary", Email = "sa1@pirnav.com", IsActive = true, PasswordHash = "x", CreatedAt = utcNow, UpdatedAt = utcNow },
                new User { UserId = 2, RoleId = 1, UserName = "sa_secondary", Email = "sa2@pirnav.com", IsActive = true, PasswordHash = "x", CreatedAt = utcNow, UpdatedAt = utcNow },
                new User { UserId = 3, RoleId = 2, UserName = "tenant_owner", Email = "owner@oceanic.test", IsActive = true, PasswordHash = "x", CreatedAt = utcNow, UpdatedAt = utcNow }
            );
            seedDb.UserSessions.AddRange(
                new UserSession
                {
                    UserSessionId = 1001,
                    SessionKey = "sid-sa-1-active",
                    UserId = 1,
                    RoleName = "PlatformSuperAdmin",
                    Status = "Active",
                    CreatedAt = utcNow.AddMinutes(-10),
                    LastActivityAt = utcNow,
                    ExpiresAt = utcNow.AddHours(2),
                    UpdatedAt = utcNow
                },
                new UserSession
                {
                    UserSessionId = 1002,
                    SessionKey = "sid-sa-2-active",
                    UserId = 2,
                    RoleName = "PlatformSuperAdmin",
                    Status = "Active",
                    CreatedAt = utcNow.AddMinutes(-10),
                    LastActivityAt = utcNow,
                    ExpiresAt = utcNow.AddHours(2),
                    UpdatedAt = utcNow
                },
                new UserSession
                {
                    UserSessionId = 1003,
                    SessionKey = "sid-sa-1-revoked",
                    UserId = 1,
                    RoleName = "PlatformSuperAdmin",
                    Status = "Revoked",
                    RevokedAt = utcNow.AddMinutes(-2),
                    RevocationReason = "Admin forced logout",
                    CreatedAt = utcNow.AddMinutes(-20),
                    LastActivityAt = utcNow.AddMinutes(-5),
                    ExpiresAt = utcNow.AddHours(2),
                    UpdatedAt = utcNow
                },
                new UserSession
                {
                    UserSessionId = 1004,
                    SessionKey = "sid-sa-1-expired",
                    UserId = 1,
                    RoleName = "PlatformSuperAdmin",
                    Status = "Active",
                    CreatedAt = utcNow.AddHours(-5),
                    LastActivityAt = utcNow.AddHours(-4),
                    ExpiresAt = utcNow.AddMinutes(-1),
                    UpdatedAt = utcNow.AddHours(-4)
                },
                new UserSession
                {
                    UserSessionId = 1005,
                    SessionKey = "sid-tenant-3-active",
                    UserId = 3,
                    OrganizationId = 10,
                    RoleName = "RestaurantOwner",
                    Status = "Active",
                    CreatedAt = utcNow.AddMinutes(-10),
                    LastActivityAt = utcNow,
                    ExpiresAt = utcNow.AddHours(2),
                    UpdatedAt = utcNow
                }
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
        SuperAdminController CreateSaController(
            long userId = 1,
            string username = "sa_primary",
            string sid = "sid-sa-1-active",
            AppDbContext? overrideDb = null,
            ISuperAdminNotificationPublisher? overridePublisher = null) =>
            new(overrideDb ?? ctrlDb, null, null, null, null, overridePublisher ?? publisher)
            {
                ControllerContext = new ControllerContext
                {
                    HttpContext = new DefaultHttpContext
                    {
                        User = BuildPrincipal(userId, username, "PlatformSuperAdmin", sid: sid)
                    }
                }
            };

        await RunTest("1. Hub class authorization and SuperAdmin connection joins isolated groups", async () =>
        {
            var authAttr = typeof(SuperAdminNotificationHub).GetCustomAttribute<AuthorizeAttribute>();
            if (authAttr == null || !string.Equals(authAttr.Roles, "PlatformSuperAdmin", StringComparison.Ordinal))
                throw new Exception("SuperAdminNotificationHub must declare [Authorize(Roles = \"PlatformSuperAdmin\")].");

            var hub = CreateHubInstance("conn-sa-1", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin", sid: "sid-sa-1-active"));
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

        await RunTest("2. Unauthorized, mock, and customer connections are rejected immediately", async () =>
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

            var custScopeHub = CreateHubInstance("conn-cust-scope", BuildPrincipal(1, "cust_2", "PlatformSuperAdmin", authenticated: true, tokenScope: CustomerAuthService.CustomerAuthScope));
            await custScopeHub.OnConnectedAsync();
            if (!((StubHubCallerContext)custScopeHub.Context).WasAborted)
                throw new Exception("CustomerPortal scoped token connection must be aborted.");

            var mockHub = CreateHubInstance("conn-mock", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin", authenticated: true, authType: "MockBearer"));
            await mockHub.OnConnectedAsync();
            if (!((StubHubCallerContext)mockHub.Context).WasAborted)
                throw new Exception("MockBearer authentication must be rejected on SuperAdminNotificationHub.");

            if (hubGroups.Added.Count != 0)
                throw new Exception("Rejected connections must not join any notification group.");
        });

        await RunTest("3. Tenant/staff user connection is rejected even with valid DB user or spoofed claim", async () =>
        {
            hubGroups.Added.Clear();
            var tenantHub = CreateHubInstance("conn-tenant", BuildPrincipal(3, "tenant_owner", "RestaurantOwner", sid: "sid-tenant-3-active"));
            await tenantHub.OnConnectedAsync();
            if (!((StubHubCallerContext)tenantHub.Context).WasAborted)
                throw new Exception("Tenant user must be rejected from SuperAdminNotificationHub.");

            var spoofHub = CreateHubInstance("conn-spoof", BuildPrincipal(3, "tenant_owner", "PlatformSuperAdmin", sid: "sid-tenant-3-active"));
            await spoofHub.OnConnectedAsync();
            if (!((StubHubCallerContext)spoofHub.Context).WasAborted)
                throw new Exception("DB-role mismatch must abort connection even if claim is forged.");

            if (hubGroups.Added.Count != 0)
                throw new Exception("Tenant or spoofed connections must join zero groups.");
        });

        await RunTest("4. Missing, revoked, and expired sessions are rejected and active connections are evicted on revocation", async () =>
        {
            hubGroups.Added.Clear();
            var missingSidHub = CreateHubInstance("conn-no-sid", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin", sid: ""));
            await missingSidHub.OnConnectedAsync();
            if (!((StubHubCallerContext)missingSidHub.Context).WasAborted)
                throw new Exception("Connection without sid claim must be aborted.");

            var revokedSidHub = CreateHubInstance("conn-revoked-sid", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin", sid: "sid-sa-1-revoked"));
            await revokedSidHub.OnConnectedAsync();
            if (!((StubHubCallerContext)revokedSidHub.Context).WasAborted)
                throw new Exception("Revoked session connection must be aborted.");

            var expiredSidHub = CreateHubInstance("conn-expired-sid", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin", sid: "sid-sa-1-expired"));
            await expiredSidHub.OnConnectedAsync();
            if (!((StubHubCallerContext)expiredSidHub.Context).WasAborted)
                throw new Exception("Expired DB session connection must be aborted.");

            var expiredJwtHub = CreateHubInstance("conn-expired-jwt", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin", sid: "sid-sa-1-active", expiresAtUtc: DateTime.UtcNow.AddSeconds(-5)));
            await expiredJwtHub.OnConnectedAsync();
            if (!((StubHubCallerContext)expiredJwtHub.Context).WasAborted)
                throw new Exception("Expired JWT claim connection must be aborted.");

            // Active connection eviction when RevokeSession is invoked on SuperAdminController
            var tempSession = new UserSession
            {
                UserSessionId = 1099,
                SessionKey = "sid-sa-2-temp-evict",
                UserId = 2,
                RoleName = "PlatformSuperAdmin",
                Status = "Active",
                CreatedAt = DateTime.UtcNow,
                LastActivityAt = DateTime.UtcNow,
                ExpiresAt = DateTime.UtcNow.AddHours(1),
                UpdatedAt = DateTime.UtcNow
            };
            ctrlDb.UserSessions.Add(tempSession);
            await ctrlDb.SaveChangesAsync();

            var liveHub = CreateHubInstance("conn-sa2-evict", BuildPrincipal(2, "sa_secondary", "PlatformSuperAdmin", sid: "sid-sa-2-temp-evict"));
            await liveHub.OnConnectedAsync();
            var liveCtx = (StubHubCallerContext)liveHub.Context;
            if (liveCtx.WasAborted) throw new Exception("Active SuperAdmin #2 temp connection should connect.");

            hubClients.Pushes.Clear();
            hubGroups.Removed.Clear();
            var saCtrl = CreateSaController(1, "sa_primary", "sid-sa-1-active");
            var revokeRes = await saCtrl.RevokeSession(1099, new SuperAdminController.SessionRevokeDto { Reason = "Security revocation test" });
            if (GetStatusCode(revokeRes) != 200) throw new Exception($"Expected 200 on RevokeSession, got {GetStatusCode(revokeRes)}.");

            if (!liveCtx.WasAborted)
                throw new Exception("Active SignalR connection for revoked session must be aborted immediately.");
            if (!hubClients.Pushes.Any(p => p.ClientId == "conn-sa2-evict" && p.Method == "SessionRevoked"))
                throw new Exception("Expected SessionRevoked SignalR event pushed to revoked connection.");
            if (!hubGroups.Removed.Any(r => r.ConnectionId == "conn-sa2-evict" && r.GroupName == SuperAdminNotificationRealtimeService.PlatformAdminsGroup))
                throw new Exception("Evicted connection must be removed from platform-super-admins group.");
        });

        long createdId = 0;

        await RunTest("5. CreateNotification broadcasts safely post-commit & scopes user-targeted vs platform pushes", async () =>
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
                ActionModule = "system-health",
                SourceType = "SystemMonitor",
                SourceRecordId = 77,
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
            var root = doc.RootElement;
            if (string.IsNullOrWhiteSpace(root.GetProperty("eventId").GetString()) ||
                root.GetProperty("eventType").GetString() != "NotificationCreated")
                throw new Exception("Event envelope must include eventId and eventType.");

            var notif = root.GetProperty("notification");
            createdId = notif.GetProperty("notificationId").GetInt64();
            if (notif.GetProperty("id").GetInt64() != createdId ||
                notif.GetProperty("sourceType").GetString() != "SystemMonitor" ||
                notif.GetProperty("sourceRecordId").GetInt64() != 77 ||
                notif.GetProperty("actionModule").GetString() != "system-health" ||
                notif.GetProperty("dedupeKey").GetString() != "phase395-cpu-1")
                throw new Exception("NotificationCreated projection properties mismatch controller contract.");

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

        await RunTest("6. Duplicate retries and duplicate publish dispatches are suppressed", async () =>
        {
            hubClients.Pushes.Clear();
            var saCtrl = CreateSaController(1, "sa_primary");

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

            var entity = await ctrlDb.PlatformNotifications.AsNoTracking().FirstAsync(n => n.NotificationId == createdId);
            await publisher.PublishNotificationCreatedAsync(entity);
            int beforeCount = hubClients.Pushes.Count;
            await Task.WhenAll(
                publisher.PublishNotificationCreatedAsync(entity),
                publisher.PublishNotificationCreatedAsync(entity),
                publisher.PublishNotificationCreatedAsync(entity));
            if (hubClients.Pushes.Count != beforeCount)
                throw new Exception("Concurrent duplicate SignalR dispatches with identical event key should be suppressed.");
        });

        await RunTest("7. MarkRead, Archive & MarkAllRead broadcast live updates strictly when changed", async () =>
        {
            hubClients.Pushes.Clear();
            var saCtrl = CreateSaController(1, "sa_primary");

            var readRes = await saCtrl.MarkNotificationRead(createdId);
            if (GetStatusCode(readRes) != 200) throw new Exception("MarkNotificationRead failed.");
            var readPush = hubClients.Pushes.SingleOrDefault(p => p.Method == "NotificationRead");
            if (readPush == null) throw new Exception("Expected NotificationRead SignalR event.");

            // Idempotent repeat read must not emit duplicate event
            hubClients.Pushes.Clear();
            await saCtrl.MarkNotificationRead(createdId);
            if (hubClients.Pushes.Count != 0) throw new Exception("Repeat MarkNotificationRead must not emit duplicate broadcast.");

            // Archiving an already-Read notification must report wasUnread=false
            var archRes = await saCtrl.ArchiveNotification(createdId);
            if (GetStatusCode(archRes) != 200) throw new Exception("ArchiveNotification failed.");
            var archPush = hubClients.Pushes.SingleOrDefault(p => p.Method == "NotificationArchived");
            if (archPush == null) throw new Exception("Expected NotificationArchived SignalR event.");
            using (var archDoc = JsonDocument.Parse(JsonSerializer.Serialize(archPush.Args[0])))
            {
                if (archDoc.RootElement.GetProperty("wasUnread").GetBoolean())
                    throw new Exception("Archiving an already-Read notification must report wasUnread=false.");
            }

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
            var allReadPushes = hubClients.Pushes.Where(p => p.Method == "NotificationsAllRead").ToList();
            if (allReadPushes.Count != 1) throw new Exception("Expected 1 NotificationsAllRead SignalR event.");

            // User #2 marking only their private targeted notification read must NOT broadcast to platform-super-admins
            hubClients.Pushes.Clear();
            var sa2Ctrl = CreateSaController(2, "sa_secondary", "sid-sa-2-active");
            var readAllPrivateRes = await sa2Ctrl.MarkAllNotificationsRead(new SuperAdminController.NotificationReadAllDto
            {
                Category = "Security",
                Scope = "Platform"
            });
            if (GetStatusCode(readAllPrivateRes) != 200) throw new Exception("MarkAllNotificationsRead for SA2 failed.");
            var privateAllReadPush = hubClients.Pushes.SingleOrDefault(p => p.Method == "NotificationsAllRead");
            if (privateAllReadPush == null || privateAllReadPush.GroupName != SuperAdminNotificationRealtimeService.GetUserGroupName(2))
                throw new Exception("Private-only MarkAllNotificationsRead must stay isolated to target user group.");
        });

        await RunTest("8. Cross-tenant & DB transaction failures emit 0 broadcasts; reconnection restores tracking", async () =>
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
                throw new Exception("Rejected cross-tenant operation must never broadcast over SignalR.");

            // Simulate DB write/SaveChanges failure during CreateNotification
            await using var failingDb = new FailingSaveAppDbContext(dbOptions);
            var failingCtrl = CreateSaController(1, "sa_primary", overrideDb: failingDb);
            var dbFailRes = await failingCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Should Rollback",
                Message = "Database SaveChanges throws DbUpdateException",
                Category = "System",
                Severity = "WARNING",
                Scope = "Platform"
            });
            if (GetStatusCode(dbFailRes) < 400)
                throw new Exception($"Expected error status on DB SaveChanges failure, got {GetStatusCode(dbFailRes)}.");
            if (hubClients.Pushes.Count != 0)
                throw new Exception("Database transaction failure must emit zero SignalR broadcasts.");

            // Disconnect + Reconnect lifecycle check
            var hub1 = CreateHubInstance("conn-sa-1", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin"));
            await hub1.OnDisconnectedAsync(null);
            if (publisher.ActiveConnectionCount != 0)
                throw new Exception($"Expected ActiveConnectionCount=0 after disconnect, got {publisher.ActiveConnectionCount}.");

            hubGroups.Added.Clear();
            var hubReconnect = CreateHubInstance("conn-sa-2", BuildPrincipal(1, "sa_primary", "PlatformSuperAdmin"));
            await hubReconnect.OnConnectedAsync();
            if (publisher.ActiveConnectionCount != 1 ||
                !hubGroups.Added.Any(g => g.ConnectionId == "conn-sa-2" && g.GroupName == SuperAdminNotificationRealtimeService.PlatformAdminsGroup) ||
                !hubGroups.Added.Any(g => g.ConnectionId == "conn-sa-2" && g.GroupName == SuperAdminNotificationRealtimeService.GetUserGroupName(1)))
                throw new Exception("Reconnected SuperAdmin must restore connection count and both group memberships.");
        });

        await RunTest("9. Publisher failure does not undo committed DB operations or return 500", async () =>
        {
            var throwingPublisher = new ThrowingPublisher();
            var resilientCtrl = CreateSaController(1, "sa_primary", overridePublisher: throwingPublisher);

            var createRes = await resilientCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Committed Despite SignalR Failure",
                Message = "Persistence must succeed even when SignalR throws.",
                Category = "System",
                Severity = "INFO",
                Scope = "Platform",
                DedupeKey = "phase396-pub-fail-1"
            });
            if (GetStatusCode(createRes) != 201)
                throw new Exception($"Expected 201 Created even when publisher fails, got {GetStatusCode(createRes)}.");

            var persisted = await ctrlDb.PlatformNotifications.AsNoTracking()
                .FirstOrDefaultAsync(n => n.DedupeKey == "phase396-pub-fail-1");
            if (persisted == null)
                throw new Exception("Created notification was not persisted when publisher threw.");

            var readRes = await resilientCtrl.MarkNotificationRead(persisted.NotificationId);
            if (GetStatusCode(readRes) != 200)
                throw new Exception($"Expected 200 on MarkNotificationRead when publisher fails, got {GetStatusCode(readRes)}.");

            var afterRead = await ctrlDb.PlatformNotifications.AsNoTracking()
                .FirstAsync(n => n.NotificationId == persisted.NotificationId);
            if (afterRead.Status != "Read")
                throw new Exception("Read status was not committed when publisher threw.");

            var archRes = await resilientCtrl.ArchiveNotification(persisted.NotificationId);
            if (GetStatusCode(archRes) != 200)
                throw new Exception($"Expected 200 on ArchiveNotification when publisher fails, got {GetStatusCode(archRes)}.");

            var afterArch = await ctrlDb.PlatformNotifications.AsNoTracking()
                .FirstAsync(n => n.NotificationId == persisted.NotificationId);
            if (afterArch.Status != "Archived")
                throw new Exception("Archived status was not committed when publisher threw.");

            await resilientCtrl.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Committed Unread For ReadAll",
                Message = "MarkAllRead resilience check.",
                Category = "System",
                Severity = "INFO",
                Scope = "Platform"
            });
            var readAllRes = await resilientCtrl.MarkAllNotificationsRead(null);
            if (GetStatusCode(readAllRes) != 200)
                throw new Exception($"Expected 200 on MarkAllNotificationsRead when publisher fails, got {GetStatusCode(readAllRes)}.");

            if (throwingPublisher.PublishAttemptCount < 4)
                throw new Exception($"Expected publisher to be invoked for all 4 operations, got {throwingPublisher.PublishAttemptCount}.");
        });

        await RunTest("10. Live Kestrel WebSocket integration test verifies JWT auth, real-time events, and revocation", async () =>
        {
            const string jwtKey = "Phase396_Integration_SuperSecret_SigningKey_AtLeast32Chars!";
            const string jwtIssuer = "pirnav-test-issuer";
            const string jwtAudience = "pirnav-test-audience";
            var liveDbName = $"pirnav_396_live_ws_{Guid.NewGuid():N}";

            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseUrls("http://127.0.0.1:0");
            builder.Logging.ClearProviders();

            builder.Services.AddDbContext<AppDbContext>(opt => opt.UseInMemoryDatabase(liveDbName));
            builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme)
                .AddJwtBearer(options =>
                {
                    options.TokenValidationParameters = new TokenValidationParameters
                    {
                        ValidateIssuer = true,
                        ValidateAudience = true,
                        ValidateLifetime = true,
                        ValidateIssuerSigningKey = true,
                        ValidIssuer = jwtIssuer,
                        ValidAudience = jwtAudience,
                        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey)),
                        ClockSkew = TimeSpan.Zero
                    };
                    options.Events = new JwtBearerEvents
                    {
                        OnMessageReceived = context =>
                        {
                            var accessToken = context.Request.Query["access_token"].ToString();
                            var path = context.HttpContext.Request.Path;
                            if (!string.IsNullOrEmpty(accessToken) && path.StartsWithSegments("/hubs"))
                            {
                                context.Token = accessToken;
                            }
                            return Task.CompletedTask;
                        },
                        OnTokenValidated = SessionSecurityService.ValidateStaffJwtSessionAsync
                    };
                });
            builder.Services.AddAuthorization();
            builder.Services.AddSingleton<ISuperAdminNotificationPublisher, SuperAdminNotificationRealtimeService>();
            builder.Services.AddSignalR();
            builder.Services.AddControllers().AddApplicationPart(typeof(SuperAdminController).Assembly);

            await using var app = builder.Build();
            app.UseRouting();
            app.UseAuthentication();
            app.UseAuthorization();
            app.MapControllers();
            app.MapHub<SuperAdminNotificationHub>("/hubs/super-admin-notifications");

            await app.StartAsync();
            try
            {
                var baseUri = new Uri(app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First());

                using (var seedScope = app.Services.CreateScope())
                {
                    var liveDb = seedScope.ServiceProvider.GetRequiredService<AppDbContext>();
                    var now = DateTime.UtcNow;
                    liveDb.Roles.AddRange(
                        new Role { RoleId = 1, RoleName = "PlatformSuperAdmin", IsActive = true },
                        new Role { RoleId = 2, RoleName = "RestaurantOwner", IsActive = true }
                    );
                    liveDb.Users.AddRange(
                        new User { UserId = 10, RoleId = 1, UserName = "live_sa", Email = "live_sa@pirnav.com", IsActive = true, PasswordHash = "x", CreatedAt = now, UpdatedAt = now },
                        new User { UserId = 20, RoleId = 2, UserName = "live_tenant", Email = "live_tenant@pirnav.com", IsActive = true, PasswordHash = "x", CreatedAt = now, UpdatedAt = now }
                    );
                    liveDb.UserSessions.AddRange(
                        new UserSession { UserSessionId = 9001, SessionKey = "live-sa-sid", UserId = 10, RoleName = "PlatformSuperAdmin", Status = "Active", CreatedAt = now, LastActivityAt = now, ExpiresAt = now.AddHours(1), UpdatedAt = now },
                        new UserSession { UserSessionId = 9002, SessionKey = "live-sa-revoked-sid", UserId = 10, RoleName = "PlatformSuperAdmin", Status = "Revoked", RevokedAt = now.AddMinutes(-1), CreatedAt = now.AddMinutes(-10), LastActivityAt = now, ExpiresAt = now.AddHours(1), UpdatedAt = now },
                        new UserSession { UserSessionId = 9003, SessionKey = "live-tenant-sid", UserId = 20, RoleName = "RestaurantOwner", Status = "Active", CreatedAt = now, LastActivityAt = now, ExpiresAt = now.AddHours(1), UpdatedAt = now }
                    );
                    await liveDb.SaveChangesAsync();
                }

                string validSaJwt = CreateSignedJwt(jwtKey, jwtIssuer, jwtAudience, 10, "live_sa", "PlatformSuperAdmin", "live-sa-sid", DateTime.UtcNow.AddMinutes(30));
                string revokedSaJwt = CreateSignedJwt(jwtKey, jwtIssuer, jwtAudience, 10, "live_sa", "PlatformSuperAdmin", "live-sa-revoked-sid", DateTime.UtcNow.AddMinutes(30));
                string tenantJwt = CreateSignedJwt(jwtKey, jwtIssuer, jwtAudience, 20, "live_tenant", "RestaurantOwner", "live-tenant-sid", DateTime.UtcNow.AddMinutes(30));

                using var http = new HttpClient { BaseAddress = baseUri };

                // 1. Anonymous negotiate must fail 401
                var anonNeg = await http.PostAsync("/hubs/super-admin-notifications/negotiate?negotiateVersion=1", null);
                if (anonNeg.StatusCode != HttpStatusCode.Unauthorized)
                    throw new Exception($"Expected 401 for anonymous negotiate, got {anonNeg.StatusCode}.");

                // 2. Tenant user negotiate must fail 403
                using (var req = new HttpRequestMessage(HttpMethod.Post, "/hubs/super-admin-notifications/negotiate?negotiateVersion=1"))
                {
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", tenantJwt);
                    var tenantNeg = await http.SendAsync(req);
                    if (tenantNeg.StatusCode != HttpStatusCode.Forbidden)
                        throw new Exception($"Expected 403 for tenant user negotiate, got {tenantNeg.StatusCode}.");
                }

                // 3. Revoked session negotiate must fail 401
                using (var req = new HttpRequestMessage(HttpMethod.Post, "/hubs/super-admin-notifications/negotiate?negotiateVersion=1"))
                {
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", revokedSaJwt);
                    var revNeg = await http.SendAsync(req);
                    if (revNeg.StatusCode != HttpStatusCode.Unauthorized)
                        throw new Exception($"Expected 401 for revoked session negotiate, got {revNeg.StatusCode}.");
                }

                // 4. Valid PlatformSuperAdmin negotiates & connects via real WebSocket
                string connectionToken;
                using (var req = new HttpRequestMessage(HttpMethod.Post, "/hubs/super-admin-notifications/negotiate?negotiateVersion=1"))
                {
                    req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", validSaJwt);
                    var negRes = await http.SendAsync(req);
                    negRes.EnsureSuccessStatusCode();
                    using var negDoc = JsonDocument.Parse(await negRes.Content.ReadAsStringAsync());
                    connectionToken = negDoc.RootElement.GetProperty("connectionToken").GetString()!;
                }

                using var ws = new ClientWebSocket();
                var wsUri = new Uri($"ws://{baseUri.Host}:{baseUri.Port}/hubs/super-admin-notifications?id={Uri.EscapeDataString(connectionToken)}&access_token={Uri.EscapeDataString(validSaJwt)}");
                await ws.ConnectAsync(wsUri, CancellationToken.None);

                byte[] handshakeBytes = Encoding.UTF8.GetBytes("{\"protocol\":\"json\",\"version\":1}\x1e");
                await ws.SendAsync(handshakeBytes, WebSocketMessageType.Text, true, CancellationToken.None);

                var initialFrames = await ReadSignalRFramesAsync(
                    ws,
                    frames => frames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "Connected"),
                    TimeSpan.FromSeconds(5));
                if (!initialFrames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "Connected"))
                    throw new Exception("Live WebSocket did not receive Connected handshake frame.");

                // 5. Real HTTP POST /api/v1/super-admin/notifications -> live NotificationCreated frame over WebSocket
                http.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", validSaJwt);
                var postContent = new StringContent(JsonSerializer.Serialize(new
                {
                    title = "Live Kestrel WebSocket Notification",
                    message = "Delivered end-to-end over SignalR WebSocket.",
                    category = "System",
                    severity = "CRITICAL",
                    scope = "Platform"
                }), Encoding.UTF8, "application/json");
                var createHttpRes = await http.PostAsync("/api/v1/super-admin/notifications", postContent);
                if (createHttpRes.StatusCode != HttpStatusCode.Created)
                    throw new Exception($"Expected 201 from live HTTP CreateNotification, got {createHttpRes.StatusCode}.");

                long liveNotifId;
                using (var createDoc = JsonDocument.Parse(await createHttpRes.Content.ReadAsStringAsync()))
                {
                    liveNotifId = createDoc.RootElement.GetProperty("data").GetProperty("notificationId").GetInt64();
                }

                var createdFrames = await ReadSignalRFramesAsync(
                    ws,
                    frames => frames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationCreated"),
                    TimeSpan.FromSeconds(5));
                var createdFrame = createdFrames.FirstOrDefault(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationCreated");
                if (createdFrame == null)
                    throw new Exception("Live WebSocket did not receive NotificationCreated frame.");
                if (createdFrame.RootElement.GetProperty("arguments")[0].GetProperty("notification").GetProperty("notificationId").GetInt64() != liveNotifId)
                    throw new Exception("NotificationCreated WebSocket payload notificationId mismatch.");

                // 6. Real HTTP PATCH read -> live NotificationRead frame
                var readHttpRes = await http.PatchAsync($"/api/v1/super-admin/notifications/{liveNotifId}/read", new StringContent("{}", Encoding.UTF8, "application/json"));
                readHttpRes.EnsureSuccessStatusCode();
                var readFrames = await ReadSignalRFramesAsync(
                    ws,
                    frames => frames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationRead"),
                    TimeSpan.FromSeconds(5));
                if (!readFrames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationRead"))
                    throw new Exception("Live WebSocket did not receive NotificationRead frame.");

                // 6b. Real HTTP PATCH archive -> live NotificationArchived frame
                var archHttpRes = await http.PatchAsync($"/api/v1/super-admin/notifications/{liveNotifId}/archive", new StringContent("{}", Encoding.UTF8, "application/json"));
                archHttpRes.EnsureSuccessStatusCode();
                var archFrames = await ReadSignalRFramesAsync(
                    ws,
                    frames => frames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationArchived"),
                    TimeSpan.FromSeconds(5));
                if (!archFrames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationArchived"))
                    throw new Exception("Live WebSocket did not receive NotificationArchived frame.");

                // 6c. Create another unread notification & POST read-all -> live NotificationsAllRead frame
                var postContent2 = new StringContent(JsonSerializer.Serialize(new
                {
                    title = "Live Batch Notification",
                    message = "Batch read-all WebSocket verification.",
                    category = "System",
                    severity = "INFO",
                    scope = "Platform"
                }), Encoding.UTF8, "application/json");
                var createHttpRes2 = await http.PostAsync("/api/v1/super-admin/notifications", postContent2);
                if (createHttpRes2.StatusCode != HttpStatusCode.Created)
                    throw new Exception($"Expected 201 on second notification, got {createHttpRes2.StatusCode}.");

                var readAllHttpRes = await http.PostAsync("/api/v1/super-admin/notifications/read-all", new StringContent("{}", Encoding.UTF8, "application/json"));
                readAllHttpRes.EnsureSuccessStatusCode();
                var allReadFrames = await ReadSignalRFramesAsync(
                    ws,
                    frames => frames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationsAllRead"),
                    TimeSpan.FromSeconds(5));
                if (!allReadFrames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "NotificationsAllRead"))
                    throw new Exception("Live WebSocket did not receive NotificationsAllRead frame.");

                // 7. Revoke active session -> live SessionRevoked + connection terminated + reconnect rejected
                var revokeHttpRes = await http.PatchAsync(
                    "/api/v1/super-admin/sessions/9001/revoke",
                    new StringContent("{\"reason\":\"Live WS session revocation\"}", Encoding.UTF8, "application/json"));
                revokeHttpRes.EnsureSuccessStatusCode();

                var revokedFrames = await ReadSignalRFramesAsync(
                    ws,
                    frames => frames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "SessionRevoked"),
                    TimeSpan.FromSeconds(5));
                if (!revokedFrames.Any(f => f.RootElement.TryGetProperty("target", out var t) && t.GetString() == "SessionRevoked"))
                    throw new Exception("Live WebSocket did not receive SessionRevoked frame on session revocation.");

                using var postRevokeReq = new HttpRequestMessage(HttpMethod.Post, "/hubs/super-admin-notifications/negotiate?negotiateVersion=1");
                postRevokeReq.Headers.Authorization = new AuthenticationHeaderValue("Bearer", validSaJwt);
                var postRevokeNeg = await http.SendAsync(postRevokeReq);
                if (postRevokeNeg.StatusCode != HttpStatusCode.Unauthorized)
                    throw new Exception($"Expected 401 after session revocation, got {postRevokeNeg.StatusCode}.");
            }
            finally
            {
                await app.StopAsync();
            }
        });

        Console.WriteLine("-----------------------------------------------------------------------");
        Console.WriteLine($"PHASE 3.95 SUMMARY: {passed} PASSED, {failed} FAILED");
        Console.WriteLine("=======================================================================");
        return failed == 0 ? 0 : 1;
    }
}
