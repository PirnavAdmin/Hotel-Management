import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiGetSubscriptions, apiUpdateTenantSubscription } from "../../api/superAdminApi";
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

// Static frontend reference matching backend PlanCatalog keys (not a live backend plan catalog).
const CALC_FEATURES = [
  { id: "qr-self-service", label: "QR Self-Service", price: 499 },
  { id: "kitchen-kot", label: "Kitchen KOT & Display", price: 599 },
  { id: "multi-reports", label: "Centralized Multi-Branch Reports", price: 799 },
  { id: "rbac-audit", label: "Custom RBAC & Audit Logs", price: 999 },
  { id: "priority-sla", label: "Priority SLA Support", price: 1299 },
];

const STATIC_PLAN_REFERENCE = [
  {
    id: "single-outlet",
    name: "Single Outlet",
    price: "₹2,499/mo",
    branchLimit: 1,
    userLimit: 15,
    referenceFeatures: ["Dine-In POS", "Takeaway", "Kitchen KOT", "QR Self-Service"],
  },
  {
    id: "growth-multi",
    name: "Growth Multi-Branch",
    price: "₹4,999/mo",
    branchLimit: 5,
    userLimit: 60,
    referenceFeatures: ["Multi-Branch POS", "KOT", "QR Menus", "Centralized Reports"],
  },
  {
    id: "enterprise",
    name: "Enterprise Chain",
    price: "Custom",
    branchLimit: "Unlimited",
    userLimit: "Unlimited",
    referenceFeatures: ["Multi-Brand", "Custom RBAC", "Audit Logs", "Priority SLA"],
  },
];

