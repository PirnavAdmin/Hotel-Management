import { test, expect } from "@playwright/test";

function makeFakeJwt(payload) {
  const b64 = (obj) => Buffer.from(JSON.stringify(obj)).toString("base64url");
  return `${b64({ alg: "HS256", typ: "JWT" })}.${b64(payload)}.sig`;
}

async function mockSuperAdminApis(page) {
  await page.route("**/api/v1/**", async (route) => {
    const url = route.request().url();
    const method = route.request().method();

    if (url.includes("/api/v1/auth/login") && method === "POST") {
      const token = makeFakeJwt({
        sub: "99",
        unique_name: "superadmin",
        role: "PlatformSuperAdmin",
        exp: Math.floor(Date.now() / 1000) + 3600,
      });
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          token,
          user: { id: 99, username: "superadmin", fullName: "Platform Super Admin", role: "PlatformSuperAdmin" },
        }),
      });
    }

    if (url.includes("/api/v1/super-admin/dashboard/summary")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            totalTenants: 2,
            activeRestaurants: 2,
            pendingRegistrations: 1,
            suspendedTenants: 0,
            totalBranches: 2,
            activeSubscriptions: 2,
            monthlyRecurringRevenue: 7498,
            mrrSeries: [{ label: "Nov", amount: 7498, value: 7498 }],
            approvalStats: { pending: 1, approved: 1, rejected: 0 },
            recentActivities: [],
          },
        }),
      });
    }

    if (url.includes("/api/v1/super-admin/tenants")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 1,
              organizationId: 1,
              organizationName: "Org Alpha",
              ownerName: "Owner Alpha",
              ownerEmail: "owner@alpha.test",
              restaurantName: "Alpha Bistro",
              branchName: "Alpha Main",
              city: "Bengaluru",
              restaurantCount: 1,
              branchCount: 1,
              status: "Active",
              createdAt: "2026-11-20T10:00:00Z",
            },
          ],
        }),
      });
    }

    if (url.includes("/api/v1/super-admin/registrations")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 11,
              organizationName: "Pending Org",
              restaurantName: "Pending Kitchen",
              branchName: "Main",
              ownerName: "Asha",
              email: "asha@pending.test",
              phone: "9876543210",
              city: "Pune",
              address: "MG Road",
              status: "PendingApproval",
              createdAt: "2026-11-29T10:00:00Z",
            },
          ],
        }),
      });
    }

    if (url.includes("/api/v1/super-admin/branches")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 101,
              branchName: "Alpha Main",
              branchCode: "alpha-main",
              restaurantId: 201,
              restaurantName: "Alpha Bistro",
              organizationId: 1,
              city: "Bengaluru",
              address: "Indiranagar",
              phone: "9876543210",
              isActive: true,
              status: "Active",
            },
          ],
        }),
      });
    }

    if (url.includes("/api/v1/users")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 99,
              username: "superadmin",
              fullName: "Platform Super Admin",
              email: "superadmin@pirnav.com",
              role: "PlatformSuperAdmin",
              isActive: true,
            },
          ],
        }),
      });
    }

    if (url.includes("/api/v1/super-admin/subscriptions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: [
            {
              id: 301,
              organizationId: 1,
              organizationName: "Org Alpha",
              planKey: "growth-multi",
              planName: "Growth Multi-Branch",
              status: "Active",
              trialStatus: "Converted",
              expiresAt: "2026-12-25",
              branchLimit: 5,
              userLimit: 60,
              monthlyPriceInr: 4999,
            },
          ],
        }),
      });
    }

    if (url.includes("/api/v1/super-admin/billing/invoices")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            summary: { totalBilled: 7498, paidCount: 1, pendingCount: 1, overdueCount: 0 },
            items: [
              {
                id: 401,
                invoiceNumber: "INV-2026-001",
                organizationId: 1,
                organizationName: "Org Alpha",
                planName: "Growth Multi-Branch",
                amount: 4999,
                dueDate: "2026-11-25",
                status: "Paid",
              },
              {
                id: 402,
                invoiceNumber: "INV-2026-002",
                organizationId: 1,
                organizationName: "Org Alpha",
                planName: "Single Outlet",
                amount: 2499,
                dueDate: "2026-11-29",
                status: "Pending",
              },
            ],
          },
        }),
      });
    }

    if (url.includes("/api/v1/roles")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [{ roleId: 1, roleName: "RestaurantOwner" }] }),
      });
    }

    if (url.includes("/api/v1/super-admin/roles/") && url.includes("/permissions")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { roleKey: "RestaurantOwner", permissions: {} } }),
      });
    }

    if (url.includes("/api/v1/audit/logs")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: { totalCount: 0, logs: [] } }),
      });
    }

    if (url.includes("/api/v1/super-admin/support-tickets")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    }

    if (url.includes("/api/v1/super-admin/demo-requests")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data: [] }),
      });
    }

    if (url.includes("/api/v1/super-admin/settings")) {
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          success: true,
          data: {
            platformName: "PIRNAV",
            requireManualApproval: true,
            defaultCurrency: "INR",
            defaultTaxRate: "5",
            notifyOnRegistration: true,
            maintenanceBannerEnabled: false,
            maintenanceBannerText: "",
            enableMultiBranchOnboarding: true,
            enableSelfServiceQr: true,
          },
        }),
      });
    }

    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
  });
}

