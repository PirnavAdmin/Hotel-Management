import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiCreateBrand,
  apiGetBrands,
  apiGetBranches,
  apiGetTenants,
  apiSetBrandStatus,
  apiUpdateBrand,
} from "../../api/superAdminApi";
import {
  SaConfirmDialog,
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

export default function RestaurantsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, branchesRes: null, tenantsRes: null, brandsRes: null });
  const [activeTab, setActiveTab] = useState("brands");
  const [orgFilter, setOrgFilter] = useState("all");
  const [selected, setSelected] = useState(null);
  const [brandModalOpen, setBrandModalOpen] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);
  const [brandForm, setBrandForm] = useState({ organizationId: "", name: "", brandKey: "", description: "", logoUrl: "", status: "Active" });
  const [brandStatusTarget, setBrandStatusTarget] = useState(null);
  const [brandBusy, setBrandBusy] = useState(false);
  const [brandBanner, setBrandBanner] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [branchesRes, tenantsRes, brandsRes] = await Promise.all([
      apiGetBranches({ status: "all" }),
      apiGetTenants({ status: "all" }),
      apiGetBrands({ status: "all" }),
    ]);
    setState({ loading: false, branchesRes, tenantsRes, brandsRes });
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

  const brands = useMemo(() => {
    if (!state.brandsRes?.success) return [];
    const d = state.brandsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.brandsRes]);

  const openBrandForm = (brand = null) => {
    setBrandBanner(null);
    if (brand) {
      setEditingBrand(brand);
      setBrandForm({
        organizationId: String(brand.organizationId || ""),
        name: brand.name || "",
        brandKey: brand.brandKey || "",
        description: brand.description || "",
        logoUrl: brand.logoUrl || "",
        status: brand.status || "Active",
      });
    } else {
      setEditingBrand(null);
      const firstOrg = tenants[0]?.organizationId ?? tenants[0]?.id ?? "";
      setBrandForm({
        organizationId: firstOrg ? String(firstOrg) : "",
        name: "",
        brandKey: "",
        description: "",
        logoUrl: "",
        status: "Active",
      });
    }
    setBrandModalOpen(true);
  };

  const handleSaveBrand = async (e) => {
    e.preventDefault();
    if (brandBusy) return;
    if (!brandForm.organizationId || !brandForm.name.trim()) {
      setBrandBanner({ success: false, error: "Organization and Brand Name are required." });
      return;
    }
    setBrandBusy(true);
    setBrandBanner(null);
    try {
      const payload = {
        organizationId: Number(brandForm.organizationId),
        name: brandForm.name.trim(),
        brandKey: brandForm.brandKey.trim() || undefined,
        description: brandForm.description.trim(),
        logoUrl: brandForm.logoUrl.trim() || null,
        status: brandForm.status,
      };
      const res = editingBrand
        ? await apiUpdateBrand(editingBrand.id, payload)
        : await apiCreateBrand(payload);
      if (res.success) {
        setBrandBanner({ success: true, message: editingBrand ? "Brand updated." : "Brand created." });
        setBrandModalOpen(false);
        await load();
      } else {
        setBrandBanner({ success: false, error: res.error || "Failed to save brand." });
      }
    } finally {
      setBrandBusy(false);
    }
  };

  const handleToggleBrandStatus = async () => {
    if (!brandStatusTarget || brandBusy) return;
    const nextStatus = brandStatusTarget.status === "Active" ? "Inactive" : "Active";
    setBrandBusy(true);
    setBrandBanner(null);
    try {
      const res = await apiSetBrandStatus(brandStatusTarget.id, nextStatus);
      if (res.success) {
        setBrandBanner({ success: true, message: `Brand set to ${nextStatus}.` });
        setBrandStatusTarget(null);
        await load();
      } else {
        setBrandBanner({ success: false, error: res.error || "Failed to update brand status." });
      }
    } finally {
      setBrandBusy(false);
    }
  };

  const brandColumns = [
    { key: "name", label: "Brand Name", render: (r) => <strong>{r.name}</strong> },
    { key: "brandKey", label: "Brand Key", render: (r) => <code>{r.brandKey}</code> },
    { key: "organizationName", label: "Organization" },
    { key: "status", label: "Status", render: (r) => <SaStatusBadge status={r.status} /> },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openBrandForm(r)}>
            Edit
          </button>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setBrandStatusTarget(r)}>
            {r.status === "Active" ? "Deactivate" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Restaurants & Brands"
        subtitle="Manage platform brands and view the Organization → Restaurant → Branch hierarchy."
        actions={
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="sa-btn sa-btn-primary" onClick={() => openBrandForm()}>
              + Create Brand
            </button>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              {state.loading ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        }
      />

      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button
          type="button"
          className={`sa-btn ${activeTab === "brands" ? "sa-btn-primary" : "sa-btn-secondary"}`}
          onClick={() => setActiveTab("brands")}
        >
          Brand Catalog ({brands.length})
        </button>
        <button
          type="button"
          className={`sa-btn ${activeTab === "overview" ? "sa-btn-primary" : "sa-btn-secondary"}`}
          onClick={() => setActiveTab("overview")}
        >
          Restaurants Overview ({filteredRows.length})
        </button>
      </div>

      {brandBanner && (
        <div className={`sa-banner ${brandBanner.success ? "sa-banner-success" : "sa-banner-error"}`} role="alert">
          {brandBanner.success ? brandBanner.message : brandBanner.error}
        </div>
      )}

      {activeTab === "brands" ? (
        <>
          <SaStateBanner
            loading={state.loading}
            integrationPending={state.brandsRes?.integrationPending}
            error={state.brandsRes && !state.brandsRes.success ? state.brandsRes.error : ""}
            endpoint={state.brandsRes?.endpoint}
            onRetry={load}
          />
          <SaDataTable
            columns={brandColumns}
            rows={brands}
            rowKey={(r) => r.id}
            searchPlaceholder="Search brand name, key, or organization..."
            emptyMessage="No brands created yet."
          />
        </>
      ) : (
        <>
          <div className="sa-banner sa-banner-pending" role="status">
            <strong>Read-Only Overview:</strong> Derived from live Tenant and Branch responses.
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
        </>
      )}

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

      <SaModal
        open={brandModalOpen}
        onClose={() => { if (!brandBusy) setBrandModalOpen(false); }}
        title={editingBrand ? `Edit Brand — ${editingBrand.name}` : "Create Brand"}
      >
        <form onSubmit={handleSaveBrand} style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Organization *</span>
            <select
              className="sa-select"
              value={brandForm.organizationId}
              onChange={(e) => setBrandForm((f) => ({ ...f, organizationId: e.target.value }))}
              disabled={Boolean(editingBrand) || brandBusy}
              required
            >
              <option value="">Select Organization</option>
              {orgOptions.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </select>
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Brand Name *</span>
            <input
              type="text"
              className="sa-input"
              value={brandForm.name}
              onChange={(e) => setBrandForm((f) => ({ ...f, name: e.target.value }))}
              disabled={brandBusy}
              required
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Brand Key (Slug)</span>
            <input
              type="text"
              className="sa-input"
              placeholder="auto-generated-from-name"
              value={brandForm.brandKey}
              onChange={(e) => setBrandForm((f) => ({ ...f, brandKey: e.target.value }))}
              disabled={brandBusy}
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Logo URL (Optional)</span>
            <input
              type="url"
              className="sa-input"
              placeholder="https://..."
              value={brandForm.logoUrl}
              onChange={(e) => setBrandForm((f) => ({ ...f, logoUrl: e.target.value }))}
              disabled={brandBusy}
            />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>
            <span>Description</span>
            <textarea
              className="sa-textarea"
              rows={2}
              value={brandForm.description}
              onChange={(e) => setBrandForm((f) => ({ ...f, description: e.target.value }))}
              disabled={brandBusy}
            />
          </label>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 6 }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setBrandModalOpen(false)} disabled={brandBusy}>
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={brandBusy}>
              {brandBusy ? "Saving..." : editingBrand ? "Update Brand" : "Create Brand"}
            </button>
          </div>
        </form>
      </SaModal>

      <SaConfirmDialog
        open={Boolean(brandStatusTarget)}
        onClose={() => { if (!brandBusy) setBrandStatusTarget(null); }}
        onConfirm={handleToggleBrandStatus}
        title={brandStatusTarget?.status === "Active" ? "Deactivate Brand" : "Activate Brand"}
        message={`Are you sure you want to ${brandStatusTarget?.status === "Active" ? "deactivate" : "activate"} "${brandStatusTarget?.name}"?`}
        confirmLabel={brandStatusTarget?.status === "Active" ? "Deactivate" : "Activate"}
        busy={brandBusy}
      />
    </div>
  );
}
