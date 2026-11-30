import React, { useCallback, useEffect, useMemo, useState } from "react";
import { apiGetSaasBillingInvoices } from "../../api/superAdminApi";
import SaDateRangeFilter from "../../components/superadmin/SaDateRangeFilter";
import { downloadCsv, filterRowsByDateRange, toLocalYmd } from "../../utils/superAdminExport";
import {
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

function isExcludedInvoiceStatus(status) {
  const s = String(status || "").trim().toLowerCase();
  return s === "cancelled" || s === "canceled" || s === "void";
}

export default function BillingModule({ focusContext = null, onClearFocus }) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [orgFilterId, setOrgFilterId] = useState(null);
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [state, setState] = useState({ loading: true, res: null });
  const [selectedInvoice, setSelectedInvoice] = useState(null);

  useEffect(() => {
    if (focusContext?.organizationId) {
      setOrgFilterId(String(focusContext.organizationId));
    }
    if (!focusContext?.invoiceId && focusContext?.organizationId) {
      onClearFocus?.();
    }
  }, [focusContext, onClearFocus]);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetSaasBillingInvoices({ status: statusFilter });
    setState({ loading: false, res });
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const data = state.res?.success ? state.res.data : null;
  const rawRows = useMemo(
    () => (Array.isArray(data) ? data : Array.isArray(data?.items) ? data.items : []),
    [data]
  );

  useEffect(() => {
    const targetInvoiceId = focusContext?.invoiceId;
    if (!targetInvoiceId || state.loading || rawRows.length === 0) return;
    const match = rawRows.find((r) => String(r.id) === String(targetInvoiceId));
    if (match) {
      setSelectedInvoice(match);
    }
    onClearFocus?.();
  }, [focusContext, state.loading, rawRows, onClearFocus]);
  const summary = data?.summary || null;

  const filteredRows = useMemo(() => {
    const byOrg = orgFilterId
      ? rawRows.filter((r) => r.organizationId !== undefined && r.organizationId !== null && String(r.organizationId) === String(orgFilterId))
      : rawRows;
    return filterRowsByDateRange(byOrg, (r) => r.dueDate || r.invoiceDate || r.createdAt, dateRange).rows;
  }, [rawRows, orgFilterId, dateRange]);

  const financials = useMemo(() => {
    if (!state.res?.success) return null;
    const isFiltered = Boolean(orgFilterId) || (dateRange.preset !== "all" && !dateRange.error);
    const validRows = filteredRows.filter((r) => !isExcludedInvoiceStatus(r.status));
    const collectedRevenue = validRows
      .filter((r) => String(r.status || "").trim().toLowerCase() === "paid")
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    const totalBilledFiltered = validRows.reduce((sum, r) => sum + Number(r.amount || 0), 0);

    return {
      totalBilled: !isFiltered && statusFilter === "all" && summary?.totalBilled !== undefined
        ? Number(summary.totalBilled)
        : totalBilledFiltered,
      collectedRevenue,
      paidCount: isFiltered
        ? validRows.filter((r) => String(r.status || "").toLowerCase() === "paid").length
        : summary?.paidCount ?? validRows.filter((r) => String(r.status || "").toLowerCase() === "paid").length,
      pendingCount: isFiltered
        ? validRows.filter((r) => String(r.status || "").toLowerCase() === "pending").length
        : summary?.pendingCount ?? validRows.filter((r) => String(r.status || "").toLowerCase() === "pending").length,
      overdueCount: isFiltered
        ? validRows.filter((r) => String(r.status || "").toLowerCase() === "overdue").length
        : summary?.overdueCount ?? validRows.filter((r) => String(r.status || "").toLowerCase() === "overdue").length,
    };
  }, [state.res?.success, filteredRows, summary, statusFilter, dateRange, orgFilterId]);

  const handleExportCsv = () => {
    downloadCsv({
      filename: `pirnav-saas-billing-${toLocalYmd(new Date())}.csv`,
      columns: [
        { key: "invoiceNumber", label: "Invoice Number" },
        { key: "organizationId", label: "Organization / Tenant ID" },
        { key: "organizationName", label: "Tenant" },
        { key: "planName", label: "Plan" },
        { key: "dueDate", label: "Invoice / Due Date", getValue: (r) => r.dueDate || r.invoiceDate || "" },
        { key: "amount", label: "Amount (INR)", getValue: (r) => Number(r.amount || 0).toFixed(2) },
        { key: "status", label: "Payment Status" },
        { key: "paymentReference", label: "Payment Reference" },
      ],
      rows: filteredRows,
    });
  };

  const columns = [
    { key: "invoiceNumber", label: "SaaS Invoice #", sortable: true },
    { key: "organizationName", label: "Tenant Organization", sortable: true },
    { key: "planName", label: "Plan" },
    { key: "amount", label: "Amount", sortable: true, render: (r) => `₹${Number(r.amount || 0).toLocaleString("en-IN")}` },
    { key: "dueDate", label: "Due Date", sortable: true },
    { key: "status", label: "Status", render: (r) => <SaStatusBadge status={r.status} /> },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelectedInvoice(r)}>
          Details
        </button>
      ),
    },
  ];

  return (
    <div>
      <SaModuleHeader
        title="SaaS Billing Management"
        subtitle="Platform subscription invoices and tenant payment history (separate from restaurant customer diner bills)."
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

      <div className="sa-kpi-grid">
        <div className="sa-card">
          <div className="sa-kpi-label">Total Billed (Excl. Void/Cancelled)</div>
          <div className="sa-kpi-value">{financials ? `₹${financials.totalBilled.toLocaleString("en-IN")}` : "—"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Collected Revenue (Paid Only)</div>
          <div className="sa-kpi-value">{financials ? `₹${financials.collectedRevenue.toLocaleString("en-IN")}` : "—"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Paid Invoices</div>
          <div className="sa-kpi-value">{financials?.paidCount ?? "—"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Pending Invoices</div>
          <div className="sa-kpi-value">{financials?.pendingCount ?? "—"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Overdue Invoices</div>
          <div className="sa-kpi-value">{financials?.overdueCount ?? "—"}</div>
        </div>
      </div>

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
        searchPlaceholder="Search SaaS invoice # or tenant..."
        filters={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              className="sa-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter SaaS invoices by status"
            >
              <option value="all">All Statuses</option>
              <option value="Paid">Paid</option>
              <option value="Pending">Pending</option>
              <option value="Overdue">Overdue</option>
            </select>
            <SaDateRangeFilter
              preset={dateRange.preset}
              startDate={dateRange.startDate}
              endDate={dateRange.endDate}
              onChange={setDateRange}
              scopeLabel="Client-side filter on Due Date"
              ariaLabel="Filter SaaS invoices by due date"
            />
            {orgFilterId && (
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={() => setOrgFilterId(null)}
              >
                Org #{orgFilterId} ✕
              </button>
            )}
          </div>
        }
      />

      <SaModal isOpen={Boolean(selectedInvoice)} title="SaaS Invoice Details" onClose={() => setSelectedInvoice(null)}>
        {selectedInvoice && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Invoice #:</strong> {selectedInvoice.invoiceNumber}</div>
            <div><strong>Tenant:</strong> {selectedInvoice.organizationName}</div>
            <div><strong>Plan:</strong> {selectedInvoice.planName}</div>
            <div><strong>Due Date:</strong> {selectedInvoice.dueDate || "—"}</div>
            <div><strong>Amount:</strong> ₹{Number(selectedInvoice.amount || 0).toLocaleString("en-IN")}</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selectedInvoice.status} /></div>
            <div><strong>Payment Reference:</strong> {selectedInvoice.paymentReference || "—"}</div>
          </div>
        )}
      </SaModal>
    </div>
  );
}