test.describe("Phase 3.43 – Super Admin Portal QA", () => {
  test("Unauthenticated visitor sees dedicated Super Admin Sign In gate", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/super-admin/dashboard");
    await expect(page.getByRole("heading", { name: "Super Admin Sign In" })).toBeVisible();
    await expect(page.locator("#sa-login-username")).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test("Authenticated PlatformSuperAdmin can navigate all 16 modules, verify billing separation, and run System Health check", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await mockSuperAdminApis(page);
    await page.goto("/super-admin/dashboard");

    await page.fill("#sa-login-username", "superadmin");
    await page.fill("#sa-login-password", "SuperAdmin@123");
    await page.getByRole("button", { name: "Sign In to Super Admin" }).click();

    await expect(page.getByRole("heading", { name: "Platform Dashboard" })).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    const sidebarToggle = page.getByRole("button", { name: "Open sidebar" });
    await sidebarToggle.click();
    await expect(page.getByRole("button", { name: "Close sidebar" })).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Open sidebar" })).toHaveAttribute("aria-expanded", "false");
    await page.setViewportSize({ width: 1366, height: 768 });

    const navChecks = [
      ["Tenants", "Tenant Management"],
      ["Restaurants & Brands", "Restaurants & Brands"],
      ["Registrations", "Restaurant Registration Approvals"],
      ["Demo Requests", "Demo Requests"],
      ["Admins & Users", "Admin & User Management"],
      ["Branches", "Branch Management"],
      ["Roles & Permissions", "Roles & Permissions"],
      ["Subscriptions", "Subscription Management"],
      ["SaaS Billing", "SaaS Billing Management"],
      ["Audit Logs", "Platform Audit Logs"],
      ["Security & Access", "Security & Access / Session Management"],
      ["Notifications & Alerts", "Notifications & Platform Alerts"],
      ["System Health", "System Health & Monitoring"],
      ["Support", "Support Management"],
      ["Platform Settings", "Platform Settings"],
    ];

    for (const [btnLabel, heading] of navChecks) {
      await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: btnLabel, exact: true }).click();
      await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    }

    // Verify the subscriptions custom quote editor renders its form.
    await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: "Subscriptions", exact: true }).click();
    await page.getByRole("button", { name: "Create Quote" }).click();
    const quoteDialog = page.getByRole("dialog");
    await expect(quoteDialog).toBeVisible();
    await expect(quoteDialog.locator("#sa-custom-org")).toBeVisible();
    await quoteDialog.getByRole("button", { name: "Cancel" }).click();

    // Verify the current health endpoint reports its live API status.
    await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: "System Health", exact: true }).click();
    await page.getByRole("button", { name: "Refresh Health" }).click();
    await expect(page.getByText(/Live Backend Health Connected/i)).toBeVisible();

    // Verify Billing separates Total Billed (7498) vs Collected Revenue Paid Only (4999)
    await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: "SaaS Billing", exact: true }).click();
    await expect(page.locator(".sa-kpi-value", { hasText: "₹7,498" })).toBeVisible();
    await expect(page.locator(".sa-kpi-value", { hasText: "₹4,999" })).toBeVisible();

    expect(pageErrors).toEqual([]);
  });
});
