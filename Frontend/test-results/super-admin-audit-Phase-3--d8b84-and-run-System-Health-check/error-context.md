# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: super-admin-audit.spec.js >> Phase 3.43 – Super Admin Portal QA >> Authenticated PlatformSuperAdmin can navigate all 16 modules, verify billing separation, and run System Health check
- Location: e2e\super-admin-audit.spec.js:285:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText('Database connectivity monitoring is unavailable through the current API.')
Expected: visible
Timeout: 8000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText('Database connectivity monitoring is unavailable through the current API.') with timeout 8000ms
  - waiting for getByText('Database connectivity monitoring is unavailable through the current API.')

```

```yaml
- main:
  - complementary "Super Admin sidebar":
    - img "PIRNAV PIRNAV Software Solutions"
    - text: PIRNAV Super Admin
    - navigation "Super Admin modules":
      - button "Platform Dashboard"
      - button "Tenants"
      - button "Restaurants & Brands"
      - button "Registrations"
      - button "Demo Requests"
      - button "Admins & Users"
      - button "Branches"
      - button "Roles & Permissions"
      - button "Subscriptions"
      - button "SaaS Billing"
      - button "Audit Logs"
      - button "Security & Access"
      - button "Notifications & Alerts"
      - button "System Health"
      - button "Support"
      - button "Platform Settings"
    - button "Public SaaS Home"
    - button "Sign Out"
  - text: PIRNAV Software Solutions · Platform Control Panel
  - group "Super Admin color theme":
    - button "Light" [pressed]
    - button "Dark"
  - text: "Signed in: PlatformSuperAdmin"
  - heading "System Health & Monitoring" [level=1]
  - paragraph: Live Platform Health API diagnostics, MySQL stored procedure connectivity, service health, and runtime telemetry.
  - button "Refresh Health"
  - status:
    - strong: "Live Backend Health Connected:"
    - text: Reporting real API status, MySQL
    - code: hoteldb
    - text: connectivity, process uptime/memory telemetry, and 9 service probes. (Host CPU% and error-rate tracking remain unsupported.)
  - text: "Backend Root API Unavailable 29 ms Database Connectivity Checking... Querying sp_saas_GetSystemHealth... Uptime & Memory Checking... Loading process telemetry... Last Health Check 12:12:44 PM Last OK: 12:12:44 PM"
  - region "Frontend-measured endpoint availability":
    - strong: Frontend-Measured Endpoint Availability
    - text: Distinguishes 2xx Operational, 401/403 Auth Required, and Network/5xx Unavailable
    - table:
      - rowgroup:
        - row "Check Endpoint Status HTTP Measured Latency Notes":
          - columnheader "Check"
          - columnheader "Endpoint"
          - columnheader "Status"
          - columnheader "HTTP"
          - columnheader "Measured Latency"
          - columnheader "Notes"
      - rowgroup:
        - row "Platform System Health API /api/v1/super-admin/system-health Operational 200 36 ms Endpoint responded successfully.":
          - cell "Platform System Health API"
          - cell "/api/v1/super-admin/system-health":
            - code: /api/v1/super-admin/system-health
          - cell "Operational"
          - cell "200"
          - cell "36 ms"
          - cell "Endpoint responded successfully."
        - row "Platform Dashboard API /api/v1/super-admin/dashboard/summary Operational 200 37 ms Endpoint responded successfully.":
          - cell "Platform Dashboard API"
          - cell "/api/v1/super-admin/dashboard/summary":
            - code: /api/v1/super-admin/dashboard/summary
          - cell "Operational"
          - cell "200"
          - cell "37 ms"
          - cell "Endpoint responded successfully."
        - row "Platform Settings API /api/v1/super-admin/settings Operational 200 37 ms Endpoint responded successfully.":
          - cell "Platform Settings API"
          - cell "/api/v1/super-admin/settings":
            - code: /api/v1/super-admin/settings
          - cell "Operational"
          - cell "200"
          - cell "37 ms"
          - cell "Endpoint responded successfully."
        - row "Roles Registry API /api/v1/roles Operational 200 80 ms Endpoint responded successfully.":
          - cell "Roles Registry API"
          - cell "/api/v1/roles":
            - code: /api/v1/roles
          - cell "Operational"
          - cell "200"
          - cell "80 ms"
          - cell "Endpoint responded successfully."
  - region "Service health monitoring status":
    - strong: Service Health Status
    - text: Pending
    - table:
      - rowgroup:
        - row "Platform Service Health Status Monitoring Capability":
          - columnheader "Platform Service"
          - columnheader "Health Status"
          - columnheader "Monitoring Capability"
      - rowgroup:
        - row "Authentication Service Pending Awaiting live health check...":
          - cell "Authentication Service"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Tenant Management Pending Awaiting live health check...":
          - cell "Tenant Management"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Restaurant Management Pending Awaiting live health check...":
          - cell "Restaurant Management"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Branch Management Pending Awaiting live health check...":
          - cell "Branch Management"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Subscriptions Pending Awaiting live health check...":
          - cell "Subscriptions"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "SaaS Billing Pending Awaiting live health check...":
          - cell "SaaS Billing"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Registration Onboarding Pending Awaiting live health check...":
          - cell "Registration Onboarding"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Notification Services Pending Awaiting live health check...":
          - cell "Notification Services"
          - cell "Pending"
          - cell "Awaiting live health check..."
        - row "Background Jobs Pending Awaiting live health check...":
          - cell "Background Jobs"
          - cell "Pending"
          - cell "Awaiting live health check..."
  - region "Application errors and audit logs link":
    - strong: Telemetry Coverage & Audit Logs
    - text: "Supported: DB connectivity/latency, process uptime, working-set RAM, GC heap, threads, and 24h audit count. Unsupported: host CPU% sampling & application error-rate metrics."
    - button "View Audit Logs"
