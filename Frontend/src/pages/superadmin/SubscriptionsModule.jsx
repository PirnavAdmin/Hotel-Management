import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiGetCustomPricing,
  apiGetSubscriptions,
  apiGetTenants,
  apiSaveCustomPricing,
  apiSetCustomPricingStatus,
  apiUpdateCustomPricing,
  apiUpdateTenantSubscription,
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

const EMPTY_CUSTOM_QUOTE = {
  organizationId: "",
  planKey: "custom",
  monthlyPriceInr: "",
  annualPriceInr: "",
  branchLimit: "1",
  userLimit: "15",
  features: "",
  internalNotes: "",
};

export default function SubscriptionsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, res: null });
  const [customPricingState, setCustomPricingState] = useState({ loading: true, res: null });
  const [organizationsState, setOrganizationsState] = useState({ loading: true, res: null });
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
  const [customQuoteBusy, setCustomQuoteBusy] = useState(false);
  const [customActionBanner, setCustomActionBanner] = useState(null);
  const [customQuoteModalOpen, setCustomQuoteModalOpen] = useState(false);
  const [editingCustomQuote, setEditingCustomQuote] = useState(null);
  const [customQuoteForm, setCustomQuoteForm] = useState(EMPTY_CUSTOM_QUOTE);
  const [customQuoteErrors, setCustomQuoteErrors] = useState({});
  const [customStatusTarget, setCustomStatusTarget] = useState(null);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetSubscriptions();
    setState({ loading: false, res });
  }, []);

  const loadCustomPricing = useCallback(async () => {
    setCustomPricingState((s) => ({ ...s, loading: true }));
    const res = await apiGetCustomPricing();
    setCustomPricingState({ loading: false, res });
  }, []);

  const loadOrganizations = useCallback(async () => {
    setOrganizationsState((s) => ({ ...s, loading: true }));
    const res = await apiGetTenants({ status: "all" });
    setOrganizationsState({ loading: false, res });
  }, []);

  useEffect(() => {
    load();
    loadCustomPricing();
    loadOrganizations();
  }, [load, loadCustomPricing, loadOrganizations]);

  const rawRows = useMemo(
    () =>
      Array.isArray(state.res?.data)
        ? state.res.data
        : Array.isArray(state.res?.data?.items)
          ? state.res.data.items
          : [],
    [state.res]
  );

  const customPricingRows = useMemo(
    () =>
      Array.isArray(customPricingState.res?.data)
        ? customPricingState.res.data
        : Array.isArray(customPricingState.res?.data?.items)
          ? customPricingState.res.data.items
          : [],
    [customPricingState.res]
  );

  const organizations = Array.isArray(organizationsState.res?.data)
    ? organizationsState.res.data
    : Array.isArray(organizationsState.res?.data?.items)
      ? organizationsState.res.data.items
      : [];
  const organizationError =
    organizationsState.res && !organizationsState.res.success
      ? organizationsState.res.error || "Organizations could not be loaded."
      : "";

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

  const initialStandardPlan = (subscription) => {
    const currentPlan = subscription?.planKey || subscription?.planId;
    return STATIC_PLAN_REFERENCE.some((plan) => plan.id === currentPlan) ? currentPlan : "growth-multi";
  };

  const handleConfirmPlanChange = async () => {
    if (!selectedSub || !targetPlan || busy) return;
    setBusy(true);
    setSaveBanner(null);
    try {
      const customQuoteMatch = targetPlan.match(/^custom-quote:(\d+)$/);
      const payload = customQuoteMatch
        ? { customPricingQuoteId: Number(customQuoteMatch[1]) }
        : { planId: targetPlan };
      const res = await apiUpdateTenantSubscription(selectedSub.id, payload);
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

  const openCustomQuoteForm = (quote = null) => {
    setEditingCustomQuote(quote);
    setCustomQuoteErrors({});
    setCustomActionBanner(null);
    setCustomQuoteForm(
      quote
        ? {
            organizationId: String(quote.organizationId ?? ""),
            planKey: quote.planKey || "custom",
            monthlyPriceInr: String(quote.monthlyPriceInr ?? ""),
            annualPriceInr: String(quote.annualPriceInr ?? ""),
            branchLimit: String(quote.branchLimit ?? 1),
            userLimit: String(quote.userLimit ?? 15),
            features: Array.isArray(quote.features) ? quote.features.join(", ") : "",
            internalNotes: quote.internalNotes || "",
          }
        : { ...EMPTY_CUSTOM_QUOTE }
    );
    setCustomQuoteModalOpen(true);
  };

  const handleCustomQuoteSubmit = async (e) => {
    e.preventDefault();
    if (customQuoteBusy) return;

    const errors = {};
    const monthlyPriceInr = Number(customQuoteForm.monthlyPriceInr);
    const annualPriceInr = Number(customQuoteForm.annualPriceInr);
    const branchLimit = Number(customQuoteForm.branchLimit);
    const userLimit = Number(customQuoteForm.userLimit);
    const features = customQuoteForm.features
      .split(",")
      .map((feature) => feature.trim())
      .filter(Boolean);

    if (!editingCustomQuote && !customQuoteForm.organizationId) errors.organizationId = "Select an organization.";
    if (!Number.isFinite(monthlyPriceInr) || monthlyPriceInr < 0) errors.monthlyPriceInr = "Enter a valid non-negative monthly price.";
    if (!Number.isFinite(annualPriceInr) || annualPriceInr < 0) errors.annualPriceInr = "Enter a valid non-negative annual price.";
    if (!Number.isInteger(branchLimit) || branchLimit < 1) errors.branchLimit = "Branch limit must be at least 1.";
    if (!Number.isInteger(userLimit) || userLimit < 1) errors.userLimit = "User limit must be at least 1.";
    if (features.some((feature) => feature.length > 100)) errors.features = "Each module name must be 100 characters or fewer.";
    if (new Set(features.map((feature) => feature.toLowerCase())).size !== features.length) errors.features = "Remove duplicate module names.";
    if (customQuoteForm.planKey.trim().length > 60) errors.planKey = "Plan key must be 60 characters or fewer.";
    if (customQuoteForm.internalNotes.length > 500) errors.internalNotes = "Internal notes must be 500 characters or fewer.";

    if (Object.keys(errors).length > 0) {
      setCustomQuoteErrors(errors);
      return;
    }

    const payload = {
      ...(editingCustomQuote ? {} : { organizationId: Number(customQuoteForm.organizationId) }),
      planKey: customQuoteForm.planKey.trim() || "custom",
      monthlyPriceInr,
      annualPriceInr,
      branchLimit,
      userLimit,
      features,
      internalNotes: customQuoteForm.internalNotes.trim(),
    };

    setCustomQuoteBusy(true);
    setCustomActionBanner(null);
    try {
      const res = editingCustomQuote
        ? await apiUpdateCustomPricing(editingCustomQuote.id, payload)
        : await apiSaveCustomPricing(payload);
      setCustomActionBanner({
        ...res,
        message: res.success
          ? editingCustomQuote
            ? "Custom pricing quote updated successfully."
            : "Custom pricing quote created successfully."
          : undefined,
      });
      if (res.success) {
        setCustomQuoteModalOpen(false);
        setEditingCustomQuote(null);
        await Promise.all([load(), loadCustomPricing()]);
      }
    } finally {
      setCustomQuoteBusy(false);
    }
  };

  const handleConfirmCustomStatus = async () => {
    if (!customStatusTarget || customQuoteBusy) return;
    setCustomQuoteBusy(true);
    setCustomActionBanner(null);
    try {
      const res = await apiSetCustomPricingStatus(customStatusTarget.id, customStatusTarget.nextStatus);
      setCustomActionBanner({
        ...res,
        message: res.success ? `Quote status changed to ${customStatusTarget.nextStatus}.` : undefined,
      });
      setCustomStatusTarget(null);
      if (res.success) {
        await Promise.all([load(), loadCustomPricing()]);
      }
    } finally {
      setCustomQuoteBusy(false);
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
              setTargetPlan(initialStandardPlan(r));
            }}
          >
            Upgrade / Downgrade
          </button>
        </div>
      ),
    },
  ];

  const customPricingColumns = [
    { key: "organizationName", label: "Organization", sortable: true },
    { key: "monthlyPriceInr", label: "Monthly Price", render: (quote) => `₹${Number(quote.monthlyPriceInr || 0).toLocaleString("en-IN")}` },
    { key: "annualPriceInr", label: "Annual Price", render: (quote) => `₹${Number(quote.annualPriceInr || 0).toLocaleString("en-IN")}` },
    { key: "branchLimit", label: "Branch Limit" },
    { key: "userLimit", label: "User Limit" },
    { key: "features", label: "Enabled Modules", render: (quote) => (quote.features || []).join(", ") || "None" },
    { key: "status", label: "Status", render: (quote) => <SaStatusBadge status={quote.status || "Unknown"} /> },
    { key: "internalNotes", label: "Internal Notes" },
    {
      key: "actions",
      label: "Actions",
      render: (quote) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openCustomQuoteForm(quote)}>
            Edit
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            disabled={customQuoteBusy}
            onClick={() => setCustomStatusTarget({
              id: quote.id,
              organizationName: quote.organizationName,
              currentStatus: quote.status,
              nextStatus: String(quote.status).toLowerCase() === "active" ? "Inactive" : "Active",
            })}
          >
            {String(quote.status).toLowerCase() === "active" ? "Deactivate" : "Activate"}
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
          These reference tiers mirror the standard backend assignment keys (<code>single-outlet</code>, <code>growth-multi</code>, <code>enterprise</code>). Active custom quotes for a tenant are also available in its assignment flow.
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

      <section className="sa-card" style={{ marginBottom: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
          <div>
            <strong style={{ fontSize: 14 }}>Organization Custom Pricing</strong>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              Manage persisted quotes, entitlements, and private internal notes.
            </div>
          </div>
          <button type="button" className="sa-btn sa-btn-primary" onClick={() => openCustomQuoteForm()} disabled={customQuoteBusy}>
            Create Quote
          </button>
        </div>

        {customActionBanner && (
          <div
            className={`sa-banner ${customActionBanner.success ? "sa-banner-success" : customActionBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
            role={customActionBanner.success ? "status" : "alert"}
            style={{ marginBottom: 12 }}
          >
            {customActionBanner.success ? customActionBanner.message : customActionBanner.error}
          </div>
        )}

        <SaStateBanner
          loading={customPricingState.loading}
          integrationPending={customPricingState.res?.integrationPending}
          error={customPricingState.res && !customPricingState.res.success ? customPricingState.res.error : ""}
          endpoint={customPricingState.res?.endpoint}
          onRetry={loadCustomPricing}
        />
        {!customPricingState.loading && customPricingState.res?.success && (
          <SaDataTable
            columns={customPricingColumns}
            rows={customPricingRows}
            searchPlaceholder="Search custom pricing quotes..."
            emptyMessage="No custom pricing quotes have been created."
          />
        )}
      </section>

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
                  Estimate only; this calculation is not saved, approved, or assigned to a subscription.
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
                  setTargetPlan(initialStandardPlan(target));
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
                {customPricingRows.some(
                  (quote) =>
                    String(quote.organizationId) === String(selectedSub.organizationId) &&
                    String(quote.status).toLowerCase() === "active"
                ) && (
                  <optgroup label="Active Custom Quotes for This Organization">
                    {customPricingRows
                      .filter(
                        (quote) =>
                          String(quote.organizationId) === String(selectedSub.organizationId) &&
                          String(quote.status).toLowerCase() === "active"
                      )
                      .map((quote) => (
                        <option key={`custom-${quote.id}`} value={`custom-quote:${quote.id}`}>
                          {quote.planKey || "Custom"} · ₹{Number(quote.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo
                        </option>
                      ))}
                  </optgroup>
                )}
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

      <SaModal
        isOpen={customQuoteModalOpen}
        title={editingCustomQuote ? "Edit Custom Pricing Quote" : "Create Custom Pricing Quote"}
        onClose={() => {
          if (!customQuoteBusy) setCustomQuoteModalOpen(false);
        }}
      >
        <form onSubmit={handleCustomQuoteSubmit} style={{ display: "grid", gap: 12 }}>
          {customActionBanner && !customActionBanner.success && (
            <div className={`sa-banner ${customActionBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`} role="alert">
              {customActionBanner.error}
            </div>
          )}
          {!editingCustomQuote && (
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-org">Organization</label>
              <select
                id="sa-custom-org"
                className="sa-select"
                value={customQuoteForm.organizationId}
                onChange={(e) => setCustomQuoteForm((form) => ({ ...form, organizationId: e.target.value }))}
                disabled={Boolean(organizationError) || organizations.length === 0}
                aria-invalid={Boolean(customQuoteErrors.organizationId)}
                required
              >
                <option value="">Select an organization</option>
                {organizations.map((organization) => {
                  const id = organization.organizationId ?? organization.id;
                  return (
                    <option key={id} value={id}>
                      {organization.organizationName || organization.name || `Organization #${id}`}
                    </option>
                  );
                })}
              </select>
              {organizationError && <div style={{ color: "#f87171", fontSize: 12 }} role="alert">{organizationError}</div>}
              {customQuoteErrors.organizationId && <div style={{ color: "#f87171", fontSize: 12 }} role="alert">{customQuoteErrors.organizationId}</div>}
            </div>
          )}
          {editingCustomQuote && (
            <div style={{ fontSize: 13 }}>
              <strong>Organization:</strong> {editingCustomQuote.organizationName} (#{editingCustomQuote.organizationId})
              <div style={{ color: "#94a3b8", marginTop: 3 }}>The organization association cannot be changed when editing a quote.</div>
            </div>
          )}

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-custom-plan-key">Plan Key</label>
            <input
              id="sa-custom-plan-key"
              className="sa-input"
              maxLength={60}
              value={customQuoteForm.planKey}
              onChange={(e) => setCustomQuoteForm((form) => ({ ...form, planKey: e.target.value }))}
              aria-invalid={Boolean(customQuoteErrors.planKey)}
            />
            {customQuoteErrors.planKey && <div style={{ color: "#f87171", fontSize: 12 }} role="alert">{customQuoteErrors.planKey}</div>}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 }}>
            {[
              ["monthlyPriceInr", "Monthly Price (INR)"],
              ["annualPriceInr", "Annual Price (INR)"],
              ["branchLimit", "Branch Limit"],
              ["userLimit", "User Limit"],
            ].map(([field, label]) => (
              <div className="sa-field" key={field}>
                <label className="sa-label" htmlFor={`sa-custom-${field}`}>{label}</label>
                <input
                  id={`sa-custom-${field}`}
                  className="sa-input"
                  type="number"
                  min={field.includes("Price") ? 0 : 1}
                  step={field.includes("Price") ? "0.01" : 1}
                  value={customQuoteForm[field]}
                  onChange={(e) => setCustomQuoteForm((form) => ({ ...form, [field]: e.target.value }))}
                  aria-invalid={Boolean(customQuoteErrors[field])}
                  required
                />
                {customQuoteErrors[field] && <div style={{ color: "#f87171", fontSize: 12 }} role="alert">{customQuoteErrors[field]}</div>}
              </div>
            ))}
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-custom-features">Enabled Modules</label>
            <input
              id="sa-custom-features"
              className="sa-input"
              value={customQuoteForm.features}
              onChange={(e) => setCustomQuoteForm((form) => ({ ...form, features: e.target.value }))}
              placeholder="Separate module names with commas"
              aria-invalid={Boolean(customQuoteErrors.features)}
            />
            {customQuoteErrors.features && <div style={{ color: "#f87171", fontSize: 12 }} role="alert">{customQuoteErrors.features}</div>}
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-custom-notes">Internal Notes (Super Admin only)</label>
            <textarea
              id="sa-custom-notes"
              className="sa-input"
              rows={3}
              maxLength={500}
              value={customQuoteForm.internalNotes}
              onChange={(e) => setCustomQuoteForm((form) => ({ ...form, internalNotes: e.target.value }))}
              aria-invalid={Boolean(customQuoteErrors.internalNotes)}
            />
            {customQuoteErrors.internalNotes && <div style={{ color: "#f87171", fontSize: 12 }} role="alert">{customQuoteErrors.internalNotes}</div>}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setCustomQuoteModalOpen(false)} disabled={customQuoteBusy}>
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={customQuoteBusy || (!editingCustomQuote && (organizations.length === 0 || Boolean(organizationError)))}>
              {customQuoteBusy ? "Saving..." : editingCustomQuote ? "Update Quote" : "Create Quote"}
            </button>
          </div>
        </form>
      </SaModal>

      <SaConfirmDialog
        isOpen={confirmPlanOpen}
        title="Confirm Subscription Plan Change"
        message={`Change subscription plan for "${selectedSub?.organizationName}" to "${STATIC_PLAN_REFERENCE.find((p) => p.id === targetPlan)?.name || customPricingRows.find((quote) => `custom-quote:${quote.id}` === targetPlan)?.planKey || targetPlan}"?`}
        confirmLabel="Confirm Plan Change"
        busy={busy}
        onCancel={() => setConfirmPlanOpen(false)}
        onConfirm={handleConfirmPlanChange}
      />
      <SaConfirmDialog
        isOpen={Boolean(customStatusTarget)}
        title={`${customStatusTarget?.nextStatus === "Active" ? "Activate" : "Deactivate"} Custom Pricing Quote`}
        message={`Change the custom quote for "${customStatusTarget?.organizationName}" from "${customStatusTarget?.currentStatus}" to "${customStatusTarget?.nextStatus}"?`}
        confirmLabel={customStatusTarget?.nextStatus === "Active" ? "Activate Quote" : "Deactivate Quote"}
        busy={customQuoteBusy}
        onCancel={() => setCustomStatusTarget(null)}
        onConfirm={handleConfirmCustomStatus}
      />
    </div>
  );
}
