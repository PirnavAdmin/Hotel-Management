import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiGetPlatformAuditLogs, apiGetSuperAdminUsers } from "../../api/superAdminApi";
import {
  SaDataTable,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const PRIVILEGED_ROLE_KEYS = new Set([
  "platformsuperadmin",
  "superadmin",
  "restaurantowner",
  "restaurantadmin",
  "admin",
  "branchmanager",
]);

function normalizeRoleKey(role) {
  return String(role || "")
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

export default function SecurityModule({ onNavigateModule }) {
  const [state, setState] = useState({ loading: true, usersRes: null, loginAuditRes: null });
  const [privRoleFilter, setPrivRoleFilter] = useState("all");
  const [auditScope, setAuditScope] = useState("LOGIN");

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const auditParams =
      auditScope === "LOGIN"
        ? { action: "LOGIN", page: 1, pageSize: 50 }
        : { tableName: auditScope, page: 1, pageSize: 50 };

    const [usersRes, loginAuditRes] = await Promise.all([
      apiGetSuperAdminUsers(),
      apiGetPlatformAuditLogs(auditParams),
    ]);
    setState({ loading: false, usersRes, loginAuditRes });
  }, [auditScope]);

  useEffect(() => {
    load();
  }, [load]);

  const users = useMemo(
    () => (state.usersRes?.success && Array.isArray(state.usersRes.data) ? state.usersRes.data : []),
    [state.usersRes]
  );

  const auditRows = useMemo(() => {
    if (!state.loginAuditRes?.success) return [];
    const raw = state.loginAuditRes.data;
    return Array.isArray(raw)
      ? raw
      : Array.isArray(raw?.logs)
        ? raw.logs
        : Array.isArray(raw?.items)
          ? raw.items
          : Array.isArray(raw?.data)
            ? raw.data
            : [];
  }, [state.loginAuditRes]);

  const privilegedUsers = useMemo(
    () =>
      users
        .filter((u) => PRIVILEGED_ROLE_KEYS.has(normalizeRoleKey(u.role || u.Role)))
        .filter((u) => {
          if (privRoleFilter === "all") return true;
          return normalizeRoleKey(u.role || u.Role) === privRoleFilter;
        }),
    [users, privRoleFilter]
  );

  const userSummary = useMemo(() => {
    if (!state.usersRes?.success) return null;
    const active = users.filter((u) => u.isActive !== false).length;
    const inactive = users.filter((u) => u.isActive === false).length;
    const privileged = users.filter((u) => PRIVILEGED_ROLE_KEYS.has(normalizeRoleKey(u.role || u.Role))).length;
    return { total: users.length, active, inactive, privileged };
  }, [users, state.usersRes?.success]);

  const auditTotal = state.loginAuditRes?.success
    ? Number(state.loginAuditRes.data?.totalCount ?? state.loginAuditRes.data?.total ?? auditRows.length)
    : null;

  const primaryErrorRes =
    state.usersRes && !state.usersRes.success
      ? state.usersRes
      : state.loginAuditRes && !state.loginAuditRes.success
        ? state.loginAuditRes
        : null;

  const privilegedColumns = [
    { key: "username", label: "Username", sortable: true, render: (u) => u.username || u.Username || "—" },
    { key: "fullName", label: "Full Name", sortable: true, render: (u) => u.fullName || u.name || "—" },
    { key: "email", label: "Email", render: (u) => u.email || "—" },
    { key: "role", label: "Privileged Role", sortable: true, render: (u) => u.role || u.Role || "—" },
    {
      key: "status",
      label: "Account Status",
      render: (u) => <SaStatusBadge status={u.isActive === false ? "Inactive" : "Active"} />,
    },
    {
      key: "actions",
      label: "Actions",
      render: (u) =>
        typeof onNavigateModule === "function" ? (
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => onNavigateModule("users", { userId: u.id || u.userId })}
          >
            Manage in Users
          </button>
        ) : (
          "—"
        ),
    },
  ];

  const auditColumns = [
    { key: "timestamp", label: "Timestamp", sortable: true, render: (r) => r.timestamp || r.createdAt || "—" },
    { key: "actor", label: "Actor", sortable: true, render: (r) => r.performedBy || r.actor || r.username || "—" },
    { key: "action", label: "Action", sortable: true, render: (r) => r.action || "—" },
    { key: "tableName", label: "Entity / Table", render: (r) => r.tableName || r.entity || r.entityName || "—" },
    { key: "recordId", label: "Record ID", render: (r) => r.recordId ?? r.id ?? "—" },
  ];

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <SaModuleHeader
        title="Security & Access Overview"
        subtitle="Account security status, privileged role visibility, and authentication audit events derived from verified APIs."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              {state.loading ? "Refreshing..." : "Refresh"}
            </button>
            {typeof onNavigateModule === "function" && (
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={() => onNavigateModule("audit-logs")}
              >
                Open Full Audit Logs
              </button>
            )}
          </div>
        }
      />

      <SaStateBanner
        loading={state.loading}
        integrationPending={primaryErrorRes?.integrationPending}
        error={primaryErrorRes ? primaryErrorRes.error : ""}
        endpoint={primaryErrorRes?.endpoint}
        onRetry={load}
      />

      <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="sa-card">
          <div className="sa-kpi-label">Total Users</div>
          <div className="sa-kpi-value">{userSummary ? userSummary.total : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Active Accounts</div>
          <div className="sa-kpi-value">{userSummary ? userSummary.active : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Inactive Accounts</div>
          <div className="sa-kpi-value">{userSummary ? userSummary.inactive : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Privileged Accounts</div>
          <div className="sa-kpi-value">{userSummary ? userSummary.privileged : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Audit Events ({auditScope})</div>
          <div className="sa-kpi-value">{auditTotal !== null ? auditTotal : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Failed Login Attempts</div>
          <div className="sa-kpi-value" style={{ fontSize: 16, color: "#94a3b8" }}>Unavailable</div>
          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>Backend dependency</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Active Sessions</div>
          <div className="sa-kpi-value" style={{ fontSize: 16, color: "#94a3b8" }}>Unavailable</div>
          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>Backend dependency</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Locked Accounts</div>
          <div className="sa-kpi-value" style={{ fontSize: 16, color: "#94a3b8" }}>Unavailable</div>
          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>Backend dependency</div>
        </div>
      </div>

      <section className="sa-card" aria-label="Backend-dependent security capabilities">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <strong style={{ fontSize: 15 }}>Security Capabilities Status</strong>
          <span className="sa-badge sa-badge-pending">Backend Dependencies Documented</span>
        </div>
        <div style={{ display: "grid", gap: 8, fontSize: 13 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span><strong>Password Reset (`PUT /api/v1/users/&#123;id&#125;/password`):</strong> Integrated in Admins &amp; Users</span>
            <SaStatusBadge status="Active" />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span><strong>Login History (IP, Device, Browser, Failure Reason):</strong> Requires dedicated auth log endpoint</span>
            <SaStatusBadge status="Unavailable" />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span><strong>Failed Login Attempts &amp; Account Lock/Unlock:</strong> Requires backend lockout API</span>
            <SaStatusBadge status="Unavailable" />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
            <span><strong>Active Sessions &amp; Session Revocation:</strong> Requires backend session store &amp; revoke API</span>
            <SaStatusBadge status="Unavailable" />
          </div>
        </div>
      </section>

      <section style={{ display: "grid", gap: 10 }} aria-label="Privileged user accounts">
        <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Privileged Accounts</h2>
        <SaDataTable
          columns={privilegedColumns}
          rows={privilegedUsers}
          rowKey={(u) => u.id || u.userId || u.username}
          searchPlaceholder="Search privileged users..."
          filters={
            <select
              className="sa-select"
              value={privRoleFilter}
              onChange={(e) => setPrivRoleFilter(e.target.value)}
              aria-label="Filter privileged accounts by role"
            >
              <option value="all">All Privileged Roles</option>
              <option value="platformsuperadmin">PlatformSuperAdmin</option>
              <option value="restaurantowner">RestaurantOwner</option>
              <option value="restaurantadmin">RestaurantAdmin</option>
              <option value="admin">Admin</option>
              <option value="branchmanager">BranchManager</option>
            </select>
          }
        />
      </section>

      <section style={{ display: "grid", gap: 10 }} aria-label="Security audit events">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>Security-Related Audit Events (/api/v1/audit/logs)</h2>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>
            Audit trail entries only; IP, browser, and failed-login details are not emitted by the backend.
          </span>
        </div>
        <SaDataTable
          columns={auditColumns}
          rows={auditRows}
          searchPlaceholder="Search audit actor or entity..."
          filters={
            <select
              className="sa-select"
              value={auditScope}
              onChange={(e) => setAuditScope(e.target.value)}
              aria-label="Filter security audit scope"
            >
              <option value="LOGIN">Action: LOGIN</option>
              <option value="role_permissions">Table: role_permissions</option>
              <option value="users">Table: users</option>
              <option value="platform_settings">Table: platform_settings</option>
            </select>
          }
        />
      </section>
    </div>
  );
}
