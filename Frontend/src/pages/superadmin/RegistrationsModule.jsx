import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiApproveRegistration,
  apiGetRegistrations,
  apiRejectRegistration,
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

function normalizeStatus(status) {
  return String(status || "").trim().toLowerCase();
}

function extractProvisioningInfo(reg, approvalData = null) {
  const registrationId = approvalData?.registrationId ?? reg?.id ?? null;
  const organizationId = approvalData?.organizationId ?? reg?.provisionedOrganizationId ?? reg?.organizationId ?? null;
  const tenantId = approvalData?.tenantId ?? reg?.tenantId ?? null;
  const restaurantId = approvalData?.restaurantId ?? reg?.provisionedRestaurantId ?? reg?.restaurantId ?? null;
  const branchId = approvalData?.branchId ?? reg?.provisionedBranchId ?? reg?.branchId ?? null;
  const userId = approvalData?.ownerUserId ?? approvalData?.userId ?? reg?.ownerUserId ?? reg?.userId ?? null;
  const subscriptionId = approvalData?.subscriptionId ?? reg?.subscriptionId ?? null;
  const status = approvalData?.status ?? reg?.status ?? "";
  const reviewedAt = approvalData?.reviewedAt ?? reg?.reviewedAt ?? null;
  const reviewedByUserId = approvalData?.reviewedByUserId ?? reg?.reviewedByUserId ?? null;

  const hasAnyProvisioningId = Boolean(
    organizationId || tenantId || restaurantId || branchId || userId || subscriptionId
  );

  return {
    registrationId,
    organizationId,
    tenantId,
    restaurantId,
    branchId,
    userId,
    subscriptionId,
    status,
    reviewedAt,
    reviewedByUserId,
    hasAnyProvisioningId,
  };
}

function buildOnboardingStages(reg, info) {
  const st = normalizeStatus(info.status || reg?.status);
  const isRejected = st.includes("reject") || st.includes("declin");
  const isApproved = st.includes("approv") || st === "active";
  const isReviewed = isApproved || isRejected || Boolean(info.reviewedAt || info.reviewedByUserId);

  const stageState = (verified) => {
    if (isRejected) return "Stopped";
    if (!isApproved) return "Pending";
    return verified ? "Completed" : "Not Verified";
  };

  const stages = [
    { label: "1. Registration Submitted", state: "Completed" },
    { label: "2. Registration Reviewed", state: isReviewed ? "Completed" : "Pending" },
    { label: "3. Registration Approved", state: isRejected ? "Rejected" : isApproved ? "Completed" : "Pending" },
    { label: "4. Tenant Provisioning", state: stageState(Boolean(info.organizationId || info.tenantId)) },
    { label: "5. Restaurant / Brand Setup", state: stageState(Boolean(info.restaurantId)) },
    { label: "6. Admin User Setup", state: stageState(Boolean(info.userId)) },
    { label: "7. Branch Setup", state: stageState(Boolean(info.branchId)) },
    { label: "8. Subscription Assignment", state: stageState(Boolean(info.subscriptionId)) },
  ];

  const allVerified = stages.every((s) => s.state === "Completed");
  stages.push({
    label: "9. Onboarding Completed",
    state: isRejected ? "Stopped" : !isApproved ? "Pending" : allVerified ? "Completed" : "Not Verified",
  });

  return { stages, isApproved, isRejected };
}

