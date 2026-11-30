import React, { useCallback, useEffect, useState } from "react";
import { apiGetPlatformAuditLogs } from "../../api/superAdminApi";
import { SaDataTable, SaModuleHeader, SaStateBanner } from "../../components/superadmin/SuperAdminUI";

export default function AuditLogsModule() {
  const [actionFilter, setActionFilter] = useState("all");
  const [tableFilter, setTableFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, res: null });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetPlatformAuditLogs({
      action: actionFilter,
      tableName: tableFilter,
      search: searchQuery.trim() || undefined,
      page,
      pageSize: 50,
    });
    setState({ loading: false, res });
  }, [actionFilter, tableFilter, searchQuery, page]);

  useEffect(() => {
    load();
  }, [load]);

  const raw = state.res?.data;
  const rows = Array.isArray(raw)
    ? raw
    : Array.isArray(raw?.logs)
      ? raw.logs
      : Array.isArray(raw?.items)
        ? raw.items
        : Array.isArray(raw?.data)
          ? raw.data
          : [];

  const totalCount = Number(raw?.totalCount ?? raw?.total ?? rows.length ?? 0);
  const totalPages = Math.max(1, Math.ceil(totalCount / 50));

  const columns = [
    { key: "timestamp", label: "Timestamp", sortable: true, render: (r) => r.timestamp || r.createdAt || "—" },
    { key: "actor", label: "Actor", sortable: true, render: (r) => r.performedBy || r.actor || r.username || "—" },
    { key: "action", label: "Action", sortable: true, render: (r) => r.action || "—" },
    { key: "tenant", label: "Tenant", render: (r) => r.tenantName || "Single-Tenant Scope" },
    { key: "entity", label: "Entity", render: (r) => r.tableName || r.entity || r.entityName || "—" },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Platform Audit Logs"
        subtitle="Activity history across actors, actions, entities, and timestamps (connected to /api/v1/audit/logs)."
        actions={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
            Refresh
          </button>
        }
      />

      <SaStateBanner
        loading={state.loading}
        integrationPending={state.res?.integrationPending}
        error={state.res && !state.res.success ? state.res.error : ""}
        endpoint={state.res?.endpoint}
        onRetry={load}
      />

      <SaDataTable
        columns={columns}
        rows={rows}
        searchPlaceholder="Filter current page..."
        filters={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input
              type="search"
              className="sa-input"
              style={{ width: 200 }}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Server search..."
              aria-label="Search audit logs on server"
            />
            <select
              className="sa-select"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter audit logs by action"
            >
              <option value="all">All Actions</option>
              <option value="CREATE">CREATE</option>
              <option value="UPDATE">UPDATE</option>
              <option value="DELETE">DELETE</option>
              <option value="LOGIN">LOGIN</option>
            </select>
            <select
              className="sa-select"
              value={tableFilter}
              onChange={(e) => {
                setTableFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter audit logs by table"
            >
              <option value="all">All Tables</option>
              <option value="organizations">organizations</option>
              <option value="restaurant_registrations">restaurant_registrations</option>
              <option value="branches">branches</option>
              <option value="tenant_subscriptions">tenant_subscriptions</option>
              <option value="role_permissions">role_permissions</option>
              <option value="support_ticket_notes">support_ticket_notes</option>
              <option value="platform_settings">platform_settings</option>
              <option value="users">users</option>
            </select>
          </div>
        }
      />

      {totalPages > 1 && (
        <div style={{ display: "flex", justifyContent: "flex-end", alignItems: "center", gap: 10, marginTop: 12 }}>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            disabled={page <= 1 || state.loading}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span style={{ fontSize: 13, color: "#94a3b8" }}>
            Page {page} of {totalPages}
          </span>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            disabled={page >= totalPages || state.loading}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