export default function SubscriptionsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, res: null });
  const [calcBranches, setCalcBranches] = useState(1);
  const [calcUsers, setCalcUsers] = useState(15);
  const [calcCycle, setCalcCycle] = useState("monthly");
  const [calcSelectedFeatures, setCalcSelectedFeatures] = useState(["qr-self-service", "kitchen-kot"]);
  const [calcManualPrice, setCalcManualPrice] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [selectedSub, setSelectedSub] = useState(null);
  const [targetPlan, setTargetPlan] = useState("growth-multi");
  const [confirmPlanOpen, setConfirmPlanOpen] = useState(false);
  const [saveBanner, setSaveBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetSubscriptions();
    setState({ loading: false, res });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const rawRows = useMemo(
    () =>
      Array.isArray(state.res?.data)
        ? state.res.data
        : Array.isArray(state.res?.data?.items)
          ? state.res.data.items
          : [],
    [state.res]
  );

  const filteredRows = useMemo(() => {
    const byStatus = rawRows.filter((r) => {
      if (statusFilter === "all") return true;
      const st = String(r.status || "").toLowerCase();
      if (statusFilter === "Cancelled") return st === "cancelled" || st === "canceled";
      return st === statusFilter.toLowerCase();
    });
    return filterRowsByDateRange(byStatus, (r) => r.expiresAt, dateRange).rows;
  }, [rawRows, statusFilter, dateRange]);

  const analytics = useMemo(() => {
    if (!state.res?.success) return null;
    const countStatus = (target) =>
      rawRows.filter((r) => {
        const st = String(r.status || "").toLowerCase();
        if (target === "cancelled") return st === "cancelled" || st === "canceled";
        return st === target;
      }).length;

    const activeRows = rawRows.filter((r) => String(r.status || "").toLowerCase() === "active");
    const hasPriceField = activeRows.some((r) => r.monthlyPriceInr !== undefined && r.monthlyPriceInr !== null);
    const activePaidMrr = hasPriceField
      ? activeRows.reduce((sum, r) => sum + Number(r.monthlyPriceInr || 0), 0)
      : null;

    const todayYmd = toLocalYmd(new Date());
    const in30Days = new Date();
    in30Days.setDate(in30Days.getDate() + 30);
    const maxYmd = toLocalYmd(in30Days);

    const upcomingExpirations = rawRows.filter((r) => {
      const st = String(r.status || "").toLowerCase();
      if (st !== "active" && st !== "trial") return false;
      const exp = toLocalYmd(r.expiresAt);
      return Boolean(exp && exp >= todayYmd && exp <= maxYmd);
    });

    const planMap = {};
    rawRows.forEach((r) => {
      const name = r.planName || r.planKey || "Unassigned";
      planMap[name] = (planMap[name] || 0) + 1;
    });

    return {
      total: rawRows.length,
      active: countStatus("active"),
      trial: countStatus("trial"),
      expired: countStatus("expired"),
      cancelled: countStatus("cancelled"),
      activePaidMrr,
      upcomingExpirations,
      planBreakdown: Object.entries(planMap),
    };
  }, [rawRows, state.res?.success]);

  useEffect(() => {
    const targetSubId = focusContext?.subscriptionId;
    if (!targetSubId || state.loading || rawRows.length === 0) return;
    const match = rawRows.find((r) => String(r.id) === String(targetSubId));
    if (match) {
      setSelectedDetails(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, rawRows, onClearFocus]);

  const handlePlanFormSubmit = (e) => {
    e.preventDefault();
    if (!selectedSub || !targetPlan || busy) return;
    setConfirmPlanOpen(true);
  };

  const handleConfirmPlanChange = async () => {
    if (!selectedSub || !targetPlan || busy) return;
    setBusy(true);
    setSaveBanner(null);
    try {
      const res = await apiUpdateTenantSubscription(selectedSub.id, { planId: targetPlan });
      setSaveBanner(res);
      setConfirmPlanOpen(false);
      if (res.success) {
        setSelectedSub(null);
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv({
      filename: `pirnav-subscriptions-${toLocalYmd(new Date())}.csv`,
      columns: [
        { key: "id", label: "Subscription ID" },
        { key: "organizationId", label: "Organization / Tenant ID" },
        { key: "organizationName", label: "Tenant" },
        { key: "planName", label: "Plan" },
        { key: "status", label: "Status" },
        { key: "trialStatus", label: "Trial Status" },
        { key: "expiresAt", label: "Expiry Date" },
        { key: "branchLimit", label: "Branch Limit" },
        { key: "userLimit", label: "User Limit" },
        { key: "monthlyPriceInr", label: "Monthly Price (INR)" },
      ],
      rows: filteredRows,
    });
  };

  const columns = [
    { key: "organizationName", label: "Tenant", sortable: true },
    { key: "planName", label: "Plan", sortable: true },
    { key: "status", label: "Status", render: (r) => <SaStatusBadge status={r.status || "Unknown"} /> },
    { key: "trialStatus", label: "Trial", render: (r) => <SaStatusBadge status={r.trialStatus || "None"} /> },
    { key: "expiresAt", label: "Expiry Date", sortable: true },
    { key: "branchLimit", label: "Branch Limit" },
    { key: "userLimit", label: "User Limit" },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedDetails(r)}>
            Details
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            onClick={() => {
              setSelectedSub(r);
              setTargetPlan(r.planKey || r.planId || "growth-multi");
            }}
          >
            Upgrade / Downgrade
          </button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Subscription Management"
        subtitle="Tenant subscriptions, active/trial/expired counts, branch & user limits, and plan assignment."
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
          </div>
        }
      />

      <div className="sa-kpi-grid" style={{ marginBottom: 16 }}>
        <div className="sa-card">
          <div className="sa-kpi-label">Total Subscriptions</div>
          <div className="sa-kpi-value">{analytics ? analytics.total : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Active Subscriptions</div>
          <div className="sa-kpi-value">{analytics ? analytics.active : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Trial Subscriptions</div>
          <div className="sa-kpi-value">{analytics ? analytics.trial : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expired / Cancelled</div>
          <div className="sa-kpi-value">{analytics ? `${analytics.expired} / ${analytics.cancelled}` : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Active Paid MRR (Loaded)</div>
          <div className="sa-kpi-value">
            {analytics && analytics.activePaidMrr !== null
              ? `₹${analytics.activePaidMrr.toLocaleString("en-IN")}`
              : "Unavailable"}
          </div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expiring in 30 Days</div>
          <div className="sa-kpi-value">{analytics ? analytics.upcomingExpirations.length : "Unavailable"}</div>
        </div>
      </div>

      {analytics && analytics.planBreakdown.length > 0 && (
        <div className="sa-card" style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>Plan Distribution (Loaded Subscriptions)</div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
            {analytics.planBreakdown.map(([plan, count]) => (
              <span key={plan} className="sa-badge sa-badge-neutral">
                {plan}: {count}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="sa-card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
          <strong style={{ fontSize: 14 }}>Static Frontend Plan Reference (Not Live Backend Catalog)</strong>
          <span className="sa-badge sa-badge-pending">Static Reference</span>
        </div>
        <p style={{ margin: "0 0 12px", fontSize: 12.5, color: "#94a3b8" }}>
          Dynamic plan CRUD and per-plan feature entitlement APIs are not exposed by the backend; these reference tiers mirror the backend assignment keys (<code>single-outlet</code>, <code>growth-multi</code>, <code>enterprise</code>).
        </p>
        <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
          {STATIC_PLAN_REFERENCE.map((plan) => (
            <article key={plan.id} className="sa-card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{plan.name}</h2>
                <span style={{ color: "#fbbf24", fontWeight: 700, fontSize: 13 }}>{plan.price}</span>
              </div>
              <div style={{ fontSize: 12.5, color: "#94a3b8", margin: "8px 0" }}>
                Limits: {plan.branchLimit} branch(es) · {plan.userLimit} users
              </div>
              <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                Reference notes: {plan.referenceFeatures.join(" · ")}
              </div>
            </article>
          ))}
        </div>
      </div>

      {(() => {
        const basePrice = 1499;
        const extraBranchCost = Math.max(0, calcBranches - 1) * 800;
        const extraUserCost = Math.max(0, calcUsers - 10) * 40;
        const featuresCost = CALC_FEATURES.reduce(
          (sum, f) => (calcSelectedFeatures.includes(f.id) ? sum + f.price : sum),
          0
        );
        const monthlyTotal = basePrice + extraBranchCost + extraUserCost + featuresCost;
        const autoMonthly = calcCycle === "annual" ? Math.round(monthlyTotal * 0.8) : monthlyTotal;
        const hasManual = calcManualPrice !== "" && !Number.isNaN(Number(calcManualPrice)) && Number(calcManualPrice) >= 0;
        const finalMonthly = hasManual ? Number(calcManualPrice) : autoMonthly;
        const annualTotal = finalMonthly * 12;

        return (
          <div className="sa-card" style={{ marginBottom: 20 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
              <div>
                <strong style={{ fontSize: 14 }}>Dynamic Plan & Price Calculator</strong>
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
                  Estimate custom pricing based on branches, users, billing cycle, and selected add-ons.
                </div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 22, fontWeight: 800, color: "#6dc7d3" }}>
                  ₹{finalMonthly.toLocaleString("en-IN")}/mo
                </div>
                {calcCycle === "annual" && (
                  <div style={{ fontSize: 11.5, color: "#34d399" }}>
                    ₹{annualTotal.toLocaleString("en-IN")}/yr (20% annual discount applied)
                  </div>
                )}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginBottom: 14 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                <span>Branches: <strong>{calcBranches}</strong></span>
                <input
                  type="range"
                  min={1}
                  max={25}
                  value={calcBranches}
                  onChange={(e) => setCalcBranches(Number(e.target.value))}
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                <span>Users / Staff: <strong>{calcUsers}</strong></span>
                <input
                  type="range"
                  min={5}
                  max={200}
                  step={5}
                  value={calcUsers}
                  onChange={(e) => setCalcUsers(Number(e.target.value))}
                />
              </label>

              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                <span>Billing Cycle</span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    className={`sa-btn ${calcCycle === "monthly" ? "sa-btn-primary" : "sa-btn-secondary"}`}
                    onClick={() => setCalcCycle("monthly")}
                  >
                    Monthly
                  </button>
                  <button
                    type="button"
                    className={`sa-btn ${calcCycle === "annual" ? "sa-btn-primary" : "sa-btn-secondary"}`}
                    onClick={() => setCalcCycle("annual")}
                  >
                    Annual (-20%)
                  </button>
                </div>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
                <span>Manual Price Override (₹/mo)</span>
                <input
                  type="number"
                  min={0}
                  className="sa-input"
                  placeholder={`Auto: ₹${autoMonthly.toLocaleString("en-IN")}`}
                  value={calcManualPrice}
                  onChange={(e) => setCalcManualPrice(e.target.value)}
                />
              </div>
            </div>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {CALC_FEATURES.map((feat) => {
                const active = calcSelectedFeatures.includes(feat.id);
                return (
                  <button
                    key={feat.id}
                    type="button"
                    className={`sa-btn ${active ? "sa-btn-primary" : "sa-btn-secondary"}`}
                    style={{ fontSize: 12 }}
                    onClick={() =>
                      setCalcSelectedFeatures((prev) =>
                        prev.includes(feat.id) ? prev.filter((id) => id !== feat.id) : [...prev, feat.id]
                      )
                    }
                  >
                    {active ? "✓ " : "+ "}
                    {feat.label} (₹{feat.price}/mo)
                  </button>
                );
              })}
            </div>
          </div>
        );
      })()}

      {saveBanner && (
        <div
          className={`sa-banner ${saveBanner.success ? "sa-banner-success" : saveBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
          role="alert"
        >
          {saveBanner.success ? "Subscription plan updated successfully." : saveBanner.error}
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
        searchPlaceholder="Search tenant subscriptions..."
        filters={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="sa-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter subscriptions by status"
            >
              <option value="all">All Statuses</option>
              <option value="Active">Active</option>
              <option value="Trial">Trial</option>
              <option value="Expired">Expired</option>
              <option value="Cancelled">Cancelled</option>
            </select>
            <SaDateRangeFilter
              preset={dateRange.preset}
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={setDateRange}
              scopeLabel="Client-side filter on Expiry Date"
              ariaLabel="Filter subscriptions by expiry date"
            />
          </div>
        }
      />

      <SaModal isOpen={Boolean(selectedDetails)} title="Subscription Details" onClose={() => setSelectedDetails(null)}>
        {selectedDetails && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Subscription ID:</strong> #{selectedDetails.id}</div>
            <div><strong>Tenant / Organization:</strong> {selectedDetails.organizationName} (#{selectedDetails.organizationId})</div>
            <div><strong>Assigned Plan:</strong> {selectedDetails.planName} (<code>{selectedDetails.planKey}</code>)</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selectedDetails.status} /></div>
            <div><strong>Trial Status:</strong> <SaStatusBadge status={selectedDetails.trialStatus || "None"} /></div>
            <div>
              <strong>Monthly Price:</strong>{" "}
              {selectedDetails.monthlyPriceInr !== undefined && selectedDetails.monthlyPriceInr !== null
                ? `₹${Number(selectedDetails.monthlyPriceInr).toLocaleString("en-IN")}`
                : "Unavailable"}
            </div>
            <div><strong>Branch Limit:</strong> {selectedDetails.branchLimit ?? "Unavailable"}</div>
            <div><strong>User Limit:</strong> {selectedDetails.userLimit ?? "Unavailable"}</div>
            <div><strong>Expiry Date:</strong> {selectedDetails.expiresAt || "Unavailable"}</div>
            <div>
              <strong>Feature Entitlements:</strong>{" "}
              <span style={{ color: "#94a3b8" }}>
                Unavailable in subscription API response (dynamic plan-feature entitlements require a backend entitlement API).
              </span>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end", marginTop: 8 }}>
              {selectedDetails.organizationId && typeof onNavigateModule === "function" && (
                <>
                  <button
                    type="button"
                    className="sa-btn sa-btn-secondary"
                    onClick={() => {
                      const orgId = selectedDetails.organizationId;
                      setSelectedDetails(null);
                      onNavigateModule("tenants", { tenantId: orgId });
                    }}
                  >
                    View Tenant
                  </button>
                  <button
                    type="button"
                    className="sa-btn sa-btn-secondary"
                    onClick={() => {
                      const orgId = selectedDetails.organizationId;
                      setSelectedDetails(null);
                      onNavigateModule("billing", { organizationId: orgId });
                    }}
                  >
                    View SaaS Billing
                  </button>
                </>
              )}
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                onClick={() => {
                  const target = selectedDetails;
                  setSelectedDetails(null);
                  setSelectedSub(target);
                  setTargetPlan(target.planKey || target.planId || "growth-multi");
                }}
              >
                Upgrade / Downgrade
              </button>
            </div>
          </div>
        )}
      </SaModal>

      <SaModal isOpen={Boolean(selectedSub)} title="Change Tenant Subscription Plan" onClose={() => setSelectedSub(null)}>
        {selectedSub && (
          <form onSubmit={handlePlanFormSubmit} style={{ display: "grid", gap: 14 }}>
            <div style={{ fontSize: 14 }}>
              <strong>Tenant:</strong> {selectedSub.organizationName} (Current: {selectedSub.planName})
            </div>
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-sub-plan">Target Plan</label>
              <select
                id="sa-sub-plan"
                className="sa-select"
                value={targetPlan}
                onChange={(e) => setTargetPlan(e.target.value)}
              >
                {STATIC_PLAN_REFERENCE.map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.price})</option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedSub(null)}>
                Cancel
              </button>
              <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
                {busy ? "Updating..." : "Review Plan Change"}
              </button>
            </div>
          </form>
        )}
      </SaModal>

      <SaConfirmDialog
        isOpen={confirmPlanOpen}
        title="Confirm Subscription Plan Change"
        message={`Change subscription plan for "${selectedSub?.organizationName}" to "${STATIC_PLAN_REFERENCE.find((p) => p.id === targetPlan)?.name || targetPlan}"?`}
        confirmLabel="Confirm Plan Change"
        busy={busy}
        onCancel={() => setConfirmPlanOpen(false)}
        onConfirm={handleConfirmPlanChange}
      />
    </div>
  );
}
