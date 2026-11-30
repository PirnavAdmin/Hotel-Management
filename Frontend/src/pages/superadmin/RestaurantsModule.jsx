import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiGetBranches, apiGetTenants } from "../../api/superAdminApi";
import {
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

export default function RestaurantsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, branchesRes: null, tenantsRes: null });
  const [orgFilter, setOrgFilter] = useState("all");
  const [selected, setSelected] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [branchesRes, tenantsRes] = await Promise.all([
      apiGetBranches({ status: "all" }),
      apiGetTenants({ status: "all" }),
    ]);
    setState({ loading: false, branchesRes, tenantsRes });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const branches = useMemo(() => {
    if (!state.branchesRes?.success) return [];
    const d = state.branchesRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.branchesRes]);

  const tenants = useMemo(() => {
    if (!state.tenantsRes?.success) return [];
    const d = state.tenantsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.tenantsRes]);

  const tenantByOrgId = useMemo(() => {
    const map = new Map();
    tenants.forEach((t) => {
      const orgId = t.organizationId ?? t.id;
      if (orgId !== undefined && orgId !== null) {
        map.set(String(orgId), t);
      }
    });
    return map;
  }, [tenants]);

  const restaurantRows = useMemo(() => {
    const byRestId = new Map();
    const representedOrgIds = new Set();

    branches.forEach((b) => {
      if (b.restaurantId === undefined || b.restaurantId === null) return;
      const key = String(b.restaurantId);
      const orgId = b.organizationId ?? null;
      if (orgId !== null) representedOrgIds.add(String(orgId));
      const matchedTenant = orgId !== null ? tenantByOrgId.get(String(orgId)) : null;

      if (!byRestId.has(key)) {
        byRestId.set(key, {
          key: `rest-${key}`,
          restaurantId: b.restaurantId,
          restaurantName: b.restaurantName || "Unavailable",
          organizationId: orgId,
          organizationName: matchedTenant?.organizationName || (orgId !== null ? `Organization #${orgId}` : "Unavailable"),
          tenantStatus: matchedTenant?.status || null,
          ownerEmail: matchedTenant?.ownerEmail || null,
          branches: [],
        });
      }
      byRestId.get(key).branches.push(b);
    });

    const list = Array.from(byRestId.values());

    // Include tenants that have a primary restaurantName when no branch returned their organizationId
    tenants.forEach((t) => {
      const orgId = t.organizationId ?? t.id ?? null;
      if (orgId !== null && representedOrgIds.has(String(orgId))) return;
      if (!t.restaurantName) return;
      list.push({
        key: `org-${orgId ?? t.organizationName}`,
        restaurantId: null,
        restaurantName: t.restaurantName,
        organizationId: orgId,
        organizationName: t.organizationName || "Unavailable",
        tenantStatus: t.status || null,
        ownerEmail: t.ownerEmail || null,
        branches: [],
      });
    });

    return list;
  }, [branches, tenants, tenantByOrgId]);

  useEffect(() => {
    if (!focusContext || state.loading || restaurantRows.length === 0) return;
    if (focusContext.organizationId && orgFilter === "all") {
      setOrgFilter(String(focusContext.organizationId));
    }
    const match = restaurantRows.find((r) => {
      if (focusContext.restaurantId && r.restaurantId !== null) {
        return String(r.restaurantId) === String(focusContext.restaurantId);
      }
      if (focusContext.organizationId && r.organizationId !== null) {
        return String(r.organizationId) === String(focusContext.organizationId);
      }
      return false;
    });
    if (match) {
      setSelected(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, restaurantRows, orgFilter, onClearFocus]);

  const filteredRows = useMemo(() => {
    if (orgFilter === "all") return restaurantRows;
    return restaurantRows.filter((r) => String(r.organizationId) === String(orgFilter));
  }, [restaurantRows, orgFilter]);

  const orgOptions = useMemo(() => {
    const seen = new Set();
    return tenants
      .map((t) => ({
        id: String(t.organizationId ?? t.id),
        name: t.organizationName || `Org #${t.organizationId ?? t.id}`,
      }))
      .filter((o) => {
        if (!o.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      });
  }, [tenants]);

  const primaryErrorRes =
    state.branchesRes && !state.branchesRes.success
      ? state.branchesRes
      : state.tenantsRes && !state.tenantsRes.success
        ? state.tenantsRes
        : null;

  const columns = [
    { key: "restaurantName", label: "Restaurant / Brand", sortable: true },
    {
      key: "restaurantId",
      label: "Restaurant ID",
      render: (r) => (r.restaurantId !== null ? `#${r.restaurantId}` : "Unavailable"),
    },
    { key: "organizationName", label: "Organization / Tenant", sortable: true },
    {
      key: "branchCount",
      label: "Branches",
      accessor: (r) => r.branches.length,
      render: (r) => r.branches.length,
    },
    {
      key: "tenantStatus",
      label: "Tenant Status",
      render: (r) => (r.tenantStatus ? <SaStatusBadge status={r.tenantStatus} /> : "Unavailable"),
    },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelected(r)}>
            Details
          </button>
          {r.organizationId !== null && typeof onNavigateModule === "function" && (
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => onNavigateModule("tenants", { tenantId: r.organizationId })}
            >
              View Tenant
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Restaurants & Brands (Read-Only)"
        subtitle="Organization → Restaurant/Brand → Branch hierarchy derived from existing Tenants and Branches APIs."
        actions={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
            {state.loading ? "Refreshing..." : "Refresh"}
          </button>
        }
      />

      <div className="sa-banner sa-banner-pending" role="status">
        <strong>Read-Only Overview:</strong> Separate Restaurant/Brand CRUD and activation endpoints are not exposed by the backend API; brand records below are derived from live Tenant and Branch responses.
      </div>

      <SaStateBanner
        loading={state.loading}
        integrationPending={primaryErrorRes?.integrationPending}
        error={primaryErrorRes ? primaryErrorRes.error : ""}
        endpoint={primaryErrorRes?.endpoint}
        onRetry={load}
      />

      <SaDataTable
        columns={columns}
        rows={filteredRows}
        rowKey={(r) => r.key}
        searchPlaceholder="Search restaurant or organization..."
        filters={
          <select
            className="sa-select"
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value)}
            aria-label="Filter restaurants by organization"
          >
            <option value="all">All Organizations</option>
            {orgOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        }
      />

      <SaModal isOpen={Boolean(selected)} title="Restaurant / Brand Details" onClose={() => setSelected(null)}>
        {selected && (
          <div style={{ display: "grid", gap: 12, fontSize: 14 }}>
            <div><strong>Restaurant / Brand:</strong> {selected.restaurantName}</div>
            <div><strong>Restaurant ID:</strong> {selected.restaurantId !== null ? `#${selected.restaurantId}` : "Unavailable"}</div>
            <div><strong>Organization / Tenant:</strong> {selected.organizationName} {selected.organizationId !== null ? `(#${selected.organizationId})` : ""}</div>
            <div><strong>Owner Email:</strong> {selected.ownerEmail && selected.ownerEmail !== "—" ? selected.ownerEmail : "Unavailable"}</div>
            <div>
              <strong>Tenant Status:</strong>{" "}
              {selected.tenantStatus ? <SaStatusBadge status={selected.tenantStatus} /> : "Unavailable"}
            </div>

            <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 8 }}>
              <strong>Associated Branches ({selected.branches.length})</strong>
              {selected.branches.length === 0 ? (
                <div style={{ fontSize: 13, color: "#94a3b8" }}>No branches linked by restaurantId in branch records.</div>
              ) : (
                selected.branches.map((b) => (
                  <div
                    key={b.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "8px 10px",
                      borderRadius: 8,
                      background: "rgba(15, 23, 42, 0.45)",
                      border: "1px solid rgba(148, 163, 184, 0.14)",
                      fontSize: 13,
                    }}
                  >
                    <div>
                      <strong>{b.branchName}</strong> <code>({b.branchCode})</code>
                      {b.city ? ` · ${b.city}` : ""}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <SaStatusBadge status={b.isActive === false ? "Inactive" : b.status || "Active"} />
                      {typeof onNavigateModule === "function" && (
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          onClick={() => {
                            setSelected(null);
                            onNavigateModule("branches", { branchId: b.id });
                          }}
                        >
                          View Branch
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}
      </SaModal>
    </div>
  );
}
