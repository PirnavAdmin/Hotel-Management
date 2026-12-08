# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: staging-integration.spec.js >> 1. Environment-independent tests >> Unauthorized users cannot access protected POS, KOT, Admin, or Super Admin routes
- Location: e2e\staging-integration.spec.js:39:3

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText(/Backend PlatformSuperAdmin Claim Required/i)
Expected: visible
Timeout: 8000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" getByText(/Backend PlatformSuperAdmin Claim Required/i) with timeout 8000ms
  - waiting for getByText(/Backend PlatformSuperAdmin Claim Required/i)

```

```yaml
- main:
  - img "PIRNAV PIRNAV Software Solutions"
  - strong: PIRNAV Super Admin
  - heading "Super Admin Sign In" [level=1]
  - paragraph: Sign in with your PlatformSuperAdmin credentials to access the SaaS Control Panel.
  - text: Super Admin Username or Email
  - textbox "Super Admin Username or Email":
    - /placeholder: superadmin
  - text: Password
  - textbox "Password":
    - /placeholder: Enter Super Admin password
  - button "Show"
  - button "Sign In to Super Admin"
  - button "Public SaaS Home"
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | /**
  4   |  * Phase 3.18 – Live Staging Integration & Release Verification Suite
  5   |  *
  6   |  * Required environment variables for live staging execution (never hardcode credentials):
  7   |  * - STAGING_ADMIN_USER / STAGING_ADMIN_PASS (Role: RestaurantAdmin or admin)
  8   |  * - STAGING_POS_USER / STAGING_POS_PASS     (Role: Cashier / Waiter / pos)
  9   |  * - STAGING_KOT_USER / STAGING_KOT_PASS     (Role: Chef / kot)
  10  |  * - STAGING_MULTI_BRANCH=true               (Optional: when account has 2+ authorized branches)
  11  |  */
  12  | const HAS_ADMIN_CREDS = Boolean(process.env.STAGING_ADMIN_USER && process.env.STAGING_ADMIN_PASS);
  13  | const HAS_POS_CREDS = Boolean(process.env.STAGING_POS_USER && process.env.STAGING_POS_PASS);
  14  | const HAS_KOT_CREDS = Boolean(process.env.STAGING_KOT_USER && process.env.STAGING_KOT_PASS);
  15  | const HAS_MULTI_BRANCH = process.env.STAGING_MULTI_BRANCH === "true";
  16  | 
  17  | test.describe("1. Environment-independent tests", () => {
  18  |   test("Login page loads, rejects empty credentials, and handles invalid/offline login safely", async ({ page }) => {
  19  |     const pageErrors = [];
  20  |     page.on("pageerror", (err) => pageErrors.push(err.message));
  21  | 
  22  |     await page.goto("/login");
  23  |     await expect(page.locator("#login-username")).toBeVisible();
  24  |     await expect(page.locator("#login-password")).toBeVisible();
  25  | 
  26  |     await page.getByRole("button", { name: /Sign In|Login/i }).first().click();
  27  |     await expect(page).toHaveURL(/\/login$/);
  28  | 
  29  |     await page.locator("#login-username").fill("invalid_staging_probe");
  30  |     await page.locator("#login-password").fill("invalid_probe_pass");
  31  |     await page.getByRole("button", { name: /Sign In|Login/i }).first().click();
  32  | 
  33  |     await expect(page).toHaveURL(/\/login$/);
  34  |     const token = await page.evaluate(() => localStorage.getItem("avsr_jwt_token"));
  35  |     expect(token).toBeNull();
  36  |     expect(pageErrors).toEqual([]);
  37  |   });
  38  | 
  39  |   test("Unauthorized users cannot access protected POS, KOT, Admin, or Super Admin routes", async ({ page }) => {
  40  |     for (const route of ["/pos", "/kot", "/admin"]) {
  41  |       await page.goto(route);
  42  |       await expect(page.locator("input:visible").first()).toBeVisible();
  43  |     }
  44  |     await page.goto("/super-admin/dashboard");
> 45  |     await expect(page.getByText(/Backend PlatformSuperAdmin Claim Required/i)).toBeVisible();
      |                                                                                ^ Error: expect(locator).toBeVisible() failed
  46  |   });
  47  | });
  48  | 
  49  | test.describe("2. Public SaaS integration tests", () => {
  50  |   test("Public SaaS landing, pricing, registration, demo, and QR menu pages render cleanly", async ({ page }) => {
  51  |     const pageErrors = [];
  52  |     page.on("pageerror", (err) => pageErrors.push(err.message));
  53  | 
  54  |     for (const route of ["/", "/pricing", "/register-restaurant", "/demo", "/menu"]) {
  55  |       await page.goto(route);
  56  |       await expect(page.locator("body")).not.toBeEmpty();
  57  |     }
  58  |     expect(pageErrors).toEqual([]);
  59  |   });
  60  | });
  61  | 
  62  | test.describe("3. Authenticated Admin tests", () => {
  63  |   test("Admin login, session restoration, AdminInvoices load, and logout cleanup", async ({ page }) => {
  64  |     test.skip(!HAS_ADMIN_CREDS, "STAGING_ADMIN_USER / STAGING_ADMIN_PASS not configured");
  65  | 
  66  |     await page.goto("/login");
  67  |     await page.locator("#login-username").fill(process.env.STAGING_ADMIN_USER);
  68  |     await page.locator("#login-password").fill(process.env.STAGING_ADMIN_PASS);
  69  |     await page.getByRole("button", { name: /Sign In|Login/i }).first().click();
  70  | 
  71  |     await expect(page).toHaveURL(/\/admin/);
  72  |     const token = await page.evaluate(() => localStorage.getItem("avsr_jwt_token"));
  73  |     expect(token).toBeTruthy();
  74  | 
  75  |     await page.reload();
  76  |     await expect(page).toHaveURL(/\/admin/);
  77  | 
  78  |     const invoicesBtn = page.getByRole("button", { name: /Invoices/i }).first();
  79  |     if (await invoicesBtn.isVisible()) {
  80  |       await invoicesBtn.click();
  81  |       await expect(page.getByText(/Total Invoices/i)).toBeVisible();
  82  |     }
  83  | 
  84  |     const logoutBtn = page.getByRole("button", { name: /Logout|Sign Out/i }).first();
  85  |     if (await logoutBtn.isVisible()) {
  86  |       await logoutBtn.click();
  87  |       const clearedToken = await page.evaluate(() => localStorage.getItem("avsr_jwt_token"));
  88  |       expect(clearedToken).toBeNull();
  89  |     }
  90  |   });
  91  | });
  92  | 
  93  | test.describe("4. Authenticated POS tests", () => {
  94  |   test("POS login, menu load, and settlement UI readiness", async ({ page }) => {
  95  |     test.skip(!HAS_POS_CREDS, "STAGING_POS_USER / STAGING_POS_PASS not configured");
  96  | 
  97  |     await page.goto("/pos");
  98  |     await page.locator("#login-username").fill(process.env.STAGING_POS_USER);
  99  |     await page.locator("#login-password").fill(process.env.STAGING_POS_PASS);
  100 |     await page.getByRole("button", { name: /Sign In|Login/i }).first().click();
  101 |     await expect(page).toHaveURL(/\/pos|\/$/);
  102 |   });
  103 | });
  104 | 
  105 | test.describe("5. Authenticated KOT tests", () => {
  106 |   test("KOT login and kitchen queue readiness", async ({ page }) => {
  107 |     test.skip(!HAS_KOT_CREDS, "STAGING_KOT_USER / STAGING_KOT_PASS not configured");
  108 | 
  109 |     await page.goto("/kot");
  110 |     await page.locator("#login-username").fill(process.env.STAGING_KOT_USER);
  111 |     await page.locator("#login-password").fill(process.env.STAGING_KOT_PASS);
  112 |     await page.getByRole("button", { name: /Sign In|Login/i }).first().click();
  113 |     await expect(page).toHaveURL(/\/kot/);
  114 |   });
  115 | });
  116 | 
  117 | test.describe("6. Multi-branch tests", () => {
  118 |   test("Multi-branch workspace switching", async ({ page }) => {
  119 |     test.skip(!HAS_ADMIN_CREDS || !HAS_MULTI_BRANCH, "STAGING_ADMIN_USER + STAGING_MULTI_BRANCH=true required");
  120 | 
  121 |     await page.goto("/login");
  122 |     await page.locator("#login-username").fill(process.env.STAGING_ADMIN_USER);
  123 |     await page.locator("#login-password").fill(process.env.STAGING_ADMIN_PASS);
  124 |     await page.getByRole("button", { name: /Sign In|Login/i }).first().click();
  125 |     await expect(page).toHaveURL(/\/admin/);
  126 | 
  127 |     await page.getByRole("button", { name: "Workspace switcher" }).click();
  128 |     await expect(page.getByRole("dialog", { name: /Switch organization/i })).toBeVisible();
  129 |   });
  130 | });
  131 | 
```