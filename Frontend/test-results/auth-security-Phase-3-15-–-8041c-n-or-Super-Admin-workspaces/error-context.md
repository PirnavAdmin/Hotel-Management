# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth-security.spec.js >> Phase 3.15 – Authentication, Protected Routes & Security Regression >> Unauthenticated users cannot access protected POS, KOT, Admin, or Super Admin workspaces
- Location: e2e\auth-security.spec.js:15:3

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
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | test.describe("Phase 3.15 – Authentication, Protected Routes & Security Regression", () => {
  4  |   test("Public SaaS pages remain accessible without authentication", async ({ page }) => {
  5  |     const pageErrors = [];
  6  |     page.on("pageerror", (err) => pageErrors.push(err.message));
  7  | 
  8  |     for (const route of ["/", "/pricing", "/demo", "/register-restaurant", "/login"]) {
  9  |       await page.goto(route);
  10 |       await expect(page.locator("body")).not.toBeEmpty();
  11 |     }
  12 |     expect(pageErrors).toEqual([]);
  13 |   });
  14 | 
  15 |   test("Unauthenticated users cannot access protected POS, KOT, Admin, or Super Admin workspaces", async ({ page }) => {
  16 |     const pageErrors = [];
  17 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  18 | 
  19 |     // Protected operational routes show LoginPage when unauthenticated
  20 |     for (const route of ["/pos", "/kot", "/admin"]) {
  21 |       await page.goto(route);
  22 |       await expect(page.locator("input:visible").first()).toBeVisible();
  23 |       // Reload preserves auth gate
  24 |       await page.reload();
  25 |       await expect(page.locator("input:visible").first()).toBeVisible();
  26 |     }
  27 | 
  28 |     // Super Admin shows restricted Access Notice banner without granting PlatformSuperAdmin claim
  29 |     await page.goto("/super-admin/dashboard");
> 30 |     await expect(page.getByText(/Backend PlatformSuperAdmin Claim Required/i)).toBeVisible();
     |                                                                                ^ Error: expect(locator).toBeVisible() failed
  31 | 
  32 |     expect(pageErrors).toEqual([]);
  33 |   });
  34 | 
  35 |   test("Login UI enforces required fields and handles password visibility toggle cleanly", async ({ page }) => {
  36 |     const pageErrors = [];
  37 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  38 | 
  39 |     await page.goto("/login");
  40 |     const submitBtn = page.getByRole("button", { name: /Sign In|Login/i }).first();
  41 |     await submitBtn.click();
  42 | 
  43 |     // Still on /login when credentials are empty
  44 |     await expect(page).toHaveURL(/\/login$/);
  45 | 
  46 |     const passwordInput = page.locator("#login-password");
  47 |     await expect(passwordInput).toHaveAttribute("type", "password");
  48 | 
  49 |     expect(pageErrors).toEqual([]);
  50 |   });
  51 | 
  52 |   test("Missing or malformed token state never grants authenticated POS/Admin access on refresh", async ({ page }) => {
  53 |     const pageErrors = [];
  54 |     page.on("pageerror", (err) => pageErrors.push(err.message));
  55 | 
  56 |     await page.goto("/login");
  57 |     await page.evaluate(() => {
  58 |       localStorage.setItem("avsr_pos_session", JSON.stringify({ username: "stale", role: "pos" }));
  59 |       localStorage.removeItem("avsr_jwt_token");
  60 |     });
  61 | 
  62 |     await page.goto("/pos");
  63 |     // Without avsr_jwt_token, App.jsx clears stale session and renders LoginPage
  64 |     await expect(page.locator("input:visible").first()).toBeVisible();
  65 | 
  66 |     const remainingToken = await page.evaluate(() => localStorage.getItem("avsr_jwt_token"));
  67 |     expect(remainingToken).toBeNull();
  68 |     expect(pageErrors).toEqual([]);
  69 |   });
  70 | });
  71 | 
```