function OnboardingProgressSection({ reg, info, onNavigateModule }) {
  const { stages, isApproved, isRejected } = buildOnboardingStages(reg, info);

  const shortcuts = isApproved && !isRejected && typeof onNavigateModule === "function"
    ? [
        (info.organizationId || info.tenantId) && {
          label: "View Tenant",
          action: () => onNavigateModule("tenants", { tenantId: info.tenantId || info.organizationId }),
        },
        (info.branchId || info.restaurantId) && {
          label: "Manage Branches",
          action: () => onNavigateModule("branches", { branchId: info.branchId, restaurantId: info.restaurantId }),
        },
        info.userId && {
          label: "Manage Admin Users",
          action: () => onNavigateModule("users", { userId: info.userId }),
        },
        info.subscriptionId && {
          label: "Manage Subscription",
          action: () => onNavigateModule("subscriptions", { subscriptionId: info.subscriptionId }),
        },
      ].filter(Boolean)
    : [];

  return (
    <div style={{ display: "grid", gap: 12, marginTop: 4 }}>
      <div style={{ borderTop: "1px solid rgba(148, 163, 184, 0.2)", paddingTop: 12 }}>
        <strong style={{ fontSize: 13.5, display: "block", marginBottom: 8 }}>Provisioned Identifiers</strong>
        {!info.hasAnyProvisioningId ? (
          <div style={{ fontSize: 13, color: "#94a3b8" }}>
            {isApproved
              ? "Registration approved. Provisioning details are not available in the approval response."
              : "Provisioning identifiers are not available yet."}
          </div>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8, fontSize: 13 }}>
            {info.registrationId && <div><strong>Registration ID:</strong> #{info.registrationId}</div>}
            {info.organizationId && <div><strong>Organization ID:</strong> #{info.organizationId}</div>}
            {info.tenantId && <div><strong>Tenant ID:</strong> #{info.tenantId}</div>}
            {info.restaurantId && <div><strong>Restaurant ID:</strong> #{info.restaurantId}</div>}
            {info.branchId && <div><strong>Branch ID:</strong> #{info.branchId}</div>}
            {info.userId && <div><strong>Owner / User ID:</strong> #{info.userId}</div>}
            {info.subscriptionId && <div><strong>Subscription ID:</strong> #{info.subscriptionId}</div>}
          </div>
        )}
      </div>

      <div style={{ borderTop: "1px solid rgba(148, 163, 184, 0.2)", paddingTop: 12 }}>
        <strong style={{ fontSize: 13.5, display: "block", marginBottom: 8 }}>Onboarding Progress</strong>
        <div style={{ display: "grid", gap: 6 }}>
          {stages.map((stage) => (
            <div
              key={stage.label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 8,
                padding: "6px 10px",
                borderRadius: 8,
                background: "rgba(15, 23, 42, 0.45)",
                border: "1px solid rgba(148, 163, 184, 0.14)",
                fontSize: 13,
              }}
            >
              <span>{stage.label}</span>
              <SaStatusBadge status={stage.state} />
            </div>
          ))}
        </div>
      </div>

      {shortcuts.length > 0 && (
        <div style={{ borderTop: "1px solid rgba(148, 163, 184, 0.2)", paddingTop: 12 }}>
          <strong style={{ fontSize: 13.5, display: "block", marginBottom: 8 }}>Related Modules</strong>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {shortcuts.map((sc) => (
              <button key={sc.label} type="button" className="sa-btn sa-btn-secondary" onClick={sc.action}>
                {sc.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default function RegistrationsModule({ focusContext = null, onClearFocus, onNavigateModule }) {
  const [tab, setTab] = useState("Pending");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [state, setState] = useState({ loading: true, res: null });
  const [selected, setSelected] = useState(null);
  const [approveTarget, setApproveTarget] = useState(null);
  const [rejectTarget, setRejectTarget] = useState(null);
  const [approvalResult, setApprovalResult] = useState(null);
  const [approvalById, setApprovalById] = useState({});
  const [actionBanner, setActionBanner] = useState(null);
  const [refreshWarning, setRefreshWarning] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetRegistrations({ status: tab });
    setState({ loading: false, res });
    return res;
  }, [tab]);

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

  useEffect(() => {
    const targetRegId = focusContext?.registrationId;
    if (!targetRegId || state.loading || rows.length === 0) return;
    const match = rows.find((r) => String(r.id) === String(targetRegId));
    if (match) {
      setSelected(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, rows, onClearFocus]);

  const filteredRows = useMemo(
    () => filterRowsByDateRange(rows, (r) => r.createdAt, dateRange).rows,
    [rows, dateRange]
  );

  const handleExportCsv = () => {
    downloadCsv({
      filename: `pirnav-registrations-${tab.toLowerCase()}-${toLocalYmd(new Date())}.csv`,
      columns: [
        { key: "id", label: "Registration ID" },
        { key: "organizationName", label: "Organization" },
        { key: "restaurantName", label: "Restaurant" },
        { key: "ownerName", label: "Owner" },
        { key: "email", label: "Email" },
        { key: "status", label: "Status" },
        { key: "createdAt", label: "Submitted Date", getValue: (r) => toLocalYmd(r.createdAt) },
      ],
      rows: filteredRows,
    });
  };

  const handleApprove = async () => {
    if (!approveTarget || busy) return;
    const targetStatus = normalizeStatus(approveTarget.status);
    if (!targetStatus.includes("pending")) {
      setActionBanner({ success: false, error: `Registration #${approveTarget.id} is already ${approveTarget.status}.` });
      setApproveTarget(null);
      return;
    }

    setBusy(true);
    setActionBanner(null);
    setRefreshWarning("");
    try {
      const res = await apiApproveRegistration(approveTarget.id);
      if (!res.success) {
        setActionBanner(res);
        return;
      }

      const approvalData = res.data && typeof res.data === "object" ? res.data : {};
      const info = extractProvisioningInfo(approveTarget, approvalData);
      setApprovalById((prev) => ({ ...prev, [approveTarget.id]: approvalData }));
      setApprovalResult({ reg: approveTarget, info });
      setActionBanner({ success: true, message: "Registration approved." });
      setApproveTarget(null);

      const refreshRes = await load();
      if (!refreshRes?.success) {
        setRefreshWarning("Registration was approved, but refreshing the registration list failed. Click Refresh to sync.");
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReject = async (reason) => {
    if (!rejectTarget || busy) return;
    const targetStatus = normalizeStatus(rejectTarget.status);
    if (!targetStatus.includes("pending")) {
      setActionBanner({ success: false, error: `Registration #${rejectTarget.id} is already ${rejectTarget.status}.` });
      setRejectTarget(null);
      return;
    }

    setBusy(true);
    setActionBanner(null);
    setRefreshWarning("");
    try {
      const res = await apiRejectRegistration(rejectTarget.id, reason);
      if (!res.success) {
        setActionBanner(res);
        return;
      }
      setActionBanner({ success: true, message: "Registration rejected." });
      setRejectTarget(null);

      const refreshRes = await load();
      if (!refreshRes?.success) {
        setRefreshWarning("Registration was rejected, but refreshing the registration list failed. Click Refresh to sync.");
      }
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: "organizationName", label: "Organization", sortable: true },
    { key: "restaurantName", label: "Restaurant", sortable: true },
    { key: "branchName", label: "Primary Branch" },
    { key: "ownerName", label: "Owner" },
    { key: "city", label: "City", sortable: true },
    { key: "status", label: "Status", render: (r) => <SaStatusBadge status={r.status} /> },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelected(r)}>
            Details
          </button>
          {normalizeStatus(r.status).includes("pending") && (
            <>
              <button
                type="button"
                className="sa-btn sa-btn-primary"
                disabled={busy}
                onClick={() => setApproveTarget(r)}
              >
                Approve
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-danger"
                disabled={busy}
                onClick={() => setRejectTarget(r)}
              >
                Reject
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  const selectedInfo = selected ? extractProvisioningInfo(selected, approvalById[selected.id]) : null;

  return (
    <div>
      <SaModuleHeader
        title="Restaurant Registration Approvals"
        subtitle="Review incoming restaurant onboarding requests, verify GSTIN/details, and approve or reject with audit reason."
        actions={
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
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
            {["Pending", "Approved", "Rejected"].map((t) => (
              <button
                key={t}
                type="button"
                className={`sa-btn ${tab === t ? "sa-btn-primary" : "sa-btn-secondary"}`}
                onClick={() => setTab(t)}
              >
                {t}
              </button>
            ))}
          </div>
        }
      />

      {actionBanner && !actionBanner.success && (
        <div className={`sa-banner ${actionBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`} role="alert">
          {actionBanner.error}
        </div>
      )}

      {actionBanner?.success && (
        <div className="sa-banner sa-banner-success" role="status">
          {actionBanner.message || "Registration status updated successfully."}
        </div>
      )}

      {refreshWarning && (
        <div className="sa-banner sa-banner-pending" role="status">
          {refreshWarning}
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
        searchPlaceholder="Search registrations..."
        filters={
          <SaDateRangeFilter
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            onChange={setDateRange}
            scopeLabel="Client-side filter on Submitted Date"
            ariaLabel="Filter registrations by submitted date"
          />
        }
      />

      <SaModal isOpen={Boolean(selected)} title="Registration Details" onClose={() => setSelected(null)}>
        {selected && selectedInfo && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Registration Ref:</strong> #{selected.id}</div>
            <div><strong>Organization:</strong> {selected.organizationName}</div>
            <div><strong>Restaurant:</strong> {selected.restaurantName}</div>
            <div><strong>Branch:</strong> {selected.branchName}</div>
            <div><strong>Owner:</strong> {selected.ownerName} ({selected.email}, {selected.phone})</div>
            <div><strong>City &amp; Address:</strong> {selected.city} — {selected.address}</div>
            <div><strong>GSTIN:</strong> {selected.gstin || "Not provided"}</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selected.status} /></div>
            {selected.rejectionReason && <div><strong>Rejection Reason:</strong> {selected.rejectionReason}</div>}
            <OnboardingProgressSection
              reg={selected}
              info={selectedInfo}
              onNavigateModule={(mod, ctx) => {
                setSelected(null);
                onNavigateModule?.(mod, ctx);
              }}
            />
          </div>
        )}
      </SaModal>

      <SaModal
        isOpen={Boolean(approvalResult)}
        title="Registration Approved"
        onClose={() => setApprovalResult(null)}
      >
        {approvalResult && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div className="sa-banner sa-banner-success" style={{ marginBottom: 4 }}>
              {approvalResult.info.hasAnyProvisioningId
                ? "Registration approved. Review the provisioned details and onboarding status below."
                : "Registration approved. Provisioning details are not available in the approval response."}
            </div>
            <div><strong>Registration Reference:</strong> #{approvalResult.info.registrationId}</div>
            <div><strong>Organization Name:</strong> {approvalResult.reg.organizationName}</div>
            <div><strong>Restaurant Name:</strong> {approvalResult.reg.restaurantName}</div>
            <div><strong>Owner Name:</strong> {approvalResult.reg.ownerName}</div>
            <div><strong>Approval Status:</strong> <SaStatusBadge status={approvalResult.info.status || "Approved"} /></div>
            <OnboardingProgressSection
              reg={approvalResult.reg}
              info={approvalResult.info}
              onNavigateModule={(mod, ctx) => {
                setApprovalResult(null);
                onNavigateModule?.(mod, ctx);
              }}
            />
          </div>
        )}
      </SaModal>

      <SaConfirmDialog
        isOpen={Boolean(approveTarget)}
        title="Confirm Registration Approval"
        message={`Approve "${approveTarget?.restaurantName}" (${approveTarget?.organizationName}) and provision their tenant & branch?`}
        confirmLabel="Approve Registration"
        busy={busy}
        onCancel={() => setApproveTarget(null)}
        onConfirm={handleApprove}
      />

      <SaConfirmDialog
        isOpen={Boolean(rejectTarget)}
        title="Reject Registration"
        message={`Provide a mandatory rejection reason for "${rejectTarget?.restaurantName}".`}
        confirmLabel="Reject Registration"
        danger
        requireReason
        reasonLabel="Mandatory Rejection Reason *"
        busy={busy}
        onCancel={() => setRejectTarget(null)}
        onConfirm={handleReject}
      />
    </div>
  );
}
