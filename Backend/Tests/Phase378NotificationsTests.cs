namespace HMS.Tests;

using System;
using System.Collections.Generic;
using System.Linq;
using System.Reflection;
using System.Security.Claims;
using System.Text.Json;
using System.Threading.Tasks;
using HMS.Controllers;
using HMS.Data;
using HMS.Models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

public static class Phase378NotificationsTests
{
    private static ClaimsPrincipal BuildPrincipal(long userId, string username, string role, bool authenticated = true)
    {
        if (!authenticated)
        {
            return new ClaimsPrincipal(new ClaimsIdentity());
        }

        var claims = new[]
        {
            new Claim("userId", userId.ToString()),
            new Claim(ClaimTypes.NameIdentifier, userId.ToString()),
            new Claim("username", username),
            new Claim(ClaimTypes.Name, username),
            new Claim(ClaimTypes.Role, role),
        };
        return new ClaimsPrincipal(new ClaimsIdentity(claims, "Bearer"));
    }

    private static SuperAdminController CreateController(AppDbContext db, long userId = 99, string username = "platform_root", string role = "PlatformSuperAdmin")
    {
        return new SuperAdminController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = BuildPrincipal(userId, username, role)
                }
            }
        };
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

    public static async Task<int> RunAsync(string[]? args = null)
    {
        Console.WriteLine("=======================================================================");
        Console.WriteLine("  STARTING PHASE 3.78 SUPER ADMIN NOTIFICATIONS TESTS (INMEMORY)");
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

        var options = new DbContextOptionsBuilder<AppDbContext>()
            .UseInMemoryDatabase($"pirnav_378_notifs_{Guid.NewGuid():N}")
            .Options;

        await using var db = new AppDbContext(options);

        db.Roles.Add(new Role { RoleId = 10, RoleName = "PlatformSuperAdmin", IsActive = true });
        db.Users.AddRange(
            new User { UserId = 99, RoleId = 10, UserName = "platform_root", Email = "root@pirnav.test", PasswordHash = "x", IsActive = true },
            new User { UserId = 100, RoleId = 10, UserName = "platform_ops", Email = "ops@pirnav.test", PasswordHash = "x", IsActive = true }
        );
        db.Organizations.AddRange(
            new Organization { OrganizationId = 1, Name = "Coastal Hospitality", Slug = "coastal", Status = "Active" },
            new Organization { OrganizationId = 2, Name = "Urban Bistro Group", Slug = "urban", Status = "Active" },
            new Organization { OrganizationId = 3, Name = "Deleted Org", Slug = "deleted", Status = "Suspended", DeletedAt = DateTime.UtcNow }
        );
        db.Restaurants.Add(new Restaurant
        {
            RestaurantId = 20,
            OrganizationId = 2,
            Name = "Urban Bistro Main",
            Code = "urban-main",
            Status = "Active"
        });
        db.Branches.Add(new Branch
        {
            BranchId = 30,
            RestaurantId = 20,
            BranchName = "Urban Bistro Indiranagar",
            BranchCode = "urban-ind",
            IsActive = true
        });
        db.TenantSubscriptions.Add(new TenantSubscription
        {
            TenantSubscriptionId = 50,
            OrganizationId = 2,
            PlanKey = "growth-multi",
            PlanName = "Growth Multi-Branch",
            Status = "Active"
        });
        await db.SaveChangesAsync();

        var controller = CreateController(db, 99, "platform_root", "PlatformSuperAdmin");
        var otherSaController = CreateController(db, 100, "platform_ops", "PlatformSuperAdmin");

        long org1NotifId = 0;
        long org2NotifId = 0;
        long targetedNotifId = 0;

        await RunTest("Notification creation validates required fields, scope/org rules, severity/category, and deduplicates retries", async () =>
        {
            var shortTitle = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Hi",
                Message = "Valid notification message"
            });
            if (GetStatusCode(shortTitle) != 400) throw new Exception($"Expected 400 for short title, got {GetStatusCode(shortTitle)}");

            var badSeverity = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Valid Title",
                Message = "Valid notification message",
                Severity = "FATAL"
            });
            if (GetStatusCode(badSeverity) != 400) throw new Exception($"Expected 400 for bad severity, got {GetStatusCode(badSeverity)}");

            var badCategory = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Title = "Valid Title",
                Message = "Valid notification message",
                Category = "UnknownCat"
            });
            if (GetStatusCode(badCategory) != 400) throw new Exception($"Expected 400 for bad category, got {GetStatusCode(badCategory)}");

            var platformWithOrg = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Platform",
                OrganizationId = 1,
                Title = "Bad Scope",
                Message = "Platform notification cannot carry organizationId"
            });
            if (GetStatusCode(platformWithOrg) != 400) throw new Exception($"Expected 400 for Platform+OrgId, got {GetStatusCode(platformWithOrg)}");

            var tenantWithoutOrg = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                Title = "Missing Org",
                Message = "Tenant notification requires organizationId"
            });
            if (GetStatusCode(tenantWithoutOrg) != 400) throw new Exception($"Expected 400 for Tenant without OrgId, got {GetStatusCode(tenantWithoutOrg)}");

            var deletedOrg = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 3,
                Title = "Deleted Org Alert",
                Message = "Should reject soft-deleted organization"
            });
            if (GetStatusCode(deletedOrg) != 400) throw new Exception($"Expected 400 for deleted org, got {GetStatusCode(deletedOrg)}");

            // Idempotent create with DedupeKey
            var create1 = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 1,
                Title = "Subscription Expiring Soon",
                Message = "Coastal Hospitality trial ends in 3 days.",
                Category = "Subscriptions",
                Severity = "WARNING",
                DedupeKey = "sub-exp-org-1-20261207"
            });
            if (GetStatusCode(create1) != 201) throw new Exception($"Expected 201 on first create, got {GetStatusCode(create1)}");
            using (var doc1 = ParseResponse(create1))
            {
                org1NotifId = doc1.RootElement.GetProperty("data").GetProperty("notificationId").GetInt64();
            }

            var retryCreate = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 1,
                Title = "Subscription Expiring Soon",
                Message = "Coastal Hospitality trial ends in 3 days.",
                Category = "Subscriptions",
                Severity = "WARNING",
                DedupeKey = "sub-exp-org-1-20261207"
            });
            if (GetStatusCode(retryCreate) != 200) throw new Exception($"Expected 200 deduplicated retry, got {GetStatusCode(retryCreate)}");
            using (var docRetry = ParseResponse(retryCreate))
            {
                if (!docRetry.RootElement.GetProperty("deduplicated").GetBoolean())
                    throw new Exception("Expected deduplicated=true on retry.");
                if (docRetry.RootElement.GetProperty("data").GetProperty("notificationId").GetInt64() != org1NotifId)
                    throw new Exception("Retry did not return original notificationId.");
            }
        });

        await RunTest("Listing, filtering by severity/category/status/date, and pagination work accurately", async () =>
        {
            var org2Res = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 2,
                Title = "Overdue SaaS Invoice",
                Message = "Invoice INV-2026-88 is overdue for Urban Bistro Group.",
                Category = "Billing",
                Severity = "CRITICAL"
            });
            if (GetStatusCode(org2Res) != 201) throw new Exception("Failed to create org2 notification.");
            using (var d = ParseResponse(org2Res))
            {
                org2NotifId = d.RootElement.GetProperty("data").GetProperty("notificationId").GetInt64();
            }

            for (int i = 1; i <= 4; i++)
            {
                var sysRes = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
                {
                    Scope = "Platform",
                    Title = $"Platform Notice #{i}",
                    Message = $"Operational update number {i} for platform admins.",
                    Category = "Announcements",
                    Severity = "INFO"
                });
                if (GetStatusCode(sysRes) != 201) throw new Exception($"Failed to create platform notification #{i}.");
            }

            var targetedRes = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Platform",
                TargetUserId = 99,
                Title = "Security Key Rotation Reminder",
                Message = "Targeted specifically to primary Super Admin user #99.",
                Category = "Security",
                Severity = "CRITICAL"
            });
            if (GetStatusCode(targetedRes) != 201) throw new Exception("Failed to create targeted notification.");
            using (var d = ParseResponse(targetedRes))
            {
                targetedNotifId = d.RootElement.GetProperty("data").GetProperty("notificationId").GetInt64();
            }

            // Filter by CRITICAL severity
            var critRes = await controller.GetNotifications(severity: "CRITICAL", page: 1, pageSize: 20);
            if (GetStatusCode(critRes) != 200) throw new Exception("GetNotifications CRITICAL failed.");
            using (var critDoc = ParseResponse(critRes))
            {
                var data = critDoc.RootElement.GetProperty("data");
                if (data.GetProperty("totalCount").GetInt32() != 2)
                    throw new Exception($"Expected 2 CRITICAL notifications, got {data.GetProperty("totalCount").GetInt32()}");
                if (data.GetProperty("unreadCount").GetInt32() != 7)
                    throw new Exception($"Expected unreadCount=7, got {data.GetProperty("unreadCount").GetInt32()}");
            }

            // Pagination check: page 1 & page 2 with pageSize=2 across 7 total notifications
            var page1Res = await controller.GetNotifications(page: 1, pageSize: 2);
            var page2Res = await controller.GetNotifications(page: 2, pageSize: 2);
            using var p1Doc = ParseResponse(page1Res);
            using var p2Doc = ParseResponse(page2Res);
            var p1Data = p1Doc.RootElement.GetProperty("data");
            var p2Data = p2Doc.RootElement.GetProperty("data");
            if (p1Data.GetProperty("totalCount").GetInt32() != 7 || p1Data.GetProperty("totalPages").GetInt32() != 4)
                throw new Exception("Unexpected pagination totals.");

            var p1Ids = p1Data.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("notificationId").GetInt64()).ToHashSet();
            var p2Ids = p2Data.GetProperty("items").EnumerateArray().Select(x => x.GetProperty("notificationId").GetInt64()).ToHashSet();
            if (p1Ids.Count != 2 || p2Ids.Count != 2 || p1Ids.Overlaps(p2Ids))
                throw new Exception("Pagination pages overlapped or returned wrong page sizes.");

            // Date range validation
            string today = DateTime.UtcNow.ToString("yyyy-MM-dd");
            var dateOk = await controller.GetNotifications(fromDate: today, toDate: today);
            if (GetStatusCode(dateOk) != 200) throw new Exception("Valid date range filter failed.");

            var dateInvalid = await controller.GetNotifications(fromDate: "2026-12-10", toDate: "2026-12-01");
            if (GetStatusCode(dateInvalid) != 400) throw new Exception($"Expected 400 for inverted date range, got {GetStatusCode(dateInvalid)}");

            // type alias, unreadOnly, and scope filters
            var typeRes = await controller.GetNotifications(type: "Billing", unreadOnly: true);
            if (GetStatusCode(typeRes) != 200) throw new Exception("GetNotifications with type & unreadOnly failed.");
            using (var typeDoc = ParseResponse(typeRes))
            {
                if (typeDoc.RootElement.GetProperty("data").GetProperty("totalCount").GetInt32() != 1)
                    throw new Exception("Expected 1 unread Billing notification.");
            }

            var scopePlatRes = await controller.GetNotifications(scope: "Platform");
            if (GetStatusCode(scopePlatRes) != 200) throw new Exception("GetNotifications scope=Platform failed.");
            using (var spDoc = ParseResponse(scopePlatRes))
            {
                if (spDoc.RootElement.GetProperty("data").GetProperty("totalCount").GetInt32() != 5)
                    throw new Exception($"Expected 5 Platform notifications, got {spDoc.RootElement.GetProperty("data").GetProperty("totalCount").GetInt32()}");
            }
        });

        await RunTest("Read status updates, mark-all-read, and archive transitions persist accurately", async () =>
        {
            var markRead = await controller.MarkNotificationRead(org1NotifId);
            if (GetStatusCode(markRead) != 200) throw new Exception($"Expected 200 on MarkNotificationRead, got {GetStatusCode(markRead)}");
            using (var doc = ParseResponse(markRead))
            {
                var data = doc.RootElement.GetProperty("data");
                if (data.GetProperty("status").GetString() != "Read" || data.GetProperty("readAt").ValueKind == JsonValueKind.Null)
                    throw new Exception("Read status or readAt timestamp not persisted.");
            }

            // Archive org2 notification and ensure marking archived as read returns 409
            var archiveRes = await controller.ArchiveNotification(org2NotifId);
            if (GetStatusCode(archiveRes) != 200) throw new Exception($"Expected 200 on ArchiveNotification, got {GetStatusCode(archiveRes)}");
            using (var archDoc = ParseResponse(archiveRes))
            {
                var data = archDoc.RootElement.GetProperty("data");
                if (data.GetProperty("status").GetString() != "Archived" || data.GetProperty("archivedAt").ValueKind == JsonValueKind.Null)
                    throw new Exception("Archived status or archivedAt timestamp not persisted.");
            }

            var readArchived = await controller.MarkNotificationRead(org2NotifId);
            if (GetStatusCode(readArchived) != 409) throw new Exception($"Expected 409 marking archived notification read, got {GetStatusCode(readArchived)}");

            // Mark all remaining eligible unread notifications as read
            var readAllRes = await controller.MarkAllNotificationsRead();
            if (GetStatusCode(readAllRes) != 200) throw new Exception($"Expected 200 on MarkAllNotificationsRead, got {GetStatusCode(readAllRes)}");
            using (var allDoc = ParseResponse(readAllRes))
            {
                var data = allDoc.RootElement.GetProperty("data");
                if (data.GetProperty("updatedCount").GetInt32() != 5 || data.GetProperty("unreadCount").GetInt32() != 0)
                    throw new Exception($"Expected updatedCount=5 and unreadCount=0, got updated={data.GetProperty("updatedCount").GetInt32()}, unread={data.GetProperty("unreadCount").GetInt32()}");
            }
        });

        await RunTest("Cross-tenant access and cross-admin targeted access are rejected with 403", async () =>
        {
            // Cross-tenant link rejection on create (Org 1 referencing Org 2's subscription #50)
            var crossCreate = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 1,
                Title = "Spoofed Sub Link",
                Message = "Trying to reference Org 2 subscription from Org 1 notification.",
                Category = "Subscriptions",
                ActionModule = "subscriptions",
                ActionRecordId = 50
            });
            if (GetStatusCode(crossCreate) != 403) throw new Exception($"Expected 403 for cross-tenant link on create, got {GetStatusCode(crossCreate)}");

            // Tenant-scoped listing never leaks Org 2 notification into Org 1 scope
            var org1List = await controller.GetNotifications(organizationId: 1);
            using (var doc = ParseResponse(org1List))
            {
                var items = doc.RootElement.GetProperty("data").GetProperty("items").EnumerateArray().ToList();
                if (items.Count != 1 || items[0].GetProperty("organizationId").GetInt64() != 1)
                    throw new Exception("Tenant-scoped listing leaked records outside organizationId=1.");
            }

            // Cross-tenant single-record access (Org 1 scope requesting Org 2 notification) -> 403
            var crossGet = await controller.GetNotificationById(org2NotifId, organizationId: 1);
            if (GetStatusCode(crossGet) != 403) throw new Exception($"Expected 403 on cross-tenant GET, got {GetStatusCode(crossGet)}");

            var crossRead = await controller.MarkNotificationRead(org2NotifId, organizationId: 1);
            if (GetStatusCode(crossRead) != 403) throw new Exception($"Expected 403 on cross-tenant PATCH /read, got {GetStatusCode(crossRead)}");

            var crossArchive = await controller.ArchiveNotification(org2NotifId, organizationId: 1);
            if (GetStatusCode(crossArchive) != 403) throw new Exception($"Expected 403 on cross-tenant PATCH /archive, got {GetStatusCode(crossArchive)}");

            // Cross-tenant link rejection on create (Org 1 referencing Org 2's branch #30 or tenant #2)
            var crossBranchCreate = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 1,
                Title = "Spoofed Branch Link",
                Message = "Trying to reference Org 2 branch from Org 1 notification.",
                Category = "System",
                ActionModule = "branches",
                ActionRecordId = 30
            });
            if (GetStatusCode(crossBranchCreate) != 403) throw new Exception($"Expected 403 for cross-tenant branch link, got {GetStatusCode(crossBranchCreate)}");

            var crossTenantIdCreate = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 1,
                Title = "Spoofed Tenant Link",
                Message = "Trying to reference Org 2 tenant record from Org 1 notification.",
                Category = "System",
                ActionModule = "tenants",
                ActionRecordId = 2
            });
            if (GetStatusCode(crossTenantIdCreate) != 403) throw new Exception($"Expected 403 for cross-tenant tenant link, got {GetStatusCode(crossTenantIdCreate)}");

            // DedupeKey collision across different org/target must return 409 without leaking Org 1 notification
            var crossDedupeCreate = await controller.CreateNotification(new SuperAdminController.NotificationCreateDto
            {
                Scope = "Tenant",
                OrganizationId = 2,
                Title = "Cross-Tenant Dedupe Probe",
                Message = "Attempting to reuse Org 1 dedupeKey from Org 2.",
                Category = "Subscriptions",
                DedupeKey = "sub-exp-org-1-20261207"
            });
            if (GetStatusCode(crossDedupeCreate) != 409) throw new Exception($"Expected 409 for cross-tenant dedupeKey collision, got {GetStatusCode(crossDedupeCreate)}");

            // Another Super Admin (#100) cannot access notification targeted to #99
            var crossUserGet = await otherSaController.GetNotificationById(targetedNotifId);
            if (GetStatusCode(crossUserGet) != 403) throw new Exception($"Expected 403 accessing another admin's targeted notification, got {GetStatusCode(crossUserGet)}");
        });

        await RunTest("Invalid notification IDs return 404 across details, read, and archive endpoints", async () =>
        {
            var get404 = await controller.GetNotificationById(999999);
            if (GetStatusCode(get404) != 404) throw new Exception($"Expected 404 on GetNotificationById, got {GetStatusCode(get404)}");

            var read404 = await controller.MarkNotificationRead(999999);
            if (GetStatusCode(read404) != 404) throw new Exception($"Expected 404 on MarkNotificationRead, got {GetStatusCode(read404)}");

            var archive404 = await controller.ArchiveNotification(999999);
            if (GetStatusCode(archive404) != 404) throw new Exception($"Expected 404 on ArchiveNotification, got {GetStatusCode(archive404)}");
        });

        await RunTest("Unauthorized roles and anonymous callers fail PlatformSuperAdmin authorization", async () =>
        {
            var controllerAttr = typeof(SuperAdminController).GetCustomAttribute<AuthorizeAttribute>();
            if (controllerAttr == null || controllerAttr.Roles != "PlatformSuperAdmin")
                throw new Exception("SuperAdminController must require [Authorize(Roles = \"PlatformSuperAdmin\")].");

            var notifMethods = new[]
            {
                nameof(SuperAdminController.GetNotifications),
                nameof(SuperAdminController.GetNotificationById),
                nameof(SuperAdminController.CreateNotification),
                nameof(SuperAdminController.MarkNotificationRead),
                nameof(SuperAdminController.MarkAllNotificationsRead),
                nameof(SuperAdminController.ArchiveNotification),
            };
            foreach (string methodName in notifMethods)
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
            var authService = provider.GetRequiredService<IAuthorizationService>();
            var policy = new AuthorizationPolicyBuilder()
                .RequireAuthenticatedUser()
                .RequireRole(controllerAttr.Roles.Split(',').Select(r => r.Trim()).ToArray())
                .Build();

            foreach (string forbiddenRole in new[] { "RestaurantOwner", "Manager", "BranchManager", "Cashier", "Customer", "Admin" })
            {
                var principal = BuildPrincipal(50, forbiddenRole.ToLowerInvariant(), forbiddenRole, authenticated: true);
                var result = await authService.AuthorizeAsync(principal, null, policy);
                if (result.Succeeded)
                    throw new Exception($"Role '{forbiddenRole}' should be denied (403 Forbidden) on notification endpoints.");
            }

            var anonResult = await authService.AuthorizeAsync(BuildPrincipal(0, "", "", authenticated: false), null, policy);
            if (anonResult.Succeeded)
                throw new Exception("Anonymous principal must fail SuperAdminController authorization.");

            var saResult = await authService.AuthorizeAsync(BuildPrincipal(99, "root", "PlatformSuperAdmin", authenticated: true), null, policy);
            if (!saResult.Succeeded)
                throw new Exception("PlatformSuperAdmin principal must pass authorization.");
        });

        Console.WriteLine("=======================================================================");
        Console.WriteLine($"  RESULT: {passed} passed, {failed} failed");
        Console.WriteLine("=======================================================================");
        return failed == 0 ? 0 : 1;
    }
}
