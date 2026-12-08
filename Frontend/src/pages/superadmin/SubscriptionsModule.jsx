import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiCreateCustomPricingQuote,
  apiCreateSubscriptionPlan,
  apiGetCustomPricingQuotes,
  apiGetSubscriptionPlans,
  apiGetSubscriptions,
  apiGetTenants,
  apiSetCustomPricingQuoteStatus,
  apiSetSubscriptionPlanStatus,
  apiUpdateCustomPricingQuote,
  apiUpdateSubscriptionPlan,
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

// Matches backend SuperAdminController.CalculatorAddonRates
const CALC_FEATURES = [
  { id: "qr-self-service", label: "QR Self-Service", price: 499 },
  { id: "kitchen-kot", label: "Kitchen KOT & Display", price: 599 },
  { id: "multi-reports", label: "Centralized Multi-Branch Reports", price: 799 },
  { id: "rbac-audit", label: "Custom RBAC & Audit Logs", price: 999 },
  { id: "priority-sla", label: "Priority SLA Support", price: 1299 },
];

const STANDARD_MODULES = [
  "Dine-In POS",
  "Takeaway",
  "Kitchen KOT",
  "QR Self-Service",
  "Multi-Branch",
  "Multi-Brand",
  "Centralized Reports",
  "Custom RBAC",
  "Audit Logs",
  "Priority SLA",
];

const EMPTY_PLAN_FORM = {
  planKey: "",
  planName: "",
  description: "",
  monthlyPriceInr: "2499",
  annualDiscountPercent: "20",
  annualPriceInr: "",
  branchLimit: "1",
  userLimit: "15",
  trialDays: "14",
  displayOrder: "1",
  enabledModules: ["Dine-In POS", "Takeaway", "Kitchen KOT", "QR Self-Service"],
  isCustom: false,
  isActive: true,
};

const EMPTY_QUOTE_FORM = {
  organizationId: "",
  basePlanId: "",
  customerName: "",
  contactEmail: "",
  branchCount: "1",
  userCount: "15",
  billingCycle: "monthly",
  selectedAddons: ["qr-self-service", "kitchen-kot"],
  discountPercent: "0",
  status: "Draft",
  expiresAt: "",
  notes: "",
};

function computeAuthoritativePreview({
  baseMonthlyPrice = 1499,
  branchCount = 1,
  userCount = 15,
  selectedAddons = [],
  discountPercent = 0,
}) {
  const safeBranches = Math.max(1, Math.min(1000, Number(branchCount) || 1));
  const safeUsers = Math.max(1, Math.min(10000, Number(userCount) || 15));
  const basePrice = Number(baseMonthlyPrice) > 0 ? Number(baseMonthlyPrice) : 1499;
  const extraBranchesCost = Math.max(0, safeBranches - 1) * 800;
  const extraUsersCost = Math.max(0, safeUsers - 10) * 40;
  const addonsCost = CALC_FEATURES.reduce(
    (sum, f) => (selectedAddons.includes(f.id) ? sum + f.price : sum),
    0
  );
  const rawMonthly = basePrice + extraBranchesCost + extraUsersCost + addonsCost;
  const safeDiscount = Math.max(0, Math.min(50, Number(discountPercent) || 0));
  const monthlyTotal = Math.round(rawMonthly * (1 - safeDiscount / 100) * 100) / 100;
  const annualTotal = Math.round(monthlyTotal * 12 * 100) / 100;
  return {
    basePrice,
    extraBranchesCost,
    extraUsersCost,
    addonsCost,
    discountPercent: safeDiscount,
    monthlyTotal,
    annualTotal,
  };
}

function slugifyPlanKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 58);
}

function parseModulesList(item) {
  if (Array.isArray(item?.enabledModules)) return item.enabledModules;
  if (typeof item?.enabledModulesJson === "string" && item.enabledModulesJson.trim()) {
    try {
      const parsed = JSON.parse(item.enabledModulesJson);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return [];
    }
  }
  return [];
}

function validatePlanForm(form) {
  const errors = {};
  const key = String(form.planKey || "").trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{1,58}$/.test(key)) {
    errors.planKey = "Plan key must be 2–59 lowercase letters, numbers, or hyphens.";
  }
  const name = String(form.planName || "").trim();
  if (!name || name.length > 100) {
    errors.planName = "Plan name is required (1–100 characters).";
  }
  const monthly = Number(form.monthlyPriceInr);
  if (Number.isNaN(monthly) || monthly < 0) {
    errors.monthlyPriceInr = "Monthly price must be 0 or greater.";
  }
  const discount = Number(form.annualDiscountPercent);
  if (Number.isNaN(discount) || discount < 0 || discount > 100) {
    errors.annualDiscountPercent = "Annual discount must be between 0 and 100%.";
  }
  if (form.annualPriceInr !== "" && (Number.isNaN(Number(form.annualPriceInr)) || Number(form.annualPriceInr) < 0)) {
    errors.annualPriceInr = "Annual price override must be 0 or greater.";
  }
  const branches = Number(form.branchLimit);
  if (!Number.isInteger(branches) || branches < 1) {
    errors.branchLimit = "Branch limit must be a whole number >= 1.";
  }
  const users = Number(form.userLimit);
  if (!Number.isInteger(users) || users < 1) {
    errors.userLimit = "User limit must be a whole number >= 1.";
  }
  const trial = Number(form.trialDays);
  if (!Number.isInteger(trial) || trial < 0) {
    errors.trialDays = "Trial days must be a whole number >= 0.";
  }
  return errors;
}

function validateQuoteForm(form) {
  const errors = {};
  const branches = Number(form.branchCount);
  if (!Number.isInteger(branches) || branches < 1 || branches > 1000) {
    errors.branchCount = "Branch count must be between 1 and 1000.";
  }
  const users = Number(form.userCount);
  if (!Number.isInteger(users) || users < 1 || users > 10000) {
    errors.userCount = "User count must be between 1 and 10000.";
  }
  const discount = Number(form.discountPercent);
  if (Number.isNaN(discount) || discount < 0 || discount > 50) {
    errors.discountPercent = "Discount percent must be between 0 and 50%.";
  }
  const email = String(form.contactEmail || "").trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    errors.contactEmail = "Enter a valid contact email.";
  }
  return errors;
}

