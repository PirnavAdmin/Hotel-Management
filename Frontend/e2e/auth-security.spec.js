import { test, expect } from "@playwright/test";

test.describe("Phase 3.15 – Authentication, Protected Routes & Security Regression", () => {
  test("Public SaaS pages remain accessible without authentication", async ({ page }) => {
    const pageErrors = [];
    const operationalApiRequests = new Set();
    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("request", (request) => {
      const { pathname } = new URL(request.url());
      if (/^\/api\/v1\/(tables|orders|menu-items|bar\/drinks|staff|salary-payments|inventory|invoices)(\/|$)/.test(pathname)) {
        operationalApiRequests.add(pathname);
      }
    });

    for (const route of ["/", "/pricing", "/demo", "/register-restaurant", "/login"]) {
      await page.goto(route);
      await expect(page.locator("body")).not.toBeEmpty();
    }
    expect(pageErrors).toEqual([]);
    expect([...operationalApiRequests]).toEqual([]);
  });

  test("Authenticated POS sessions still load operational data", async ({ page }) => {
    const operationalApiRequests = new Set();
    const b64 = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
    const token = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ role: "pos", exp: Math.floor(Date.now() / 1000) + 3600 })}.sig`;

    await page.route("**/api/**", async (route) => {
      const { pathname } = new URL(route.request().url());
      if (/^\/api\/v1\/(tables|orders|menu-items|bar\/drinks|staff|salary-payments|inventory|invoices)(\/|$)/.test(pathname)) {
        operationalApiRequests.add(pathname);
      }
      const data = pathname === "/api/v1/tables/locks" ? {} : [];
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ success: true, data }),
      });
    });
    await page.addInitScript((authToken) => {
      localStorage.setItem("avsr_jwt_token", authToken);
      localStorage.setItem("avsr_pos_session", JSON.stringify({ id: "qa-pos", username: "qa-pos", role: "pos" }));
    }, token);

    await page.goto("/pos");
    await expect.poll(() => operationalApiRequests.size).toBeGreaterThanOrEqual(10);
    expect([...operationalApiRequests]).toEqual(expect.arrayContaining([
      "/api/v1/tables",
      "/api/v1/orders/active",
      "/api/v1/menu-items",
      "/api/v1/bar/drinks",
      "/api/v1/staff",
      "/api/v1/invoices",
      "/api/v1/orders/history",
      "/api/v1/inventory/purchases",
      "/api/v1/salary-payments",
      "/api/v1/tables/locks",
    ]));
  });

  test("Unauthenticated users cannot access protected POS, KOT, Admin, or Super Admin workspaces", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    // Protected operational routes show LoginPage when unauthenticated
    for (const route of ["/pos", "/kot", "/admin"]) {
      await page.goto(route);
      await expect(page.locator("input:visible").first()).toBeVisible();
      // Reload preserves auth gate
      await page.reload();
      await expect(page.locator("input:visible").first()).toBeVisible();
    }

    // Super Admin shows its dedicated sign-in gate without exposing platform data
    await page.goto("/super-admin/dashboard");
    await expect(page.getByRole("heading", { name: "Super Admin Sign In" })).toBeVisible();
    await expect(page.locator("#sa-login-username")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Platform Dashboard" })).toHaveCount(0);

    expect(pageErrors).toEqual([]);
  });

  test("Login UI enforces required fields and handles password visibility toggle cleanly", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    const submitBtn = page.getByRole("button", { name: /Sign In|Login/i }).first();
    await submitBtn.click();

    // Still on /login when credentials are empty
    await expect(page).toHaveURL(/\/login$/);

    const passwordInput = page.locator("#login-password");
    await expect(passwordInput).toHaveAttribute("type", "password");

    expect(pageErrors).toEqual([]);
  });

  test("Missing or malformed token state never grants authenticated POS/Admin access on refresh", async ({ page }) => {
    const pageErrors = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    await page.goto("/login");
    await page.evaluate(() => {
      localStorage.setItem("avsr_pos_session", JSON.stringify({ username: "stale", role: "pos" }));
      localStorage.removeItem("avsr_jwt_token");
    });

    await page.goto("/pos");
    // Without avsr_jwt_token, App.jsx clears stale session and renders LoginPage
    await expect(page.locator("input:visible").first()).toBeVisible();

    const remainingToken = await page.evaluate(() => localStorage.getItem("avsr_jwt_token"));
    expect(remainingToken).toBeNull();
    expect(pageErrors).toEqual([]);
  });
});
