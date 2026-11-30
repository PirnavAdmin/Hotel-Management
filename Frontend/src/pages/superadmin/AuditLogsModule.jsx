import React, { useCallback, useEffect, useState } from "react";
import { apiGetPlatformAuditLogs } from "../../api/superAdminApi";
import SaDateRangeFilter from "../../components/superadmin/SaDateRangeFilter";
import { downloadCsv, toLocalYmd } from "../../utils/superAdminExport";
import { SaDataTable, SaModuleHeader, SaStateBanner } from "../../components/superadmin/SuperAdminUI";

export default function AuditLogsModule() {
  const [actionFilter, setActionFilter] = useState("all");
  const [tableFilter, setTableFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [page, setPage] = useState(1);
  const [state, setState] = useState({ loading: true, res: null });

  const load = useCallback(async () => {
    if (dateRange.error) return;
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetPlatformAuditLogs({
      action: actionFilter,
      tableName: tableFilter,
      search: searchQuery.trim() || undefined,
      fromDate: dateRange.startDate || undefined,
      toDate: dateRange.endDate || undefined,
      page,
      pageSize: 50,
    });
    setState({ loading: false, res });
  }, [actionFilter, tableFilter, searchQuery, dateRange.startDate, dateRange.endDate, dateRange.error, page]);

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

  const handleExportCsv = () => {
    downloadCsv({
      filename: `pirnav-audit-logs-page${page}-${toLocalYmd(new Date())}.csv`,
      columns: [
        { key: "timestamp", label: "Timestamp", getValue: (r) => r.timestamp || r.createdAt || "" },
        { key: "actor", label: "User", getValue: (r) => r.performedBy || r.actor || r.username || "" },
        { key: "action", label: "Action", getValue: (r) => r.action || "" },
        { key: "tableName", label: "Table Name", getValue: (r) => r.tableName || r.entity || r.entityName || "" },
        { key: "recordId", label: "Record ID", getValue: (r) => r.recordId ?? r.id ?? "" },
      ],
      rows,
    });
  };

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
        subtitle="Activity history across actors, actions, entities, and timestamps (/api/v1/audit/logs)."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              Refresh
            </button>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={state.loading || rows.length === 0}
              onClick={handleExportCsv}
              title={`Exports current page (${rows.length} of ${totalCount} total records)`}
            >
              Export Page CSV ({rows.length}/{totalCount})
            </button>
          </div>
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
            <SaDateRangeFilter
              preset={dateRange.preset}
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={(next) => {
                setDateRange(next);
                setPage(1);
              }}
              scopeLabel="Server-side date filter"
              ariaLabel="Filter audit logs by date"
            />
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