export default function SubscriptionsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [state, setState] = useState({ loading: true, res: null });
  const [plansState, setPlansState] = useState({ loading: true, res: null });
  const [quotesState, setQuotesState] = useState({ loading: true, res: null });
  const [tenantsList, setTenantsList] = useState([]);

  // Calculator state
  const [calcBasePlanId, setCalcBasePlanId] = useState("");
  const [calcBranches, setCalcBranches] = useState(1);
  const [calcUsers, setCalcUsers] = useState(15);
  const [calcCycle, setCalcCycle] = useState("monthly");
  const [calcSelectedFeatures, setCalcSelectedFeatures] = useState(["qr-self-service", "kitchen-kot"]);
  const [calcDiscountPercent, setCalcDiscountPercent] = useState("0");

  // Filters
  const [statusFilter, setStatusFilter] = useState("all");
  const [planStatusFilter, setPlanStatusFilter] = useState("all");
  const [quoteStatusFilter, setQuoteStatusFilter] = useState("all");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });

  // Subscription assign / details modals
  const [selectedDetails, setSelectedDetails] = useState(null);
  const [selectedSub, setSelectedSub] = useState(null);
  const [assignMode, setAssignMode] = useState("plan");
  const [targetPlanKey, setTargetPlanKey] = useState("growth-multi");
  const [targetQuoteId, setTargetQuoteId] = useState("");
  const [targetBillingCycle, setTargetBillingCycle] = useState("monthly");
  const [confirmPlanOpen, setConfirmPlanOpen] = useState(false);

  // Plan CRUD modal & status confirm
  const [planModalOpen, setPlanModalOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState(null);
  const [planKeyTouched, setPlanKeyTouched] = useState(false);
  const [planForm, setPlanForm] = useState(EMPTY_PLAN_FORM);
  const [customModuleInput, setCustomModuleInput] = useState("");
  const [planErrors, setPlanErrors] = useState({});
  const [planStatusConfirm, setPlanStatusConfirm] = useState(null);

  // Custom pricing quote CRUD modal, details, status confirm, & tenant conversion
  const [quoteModalOpen, setQuoteModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState(null);
  const [quoteForm, setQuoteForm] = useState(EMPTY_QUOTE_FORM);
  const [quoteErrors, setQuoteErrors] = useState({});
  const [selectedQuoteDetails, setSelectedQuoteDetails] = useState(null);
  const [quoteStatusConfirm, setQuoteStatusConfirm] = useState(null);
  const [assignQuoteTarget, setAssignQuoteTarget] = useState(null);
  const [assignQuoteSubId, setAssignQuoteSubId] = useState("");

  const [saveBanner, setSaveBanner] = useState(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    setPlansState((s) => ({ ...s, loading: true }));
    setQuotesState((s) => ({ ...s, loading: true }));

    const [subsRes, plansRes, quotesRes, tenantsRes] = await Promise.all([
      apiGetSubscriptions(),
      apiGetSubscriptionPlans({ includeInactive: true }),
      apiGetCustomPricingQuotes({ status: quoteStatusFilter }),
      apiGetTenants({ status: "all" }),
    ]);

    setState({ loading: false, res: subsRes });
    setPlansState({ loading: false, res: plansRes });
    setQuotesState({ loading: false, res: quotesRes });

    if (tenantsRes?.success) {
      const tItems = Array.isArray(tenantsRes.data) ? tenantsRes.data : tenantsRes.data?.items || [];
      setTenantsList(tItems);
    }
  }, [quoteStatusFilter]);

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

  const planRows = useMemo(
    () =>
      Array.isArray(plansState.res?.data)
        ? plansState.res.data
        : Array.isArray(plansState.res?.data?.items)
          ? plansState.res.data.items
          : [],
    [plansState.res]
  );

  const filteredPlans = useMemo(() => {
    if (planStatusFilter === "all") return planRows;
    const wantActive = planStatusFilter === "Active";
    return planRows.filter((p) => Boolean(p.isActive) === wantActive);
  }, [planRows, planStatusFilter]);

  const activeCatalogPlans = useMemo(
    () => planRows.filter((p) => p.isActive !== false),
    [planRows]
  );

  const quoteRows = useMemo(
    () =>
      Array.isArray(quotesState.res?.data)
        ? quotesState.res.data
        : Array.isArray(quotesState.res?.data?.items)
          ? quotesState.res.data.items
          : [],
    [quotesState.res]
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

  const runGuardedAction = async (fn) => {
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(true);
    setSaveBanner(null);
    try {
      return await fn();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  // --- Tenant Subscription Upgrade / Downgrade / Quote Conversion ---
  const openAssignModal = (sub) => {
    setSelectedSub(sub);
    setAssignMode("plan");
    const defaultPlan = activeCatalogPlans.find((p) => p.planKey === sub.planKey) || activeCatalogPlans[0];
    setTargetPlanKey(defaultPlan?.planKey || sub.planKey || "growth-multi");
    const eligibleQuotes = quoteRows.filter((q) => {
      const st = String(q.status || "").toLowerCase();
      if (st === "rejected" || st === "expired" || st === "converted") return false;
      return !q.organizationId || String(q.organizationId) === String(sub.organizationId);
    });
    setTargetQuoteId(eligibleQuotes[0] ? String(eligibleQuotes[0].id) : "");
    setTargetBillingCycle("monthly");
  };

  const handlePlanFormSubmit = (e) => {
    e.preventDefault();
    if (!selectedSub || busy) return;
    if (assignMode === "plan" && !targetPlanKey) return;
    if (assignMode === "quote" && !targetQuoteId) return;
    setConfirmPlanOpen(true);
  };

  const handleConfirmPlanChange = async () => {
    if (!selectedSub) return;
    await runGuardedAction(async () => {
      let payload;
      if (assignMode === "quote" && targetQuoteId) {
        payload = {
          customPricingQuoteId: Number(targetQuoteId),
          billingCycle: targetBillingCycle,
        };
      } else {
        const matchedPlan = planRows.find((p) => p.planKey === targetPlanKey);
        payload = {
          planId: targetPlanKey,
          ...(matchedPlan?.id ? { subscriptionPlanId: Number(matchedPlan.id) } : {}),
          billingCycle: targetBillingCycle,
        };
      }
      const res = await apiUpdateTenantSubscription(selectedSub.id, payload);
      setSaveBanner(
        res.success
          ? {
              ...res,
              message:
                assignMode === "quote"
                  ? "Custom pricing quote converted and applied to tenant subscription."
                  : "Subscription plan updated successfully.",
            }
          : res
      );
      setConfirmPlanOpen(false);
      if (res.success) {
        setSelectedSub(null);
        await load();
      }
    });
  };

  // --- Plan Catalog CRUD ---
  const openCreatePlanModal = () => {
    setEditingPlan(null);
    setPlanKeyTouched(false);
    setPlanForm({
      ...EMPTY_PLAN_FORM,
      displayOrder: String(planRows.length + 1),
    });
    setCustomModuleInput("");
    setPlanErrors({});
    setPlanModalOpen(true);
  };

  const openEditPlanModal = (plan) => {
    setEditingPlan(plan);
    setPlanKeyTouched(true);
    setPlanForm({
      planKey: plan.planKey || "",
      planName: plan.planName || "",
      description: plan.description || "",
      monthlyPriceInr: String(plan.monthlyPriceInr ?? 0),
      annualDiscountPercent: String(plan.annualDiscountPercent ?? 20),
      annualPriceInr: plan.annualPriceInr !== undefined && plan.annualPriceInr !== null ? String(plan.annualPriceInr) : "",
      branchLimit: String(plan.branchLimit ?? 1),
      userLimit: String(plan.userLimit ?? 15),
      trialDays: String(plan.trialDays ?? 14),
      displayOrder: String(plan.displayOrder ?? 0),
      enabledModules: parseModulesList(plan),
      isCustom: Boolean(plan.isCustom),
      isActive: plan.isActive !== false,
    });
    setCustomModuleInput("");
    setPlanErrors({});
    setPlanModalOpen(true);
  };

  const togglePlanModule = (modName) => {
    setPlanForm((prev) => ({
      ...prev,
      enabledModules: prev.enabledModules.includes(modName)
        ? prev.enabledModules.filter((m) => m !== modName)
        : [...prev.enabledModules, modName],
    }));
  };

  const handleAddCustomModule = () => {
    const trimmed = customModuleInput.trim();
    if (!trimmed) return;
    if (!planForm.enabledModules.some((m) => m.toLowerCase() === trimmed.toLowerCase())) {
      setPlanForm((prev) => ({ ...prev, enabledModules: [...prev.enabledModules, trimmed] }));
    }
    setCustomModuleInput("");
  };

  const handleSavePlan = async (e) => {
    e.preventDefault();
    const errs = validatePlanForm(planForm);
    if (Object.keys(errs).length > 0) {
      setPlanErrors(errs);
      return;
    }

    await runGuardedAction(async () => {
      const payload = {
        planKey: planForm.planKey.trim().toLowerCase(),
        planName: planForm.planName.trim(),
        description: planForm.description.trim() || null,
        monthlyPriceInr: Number(planForm.monthlyPriceInr),
        annualDiscountPercent: Number(planForm.annualDiscountPercent),
        ...(planForm.annualPriceInr !== "" ? { annualPriceInr: Number(planForm.annualPriceInr) } : {}),
        branchLimit: Number(planForm.branchLimit),
        userLimit: Number(planForm.userLimit),
        trialDays: Number(planForm.trialDays),
        displayOrder: Number(planForm.displayOrder) || 0,
        enabledModules: planForm.enabledModules,
        isCustom: Boolean(planForm.isCustom),
        isActive: Boolean(planForm.isActive),
      };

      const res = editingPlan
        ? await apiUpdateSubscriptionPlan(editingPlan.id, payload)
        : await apiCreateSubscriptionPlan(payload);

      setSaveBanner(
        res.success
          ? { ...res, message: editingPlan ? `Plan "${payload.planName}" updated.` : `Plan "${payload.planName}" created.` }
          : res
      );
      if (res.success) {
        setPlanModalOpen(false);
        setEditingPlan(null);
        await load();
      }
    });
  };

  const handleConfirmPlanStatus = async () => {
    if (!planStatusConfirm) return;
    const nextActive = !planStatusConfirm.isActive;
    await runGuardedAction(async () => {
      const res = await apiSetSubscriptionPlanStatus(planStatusConfirm.id, { isActive: nextActive });
      setSaveBanner(
        res.success
          ? { ...res, message: `Plan "${planStatusConfirm.planName}" marked ${nextActive ? "Active" : "Inactive"}.` }
          : res
      );
      setPlanStatusConfirm(null);
      if (res.success) {
        await load();
      }
    });
  };

  // --- Custom Pricing Quote CRUD & Status ---
  const openCreateQuoteModal = (seedFromCalculator = false) => {
    setEditingQuote(null);
    setQuoteErrors({});
    const defaultDate = new Date();
    defaultDate.setDate(defaultDate.getDate() + 30);
    setQuoteForm({
      ...EMPTY_QUOTE_FORM,
      basePlanId: seedFromCalculator ? calcBasePlanId : "",
      branchCount: String(seedFromCalculator ? calcBranches : 1),
      userCount: String(seedFromCalculator ? calcUsers : 15),
      billingCycle: seedFromCalculator ? calcCycle : "monthly",
      selectedAddons: seedFromCalculator ? [...calcSelectedFeatures] : ["qr-self-service", "kitchen-kot"],
      discountPercent: seedFromCalculator
        ? String(calcDiscountPercent || (calcCycle === "annual" ? "20" : "0"))
        : "0",
      expiresAt: toLocalYmd(defaultDate),
    });
    setQuoteModalOpen(true);
  };

  const openEditQuoteModal = (quote) => {
    setEditingQuote(quote);
    setQuoteErrors({});
    setQuoteForm({
      organizationId: quote.organizationId ? String(quote.organizationId) : "",
      basePlanId: quote.basePlanId ? String(quote.basePlanId) : "",
      customerName: quote.customerName || "",
      contactEmail: quote.contactEmail || "",
      branchCount: String(quote.branchCount ?? 1),
      userCount: String(quote.userCount ?? 15),
      billingCycle: String(quote.billingCycle || "monthly").toLowerCase(),
      selectedAddons: Array.isArray(quote.selectedAddons) ? quote.selectedAddons : [],
      discountPercent: String(quote.discountPercent ?? 0),
      status: quote.status || "Draft",
      expiresAt: quote.expiresAt ? toLocalYmd(quote.expiresAt) : "",
      notes: quote.notes || "",
    });
    setQuoteModalOpen(true);
  };

  const handleQuoteOrgSelect = (orgIdVal) => {
    const org = tenantsList.find((t) => String(t.organizationId ?? t.id) === String(orgIdVal));
    setQuoteForm((prev) => ({
      ...prev,
      organizationId: orgIdVal,
      customerName: prev.customerName || org?.organizationName || "",
      contactEmail: prev.contactEmail || (org?.ownerEmail && org.ownerEmail !== "—" ? org.ownerEmail : ""),
    }));
  };

  const handleSaveQuote = async (e) => {
    e.preventDefault();
    const errs = validateQuoteForm(quoteForm);
    if (Object.keys(errs).length > 0) {
      setQuoteErrors(errs);
      return;
    }

    await runGuardedAction(async () => {
      const payload = {
        organizationId: quoteForm.organizationId ? Number(quoteForm.organizationId) : null,
        basePlanId: quoteForm.basePlanId ? Number(quoteForm.basePlanId) : null,
        customerName: quoteForm.customerName.trim() || null,
        contactEmail: quoteForm.contactEmail.trim() || null,
        branchCount: Number(quoteForm.branchCount),
        userCount: Number(quoteForm.userCount),
        billingCycle: quoteForm.billingCycle,
        selectedAddons: quoteForm.selectedAddons,
        discountPercent: Number(quoteForm.discountPercent) || 0,
        ...(editingQuote ? {} : { status: quoteForm.status }),
        notes: quoteForm.notes.trim() || null,
        ...(quoteForm.expiresAt ? { expiresAt: new Date(`${quoteForm.expiresAt}T23:59:59Z`).toISOString() } : {}),
      };

      const res = editingQuote
        ? await apiUpdateCustomPricingQuote(editingQuote.id, payload)
        : await apiCreateCustomPricingQuote(payload);

      setSaveBanner(
        res.success
          ? {
              ...res,
              message: editingQuote
                ? `Quote ${res.data?.quoteCode || editingQuote.quoteCode} updated.`
                : `Quote ${res.data?.quoteCode || ""} created.`,
            }
          : res
      );
      if (res.success) {
        setQuoteModalOpen(false);
        setEditingQuote(null);
        await load();
      }
    });
  };

  const handleConfirmQuoteStatus = async () => {
    if (!quoteStatusConfirm) return;
    const { quote, nextStatus } = quoteStatusConfirm;
    await runGuardedAction(async () => {
      const res = await apiSetCustomPricingQuoteStatus(quote.id, { status: nextStatus });
      setSaveBanner(
        res.success
          ? { ...res, message: `Quote ${quote.quoteCode} marked ${nextStatus}.` }
          : res
      );
      setQuoteStatusConfirm(null);
      if (res.success) {
        await load();
      }
    });
  };

  const openAssignQuoteToSubModal = (quote) => {
    setAssignQuoteTarget(quote);
    const matchedSub = quote.organizationId
      ? rawRows.find((s) => String(s.organizationId) === String(quote.organizationId))
      : rawRows[0];
    setAssignQuoteSubId(matchedSub ? String(matchedSub.id) : "");
  };

  const handleConfirmConvertQuote = async (e) => {
    e.preventDefault();
    if (!assignQuoteTarget || !assignQuoteSubId) return;
    await runGuardedAction(async () => {
      const res = await apiUpdateTenantSubscription(Number(assignQuoteSubId), {
        customPricingQuoteId: Number(assignQuoteTarget.id),
        billingCycle: assignQuoteTarget.billingCycle || "monthly",
      });
      setSaveBanner(
        res.success
          ? { ...res, message: `Quote ${assignQuoteTarget.quoteCode} converted to active subscription.` }
          : res
      );
      if (res.success) {
        setAssignQuoteTarget(null);
        setAssignQuoteSubId("");
        await load();
      }
    });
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
        {
          key: "enabledModules",
          label: "Enabled Modules",
          getValue: (r) => parseModulesList(r).join("; "),
        },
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
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openAssignModal(r)}>
            Upgrade / Downgrade
          </button>
        </div>
      ),
    },
  ];

  const quoteColumns = [
    { key: "quoteCode", label: "Quote Code", sortable: true },
    {
      key: "customerName",
      label: "Customer / Tenant",
      sortable: true,
      render: (q) => q.organizationName || q.customerName || "Unassigned Prospect",
    },
    {
      key: "limits",
      label: "Capacity",
      render: (q) => `${q.branchCount} br · ${q.userCount} usr (${q.billingCycle})`,
    },
    {
      key: "monthlyPriceInr",
      label: "Monthly / Annual",
      sortable: true,
      render: (q) =>
        `₹${Number(q.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo · ₹${Number(q.annualPriceInr || 0).toLocaleString("en-IN")}/yr`,
    },
    { key: "status", label: "Status", render: (q) => <SaStatusBadge status={q.status} /> },
    {
      key: "expiresAt",
      label: "Expires",
      render: (q) => (q.expiresAt ? toLocalYmd(q.expiresAt) : "—"),
    },
    {
      key: "actions",
      label: "Actions",
      render: (q) => {
        const st = String(q.status || "").toLowerCase();
        const isConverted = st === "converted";
        const canConvert = !isConverted && st !== "rejected" && st !== "expired" && rawRows.length > 0;
        return (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedQuoteDetails(q)}>
              Details
            </button>
            {!isConverted && (
              <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openEditQuoteModal(q)}>
                Edit
              </button>
            )}
            {(st === "draft" || st === "sent") && (
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                disabled={busy}
                onClick={() => setQuoteStatusConfirm({ quote: q, nextStatus: "Approved" })}
              >
                Approve
              </button>
            )}
            {canConvert && (
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                disabled={busy}
                onClick={() => openAssignQuoteToSubModal(q)}
              >
                Convert
              </button>
            )}
            {!isConverted && st !== "rejected" && (
              <button
                type="button"
                className="sa-btn sa-btn-danger"
                disabled={busy}
                onClick={() => setQuoteStatusConfirm({ quote: q, nextStatus: "Rejected" })}
              >
                Reject
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const calcBasePlan = planRows.find((p) => String(p.id) === String(calcBasePlanId));
  const calcPreview = computeAuthoritativePreview({
    baseMonthlyPrice: calcBasePlan?.monthlyPriceInr,
    branchCount: calcBranches,
    userCount: calcUsers,
    selectedAddons: calcSelectedFeatures,
    discountPercent: calcDiscountPercent,
  });

  const quoteFormBasePlan = planRows.find((p) => String(p.id) === String(quoteForm.basePlanId));
  const quoteFormPreview = computeAuthoritativePreview({
    baseMonthlyPrice: quoteFormBasePlan?.monthlyPriceInr,
    branchCount: quoteForm.branchCount,
    userCount: quoteForm.userCount,
    selectedAddons: quoteForm.selectedAddons,
    discountPercent: quoteForm.discountPercent,
  });

  const selectedPlanAnnualPreview = useMemo(() => {
    const monthly = Number(planForm.monthlyPriceInr) || 0;
    const discount = Math.max(0, Math.min(100, Number(planForm.annualDiscountPercent) || 0));
    return Math.round(Math.max(0, monthly * 12 * (1 - discount / 100)) * 100) / 100;
  }, [planForm.monthlyPriceInr, planForm.annualDiscountPercent]);

  const eligibleQuotesForSelectedSub = useMemo(() => {
    if (!selectedSub) return [];
    return quoteRows.filter((q) => {
      const st = String(q.status || "").toLowerCase();
      if (st === "rejected" || st === "expired" || st === "converted") return false;
      return !q.organizationId || String(q.organizationId) === String(selectedSub.organizationId);
    });
  }, [quoteRows, selectedSub]);

  const eligibleSubsForAssignQuote = useMemo(() => {
    if (!assignQuoteTarget) return [];
    if (!assignQuoteTarget.organizationId) return rawRows;
    return rawRows.filter((s) => String(s.organizationId) === String(assignQuoteTarget.organizationId));
  }, [assignQuoteTarget, rawRows]);

  const confirmPlanTargetName =
    assignMode === "quote"
      ? `quote ${quoteRows.find((q) => String(q.id) === String(targetQuoteId))?.quoteCode || `#${targetQuoteId}`}`
      : planRows.find((p) => p.planKey === targetPlanKey)?.planName || targetPlanKey;

  return (
    <div>
      <SaModuleHeader
        title="Subscription Management"
        subtitle="Manage live SaaS plan catalog, custom enterprise pricing quotes, feature entitlements, and tenant subscriptions."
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
            <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openCreateQuoteModal(true)}>
              Create Quote
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={openCreatePlanModal}>
              + New Plan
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

      {saveBanner && (
        <div
          className={`sa-banner ${saveBanner.success ? "sa-banner-success" : saveBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
          role="alert"
        >
          {saveBanner.success ? saveBanner.message || "Saved successfully." : saveBanner.error}
        </div>
      )}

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

      {/* Live Subscription Plan Catalog */}
      <section className="sa-card" style={{ marginBottom: 20 }} aria-label="Live subscription plan catalog">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>Subscription Plan Catalog</strong>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              Live plans from <code>/api/v1/super-admin/plans</code> with branch/user limits and module entitlements.
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <select
              className="sa-select"
              value={planStatusFilter}
              onChange={(e) => setPlanStatusFilter(e.target.value)}
              aria-label="Filter catalog plans by status"
            >
              <option value="all">All Plans ({planRows.length})</option>
              <option value="Active">Active Only</option>
              <option value="Inactive">Inactive Only</option>
            </select>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={openCreatePlanModal}>
              + Add Plan
            </button>
          </div>
        </div>

        <SaStateBanner
          loading={plansState.loading}
          integrationPending={plansState.res?.integrationPending}
          error={plansState.res && !plansState.res.success ? plansState.res.error : ""}
          endpoint={plansState.res?.endpoint}
          empty={plansState.res?.success && filteredPlans.length === 0}
          emptyMessage="No subscription plans found for the selected filter."
          onRetry={load}
        />

        {filteredPlans.length > 0 && (
          <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
            {filteredPlans.map((plan) => {
              const modules = parseModulesList(plan);
              return (
                <article key={plan.id || plan.planKey} className="sa-card" style={{ display: "grid", gap: 8 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                    <div>
                      <h2 style={{ margin: 0, fontSize: 15, fontWeight: 800 }}>{plan.planName}</h2>
                      <code style={{ fontSize: 11.5, color: "#94a3b8" }}>{plan.planKey}</code>
                    </div>
                    <SaStatusBadge status={plan.isActive === false ? "Inactive" : "Active"} />
                  </div>

                  <div style={{ fontSize: 13.5, fontWeight: 700, color: "#fbbf24" }}>
                    {plan.isCustom && Number(plan.monthlyPriceInr) === 0
                      ? "Custom Pricing"
                      : `₹${Number(plan.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo · ₹${Number(plan.annualPriceInr || 0).toLocaleString("en-IN")}/yr`}
                  </div>

                  <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
                    Limits: {plan.branchLimit} branch(es) · {plan.userLimit} users · {plan.trialDays}d trial
                  </div>

                  {plan.description && (
                    <div style={{ fontSize: 12, color: "#cbd5e1" }}>{plan.description}</div>
                  )}

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {modules.length > 0 ? (
                      modules.map((mod) => (
                        <span key={mod} className="sa-badge sa-badge-neutral" style={{ fontSize: 11 }}>
                          {mod}
                        </span>
                      ))
                    ) : (
                      <span style={{ fontSize: 12, color: "#94a3b8" }}>No module entitlements configured</span>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                    <button type="button" className="sa-btn sa-btn-secondary" onClick={() => openEditPlanModal(plan)}>
                      Edit
                    </button>
                    <button
                      type="button"
                      className={`sa-btn ${plan.isActive === false ? "sa-btn-primary" : "sa-btn-danger"}`}
                      disabled={busy}
                      onClick={() => setPlanStatusConfirm(plan)}
                    >
                      {plan.isActive === false ? "Activate" : "Deactivate"}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Authoritative Custom Pricing Estimator */}
      <section className="sa-card" style={{ marginBottom: 20 }} aria-label="Dynamic plan and price calculator">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>Dynamic Plan &amp; Price Calculator</strong>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              Matches server-side custom quote calculation (base tier + ₹800/extra branch + ₹40/extra user + add-ons - discount).
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 22, fontWeight: 800, color: "#6dc7d3" }}>
              ₹{calcPreview.monthlyTotal.toLocaleString("en-IN")}/mo
            </div>
            <div style={{ fontSize: 11.5, color: "#34d399" }}>
              ₹{calcPreview.annualTotal.toLocaleString("en-IN")}/yr
              {calcPreview.discountPercent > 0 ? ` (${calcPreview.discountPercent}% discount)` : ""}
            </div>
          </div>
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14, marginBottom: 14 }}>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-calc-base-plan">Base Plan (Optional)</label>
            <select
              id="sa-calc-base-plan"
              className="sa-select"
              value={calcBasePlanId}
              onChange={(e) => setCalcBasePlanId(e.target.value)}
            >
              <option value="">Default Custom Base (₹1,499/mo)</option>
              {activeCatalogPlans.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.planName} (₹{Number(p.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo)
                </option>
              ))}
            </select>
          </div>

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
                onClick={() => {
                  setCalcCycle("monthly");
                  if (calcDiscountPercent === "20") setCalcDiscountPercent("0");
                }}
              >
                Monthly
              </button>
              <button
                type="button"
                className={`sa-btn ${calcCycle === "annual" ? "sa-btn-primary" : "sa-btn-secondary"}`}
                onClick={() => {
                  setCalcCycle("annual");
                  if (calcDiscountPercent === "0") setCalcDiscountPercent("20");
                }}
              >
                Annual (-20%)
              </button>
            </div>
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-calc-discount">Discount (% max 50)</label>
            <input
              id="sa-calc-discount"
              type="number"
              min={0}
              max={50}
              className="sa-input"
              value={calcDiscountPercent}
              onChange={(e) => setCalcDiscountPercent(e.target.value)}
            />
          </div>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "space-between", alignItems: "center" }}>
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
          <button
            type="button"
            className="sa-btn sa-btn-primary"
            onClick={() => openCreateQuoteModal(true)}
          >
            Save Estimate as Quote
          </button>
        </div>
      </section>

      {/* Saved Custom Pricing Quotes */}
      <section className="sa-card" style={{ marginBottom: 20 }} aria-label="Custom pricing quotes">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>Custom Pricing Quotes</strong>
            <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 2 }}>
              Persisted enterprise quotes from <code>/api/v1/super-admin/custom-pricing</code>; approve and convert directly into tenant subscriptions.
            </div>
          </div>
          <select
            className="sa-select"
            value={quoteStatusFilter}
            onChange={(e) => setQuoteStatusFilter(e.target.value)}
            aria-label="Filter custom quotes by status"
          >
            <option value="all">All Quote Statuses</option>
            <option value="Draft">Draft</option>
            <option value="Sent">Sent</option>
            <option value="Approved">Approved</option>
            <option value="Converted">Converted</option>
            <option value="Rejected">Rejected</option>
            <option value="Expired">Expired</option>
          </select>
        </div>

        <SaStateBanner
          loading={quotesState.loading}
          integrationPending={quotesState.res?.integrationPending}
          error={quotesState.res && !quotesState.res.success ? quotesState.res.error : ""}
          endpoint={quotesState.res?.endpoint}
          onRetry={load}
        />

        <SaDataTable
          columns={quoteColumns}
          rows={quoteRows}
          rowKey={(q) => q.id || q.quoteCode}
          searchPlaceholder="Search quote code, customer, or tenant..."
          emptyMessage="No custom pricing quotes found."
        />
      </section>

      {/* Tenant Subscriptions */}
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

      {/* Subscription Details Modal */}
      <SaModal isOpen={Boolean(selectedDetails)} title="Subscription Details" onClose={() => setSelectedDetails(null)}>
        {selectedDetails && (() => {
          const modules = parseModulesList(selectedDetails);
          return (
            <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
              <div><strong>Subscription ID:</strong> #{selectedDetails.id}</div>
              <div><strong>Tenant / Organization:</strong> {selectedDetails.organizationName} (#{selectedDetails.organizationId})</div>
              <div><strong>Assigned Plan:</strong> {selectedDetails.planName} (<code>{selectedDetails.planKey}</code>)</div>
              <div><strong>Status:</strong> <SaStatusBadge status={selectedDetails.status} /></div>
              <div><strong>Trial Status:</strong> <SaStatusBadge status={selectedDetails.trialStatus || "None"} /></div>
              <div>
                <strong>Monthly / Annual Price:</strong>{" "}
                {selectedDetails.monthlyPriceInr !== undefined && selectedDetails.monthlyPriceInr !== null
                  ? `₹${Number(selectedDetails.monthlyPriceInr).toLocaleString("en-IN")}/mo`
                  : "Unavailable"}
                {selectedDetails.annualPriceInr !== undefined && selectedDetails.annualPriceInr !== null
                  ? ` · ₹${Number(selectedDetails.annualPriceInr).toLocaleString("en-IN")}/yr`
                  : ""}
              </div>
              <div><strong>Branch Limit:</strong> {selectedDetails.branchLimit ?? "Unavailable"}</div>
              <div><strong>User Limit:</strong> {selectedDetails.userLimit ?? "Unavailable"}</div>
              <div><strong>Expiry Date:</strong> {selectedDetails.expiresAt || "Unavailable"}</div>
              <div>
                <strong>Feature Entitlements:</strong>
                {modules.length > 0 ? (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                    {modules.map((m) => (
                      <span key={m} className="sa-badge sa-badge-active" style={{ fontSize: 12 }}>
                        {m}
                      </span>
                    ))}
                  </div>
                ) : (
                  <span style={{ color: "#94a3b8", marginLeft: 6 }}>No module entitlements assigned.</span>
                )}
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
                    openAssignModal(target);
                  }}
                >
                  Upgrade / Downgrade
                </button>
              </div>
            </div>
          );
        })()}
      </SaModal>

      {/* Change Tenant Subscription Plan / Apply Custom Quote Modal */}
      <SaModal isOpen={Boolean(selectedSub)} title="Change Tenant Subscription Plan" onClose={() => setSelectedSub(null)}>
        {selectedSub && (
          <form onSubmit={handlePlanFormSubmit} style={{ display: "grid", gap: 14 }}>
            <div style={{ fontSize: 14 }}>
              <strong>Tenant:</strong> {selectedSub.organizationName} (Current: {selectedSub.planName})
            </div>

            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className={`sa-btn ${assignMode === "plan" ? "sa-btn-primary" : "sa-btn-secondary"}`}
                onClick={() => setAssignMode("plan")}
              >
                Catalog Plan
              </button>
              <button
                type="button"
                className={`sa-btn ${assignMode === "quote" ? "sa-btn-primary" : "sa-btn-secondary"}`}
                disabled={eligibleQuotesForSelectedSub.length === 0}
                onClick={() => setAssignMode("quote")}
              >
                Convert Custom Quote ({eligibleQuotesForSelectedSub.length})
              </button>
            </div>

            {assignMode === "plan" ? (
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-sub-plan">Target Catalog Plan</label>
                <select
                  id="sa-sub-plan"
                  className="sa-select"
                  value={targetPlanKey}
                  onChange={(e) => setTargetPlanKey(e.target.value)}
                >
                  {activeCatalogPlans.length > 0 ? (
                    activeCatalogPlans.map((p) => (
                      <option key={p.id || p.planKey} value={p.planKey}>
                        {p.planName} ({p.branchLimit} br / {p.userLimit} usr · ₹{Number(p.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo)
                      </option>
                    ))
                  ) : (
                    <>
                      <option value="single-outlet">Single Outlet (single-outlet)</option>
                      <option value="growth-multi">Growth Multi-Branch (growth-multi)</option>
                      <option value="enterprise">Enterprise Chain (enterprise)</option>
                    </>
                  )}
                </select>
              </div>
            ) : (
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-sub-quote">Eligible Custom Pricing Quote</label>
                <select
                  id="sa-sub-quote"
                  className="sa-select"
                  value={targetQuoteId}
                  onChange={(e) => setTargetQuoteId(e.target.value)}
                >
                  {eligibleQuotesForSelectedSub.map((q) => (
                    <option key={q.id} value={String(q.id)}>
                      {q.quoteCode} — {q.branchCount} br / {q.userCount} usr · ₹{Number(q.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo ({q.status})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-sub-cycle">Billing Cycle</label>
              <select
                id="sa-sub-cycle"
                className="sa-select"
                value={targetBillingCycle}
                onChange={(e) => setTargetBillingCycle(e.target.value)}
              >
                <option value="monthly">Monthly (1 month period)</option>
                <option value="annual">Annual (1 year period)</option>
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
        message={`Update subscription for "${selectedSub?.organizationName}" using ${confirmPlanTargetName} (${targetBillingCycle})?`}
        confirmLabel="Confirm Plan Change"
        busy={busy}
        onCancel={() => setConfirmPlanOpen(false)}
        onConfirm={handleConfirmPlanChange}
      />

      {/* Create / Edit Subscription Plan Modal */}
      <SaModal
        isOpen={planModalOpen}
        title={editingPlan ? `Edit Plan: ${editingPlan.planName}` : "Create Subscription Plan"}
        onClose={() => setPlanModalOpen(false)}
      >
        <form onSubmit={handleSavePlan} style={{ display: "grid", gap: 12 }}>
          <div className="sa-form-grid">
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-name">Plan Name *</label>
              <input
                id="sa-plan-name"
                className="sa-input"
                value={planForm.planName}
                onChange={(e) => {
                  const val = e.target.value;
                  setPlanForm((p) => ({
                    ...p,
                    planName: val,
                    planKey: !planKeyTouched && !editingPlan ? slugifyPlanKey(val) : p.planKey,
                  }));
                }}
                placeholder="e.g. Cloud Kitchen Pro"
              />
              {planErrors.planName && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.planName}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-key">Plan Key *</label>
              <input
                id="sa-plan-key"
                className="sa-input"
                value={planForm.planKey}
                onChange={(e) => {
                  setPlanKeyTouched(true);
                  setPlanForm((p) => ({ ...p, planKey: e.target.value.toLowerCase() }));
                }}
                placeholder="e.g. cloud-kitchen-pro"
              />
              {planErrors.planKey && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.planKey}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-monthly">Monthly Price (₹)</label>
              <input
                id="sa-plan-monthly"
                type="number"
                min={0}
                step="0.01"
                className="sa-input"
                value={planForm.monthlyPriceInr}
                onChange={(e) => setPlanForm((p) => ({ ...p, monthlyPriceInr: e.target.value }))}
              />
              {planErrors.monthlyPriceInr && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.monthlyPriceInr}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-discount">Annual Discount (%)</label>
              <input
                id="sa-plan-discount"
                type="number"
                min={0}
                max={100}
                step="0.5"
                className="sa-input"
                value={planForm.annualDiscountPercent}
                onChange={(e) => setPlanForm((p) => ({ ...p, annualDiscountPercent: e.target.value }))}
              />
              {planErrors.annualDiscountPercent && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.annualDiscountPercent}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-annual">Annual Price Override (Optional)</label>
              <input
                id="sa-plan-annual"
                type="number"
                min={0}
                step="0.01"
                className="sa-input"
                value={planForm.annualPriceInr}
                onChange={(e) => setPlanForm((p) => ({ ...p, annualPriceInr: e.target.value }))}
                placeholder={`Auto: ₹${selectedPlanAnnualPreview.toLocaleString("en-IN")}`}
              />
              {planErrors.annualPriceInr && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.annualPriceInr}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-branches">Branch Limit *</label>
              <input
                id="sa-plan-branches"
                type="number"
                min={1}
                className="sa-input"
                value={planForm.branchLimit}
                onChange={(e) => setPlanForm((p) => ({ ...p, branchLimit: e.target.value }))}
              />
              {planErrors.branchLimit && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.branchLimit}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-users">User Limit *</label>
              <input
                id="sa-plan-users"
                type="number"
                min={1}
                className="sa-input"
                value={planForm.userLimit}
                onChange={(e) => setPlanForm((p) => ({ ...p, userLimit: e.target.value }))}
              />
              {planErrors.userLimit && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.userLimit}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-trial">Trial Days</label>
              <input
                id="sa-plan-trial"
                type="number"
                min={0}
                className="sa-input"
                value={planForm.trialDays}
                onChange={(e) => setPlanForm((p) => ({ ...p, trialDays: e.target.value }))}
              />
              {planErrors.trialDays && <span style={{ color: "#fca5a5", fontSize: 12 }}>{planErrors.trialDays}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-plan-order">Display Order</label>
              <input
                id="sa-plan-order"
                type="number"
                className="sa-input"
                value={planForm.displayOrder}
                onChange={(e) => setPlanForm((p) => ({ ...p, displayOrder: e.target.value }))}
              />
            </div>

            <div className="sa-field sa-field-full">
              <label className="sa-label" htmlFor="sa-plan-desc">Description</label>
              <input
                id="sa-plan-desc"
                className="sa-input"
                value={planForm.description}
                onChange={(e) => setPlanForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Concise description of target hospitality tier"
              />
            </div>

            <div className="sa-field sa-field-full">
              <span className="sa-label">Enabled Module Entitlements</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {Array.from(new Set([...STANDARD_MODULES, ...planForm.enabledModules])).map((mod) => {
                  const selected = planForm.enabledModules.includes(mod);
                  return (
                    <button
                      key={mod}
                      type="button"
                      className={`sa-btn ${selected ? "sa-btn-primary" : "sa-btn-secondary"}`}
                      style={{ fontSize: 12 }}
                      onClick={() => togglePlanModule(mod)}
                    >
                      {selected ? "✓ " : "+ "}
                      {mod}
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <input
                  className="sa-input"
                  value={customModuleInput}
                  onChange={(e) => setCustomModuleInput(e.target.value)}
                  placeholder="Add custom module key..."
                  aria-label="Add custom module key"
                />
                <button type="button" className="sa-btn sa-btn-secondary" onClick={handleAddCustomModule}>
                  Add
                </button>
              </div>
            </div>

            <div className="sa-field sa-field-full" style={{ display: "flex", flexDirection: "row", gap: 18, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={planForm.isActive}
                  onChange={(e) => setPlanForm((p) => ({ ...p, isActive: e.target.checked }))}
                />
                Active in Plan Catalog
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={planForm.isCustom}
                  onChange={(e) => setPlanForm((p) => ({ ...p, isCustom: e.target.checked }))}
                />
                Custom Enterprise Tier
              </label>
            </div>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setPlanModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
              {busy ? "Saving..." : editingPlan ? "Update Plan" : "Create Plan"}
            </button>
          </div>
        </form>
      </SaModal>

      <SaConfirmDialog
        isOpen={Boolean(planStatusConfirm)}
        title={planStatusConfirm?.isActive ? "Deactivate Subscription Plan" : "Activate Subscription Plan"}
        message={`${planStatusConfirm?.isActive ? "Deactivate" : "Activate"} plan "${planStatusConfirm?.planName}" (${planStatusConfirm?.planKey})?`}
        confirmLabel={planStatusConfirm?.isActive ? "Deactivate" : "Activate"}
        danger={Boolean(planStatusConfirm?.isActive)}
        busy={busy}
        onCancel={() => setPlanStatusConfirm(null)}
        onConfirm={handleConfirmPlanStatus}
      />

      {/* Create / Edit Custom Pricing Quote Modal */}
      <SaModal
        isOpen={quoteModalOpen}
        title={editingQuote ? `Edit Quote: ${editingQuote.quoteCode}` : "Create Custom Pricing Quote"}
        onClose={() => setQuoteModalOpen(false)}
      >
        <form onSubmit={handleSaveQuote} style={{ display: "grid", gap: 12 }}>
          <div className="sa-form-grid">
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-org">Tenant Organization (Optional)</label>
              <select
                id="sa-custom-org"
                className="sa-select"
                value={quoteForm.organizationId}
                onChange={(e) => handleQuoteOrgSelect(e.target.value)}
              >
                <option value="">Unassigned / Prospect</option>
                {tenantsList.map((t) => {
                  const oid = t.organizationId ?? t.id;
                  return (
                    <option key={oid} value={String(oid)}>
                      {t.organizationName} (#{oid})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-base-plan">Base Plan (Optional)</label>
              <select
                id="sa-custom-base-plan"
                className="sa-select"
                value={quoteForm.basePlanId}
                onChange={(e) => setQuoteForm((p) => ({ ...p, basePlanId: e.target.value }))}
              >
                <option value="">Default Custom Base (₹1,499/mo)</option>
                {activeCatalogPlans.map((p) => (
                  <option key={p.id} value={String(p.id)}>
                    {p.planName} (₹{Number(p.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo)
                  </option>
                ))}
              </select>
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-name">Customer / Contact Name</label>
              <input
                id="sa-custom-name"
                className="sa-input"
                value={quoteForm.customerName}
                onChange={(e) => setQuoteForm((p) => ({ ...p, customerName: e.target.value }))}
                placeholder="e.g. Spice Route Hospitality"
              />
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-email">Contact Email</label>
              <input
                id="sa-custom-email"
                type="email"
                className="sa-input"
                value={quoteForm.contactEmail}
                onChange={(e) => setQuoteForm((p) => ({ ...p, contactEmail: e.target.value }))}
                placeholder="owner@restaurant.com"
              />
              {quoteErrors.contactEmail && <span style={{ color: "#fca5a5", fontSize: 12 }}>{quoteErrors.contactEmail}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-branches">Branch Count *</label>
              <input
                id="sa-custom-branches"
                type="number"
                min={1}
                max={1000}
                className="sa-input"
                value={quoteForm.branchCount}
                onChange={(e) => setQuoteForm((p) => ({ ...p, branchCount: e.target.value }))}
              />
              {quoteErrors.branchCount && <span style={{ color: "#fca5a5", fontSize: 12 }}>{quoteErrors.branchCount}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-users">User Count *</label>
              <input
                id="sa-custom-users"
                type="number"
                min={1}
                max={10000}
                className="sa-input"
                value={quoteForm.userCount}
                onChange={(e) => setQuoteForm((p) => ({ ...p, userCount: e.target.value }))}
              />
              {quoteErrors.userCount && <span style={{ color: "#fca5a5", fontSize: 12 }}>{quoteErrors.userCount}</span>}
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-cycle">Billing Cycle</label>
              <select
                id="sa-custom-cycle"
                className="sa-select"
                value={quoteForm.billingCycle}
                onChange={(e) => setQuoteForm((p) => ({ ...p, billingCycle: e.target.value }))}
              >
                <option value="monthly">Monthly</option>
                <option value="annual">Annual</option>
              </select>
            </div>

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-discount">Discount (% max 50)</label>
              <input
                id="sa-custom-discount"
                type="number"
                min={0}
                max={50}
                step="0.5"
                className="sa-input"
                value={quoteForm.discountPercent}
                onChange={(e) => setQuoteForm((p) => ({ ...p, discountPercent: e.target.value }))}
              />
              {quoteErrors.discountPercent && <span style={{ color: "#fca5a5", fontSize: 12 }}>{quoteErrors.discountPercent}</span>}
            </div>

            {!editingQuote && (
              <div className="sa-field">
                <label className="sa-label" htmlFor="sa-custom-status">Initial Status</label>
                <select
                  id="sa-custom-status"
                  className="sa-select"
                  value={quoteForm.status}
                  onChange={(e) => setQuoteForm((p) => ({ ...p, status: e.target.value }))}
                >
                  <option value="Draft">Draft</option>
                  <option value="Sent">Sent</option>
                  <option value="Approved">Approved</option>
                </select>
              </div>
            )}

            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-custom-expires">Quote Expiry Date</label>
              <input
                id="sa-custom-expires"
                type="date"
                className="sa-input"
                value={quoteForm.expiresAt}
                onChange={(e) => setQuoteForm((p) => ({ ...p, expiresAt: e.target.value }))}
              />
            </div>

            <div className="sa-field sa-field-full">
              <span className="sa-label">Selected Add-ons</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {CALC_FEATURES.map((feat) => {
                  const selected = quoteForm.selectedAddons.includes(feat.id);
                  return (
                    <button
                      key={feat.id}
                      type="button"
                      className={`sa-btn ${selected ? "sa-btn-primary" : "sa-btn-secondary"}`}
                      style={{ fontSize: 12 }}
                      onClick={() =>
                        setQuoteForm((p) => ({
                          ...p,
                          selectedAddons: selected
                            ? p.selectedAddons.filter((id) => id !== feat.id)
                            : [...p.selectedAddons, feat.id],
                        }))
                      }
                    >
                      {selected ? "✓ " : "+ "}
                      {feat.label} (₹{feat.price})
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="sa-field sa-field-full">
              <label className="sa-label" htmlFor="sa-custom-notes">Notes</label>
              <textarea
                id="sa-custom-notes"
                className="sa-textarea"
                value={quoteForm.notes}
                onChange={(e) => setQuoteForm((p) => ({ ...p, notes: e.target.value }))}
                placeholder="Commercial terms or onboarding notes..."
              />
            </div>
          </div>

          <div className="sa-card" style={{ padding: 12, fontSize: 13 }}>
            <strong>Estimated Quote Breakdown:</strong>{" "}
            Base ₹{quoteFormPreview.basePrice.toLocaleString("en-IN")} + Extra Branches ₹
            {quoteFormPreview.extraBranchesCost.toLocaleString("en-IN")} + Extra Users ₹
            {quoteFormPreview.extraUsersCost.toLocaleString("en-IN")} + Add-ons ₹
            {quoteFormPreview.addonsCost.toLocaleString("en-IN")} (-{quoteFormPreview.discountPercent}%) ={" "}
            <strong style={{ color: "#6dc7d3" }}>
              ₹{quoteFormPreview.monthlyTotal.toLocaleString("en-IN")}/mo · ₹
              {quoteFormPreview.annualTotal.toLocaleString("en-IN")}/yr
            </strong>
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setQuoteModalOpen(false)}>
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
              {busy ? "Saving..." : editingQuote ? "Update Quote" : "Save Quote"}
            </button>
          </div>
        </form>
      </SaModal>

      {/* Quote Details Modal */}
      <SaModal
        isOpen={Boolean(selectedQuoteDetails)}
        title={`Quote Details: ${selectedQuoteDetails?.quoteCode || ""}`}
        onClose={() => setSelectedQuoteDetails(null)}
      >
        {selectedQuoteDetails && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Quote Code:</strong> <code>{selectedQuoteDetails.quoteCode}</code></div>
            <div><strong>Customer / Tenant:</strong> {selectedQuoteDetails.organizationName || selectedQuoteDetails.customerName || "Unassigned"}</div>
            <div><strong>Contact Email:</strong> {selectedQuoteDetails.contactEmail || "—"}</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selectedQuoteDetails.status} /></div>
            <div><strong>Capacity:</strong> {selectedQuoteDetails.branchCount} branch(es) · {selectedQuoteDetails.userCount} users · {selectedQuoteDetails.billingCycle}</div>
            <div>
              <strong>Breakdown:</strong> Base ₹{Number(selectedQuoteDetails.basePriceInr || 0).toLocaleString("en-IN")} + Branches ₹
              {Number(selectedQuoteDetails.extraBranchesCostInr || 0).toLocaleString("en-IN")} + Users ₹
              {Number(selectedQuoteDetails.extraUsersCostInr || 0).toLocaleString("en-IN")} + Add-ons ₹
              {Number(selectedQuoteDetails.addonsCostInr || 0).toLocaleString("en-IN")} (Discount {selectedQuoteDetails.discountPercent}%)
            </div>
            <div>
              <strong>Final Totals:</strong> ₹{Number(selectedQuoteDetails.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo · ₹
              {Number(selectedQuoteDetails.annualPriceInr || 0).toLocaleString("en-IN")}/yr
            </div>
            <div><strong>Selected Add-ons:</strong> {(selectedQuoteDetails.selectedAddons || []).join(", ") || "None"}</div>
            <div><strong>Expires:</strong> {selectedQuoteDetails.expiresAt ? toLocalYmd(selectedQuoteDetails.expiresAt) : "—"}</div>
            <div><strong>Notes:</strong> {selectedQuoteDetails.notes || "—"}</div>
          </div>
        )}
      </SaModal>

      <SaConfirmDialog
        isOpen={Boolean(quoteStatusConfirm)}
        title={`${quoteStatusConfirm?.nextStatus} Custom Pricing Quote`}
        message={`Mark quote "${quoteStatusConfirm?.quote?.quoteCode}" as ${quoteStatusConfirm?.nextStatus}?`}
        confirmLabel={quoteStatusConfirm?.nextStatus || "Confirm"}
        danger={quoteStatusConfirm?.nextStatus === "Rejected"}
        busy={busy}
        onCancel={() => setQuoteStatusConfirm(null)}
        onConfirm={handleConfirmQuoteStatus}
      />

      {/* Convert Quote -> Tenant Subscription Modal */}
      <SaModal
        isOpen={Boolean(assignQuoteTarget)}
        title={`Convert Quote ${assignQuoteTarget?.quoteCode || ""}`}
        onClose={() => setAssignQuoteTarget(null)}
      >
        {assignQuoteTarget && (
          <form onSubmit={handleConfirmConvertQuote} style={{ display: "grid", gap: 14 }}>
            <div style={{ fontSize: 13.5 }}>
              Convert quote <strong>{assignQuoteTarget.quoteCode}</strong> (₹
              {Number(assignQuoteTarget.monthlyPriceInr || 0).toLocaleString("en-IN")}/mo ·{" "}
              {assignQuoteTarget.branchCount} br / {assignQuoteTarget.userCount} usr) to an active tenant subscription.
            </div>
            <div className="sa-field">
              <label className="sa-label" htmlFor="sa-convert-sub-select">Target Tenant Subscription</label>
              <select
                id="sa-convert-sub-select"
                className="sa-select"
                value={assignQuoteSubId}
                onChange={(e) => setAssignQuoteSubId(e.target.value)}
                required
              >
                <option value="">Select a tenant subscription...</option>
                {eligibleSubsForAssignQuote.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.organizationName} (Current: {s.planName} · {s.status})
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setAssignQuoteTarget(null)}>
                Cancel
              </button>
              <button type="submit" className="sa-btn sa-btn-primary" disabled={busy || !assignQuoteSubId}>
                {busy ? "Converting..." : "Convert to Subscription"}
              </button>
            </div>
          </form>
        )}
      </SaModal>
    </div>
  );
}
