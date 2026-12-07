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
using HMS.Services;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

public static class Phase377MultiBrandTests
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
        Console.WriteLine("  STARTING PHASE 3.77 SUPER ADMIN MULTI-BRAND TESTS (INMEMORY)");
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
            .UseInMemoryDatabase($"pirnav_377_brands_{Guid.NewGuid():N}")
            .Options;

        await using var db = new AppDbContext(options);

        var org1 = new Organization
        {
            OrganizationId = 1,
            Name = "Coastal Hospitality Group",
            Slug = "coastal-hospitality",
            Status = "Active"
        };
        var org2 = new Organization
        {
            OrganizationId = 2,
            Name = "Urban Kitchen Collective",
            Slug = "urban-kitchen",
            Status = "Active"
        };
        var deletedOrg = new Organization
        {
            OrganizationId = 3,
            Name = "Archived Org",
            Slug = "archived-org",
            Status = "Suspended",
            DeletedAt = DateTime.UtcNow
        };
        db.Organizations.AddRange(org1, org2, deletedOrg);

        var rest1 = new Restaurant
        {
            RestaurantId = 10,
            OrganizationId = 1,
            Name = "Coastal Spice Jubilee",
            Code = "coastal-jubilee",
            BrandTagline = "Coastal Flavors",
            Status = "Active"
        };
        var rest2 = new Restaurant
        {
            RestaurantId = 11,
            OrganizationId = 1,
            Name = "Coastal Express",
            Code = "coastal-express",
            BrandTagline = "Quick Coastal",
            Status = "Active"
        };
        var rest3 = new Restaurant
        {
            RestaurantId = 20,
            OrganizationId = 2,
            Name = "Urban Wok",
            Code = "urban-wok",
            BrandTagline = "Wok & Roll",
            Status = "Active"
        };
        var deletedRest = new Restaurant
        {
            RestaurantId = 21,
            OrganizationId = 2,
            Name = "Deleted Outlet",
            Code = "deleted-outlet",
            Status = "Inactive",
            DeletedAt = DateTime.UtcNow
        };
        db.Restaurants.AddRange(rest1, rest2, rest3, deletedRest);

        db.Branches.AddRange(
            new Branch { BranchId = 100, RestaurantId = 10, BranchName = "Jubilee Main", BranchCode = "jubilee-main", IsActive = true },
            new Branch { BranchId = 200, RestaurantId = 20, BranchName = "Urban Main", BranchCode = "urban-main", IsActive = true }
        );

        db.RestaurantSettings.Add(new RestaurantSetting
        {
            Id = 1,
            RestaurantId = "restaurant_10",
            RestaurantName = "Coastal Spice Jubilee Official",
            Tagline = "Authentic Coast",
            RestaurantLogo = "/uploads/coastal-official.png"
        });

        await db.SaveChangesAsync();

        var controller = new SuperAdminController(db)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = BuildPrincipal(99, "platform_root", "PlatformSuperAdmin")
                }
            }
        };

        long createdBrandId = 0;

        await RunTest("Brand creation validates required fields, key format, logo URL, email, and status", async () =>
        {
            var missingName = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandKey = "valid-key"
            });
            if (GetStatusCode(missingName) != 400) throw new Exception($"Expected 400 for missing brandName, got {GetStatusCode(missingName)}");

            var invalidKey = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Coastal Spice",
                BrandKey = "Invalid Key!!"
            });
            if (GetStatusCode(invalidKey) != 400) throw new Exception($"Expected 400 for invalid brandKey, got {GetStatusCode(invalidKey)}");

            var unsafeLogo = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Coastal Spice",
                BrandKey = "coastal-spice",
                LogoUrl = "javascript:alert(1)"
            });
            if (GetStatusCode(unsafeLogo) != 400) throw new Exception($"Expected 400 for unsafe logoUrl, got {GetStatusCode(unsafeLogo)}");

            var badEmail = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Coastal Spice",
                BrandKey = "coastal-spice",
                ContactEmail = "not-an-email"
            });
            if (GetStatusCode(badEmail) != 400) throw new Exception($"Expected 400 for invalid email, got {GetStatusCode(badEmail)}");

            var badStatus = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Coastal Spice",
                BrandKey = "coastal-spice",
                Status = "Suspended"
            });
            if (GetStatusCode(badStatus) != 400) throw new Exception($"Expected 400 for invalid status, got {GetStatusCode(badStatus)}");
        });

        await RunTest("Invalid tenant/restaurant IDs and cross-tenant associations are rejected with 400", async () =>
        {
            var missingOrg = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Ghost Brand",
                BrandKey = "ghost-brand",
                OrganizationId = 999999
            });
            if (GetStatusCode(missingOrg) != 400) throw new Exception($"Expected 400 for missing org, got {GetStatusCode(missingOrg)}");

            var deletedOrgAttempt = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Archived Brand",
                BrandKey = "archived-brand",
                OrganizationId = 3
            });
            if (GetStatusCode(deletedOrgAttempt) != 400) throw new Exception($"Expected 400 for deleted org, got {GetStatusCode(deletedOrgAttempt)}");

            var missingRest = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Ghost Rest Brand",
                BrandKey = "ghost-rest-brand",
                OrganizationId = 1,
                RestaurantIds = new long[] { 999999 }
            });
            if (GetStatusCode(missingRest) != 400) throw new Exception($"Expected 400 for missing restaurant, got {GetStatusCode(missingRest)}");

            var deletedRestAttempt = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Deleted Rest Brand",
                BrandKey = "deleted-rest-brand",
                OrganizationId = 2,
                RestaurantIds = new long[] { 21 }
            });
            if (GetStatusCode(deletedRestAttempt) != 400) throw new Exception($"Expected 400 for deleted restaurant, got {GetStatusCode(deletedRestAttempt)}");

            // Cross-tenant mismatch: Org 1 + Restaurant 20 (belongs to Org 2)
            var crossTenant = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Cross Tenant Brand",
                BrandKey = "cross-tenant-brand",
                OrganizationId = 1,
                RestaurantIds = new long[] { 10, 20 }
            });
            if (GetStatusCode(crossTenant) != 400) throw new Exception($"Expected 400 for cross-tenant association, got {GetStatusCode(crossTenant)}");

            // Implicit multi-tenant restaurants without explicit organizationIds
            var implicitCrossTenant = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Implicit Cross Brand",
                BrandKey = "implicit-cross-brand",
                RestaurantIds = new long[] { 10, 20 }
            });
            if (GetStatusCode(implicitCrossTenant) != 400) throw new Exception($"Expected 400 for implicit cross-tenant restaurants, got {GetStatusCode(implicitCrossTenant)}");
        });

        await RunTest("Brand creation succeeds with valid tenant and multiple restaurants and rejects duplicate brand key", async () =>
        {
            var createRes = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Coastal Spice Signature",
                BrandKey = "Coastal-Spice",
                Description = "Flagship coastal dining brand",
                LogoUrl = "/uploads/coastal-logo.png",
                ContactEmail = "brand@coastal.test",
                ContactPhone = "+91 98765 43210",
                OrganizationId = 1,
                RestaurantIds = new long[] { 10, 11 }
            });
            if (GetStatusCode(createRes) != 201) throw new Exception($"Expected 201, got {GetStatusCode(createRes)}");

            using var doc = ParseResponse(createRes);
            var data = doc.RootElement.GetProperty("data");
            createdBrandId = data.GetProperty("brandId").GetInt64();
            if (createdBrandId <= 0) throw new Exception("Expected positive brandId.");
            if (data.GetProperty("brandKey").GetString() != "coastal-spice")
                throw new Exception("Expected normalized lowercase brandKey.");
            if (data.GetProperty("status").GetString() != "Active")
                throw new Exception("Expected Active status.");
            if (data.GetProperty("restaurantCount").GetInt32() != 2)
                throw new Exception("Expected 2 linked restaurants.");

            var dupRes = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Another Coastal",
                BrandKey = "coastal-spice",
                OrganizationId = 1
            });
            if (GetStatusCode(dupRes) != 409) throw new Exception($"Expected 409 on duplicate brandKey, got {GetStatusCode(dupRes)}");
        });

        await RunTest("Brand list, get-by-id, update, and cross-tenant update guard work cleanly", async () =>
        {
            var listRes = await controller.GetBrands(status: "Active", organizationId: 1, restaurantId: 10, search: "Signature");
            if (GetStatusCode(listRes) != 200) throw new Exception($"Expected 200 on GetBrands, got {GetStatusCode(listRes)}");
            using (var listDoc = ParseResponse(listRes))
            {
                var arr = listDoc.RootElement.GetProperty("data");
                if (arr.GetArrayLength() != 1) throw new Exception($"Expected 1 filtered brand, got {arr.GetArrayLength()}");
            }

            var getRes = await controller.GetBrandById(createdBrandId);
            if (GetStatusCode(getRes) != 200) throw new Exception($"Expected 200 on GetBrandById, got {GetStatusCode(getRes)}");

            // Create second brand to verify duplicate key rejection on update
            var secondCreate = await controller.CreateBrand(new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Urban Wok Brand",
                BrandKey = "urban-wok-brand",
                OrganizationId = 2,
                RestaurantIds = new long[] { 20 }
            });
            if (GetStatusCode(secondCreate) != 201) throw new Exception("Failed to create second brand.");

            var dupKeyOnUpdate = await controller.UpdateBrand(createdBrandId, new SuperAdminController.BrandUpsertDto
            {
                BrandKey = "urban-wok-brand"
            });
            if (GetStatusCode(dupKeyOnUpdate) != 409) throw new Exception($"Expected 409 on duplicate key update, got {GetStatusCode(dupKeyOnUpdate)}");

            // Attempt to change OrganizationId to 2 without updating restaurants (still linked to rest 10, 11 in Org 1) -> rejected
            var crossUpdate = await controller.UpdateBrand(createdBrandId, new SuperAdminController.BrandUpsertDto
            {
                OrganizationId = 2
            });
            if (GetStatusCode(crossUpdate) != 400) throw new Exception($"Expected 400 when switching tenant while keeping Org 1 restaurants, got {GetStatusCode(crossUpdate)}");

            var okUpdate = await controller.UpdateBrand(createdBrandId, new SuperAdminController.BrandUpsertDto
            {
                BrandName = "Coastal Spice Heritage",
                Description = "Updated heritage dining brand",
                LogoUrl = "https://cdn.example.com/coastal-heritage.png",
                ContactPhone = "9876500001",
                OrganizationId = 1,
                RestaurantIds = new long[] { 10 }
            });
            if (GetStatusCode(okUpdate) != 200) throw new Exception($"Expected 200 on UpdateBrand, got {GetStatusCode(okUpdate)}");

            using var updDoc = ParseResponse(okUpdate);
            var updData = updDoc.RootElement.GetProperty("data");
            if (updData.GetProperty("brandName").GetString() != "Coastal Spice Heritage")
                throw new Exception("BrandName did not update.");
            if (updData.GetProperty("restaurantCount").GetInt32() != 1)
                throw new Exception("Expected updated restaurant count = 1.");
        });

        await RunTest("Activate/deactivate updates brand status and rejects invalid status", async () =>
        {
            var badStatus = await controller.SetBrandStatus(createdBrandId, new SuperAdminController.BrandStatusDto
            {
                Status = "Deleted"
            });
            if (GetStatusCode(badStatus) != 400) throw new Exception($"Expected 400 on invalid status, got {GetStatusCode(badStatus)}");

            var deactivate = await controller.SetBrandStatus(createdBrandId, new SuperAdminController.BrandStatusDto
            {
                Status = "Inactive",
                Reason = "Seasonal pause"
            });
            if (GetStatusCode(deactivate) != 200) throw new Exception($"Expected 200 on deactivate, got {GetStatusCode(deactivate)}");
            using (var doc = ParseResponse(deactivate))
            {
                if (doc.RootElement.GetProperty("data").GetProperty("status").GetString() != "Inactive")
                    throw new Exception("Expected status Inactive.");
            }

            var activate = await controller.SetBrandStatus(createdBrandId, new SuperAdminController.BrandStatusDto
            {
                Status = "Active",
                Reason = "Reopened"
            });
            if (GetStatusCode(activate) != 200) throw new Exception($"Expected 200 on activate, got {GetStatusCode(activate)}");
            using (var doc = ParseResponse(activate))
            {
                if (doc.RootElement.GetProperty("data").GetProperty("status").GetString() != "Active")
                    throw new Exception("Expected status Active.");
            }
        });

        await RunTest("Missing brand returns 404 across get, update, and status endpoints", async () =>
        {
            var get404 = await controller.GetBrandById(999999);
            if (GetStatusCode(get404) != 404) throw new Exception($"Expected 404 on GetBrandById, got {GetStatusCode(get404)}");

            var put404 = await controller.UpdateBrand(999999, new SuperAdminController.BrandUpsertDto { BrandName = "Missing" });
            if (GetStatusCode(put404) != 404) throw new Exception($"Expected 404 on UpdateBrand, got {GetStatusCode(put404)}");

            var patch404 = await controller.SetBrandStatus(999999, new SuperAdminController.BrandStatusDto { Status = "Inactive" });
            if (GetStatusCode(patch404) != 404) throw new Exception($"Expected 404 on SetBrandStatus, got {GetStatusCode(patch404)}");
        });

        await RunTest("Unauthorized roles (RestaurantOwner, Manager, BranchManager, Cashier, Customer) fail PlatformSuperAdmin authorization (403)", async () =>
        {
            var controllerAttr = typeof(SuperAdminController).GetCustomAttribute<AuthorizeAttribute>();
            if (controllerAttr == null || controllerAttr.Roles != "PlatformSuperAdmin")
                throw new Exception("SuperAdminController must require [Authorize(Roles = \"PlatformSuperAdmin\")].");

            var brandMethods = new[]
            {
                nameof(SuperAdminController.GetBrands),
                nameof(SuperAdminController.GetBrandById),
                nameof(SuperAdminController.CreateBrand),
                nameof(SuperAdminController.UpdateBrand),
                nameof(SuperAdminController.SetBrandStatus),
            };
            foreach (string methodName in brandMethods)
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
                    throw new Exception($"Role '{forbiddenRole}' should be denied (403 Forbidden) on SuperAdminController.");
            }

            var anonResult = await authService.AuthorizeAsync(BuildPrincipal(0, "", "", authenticated: false), null, policy);
            if (anonResult.Succeeded)
                throw new Exception("Anonymous principal must not pass SuperAdminController authorization.");

            var saResult = await authService.AuthorizeAsync(BuildPrincipal(99, "root", "PlatformSuperAdmin", authenticated: true), null, policy);
            if (!saResult.Succeeded)
                throw new Exception("PlatformSuperAdmin principal must succeed.");
        });

        await RunTest("Multi-brand mutations do not overwrite tenant restaurant_settings or workspace branding", async () =>
        {
            var spService = new SpService(db);
            var settingsService = new RestaurantSettingsService(db, spService, NullLogger<RestaurantSettingsService>.Instance);
            var settings = await settingsService.GetSettingsAsync("restaurant_10", 100);
            if (settings.RestaurantName != "Coastal Spice Jubilee Official" ||
                settings.RestaurantLogo != "/uploads/coastal-official.png")
            {
                throw new Exception($"Tenant restaurant_settings was unexpectedly modified: {settings.RestaurantName}");
            }
        });

        Console.WriteLine("=======================================================================");
        Console.WriteLine($"  RESULT: {passed} passed, {failed} failed");
        Console.WriteLine("=======================================================================");
        return failed == 0 ? 0 : 1;
    }
}
