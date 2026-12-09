import { HubConnectionBuilder, LogLevel } from "@microsoft/signalr";
import { apiClient, apiUrl, getActiveApiBase } from "./apiConfig";
import { apiGetUsers, apiCreateUser, apiUpdateUser, apiUpdateUserPassword } from "./userApi";
import { apiGetRoles, apiCreateRole } from "./roleApi";
import { apiGetAuditLogs } from "./auditApi";

function wrapSuperAdminResponse(res, endpoint, label) {
  if (res?.success) {
    const raw = res.data;
    const unwrapped =
      raw && typeof raw === "object" && !Array.isArray(raw) && "success" in raw && "data" in raw
        ? raw.data
        : raw;
    return {
      success: true,
      integrationPending: false,
      status: res.status || 200,
      data: unwrapped,
      deduplicated: Boolean(raw && typeof raw === "object" && !Array.isArray(raw) && raw.deduplicated),
      message: raw && typeof raw === "object" && !Array.isArray(raw) && typeof raw.message === "string" ? raw.message : "",
      endpoint,
      error: "",
    };
  }
  const status = res?.status || 0;
  const isMissing = status === 404 || status === 405 || status === 501 || status === 0;
  return {
    success: false,
    integrationPending: isMissing,
    status,
    data: null,
    endpoint,
    error: isMissing
      ? `Integration Pending (${endpoint}): ${label} requires the ASP.NET Core Super Admin API.`
      : res?.error || `Failed to load ${label}.`,
  };
}

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "" && v !== "all") {
      qs.set(k, String(v));
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : "";
}

// 1. Platform Dashboard
export async function apiGetSuperAdminDashboard() {
  const endpoint = "/api/v1/super-admin/dashboard/summary";
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "platform dashboard summary");
}