- status:
  - text: Backend Offline
  - button "Retry"
```

# Test source

```ts
  224 | 
  225 |     if (url.includes("/api/v1/audit/logs")) {
  226 |       return route.fulfill({
  227 |         status: 200,
  228 |         contentType: "application/json",
  229 |         body: JSON.stringify({ success: true, data: { totalCount: 0, logs: [] } }),
  230 |       });
  231 |     }
  232 | 
  233 |     if (url.includes("/api/v1/super-admin/support-tickets")) {
  234 |       return route.fulfill({
  235 |         status: 200,
  236 |         contentType: "application/json",
  237 |         body: JSON.stringify({ success: true, data: [] }),
  238 |       });
  239 |     }
  240 | 
  241 |     if (url.includes("/api/v1/super-admin/demo-requests")) {
  242 |       return route.fulfill({
  243 |         status: 200,
  244 |         contentType: "application/json",
  245 |         body: JSON.stringify({ success: true, data: [] }),
  246 |       });
  247 |     }
  248 | 
  249 |     if (url.includes("/api/v1/super-admin/settings")) {
  250 |       return route.fulfill({
  251 |         status: 200,
  252 |         contentType: "application/json",
  253 |         body: JSON.stringify({
  254 |           success: true,
  255 |           data: {
  256 |             platformName: "PIRNAV",
  257 |             requireManualApproval: true,
  258 |             defaultCurrency: "INR",
  259 |             defaultTaxRate: "5",
  260 |             notifyOnRegistration: true,
  261 |             maintenanceBannerEnabled: false,
  262 |             maintenanceBannerText: "",
  263 |             enableMultiBranchOnboarding: true,
  264 |             enableSelfServiceQr: true,
  265 |           },
  266 |         }),
  267 |       });
  268 |     }
  269 | 
  270 |     return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ success: true, data: [] }) });
  271 |   });
  272 | }
  273 | 
  274 | test.describe("Phase 3.43 – Super Admin Portal QA", () => {
  275 |   test("Unauthenticated visitor sees dedicated Super Admin Sign In gate", async ({ page }) => {
  276 |     const pageErrors = [];
  277 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  278 | 
  279 |     await page.goto("/super-admin/dashboard");
  280 |     await expect(page.getByRole("heading", { name: "Super Admin Sign In" })).toBeVisible();
  281 |     await expect(page.locator("#sa-login-username")).toBeVisible();
  282 |     expect(pageErrors).toEqual([]);
  283 |   });
  284 | 
  285 |   test("Authenticated PlatformSuperAdmin can navigate all 16 modules, verify billing separation, and run System Health check", async ({ page }) => {
  286 |     const pageErrors = [];
  287 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  288 | 
  289 |     await mockSuperAdminApis(page);
  290 |     await page.goto("/super-admin/dashboard");
  291 | 
  292 |     await page.fill("#sa-login-username", "superadmin");
  293 |     await page.fill("#sa-login-password", "SuperAdmin@123");
  294 |     await page.getByRole("button", { name: "Sign In to Super Admin" }).click();
  295 | 
  296 |     await expect(page.getByRole("heading", { name: "Platform Dashboard" })).toBeVisible();
  297 | 
  298 |     const navChecks = [
  299 |       ["Tenants", "Tenant Management"],
  300 |       ["Restaurants & Brands", "Restaurants & Brands (Read-Only)"],
  301 |       ["Registrations", "Restaurant Registration Approvals"],
  302 |       ["Demo Requests", "Demo Requests"],
  303 |       ["Admins & Users", "Admin & User Management"],
  304 |       ["Branches", "Branch Management"],
  305 |       ["Roles & Permissions", "Roles & Permissions"],
  306 |       ["Subscriptions", "Subscription Management"],
  307 |       ["SaaS Billing", "SaaS Billing Management"],
  308 |       ["Audit Logs", "Platform Audit Logs"],
  309 |       ["Security & Access", "Security & Access Overview"],
  310 |       ["Notifications & Alerts", "Notifications & Platform Alerts"],
  311 |       ["System Health", "System Health & Monitoring"],
  312 |       ["Support", "Support Management"],
  313 |       ["Platform Settings", "Platform Settings"],
  314 |     ];
  315 | 
  316 |     for (const [btnLabel, heading] of navChecks) {
  317 |       await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: btnLabel, exact: true }).click();
  318 |       await expect(page.getByRole("heading", { name: heading })).toBeVisible();
  319 |     }
  320 | 
  321 |     // Verify System Health manual check updates timestamp and keeps Database Unavailable
  322 |     await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: "System Health", exact: true }).click();
  323 |     await page.getByRole("button", { name: "Refresh Health" }).click();
> 324 |     await expect(page.getByText("Database connectivity monitoring is unavailable through the current API.")).toBeVisible();
      |                                                                                                              ^ Error: expect(locator).toBeVisible() failed
  325 | 
  326 |     // Verify Billing separates Total Billed (7498) vs Collected Revenue Paid Only (4999)
  327 |     await page.getByRole("navigation", { name: "Super Admin modules" }).getByRole("button", { name: "SaaS Billing", exact: true }).click();
  328 |     await expect(page.locator(".sa-kpi-value", { hasText: "₹7,498" })).toBeVisible();
  329 |     await expect(page.locator(".sa-kpi-value", { hasText: "₹4,999" })).toBeVisible();
  330 | 
  331 |     expect(pageErrors).toEqual([]);
  332 |   });
  333 | });
  334 | 
```