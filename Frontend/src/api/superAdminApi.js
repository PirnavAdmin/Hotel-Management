import { apiClient } from "./apiConfig";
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

// 7. Subscription Management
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

export async function apiGetPlans() {
  const endpoint = "/api/v1/super-admin/plans";
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "subscription plans");
}

export async function apiCreatePlan(payload) {
  const endpoint = "/api/v1/super-admin/plans";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create subscription plan");
}

export async function apiUpdatePlan(planId, payload) {
  const endpoint = `/api/v1/super-admin/plans/${encodeURIComponent(planId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update subscription plan");
}

export async function apiSetPlanStatus(planId, status) {
  const endpoint = `/api/v1/super-admin/plans/${encodeURIComponent(planId)}/status`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify({ status }) });
  return wrapSuperAdminResponse(res, endpoint, "update plan status");
}

export async function apiGetCustomPricing() {
  const endpoint = "/api/v1/super-admin/custom-pricing";
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "custom pricing quotes");
}

export async function apiSaveCustomPricing(payload) {
  const endpoint = "/api/v1/super-admin/custom-pricing";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "save custom pricing");
}

export async function apiUpdateCustomPricing(quoteId, payload) {
  const endpoint = `/api/v1/super-admin/custom-pricing/${encodeURIComponent(quoteId)}`;
  const res = await apiClient(endpoint, { method: "PUT", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "update custom pricing");
}

export async function apiSetCustomPricingStatus(quoteId, status) {
  const endpoint = `/api/v1/super-admin/custom-pricing/${encodeURIComponent(quoteId)}/status`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify({ status }) });
  return wrapSuperAdminResponse(res, endpoint, "update custom pricing status");
}

export async function apiGetSessions(params = {}) {
  const endpoint = `/api/v1/super-admin/sessions${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "active sessions");
}

export async function apiGetSessionDetails(sessionId) {
  const endpoint = `/api/v1/super-admin/sessions/${encodeURIComponent(sessionId)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "session details");
}

export const apiGetSessionById = apiGetSessionDetails;

export async function apiRevokeSession(sessionId, reason = "") {
  const endpoint = `/api/v1/super-admin/sessions/${encodeURIComponent(sessionId)}/revoke`;
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify({ reason }) });
  return wrapSuperAdminResponse(res, endpoint, "revoke session");
}

export async function apiRevokeUserSessions(userId, reason = "") {
  const endpoint = `/api/v1/super-admin/users/${encodeURIComponent(userId)}/revoke-sessions`;
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify({ reason }) });
  return wrapSuperAdminResponse(res, endpoint, "revoke user sessions");
}

export async function apiGetBrands(params = {}) {
  const endpoint = `/api/v1/super-admin/brands${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "brands");
}

export async function apiGetBrand(brandId) {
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

export async function apiSetBrandStatus(brandId, status) {
  const endpoint = `/api/v1/super-admin/brands/${encodeURIComponent(brandId)}/status`;
  const res = await apiClient(endpoint, { method: "PATCH", body: JSON.stringify({ status }) });
  return wrapSuperAdminResponse(res, endpoint, "update brand status");
}

export async function apiGetNotifications(params = {}) {
  const endpoint = `/api/v1/super-admin/notifications${buildQuery(params)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "notifications");
}

export async function apiMarkNotificationRead(notificationId) {
  const endpoint = `/api/v1/super-admin/notifications/${encodeURIComponent(notificationId)}/read`;
  const res = await apiClient(endpoint, { method: "PATCH" });
  return wrapSuperAdminResponse(res, endpoint, "mark notification read");
}

export async function apiMarkAllNotificationsRead() {
  const endpoint = "/api/v1/super-admin/notifications/read-all";
  const res = await apiClient(endpoint, { method: "POST" });
  return wrapSuperAdminResponse(res, endpoint, "mark all notifications read");
}

export async function apiArchiveNotification(notificationId) {
  const endpoint = `/api/v1/super-admin/notifications/${encodeURIComponent(notificationId)}/archive`;
  const res = await apiClient(endpoint, { method: "PATCH" });
  return wrapSuperAdminResponse(res, endpoint, "archive notification");
}

export async function apiGetNotificationDetails(notificationId) {
  const endpoint = `/api/v1/super-admin/notifications/${encodeURIComponent(notificationId)}`;
  const res = await apiClient(endpoint);
  return wrapSuperAdminResponse(res, endpoint, "notification details");
}

export const apiGetNotificationById = apiGetNotificationDetails;

export async function apiCreateNotification(payload) {
  const endpoint = "/api/v1/super-admin/notifications";
  const res = await apiClient(endpoint, { method: "POST", body: JSON.stringify(payload) });
  return wrapSuperAdminResponse(res, endpoint, "create notification");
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
