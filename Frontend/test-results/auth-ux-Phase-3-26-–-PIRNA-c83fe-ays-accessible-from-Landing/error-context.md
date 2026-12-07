# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth-ux.spec.js >> Phase 3.26 – PIRNAV Restaurant Auth & Registration UX >> Restaurant Registration page uses minimal PIRNAV layout and stays accessible from Landing
- Location: e2e\auth-ux.spec.js:28:3

# Error details

```
Error: expect(locator).toContainText(expected) failed

Locator: locator('header.saas-auth-header')
Expected substring: "PIRNAV"
Received string:    "Staff LoginContact Support"
Timeout: 8000ms

Call log:
  - Expect "toContainText" locator('header.saas-auth-header') with timeout 8000ms
  - waiting for locator('header.saas-auth-header')
    19 × locator resolved to <header class="saas-auth-header">…</header>
       - unexpected value "Staff LoginContact Support"

```

```yaml
- button "PIRNAV Home":
  - img "PIRNAV PIRNAV Software Solutions"
- button "Staff Login"
- link "Contact Support":
  - /url: mailto:contact@pirnav.com?subject=PIRNAV%20Registration%20Support
```

# Test source

```ts
  1  | import { test, expect } from "@playwright/test";
  2  | 
  3  | test.describe("Phase 3.26 – PIRNAV Restaurant Auth & Registration UX", () => {
  4  |   test("Staff Login page shows minimal PIRNAV header, Contact Support, and no marketing navbar links", async ({ page }) => {
  5  |     await page.setViewportSize({ width: 1366, height: 768 });
  6  |     await page.goto("/login");
  7  | 
  8  |     const header = page.locator("header.saas-auth-header");
  9  |     await expect(header).toBeVisible();
  10 |     await expect(header).toContainText("PIRNAV");
  11 |     await expect(header).toContainText("PIRNAV Software Solutions");
  12 |     await expect(header.getByRole("link", { name: "Contact Support" })).toHaveAttribute(
  13 |       "href",
  14 |       /mailto:contact@pirnav\.com/
  15 |     );
  16 | 
  17 |     // Marketing links must NOT appear on /login
  18 |     for (const marketingLink of ["Features", "Pricing", "Book Demo", "About", "Contact", "Register Restaurant"]) {
  19 |       await expect(page.getByRole("button", { name: marketingLink, exact: true })).toHaveCount(0);
  20 |     }
  21 | 
  22 |     // Core auth inputs & Forgot Password remain available
  23 |     await expect(page.locator('input[type="text"]:visible, input[type="email"]:visible').first()).toBeVisible();
  24 |     await expect(page.locator('input[type="password"]:visible').first()).toBeVisible();
  25 |     await expect(page.getByRole("button", { name: /forgot password/i })).toBeVisible();
  26 |   });
  27 | 
  28 |   test("Restaurant Registration page uses minimal PIRNAV layout and stays accessible from Landing", async ({ page }) => {
  29 |     await page.setViewportSize({ width: 1366, height: 768 });
  30 |     await page.goto("/");
  31 |     await page.locator(".saas-nav-actions").getByRole("button", { name: "Register Restaurant" }).click();
  32 |     await expect(page).toHaveURL(/\/register-restaurant$/);
  33 | 
  34 |     const header = page.locator("header.saas-auth-header");
  35 |     await expect(header).toBeVisible();
> 36 |     await expect(header).toContainText("PIRNAV");
     |                          ^ Error: expect(locator).toContainText(expected) failed
  37 |     await expect(page.locator("header.saas-navbar")).toHaveCount(0);
  38 |     await expect(header.getByRole("button", { name: "Staff Login" })).toBeVisible();
  39 |     await expect(header.getByRole("link", { name: "Contact Support" })).toHaveAttribute(
  40 |       "href",
  41 |       /mailto:contact@pirnav\.com/
  42 |     );
  43 |   });
  44 | 
  45 |   test("Login and Registration pages have zero horizontal overflow across Desktop, Tablet, and Mobile", async ({ page }) => {
  46 |     for (const vp of [
  47 |       { width: 1366, height: 768 },
  48 |       { width: 768, height: 1024 },
  49 |       { width: 390, height: 844 },
  50 |     ]) {
  51 |       await page.setViewportSize(vp);
  52 |       for (const route of ["/login", "/register-restaurant"]) {
  53 |         await page.goto(route);
  54 |         const overflow = await page.evaluate(
  55 |           () => document.documentElement.scrollWidth > window.innerWidth
  56 |         );
  57 |         expect(overflow, `Overflow on ${route} at ${vp.width}x${vp.height}`).toBe(false);
  58 |       }
  59 |     }
  60 |   });
  61 | });
  62 | 
```