// 2. Tenant Management
export async function apiGetTenants(params = {}) {
  const endpoint = `/api/v1/super-admin/tenants${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/tenants", "tenant directory");
}

export async function apiCreateTenant(payload) {
  const endpoint = "/api/v1/super-admin/tenants";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create tenant");
}

export async function apiUpdateTenant(tenantId, payload) {
  const endpoint = `/api/v1/super-admin/tenants/${encodeURIComponent(tenantId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update tenant");
}

export async function apiSetTenantStatus(tenantId, status, reason = "") {
  const endpoint = `/api/v1/super-admin/tenants/${encodeURIComponent(tenantId)}/status`;
  const res = await apiClient(endpoint, {
    method: "PATCH",
    body: JSON.stringify({ status, reason }),
  });
  return wrapSuperAdminResponse(res, endpoint, "update tenant status");
}

// 3. Restaurant Registration Approvals
export async function apiGetRegistrations(params = {}) {
  const endpoint = `/api/v1/super-admin/registrations${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/registrations", "registration queue");
}

export async function apiApproveRegistration(registrationId) {
  const endpoint = `/api/v1/super-admin/registrations/${encodeURIComponent(registrationId)}/approve`;
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify({}) });
  return wrapSuperAdminResponse(res, endpoint, "approve registration");
}

export async function apiRejectRegistration(registrationId, reason) {
  const endpoint = `/api/v1/super-admin/registrations/${encodeURIComponent(registrationId)}/reject`;
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify({ reason }) });
  return wrapSuperAdminResponse(res, endpoint, "reject registration");
}

// 4. Admin & User Management (reuses confirmed /api/v1/users contract)
export async function apiGetSuperAdminUsers() {
  const res = await apiGetUsers();
  if (res?.success) {
    const raw = res.data;
    const list = Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.users)
        ? raw.users
        : Array.isArray(raw?.data)
          ? raw.data
          : Array.isArray(raw?.items)
            ? raw.items
            : [];
    return {
      success: true,
      integrationPending: false,
      status: res.status || 200,
      data: list,
      endpoint: "/api/v1/users",
      error: "",
    };
  }
  return wrapSuperAdminResponse(res, "/api/v1/users", "admin & user directory");
}

export async function apiSaveSuperAdminUser(userId, payload) {
  const res = userId ? await apiUpdateUser(userId, payload) : await apiCreateUser(payload);
  return wrapSuperAdminResponse(res, "/api/v1/users", userId ? "update user" : "create user");
}

export async function apiResetSuperAdminUserPassword(userId, newPassword) {
  const res = await apiUpdateUserPassword(userId, newPassword);
  return wrapSuperAdminResponse(res, `/api/v1/users/${encodeURIComponent(userId)}/password`, "reset user password");
}

// 5. Branch Management
export async function apiGetBranches(params = {}) {
  const endpoint = `/api/v1/super-admin/branches${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/branches", "branch directory");
}

export async function apiSaveBranch(branchId, payload) {
  const endpoint = branchId
    ? `/api/v1/super-admin/branches/${encodeURIComponent(branchId)}`
    : "/api/v1/super-admin/branches";
  const res = await apiClient(endpoint, {
    method: branchId ? "PUT" : "POST",
    body: JSON.stringify(payload),
  });
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/branches", branchId ? "update branch" : "create branch");
}

// 5b. Multi-Brand Management
export async function apiGetBrands(params = {}) {
  const endpoint = `/api/v1/super-admin/brands${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/brands", "brand directory");
}

export async function apiGetBrandById(brandId) {
  const endpoint = `/api/v1/super-admin/brands/${encodeURIComponent(brandId)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "brand details");
}

export async function apiCreateBrand(payload) {
  const endpoint = "/api/v1/super-admin/brands";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create brand");
}

export async function apiUpdateBrand(brandId, payload) {
  const endpoint = `/api/v1/super-admin/brands/${encodeURIComponent(brandId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update brand");
}

export async function apiSetBrandStatus(brandId, status, reason = "") {
  const endpoint = `/api/v1/super-admin/brands/${encodeURIComponent(brandId)}/status`;
  const res = await apiClient(endpoint, {
    method: "PATCH",
    body: JSON.stringify({ status, reason }),
  });
  return wrapSuperAdminResponse(res, endpoint, "update brand status");
}

export async function apiUploadBrandLogo(file) {
  const formData = new FormData();
  formData.append("file", file);
  const token =
    typeof localStorage !== "undefined" ? localStorage.getItem("avsr_jwt_token") : null;

  try {
    const response = await fetch(apiUrl("/api/v1/upload"), {
      method: "POST",
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: formData,
    });
    const text = await response.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      // ignore non-JSON body
    }
    if (!response.ok || data?.success === false) {
      return {
        success: false,
        error: data?.message || data?.error || `Logo upload failed (HTTP ${response.status}).`,
      };
    }
    const imageUrl = data?.imageUrl || data?.url || data?.data?.imageUrl || data?.data?.url || "";
    if (!imageUrl || typeof imageUrl !== "string") {
      return {
        success: false,
        error: "Upload completed but the server did not return a logo URL.",
      };
    }
    return {
      success: true,
      imageUrl,
      fullUrl: data?.url || apiUrl(imageUrl),
    };
  } catch (err) {
    return {
      success: false,
      error: err?.message || "Failed to upload logo image.",
    };
  }
}

// 6. Roles & Permissions (reuses confirmed GET /api/v1/roles + super-admin matrix endpoint)
export async function apiGetPlatformRoles() {
  const res = await apiGetRoles();
  if (res?.success) {
    const raw = res.data;
    const list = Array.isArray(raw) ? raw : Array.isArray(raw?.data) ? raw.data : Array.isArray(raw?.roles) ? raw.roles : [];
    return {
      success: true,
      integrationPending: false,
      status: res.status || 200,
      data: list,
      endpoint: "/api/v1/roles",
      error: "",
    };
  }
  return wrapSuperAdminResponse(res, "/api/v1/roles", "platform roles");
}

export async function apiCreatePlatformRole(payload) {
  const res = await apiCreateRole(payload);
  return wrapSuperAdminResponse(res, "/api/v1/roles", "create custom role");
}

export async function apiGetRolePermissions(roleKey) {
  const endpoint = `/api/v1/super-admin/roles/${encodeURIComponent(roleKey)}/permissions`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "load role permissions");
}

export async function apiSaveRolePermissions(roleKey, permissionsPayload) {
  const endpoint = `/api/v1/super-admin/roles/${encodeURIComponent(roleKey)}/permissions`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(permissionsPayload) });
  return wrapSuperAdminResponse(res, endpoint, "save role permissions");
}

// 7. Subscription Management, Plan Catalog & Custom Pricing
export async function apiGetSubscriptions(params = {}) {
  const endpoint = `/api/v1/super-admin/subscriptions${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/subscriptions", "tenant subscriptions");
}

export async function apiUpdateTenantSubscription(subscriptionId, payload) {
  const endpoint = `/api/v1/super-admin/subscriptions/${encodeURIComponent(subscriptionId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update subscription plan");
}

export async function apiGetSubscriptionPlans(params = {}) {
  const endpoint = `/api/v1/super-admin/plans${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/plans", "subscription plans");
}

export async function apiCreateSubscriptionPlan(payload) {
  const endpoint = "/api/v1/super-admin/plans";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create subscription plan");
}

export async function apiUpdateSubscriptionPlan(planId, payload) {
  const endpoint = `/api/v1/super-admin/plans/${encodeURIComponent(planId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update subscription plan");
}

export async function apiSetSubscriptionPlanStatus(planId, payload) {
  const endpoint = `/api/v1/super-admin/plans/${encodeURIComponent(planId)}/status`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update subscription plan status");
}

export async function apiGetCustomPricingQuotes(params = {}) {
  const endpoint = `/api/v1/super-admin/custom-pricing${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/custom-pricing", "custom pricing quotes");
}

export async function apiCreateCustomPricingQuote(payload) {
  const endpoint = "/api/v1/super-admin/custom-pricing";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create custom pricing quote");
}

export async function apiUpdateCustomPricingQuote(quoteId, payload) {
  const endpoint = `/api/v1/super-admin/custom-pricing/${encodeURIComponent(quoteId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update custom pricing quote");
}

export async function apiSetCustomPricingQuoteStatus(quoteId, payload) {
  const endpoint = `/api/v1/super-admin/custom-pricing/${encodeURIComponent(quoteId)}/status`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update custom pricing quote status");
}

// 8. SaaS Billing Management
export async function apiGetSaasBillingInvoices(params = {}) {
  const endpoint = `/api/v1/super-admin/billing/invoices${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/billing/invoices", "SaaS billing invoices");
}

// 9. Audit Logs (reuses confirmed GET /api/v1/audit/logs)
export async function apiGetPlatformAuditLogs(params = {}) {
  const res = await apiGetAuditLogs(params);
  if (res?.success) {
    return {
      success: true,
      integrationPending: false,
      status: res.status || 200,
      data: res.data,
      endpoint: "/api/v1/audit/logs",
      error: "",
    };
  }
  return wrapSuperAdminResponse(res, "/api/v1/audit/logs", "platform audit logs");
}

// 10. Support Management
export async function apiGetSupportTickets(params = {}) {
  const endpoint = `/api/v1/super-admin/support-tickets${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/support-tickets", "support tickets");
}

export async function apiAddTicketNote(ticketId, note) {
  const endpoint = `/api/v1/super-admin/support-tickets/${encodeURIComponent(ticketId)}/notes`;
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify({ note }) });
  return wrapSuperAdminResponse(res, endpoint, "save internal support note");
}

// 11. Platform Settings
export async function apiGetPlatformSettings() {
  const endpoint = "/api/v1/super-admin/settings";
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "platform settings");
}

export async function apiSavePlatformSettings(payload) {
  const endpoint = "/api/v1/super-admin/settings";
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "save platform settings");
}

// 12. Demo Requests
export async function apiGetDemoRequests(params = {}) {
  const endpoint = `/api/v1/super-admin/demo-requests${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/demo-requests", "demo requests");
}

export async function apiUpdateDemoRequestStatus(demoRequestId, status) {
  const endpoint = `/api/v1/super-admin/demo-requests/${encodeURIComponent(demoRequestId)}/status`;
  const res = await apiClient(endpoint, {
    method: "PATCH",
    body: JSON.stringify({ status }),
  });
  return wrapSuperAdminResponse(res, endpoint, "update demo request status");
}

// 13. Platform System Health & Telemetry
export async function apiGetSystemHealth() {
  const endpoint = "/api/v1/super-admin/system-health";
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "platform system health");
}

// 14. Platform Notifications & Alerts
export async function apiGetNotifications(params = {}) {
  const endpoint = `/api/v1/super-admin/notifications${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/notifications", "platform notifications");
}

export async function apiGetNotificationById(notificationId, params = {}) {
  const endpoint = `/api/v1/super-admin/notifications/${encodeURIComponent(notificationId)}${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, "/api/v1/super-admin/notifications", "notification details");
}

export async function apiCreateNotification(payload) {
  const endpoint = "/api/v1/super-admin/notifications";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create notification");
}

export async function apiMarkNotificationRead(notificationId, params = {}) {
  const endpoint = `/api/v1/super-admin/notifications/${encodeURIComponent(notificationId)}/read${buildQuery(params)}`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify({}) });
  return wrapSuperAdminResponse(res, endpoint, "mark notification read");
}

export async function apiMarkAllNotificationsRead(payload = {}) {
  const endpoint = "/api/v1/super-admin/notifications/read-all";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "mark all notifications read");
}

export async function apiArchiveNotification(notificationId, params = {}) {
  const endpoint = `/api/v1/super-admin/notifications/${encodeURIComponent(notificationId)}/archive${buildQuery(params)}`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify({}) });
  return wrapSuperAdminResponse(res, endpoint, "archive notification");
}

// ---------------------------------------------------------------------------
// 15. Session Management & Account Security (Phase 3.79)
// ---------------------------------------------------------------------------
export async function apiGetSessions(params = {}) {
  const endpoint = `/api/v1/super-admin/sessions${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "load user sessions");
}

export async function apiGetSessionById(sessionId, params = {}) {
  const endpoint = `/api/v1/super-admin/sessions/${encodeURIComponent(sessionId)}${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "load session details");
}

export async function apiRevokeSession(sessionId, payload = {}, params = {}) {
  const endpoint = `/api/v1/super-admin/sessions/${encodeURIComponent(sessionId)}/revoke${buildQuery(params)}`;
  const res = await apiClient(endpoint, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
  return wrapSuperAdminResponse(res, endpoint, "revoke session");
}

export async function apiRevokeUserSessions(userId, payload = {}, params = {}) {
  const endpoint = `/api/v1/super-admin/users/${encodeURIComponent(userId)}/revoke-sessions${buildQuery(params)}`;
  const res = await apiClient(endpoint, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return wrapSuperAdminResponse(res, endpoint, "revoke all user sessions");
}

export async function apiGetSecurityOverview(params = {}) {
  const endpoint = `/api/v1/super-admin/security/overview${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "load security overview");
}

export async function apiUnlockUserAccount(userId, payload = {}, params = {}) {
  const endpoint = `/api/v1/super-admin/users/${encodeURIComponent(userId)}/unlock${buildQuery(params)}`;
  const res = await apiClient(endpoint, {
    method: "POST",
    body: JSON.stringify(payload),
  });
  return wrapSuperAdminResponse(res, endpoint, "unlock locked user account");
}

// ---------------------------------------------------------------------------
// 17. Super Admin Notification SignalR Client (Phase 3.95)
// ---------------------------------------------------------------------------
export const SUPER_ADMIN_NOTIFICATION_HUB_PATH = "/hubs/super-admin-notifications";
export const SUPER_ADMIN_NOTIFICATION_EVENTS = [
  "Connected",
  "NotificationCreated",
  "NotificationRead",
  "NotificationArchived",
  "NotificationsAllRead",
  "SessionRevoked",
];

function isSignalRAuthError(err) {
  const status = Number(err?.statusCode ?? err?.status ?? 0);
  if (status === 401 || status === 403) return true;
  const msg = String(err?.message || "");
  return /\b(401|403|unauthorized|forbidden)\b/i.test(msg);
}

export function getSuperAdminNotificationHubUrl() {
  const base = String(getActiveApiBase() || "").trim().replace(/\/$/, "");
  return `${base}${SUPER_ADMIN_NOTIFICATION_HUB_PATH}`;
}

export function createSuperAdminNotificationConnection({
  getAccessToken,
  onEvent,
  onStatusChange,
  onReconnected,
  onSessionRevoked,
  onAuthError,
} = {}) {
  let connection = null;
  let stopped = false;
  let retryTimer = null;
  let retryAttempt = 0;
  let currentStatus = "disconnected";
  let hasConnectedOnce = false;
  let needsReconnectSync = false;

  const readToken = () =>
    typeof getAccessToken === "function" ? String(getAccessToken() || "").trim() : "";

  const setStatus = (nextStatus) => {
    if (currentStatus === nextStatus) return;
    currentStatus = nextStatus;
    onStatusChange?.(nextStatus);
  };

  const clearRetry = () => {
    if (retryTimer && typeof window !== "undefined") {
      window.clearTimeout(retryTimer);
    }
    retryTimer = null;
  };

  const scheduleRetry = () => {
    if (stopped || typeof window === "undefined") return;
    if (!readToken()) {
      clearRetry();
      setStatus("disconnected");
      return;
    }
    clearRetry();
    const delayMs = Math.min(30000, 2000 * Math.max(1, 2 ** Math.min(retryAttempt, 4)));
    retryAttempt += 1;
    setStatus("reconnecting");
    retryTimer = window.setTimeout(() => {
      retryTimer = null;
      if (!stopped && readToken()) {
        start();
      } else {
        setStatus("disconnected");
      }
    }, delayMs);
  };

  async function start() {
    if (stopped) return;
    const token = readToken();
    if (!token) {
      clearRetry();
      setStatus("disconnected");
      return;
    }

    if (connection) {
      return;
    }

    clearRetry();
    setStatus("connecting");

    const conn = new HubConnectionBuilder()
      .withUrl(getSuperAdminNotificationHubUrl(), {
        accessTokenFactory: () => readToken(),
      })
      .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
      .configureLogging(import.meta.env.DEV ? LogLevel.Warning : LogLevel.Error)
      .build();

    connection = conn;

    SUPER_ADMIN_NOTIFICATION_EVENTS.forEach((eventName) => {
      conn.on(eventName, (payload) => {
        if (stopped || connection !== conn) return;
        if (eventName === "SessionRevoked") {
          stop();
          onSessionRevoked?.(payload);
          return;
        }
        onEvent?.(eventName, payload);
      });
    });

    conn.onreconnecting(() => {
      if (stopped || connection !== conn) return;
      needsReconnectSync = true;
      setStatus("reconnecting");
    });

    conn.onreconnected(() => {
      if (stopped || connection !== conn) return;
      retryAttempt = 0;
      needsReconnectSync = false;
      setStatus("connected");
      onReconnected?.();
    });

    conn.onclose((err) => {
      if (connection !== conn) return;
      connection = null;
      if (stopped) {
        setStatus("disconnected");
        return;
      }
      if (isSignalRAuthError(err) || !readToken()) {
        stopped = true;
        clearRetry();
        setStatus("disconnected");
        if (isSignalRAuthError(err)) {
          onAuthError?.(err);
        }
        return;
      }
      if (hasConnectedOnce) {
        needsReconnectSync = true;
      }
      scheduleRetry();
    });

    try {
      await conn.start();
      if (stopped) {
        await conn.stop().catch(() => {});
        if (connection === conn) connection = null;
        setStatus("disconnected");
        return;
      }
      hasConnectedOnce = true;
      retryAttempt = 0;
      setStatus("connected");
      if (needsReconnectSync) {
        needsReconnectSync = false;
        onReconnected?.();
      }
    } catch (err) {
      if (connection === conn) connection = null;
      try {
        await conn.stop();
      } catch {
        // Ignore cleanup errors on failed start attempt.
      }
      if (stopped) {
        setStatus("disconnected");
        return;
      }
      if (isSignalRAuthError(err)) {
        stopped = true;
        clearRetry();
        setStatus("disconnected");
        onAuthError?.(err);
        return;
      }
      if (hasConnectedOnce) {
        needsReconnectSync = true;
      }
      scheduleRetry();
    }
  }

  async function stop() {
    stopped = true;
    clearRetry();
    const conn = connection;
    connection = null;
    setStatus("disconnected");
    if (conn) {
      SUPER_ADMIN_NOTIFICATION_EVENTS.forEach((eventName) => conn.off(eventName));
      try {
        await conn.stop();
      } catch {
        // Ignore stop cleanup errors on teardown.
      }
    }
  }

  async function verifySession() {
    if (stopped || !connection || currentStatus !== "connected") {
      return false;
    }
    try {
      const ok = await connection.invoke("VerifySessionAsync");
      if (!ok) {
        await stop();
        onSessionRevoked?.({ reason: "Session expired or revoked." });
      }
      return Boolean(ok);
    } catch {
      return false;
    }
  }

  return {
    start,
    stop,
    verifySession,
    getStatus: () => currentStatus,
  };
}
