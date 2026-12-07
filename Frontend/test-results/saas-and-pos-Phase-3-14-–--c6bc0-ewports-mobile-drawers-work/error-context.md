# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: saas-and-pos.spec.js >> Phase 3.14 – Restaurant SaaS & POS Frontend Browser QA >> Responsive layout has zero horizontal overflow across all 6 viewports & mobile drawers work
- Location: e2e\saas-and-pos.spec.js:85:3

# Error details

```
Test timeout of 90000ms exceeded.
```

```
Error: locator.click: Test timeout of 90000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: 'Open sidebar' })

```

# Page snapshot

```yaml
- main [ref=f19e4]:
  - generic [ref=f19e6]:
    - generic [ref=f19e7]:
      - img "PIRNAV PIRNAV Software Solutions" [ref=f19e9]
      - strong [ref=f19e10]: PIRNAV Super Admin
    - generic [ref=f19e11]:
      - heading "Super Admin Sign In" [level=1] [ref=f19e12]
      - paragraph [ref=f19e13]: Sign in with your PlatformSuperAdmin credentials to access the SaaS Control Panel.
    - generic [ref=f19e14]:
      - generic [ref=f19e15]:
        - generic [ref=f19e16]: Super Admin Username or Email
        - textbox "Super Admin Username or Email" [ref=f19e17]:
          - /placeholder: superadmin
      - generic [ref=f19e18]:
        - generic [ref=f19e19]: Password
        - generic [ref=f19e20]:
          - textbox "Password" [ref=f19e21]:
            - /placeholder: Enter Super Admin password
          - button "Show" [ref=f19e22] [cursor=pointer]
      - button "Sign In to Super Admin" [ref=f19e23] [cursor=pointer]
      - button "Public SaaS Home" [ref=f19e24] [cursor=pointer]
```

# Test source

```ts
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
  34  |     await expect(page.getByRole("heading", { level: 1 })).toContainText("Run Dine-In, Kitchen KOT");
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
> 112 |     await saToggle.click();
      |                    ^ Error: locator.click: Test timeout of 90000ms exceeded.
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
  135 |     const wizardBtn = page.getByRole("button", { name: "+ Create Tenant Wizard" });
  136 |     await wizardBtn.click();
  137 |     const dialog = page.getByRole("dialog");
  138 |     await expect(dialog).toBeVisible();
  139 |     await page.keyboard.press("Escape");
  140 |     await expect(dialog).toHaveCount(0);
  141 |     await expect(wizardBtn).toBeFocused();
  142 | 
  143 |     await page.screenshot({ path: "e2e/screenshots/super-admin-tenants.png", fullPage: false });
  144 | 
  145 |     // Dashboard analytics cards, refresh, and 7-viewport responsive overflow check
  146 |     await page.goto("/super-admin/dashboard");
  147 |     await expect(page.getByRole("region", { name: /Monthly recurring revenue and tenant growth analytics/i })).toBeVisible();
  148 |     await expect(page.getByRole("region", { name: /Approval pipeline visualization/i })).toBeVisible();
  149 |     await expect(page.getByRole("region", { name: /Recent platform activities/i })).toBeVisible();
  150 |     await page.getByRole("button", { name: /Refresh/i }).click();
  151 | 
  152 |     for (const vp of [
  153 |       { width: 1920, height: 1080 },
  154 |       { width: 1440, height: 900 },
  155 |       { width: 1366, height: 768 },
  156 |       { width: 1024, height: 768 },
  157 |       { width: 768, height: 1024 },
  158 |       { width: 390, height: 844 },
  159 |       { width: 360, height: 800 },
  160 |     ]) {
  161 |       await page.setViewportSize(vp);
  162 |       const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  163 |       expect(overflow, `Super Admin overflow at ${vp.width}x${vp.height}`).toBe(false);
  164 |     }
  165 | 
  166 |     await page.setViewportSize({ width: 1440, height: 900 });
  167 |     await page.screenshot({ path: "e2e/screenshots/super-admin-dashboard-desktop.png", fullPage: false });
  168 |     await page.setViewportSize({ width: 360, height: 800 });
  169 |     await page.screenshot({ path: "e2e/screenshots/super-admin-dashboard-mobile.png", fullPage: false });
  170 | 
  171 |     expect(pageErrors).toEqual([]);
  172 |   });
  173 | 
  174 |   test("Existing POS, KOT, Admin auth gates and QR Self-Service routes render cleanly", async ({ page }) => {
  175 |     const pageErrors = [];
  176 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  177 | 
  178 |     await page.setViewportSize({ width: 1366, height: 768 });
  179 | 
  180 |     for (const protectedRoute of ["/pos", "/kot", "/admin"]) {
  181 |       await page.goto(protectedRoute);
  182 |       await expect(page.locator("input:visible").first()).toBeVisible();
  183 |     }
  184 | 
  185 |     await page.goto("/menu");
  186 |     await expect(page.locator("body")).not.toBeEmpty();
  187 | 
  188 |     await page.goto("/r/indiranagar/menu");
  189 |     await expect(page.locator("body")).not.toBeEmpty();
  190 | 
  191 |     expect(pageErrors).toEqual([]);
  192 |   });
  193 | });
  194 | 
```