# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: saas-and-pos.spec.js >> Phase 3.14 – Restaurant SaaS & POS Frontend Browser QA >> Public SaaS landing, showcase tabs, pricing, and navigation render without runtime errors
- Location: e2e\saas-and-pos.spec.js:27:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: getByRole('heading', { level: 1 })
Expected substring: "Run Dine-In, Kitchen KOT"
Received string:    "RunDine-In,KitchenKOT,Takeaway&QROrderingFromOneCloudPOS"
Timeout: 8000ms

Call log:
  - Expect "toContainText" getByRole('heading', { level: 1 }) with timeout 8000ms
  - waiting for getByRole('heading', { level: 1 })
    14 × locator resolved to <h1 id="hero-heading" class="saas-h1 saas-hero-heading" aria-label="Run Dine-In, Kitchen KOT, Takeaway & QR Ordering From One Cloud POS">…</h1>
       - unexpected value "RunDine-In,KitchenKOT,Takeaway&QROrderingFromOneCloudPOS"

```

```yaml
- heading "Run Dine-In, Kitchen KOT, Takeaway & QR Ordering From One Cloud POS" [level=1]
```

# Test source

```ts
  1   | import { test, expect } from "@playwright/test";
  2   | 
  3   | const VIEWPORTS = [
  4   |   { name: "desktop-large", width: 1920, height: 1080 },
  5   |   { name: "desktop-standard", width: 1366, height: 768 },
  6   |   { name: "tablet-landscape", width: 1024, height: 768 },
  7   |   { name: "tablet-portrait", width: 768, height: 1024 },
  8   |   { name: "mobile-standard", width: 390, height: 844 },
  9   |   { name: "mobile-small", width: 360, height: 800 },
  10  | ];
  11  | 
  12  | const SUPER_ADMIN_ROUTES = [
  13  |   { path: "/super-admin/dashboard", heading: "Platform Dashboard" },
  14  |   { path: "/super-admin/tenants", heading: "Tenant Management" },
  15  |   { path: "/super-admin/registrations", heading: "Restaurant Registration Approvals" },
  16  |   { path: "/super-admin/users", heading: "Admin & User Management" },
  17  |   { path: "/super-admin/branches", heading: "Branch Management" },
  18  |   { path: "/super-admin/roles", heading: "Roles & Permissions" },
  19  |   { path: "/super-admin/subscriptions", heading: "Subscription Management" },
  20  |   { path: "/super-admin/billing", heading: "SaaS Billing Management" },
  21  |   { path: "/super-admin/audit-logs", heading: "Platform Audit Logs" },
  22  |   { path: "/super-admin/support", heading: "Support Management" },
  23  |   { path: "/super-admin/settings", heading: "Platform Settings" },
  24  | ];
  25  | 
  26  | test.describe("Phase 3.14 – Restaurant SaaS & POS Frontend Browser QA", () => {
  27  |   test("Public SaaS landing, showcase tabs, pricing, and navigation render without runtime errors", async ({ page }) => {
  28  |     const pageErrors = [];
  29  |     page.on("pageerror", (err) => pageErrors.push(err.message));
  30  | 
  31  |     await page.setViewportSize({ width: 1366, height: 768 });
  32  |     await page.goto("/");
  33  | 
> 34  |     await expect(page.getByRole("heading", { level: 1 })).toContainText("Run Dine-In, Kitchen KOT");
      |                                                           ^ Error: expect(locator).toContainText(expected) failed
  35  |     await expect(page.getByRole("heading", { name: /Engineered For Real Hospitality Operations/i })).toBeVisible();
  36  | 
  37  |     // Interactive Product Showcase tab switching
  38  |     const kotTab = page.getByRole("tab", { name: "Kitchen KOT Display" });
  39  |     await kotTab.click();
  40  |     await expect(kotTab).toHaveAttribute("aria-selected", "true");
  41  |     await expect(page.getByRole("tabpanel")).toContainText("Zero-Paper Kitchen Coordination");
  42  | 
  43  |     await page.screenshot({ path: "e2e/screenshots/landing-desktop.png", fullPage: false });
  44  | 
  45  |     // Navigate to Pricing & Staff Login
  46  |     await page.getByRole("button", { name: "Pricing" }).first().click();
  47  |     await expect(page).toHaveURL(/\/pricing$/);
  48  |     await expect(page.getByRole("heading", { name: /Plans That Grow With Your Dining Rooms/i })).toBeVisible();
  49  | 
  50  |     await page.getByRole("button", { name: "Staff Login" }).first().click();
  51  |     await expect(page).toHaveURL(/\/login$/);
  52  |     await expect(page.locator("input:visible").first()).toBeVisible();
  53  | 
  54  |     expect(pageErrors).toEqual([]);
  55  |   });
  56  | 
  57  |   test("Restaurant Registration & Demo Request validation prevents empty/invalid submission", async ({ page }) => {
  58  |     const pageErrors = [];
  59  |     page.on("pageerror", (err) => pageErrors.push(err.message));
  60  | 
  61  |     await page.goto("/register-restaurant");
  62  |     await page.getByRole("button", { name: /Submit Restaurant Registration/i }).click();
  63  | 
  64  |     await expect(page.getByText("Organization name must be at least 2 characters.")).toBeVisible();
  65  |     await expect(page.getByText("Work email is required.")).toBeVisible();
  66  |     await expect(page.getByText("Phone number is required.")).toBeVisible();
  67  |     await expect(page.getByText("Pending Platform Approval")).toHaveCount(0);
  68  | 
  69  |     // Invalid Indian mobile & GSTIN check
  70  |     await page.getByLabel(/Indian Mobile Number/i).fill("1234567890");
  71  |     await page.getByLabel(/GSTIN/i).fill("BADGSTIN");
  72  |     await page.getByRole("button", { name: /Submit Restaurant Registration/i }).click();
  73  |     await expect(page.getByText(/valid 10-digit Indian mobile number/i)).toBeVisible();
  74  |     await expect(page.getByText(/valid 15-character Indian GSTIN/i)).toBeVisible();
  75  | 
  76  |     // Demo request validation
  77  |     await page.goto("/demo");
  78  |     await page.getByRole("form", { name: "Book a demo form" }).getByRole("button", { name: /Request Live Demo/i }).click();
  79  |     await expect(page.getByText("Your name is required.")).toBeVisible();
  80  |     await expect(page.getByText("Restaurant or organization name is required.")).toBeVisible();
  81  | 
  82  |     expect(pageErrors).toEqual([]);
  83  |   });
  84  | 
  85  |   test("Responsive layout has zero horizontal overflow across all 6 viewports & mobile drawers work", async ({ page }) => {
  86  |     test.setTimeout(90000);
  87  |     const pageErrors = [];
  88  |     page.on("pageerror", (err) => pageErrors.push(err.message));
  89  | 
  90  |     for (const vp of VIEWPORTS) {
  91  |       await page.setViewportSize({ width: vp.width, height: vp.height });
  92  |       for (const route of ["/", "/register-restaurant", "/super-admin/dashboard"]) {
  93  |         await page.goto(route);
  94  |         await page.waitForLoadState("domcontentloaded");
  95  |         const overflow = await page.evaluate(() => {
  96  |           return document.documentElement.scrollWidth > window.innerWidth;
  97  |         });
  98  |         expect(overflow, `Horizontal overflow on ${route} at ${vp.name} (${vp.width}x${vp.height})`).toBe(false);
  99  |       }
  100 |     }
  101 | 
  102 |     // Mobile drawer interaction on Public SaaS (390x844)
  103 |     await page.setViewportSize({ width: 390, height: 844 });
  104 |     await page.goto("/");
  105 |     const navToggle = page.getByRole("button", { name: "Open navigation menu" });
  106 |     await navToggle.click();
  107 |     await expect(page.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute("aria-expanded", "true");
  108 | 
  109 |     // Mobile sidebar drawer + Escape key on Super Admin (390x844)
  110 |     await page.goto("/super-admin/dashboard");
  111 |     const saToggle = page.getByRole("button", { name: "Open sidebar" });
  112 |     await saToggle.click();
  113 |     await expect(page.getByRole("button", { name: "Close sidebar" })).toHaveAttribute("aria-expanded", "true");
  114 |     await page.screenshot({ path: "e2e/screenshots/super-admin-mobile.png", fullPage: false });
  115 |     await page.keyboard.press("Escape");
  116 |     await expect(page.getByRole("button", { name: "Open sidebar" })).toHaveAttribute("aria-expanded", "false");
  117 | 
  118 |     expect(pageErrors).toEqual([]);
  119 |   });
  120 | 
  121 |   test("Super Admin 11 modules render, support Escape-key modal dismissal, and preserve Integration Pending", async ({ page }) => {
  122 |     const pageErrors = [];
  123 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  124 | 
  125 |     await page.setViewportSize({ width: 1366, height: 768 });
  126 | 
  127 |     for (const mod of SUPER_ADMIN_ROUTES) {
  128 |       await page.goto(mod.path);
  129 |       await expect(page.getByRole("heading", { level: 1, name: mod.heading })).toBeVisible();
  130 |       await expect(page.getByText(/Backend PlatformSuperAdmin Claim Required/i)).toBeVisible();
  131 |     }
  132 | 
  133 |     // Modal Escape dismissal & focus restoration on Tenants
  134 |     await page.goto("/super-admin/tenants");
```