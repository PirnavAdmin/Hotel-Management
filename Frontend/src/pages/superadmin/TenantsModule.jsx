import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiCreateTenant,
  apiGetBranches,
  apiGetSubscriptions,
  apiGetTenants,
  apiSetTenantStatus,
  apiUpdateTenant,
} from "../../api/superAdminApi";
import SaDateRangeFilter from "../../components/superadmin/SaDateRangeFilter";
import { downloadCsv, filterRowsByDateRange, toLocalYmd } from "../../utils/superAdminExport";
import {
  SaConfirmDialog,
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const EMPTY_WIZARD = {
  organizationName: "",
  ownerName: "",
  ownerEmail: "",
  phone: "",
  restaurantName: "",
  branchName: "",
  city: "",
  gstin: "",
};

export default function TenantsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, res: null });
  const [branchesList, setBranchesList] = useState([]);
  const [subscriptionsList, setSubscriptionsList] = useState([]);
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [selectedTenant, setSelectedTenant] = useState(null);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState(1);
  const [wizardForm, setWizardForm] = useState(EMPTY_WIZARD);
  const [editingTenant, setEditingTenant] = useState(null);
  const [confirmTarget, setConfirmTarget] = useState(null);
  const [actionBanner, setActionBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [tenantsRes, branchesRes, subsRes] = await Promise.all([
      apiGetTenants({ status: statusFilter }),
      apiGetBranches({ status: "all" }),
      apiGetSubscriptions(),
    ]);
    setState({ loading: false, res: tenantsRes });
    if (branchesRes.success) {
      const items = Array.isArray(branchesRes.data) ? branchesRes.data : branchesRes.data?.items || [];
      setBranchesList(items);
    }
    if (subsRes.success) {
      const items = Array.isArray(subsRes.data) ? subsRes.data : subsRes.data?.items || [];
      setSubscriptionsList(items);
    }
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = useMemo(
    () =>
      Array.isArray(state.res?.data)
        ? state.res.data
        : Array.isArray(state.res?.data?.items)
          ? state.res.data.items
          : [],
    [state.res]
  );

  const filteredRows = useMemo(
    () => filterRowsByDateRange(rows, (r) => r.createdAt, dateRange).rows,
    [rows, dateRange]
  );

  const handleExportCsv = () => {
    downloadCsv({
      filename: `pirnav-tenants-${toLocalYmd(new Date())}.csv`,
      columns: [
        { key: "id", label: "Tenant / Org ID" },
        { key: "organizationName", label: "Organization Name" },
        { key: "restaurantName", label: "Restaurant" },
        { key: "branchName", label: "Primary Branch" },
        { key: "city", label: "City" },
        { key: "ownerEmail", label: "Owner Email" },
        { key: "status", label: "Status" },
        { key: "createdAt", label: "Created Date", getValue: (r) => toLocalYmd(r.createdAt) },
      ],
      rows: filteredRows,
    });
  };

  useEffect(() => {
    const targetId = focusContext?.tenantId;
    if (!targetId || state.loading || rows.length === 0) return;
    const match = rows.find(
      (r) => String(r.id) === String(targetId) || String(r.organizationId) === String(targetId)
    );
    if (match) {
      setSelectedTenant(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, rows, onClearFocus]);

  const handleWizardSubmit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = editingTenant
        ? await apiUpdateTenant(editingTenant.id, wizardForm)
        : await apiCreateTenant(wizardForm);
      setActionBanner(res);
      if (res.success) {
        setWizardOpen(false);
        setEditingTenant(null);
        setWizardForm(EMPTY_WIZARD);
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleStatusConfirm = async (reason) => {
    if (!confirmTarget || busy) return;
    setBusy(true);
    setActionBanner(null);
    try {
      const nextStatus = confirmTarget.status === "Active" ? "Suspended" : "Active";
      const res = await apiSetTenantStatus(confirmTarget.id, nextStatus, reason);
      setActionBanner(res);
      if (res.success) {
        setConfirmTarget(null);
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: "organizationName", label: "Organization", sortable: true },
    { key: "restaurantCount", label: "Restaurants", render: (r) => r.restaurantCount ?? r.restaurants?.length ?? 1 },
    { key: "branchCount", label: "Branches", render: (r) => r.branchCount ?? r.branches?.length ?? 1 },
    { key: "ownerEmail", label: "Owner Email", sortable: true },
    { key: "status", label: "Status", render: (r) => <SaStatusBadge status={r.status} /> },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedTenant(r)}>
            Details
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => {
              setEditingTenant(r);
              setWizardForm({
                ...EMPTY_WIZARD,
                ...r,
                ownerEmail: r.ownerEmail === "—" ? "" : r.ownerEmail || "",
                phone: r.phone || "",
                gstin: r.gstin || "",
              });
              setWizardStep(1);
              setWizardOpen(true);
            }}
          >
            Edit
          </button>
          <button
            type="button"
            className={`sa-btn ${r.status === "Active" ? "sa-btn-danger" : "sa-btn-primary"}`}
            onClick={() => setConfirmTarget(r)}
          >
            {r.status === "Active" ? "Suspend" : "Activate"}
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Tenant Management"
        subtitle="Manage customer organizations, restaurants, branches, and tenant activation status."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
              {state.loading ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={state.loading || filteredRows.length === 0}
              onClick={handleExportCsv}
            >
              Export CSV ({filteredRows.length})
            </button>
            <button
              type="button"
              className="sa-btn saas-btn-primary sa-btn-primary"
              onClick={() => {
                setEditingTenant(null);
                setWizardForm(EMPTY_WIZARD);
                setWizardStep(1);
                setWizardOpen(true);
              }}
            >
              + Create Tenant Wizard
            </button>
          </div>
        }
      />

      {actionBanner && !actionBanner.success && (
        <div className={`sa-banner ${actionBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`} role="alert">
          {actionBanner.error}
        </div>
      )}

      <SaStateBanner
        loading={state.loading}
        integrationPending={state.res?.integrationPending}
        error={state.res && !state.res.success ? state.res.error : ""}
        endpoint={state.res?.endpoint}
        onRetry={load}
      />

      <SaDataTable
        columns={columns}
        rows={filteredRows}
        searchPlaceholder="Search tenants or owner email..."
        filters={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="sa-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter tenants by status"
            >
              <option value="all">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Pending">Pending</option>
              <option value="Suspended">Suspended</option>
            </select>
            <SaDateRangeFilter
              preset={dateRange.preset}
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={setDateRange}
              scopeLabel="Client-side filter on Created Date"
              ariaLabel="Filter tenants by created date"
            />
          </div>
        }
      />

      <SaModal isOpen={Boolean(selectedTenant)} title="Tenant Details" onClose={() => setSelectedTenant(null)}>
        {selectedTenant && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Organization:</strong> {selectedTenant.organizationName}</div>
            <div><strong>Primary Restaurant / Brand:</strong> {selectedTenant.restaurantName || "Unavailable"}</div>
            <div><strong>Owner:</strong> {selectedTenant.ownerName} ({selectedTenant.ownerEmail})</div>
            <div><strong>Phone:</strong> {selectedTenant.phone || "—"}</div>
            <div><strong>GSTIN:</strong> {selectedTenant.gstin || "—"}</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selectedTenant.status} /></div>
            <div><strong>Restaurants Count:</strong> {selectedTenant.restaurantCount ?? "Unavailable"}</div>
            <div><strong>Branches Count:</strong> {selectedTenant.branchCount ?? "Unavailable"}</div>
            {(() => {
              const orgId = selectedTenant.organizationId ?? selectedTenant.id;
              const orgBranches = branchesList.filter(
                (b) => b.organizationId !== undefined && b.organizationId !== null && String(b.organizationId) === String(orgId)
              );
              const matchedSub =
                orgId !== undefined && orgId !== null
                  ? subscriptionsList.find(
                      (s) => s.organizationId !== undefined && s.organizationId !== null && String(s.organizationId) === String(orgId)
                    )
                  : null;
              return (
                <>
                  <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 6 }}>
                    <strong>Subscription</strong>
                    {matchedSub ? (
                      <div style={{ fontSize: 13, display: "grid", gap: 4 }}>
                        <div><strong>Plan:</strong> {matchedSub.planName} · <SaStatusBadge status={matchedSub.status} /></div>
                        <div><strong>Limits:</strong> {matchedSub.branchLimit} branch(es) · {matchedSub.userLimit} users · <strong>Expires:</strong> {matchedSub.expiresAt || "Unavailable"}</div>
                      </div>
                    ) : (
                      <div style={{ fontSize: 13, color: "#94a3b8" }}>Subscription record unavailable for this organizationId.</div>
                    )}
                  </div>
                  <div style={{ borderTop: "1px solid rgba(148,163,184,0.2)", paddingTop: 10, display: "grid", gap: 8 }}>
                    <strong>Organization → Restaurant → Branches</strong>
                    {orgBranches.length === 0 ? (
                      <div style={{ fontSize: 13, color: "#94a3b8" }}>
                        {selectedTenant.branchName ? `Primary Branch: ${selectedTenant.branchName}` : "No branches linked by organizationId."}
                      </div>
                    ) : (
                      orgBranches.map((b) => (
                        <div key={b.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13 }}>
                          <span>{b.restaurantName || selectedTenant.restaurantName} → <strong>{b.branchName}</strong> (<code>{b.branchCode}</code>)</span>
                          {typeof onNavigateModule === "function" && (
                            <button
                              type="button"
                              className="sa-btn sa-btn-secondary"
                              onClick={() => {
                                setSelectedTenant(null);
                                onNavigateModule("branches", { branchId: b.id });
                              }}
                            >
                              View Branch
                            </button>
                          )}
                        </div>
                      ))
                    )}
                    {typeof onNavigateModule === "function" && orgId && (
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          onClick={() => {
                            setSelectedTenant(null);
                            onNavigateModule("restaurants", { organizationId: orgId });
                          }}
                        >
                          View Restaurants &amp; Brands
                        </button>
                        {matchedSub && (
                          <button
                            type="button"
                            className="sa-btn sa-btn-secondary"
                            onClick={() => {
                              setSelectedTenant(null);
                              onNavigateModule("subscriptions", { subscriptionId: matchedSub.id });
                            }}
                          >
                            Manage Subscription
                          </button>
                        )}
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          onClick={() => {
                            setSelectedTenant(null);
                            onNavigateModule("billing", { organizationId: orgId });
                          }}
                        >
                          View SaaS Billing
                        </button>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}
          </div>
        )}
      </SaModal>

      <SaModal
        isOpen={wizardOpen}
        title={editingTenant ? "Edit Tenant" : `Create Tenant Wizard (Step ${wizardStep} of 2)`}
        onClose={() => setWizardOpen(false)}
      >
        <form onSubmit={handleWizardSubmit}>
          {wizardStep === 1 ? (
            <div className="sa-form-grid">
              <div className="sa-field sa-field-full">
                <label className="sa-label" htmlFor="sa-ten-org">Organization Name *</label>
                <input
                  id="sa-ten-org"
                  className="sa-input"
                  required
                  value={wizardForm.organizationName}
                  onChange={(e) => setWizardForm((p) => ({ ...p, organizationName: e.target.value }))}
                />
              </div>
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-ten-owner">Owner Name *</label>
                <input
                  id="sa-ten-owner"
                  className="sa-input"
                  required
                  value={wizardForm.ownerName}
                  onChange={(e) => setWizardForm((p) => ({ ...p, ownerName: e.target.value }))}
                />
              </div>
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-ten-email">Owner Email *</label>
                <input
                  id="sa-ten-email"
                  type="email"
                  className="sa-input"
                  required
                  value={wizardForm.ownerEmail}
                  onChange={(e) => setWizardForm((p) => ({ ...p, ownerEmail: e.target.value }))}
                />
              </div>
              <div className="sa-field sa-field-full">
                <label className="sa-label" htmlFor="sa-ten-phone">Phone</label>
                <input
                  id="sa-ten-phone"
                  type="tel"
                  className="sa-input"
                  value={wizardForm.phone}
                  onChange={(e) => setWizardForm((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="e.g. +91 98765 43210"
                />
              </div>
              <div className="sa-field sa-field-full" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
                <button type="button" className="sa-btn sa-btn-primary" onClick={() => setWizardStep(2)}>
                  Next: Restaurant &amp; Branch
                </button>
              </div>
            </div>
          ) : (
            <div className="sa-form-grid">
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-ten-rest">Restaurant Name *</label>
                <input
                  id="sa-ten-rest"
                  className="sa-input"
                  required
                  value={wizardForm.restaurantName}
                  onChange={(e) => setWizardForm((p) => ({ ...p, restaurantName: e.target.value }))}
                />
              </div>
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-ten-branch">Primary Branch *</label>
                <input
                  id="sa-ten-branch"
                  className="sa-input"
                  required
                  value={wizardForm.branchName}
                  onChange={(e) => setWizardForm((p) => ({ ...p, branchName: e.target.value }))}
                />
              </div>
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-ten-city">City *</label>
                <input
                  id="sa-ten-city"
                  className="sa-input"
                  required
                  value={wizardForm.city}
                  onChange={(e) => setWizardForm((p) => ({ ...p, city: e.target.value }))}
                />
              </div>
              {!editingTenant && (
                <div className="sa-field">
                  <label className="sa-label" htmlFor="sa-ten-gstin">GSTIN</label>
                  <input
                    id="sa-ten-gstin"
                    className="sa-input"
                    value={wizardForm.gstin}
                    onChange={(e) => setWizardForm((p) => ({ ...p, gstin: e.target.value.toUpperCase() }))}
                    placeholder="Optional 15-char GSTIN"
                  />
                </div>
              )}
              <div className="sa-field sa-field-full" style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setWizardStep(1)}>
                  Back
                </button>
                <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
                  {busy ? "Saving..." : editingTenant ? "Save Tenant" : "Create Tenant"}
                </button>
              </div>
            </div>
          )}
        </form>
      </SaModal>

      <SaConfirmDialog
        isOpen={Boolean(confirmTarget)}
        title={confirmTarget?.status === "Active" ? "Suspend Tenant" : "Activate Tenant"}
        message={`Are you sure you want to ${confirmTarget?.status === "Active" ? "suspend" : "activate"} "${confirmTarget?.organizationName}"?`}
        confirmLabel={confirmTarget?.status === "Active" ? "Suspend Tenant" : "Activate Tenant"}
        danger={confirmTarget?.status === "Active"}
        requireReason={confirmTarget?.status === "Active"}
        busy={busy}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={handleStatusConfirm}
      />
    </div>
  );
}
