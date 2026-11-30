import React, { useCallback, useEffect, useState } from "react";
import { apiGetDemoRequests, apiUpdateDemoRequestStatus } from "../../api/superAdminApi";
import {
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const STATUS_OPTIONS = ["all", "New", "Contacted", "Scheduled", "Closed"];

export default function DemoRequestsModule() {
  const [statusFilter, setStatusFilter] = useState("all");
  const [state, setState] = useState({ loading: true, res: null });
  const [selected, setSelected] = useState(null);
  const [actionBanner, setActionBanner] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const res = await apiGetDemoRequests({ status: statusFilter });
    setState({ loading: false, res });
  }, [statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const rows = Array.isArray(state.res?.data)
    ? state.res.data
    : Array.isArray(state.res?.data?.items)
      ? state.res.data.items
      : [];

  const handleStatusChange = async (demoRequestId, nextStatus) => {
    if (busy) return;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiUpdateDemoRequestStatus(demoRequestId, nextStatus);
      setActionBanner(res);
      if (res.success) {
        if (selected?.id === demoRequestId) {
          setSelected((prev) => (prev ? { ...prev, status: nextStatus } : prev));
        }
        load();
      }
    } finally {
      setBusy(false);
    }
  };

  const columns = [
    { key: "name", label: "Contact Name", sortable: true },
    { key: "restaurantOrOrg", label: "Restaurant / Org", sortable: true },
    { key: "email", label: "Email", sortable: true },
    { key: "phone", label: "Phone" },
    { key: "branchCount", label: "Branches", sortable: true },
    { key: "status", label: "Status", render: (r) => <SaStatusBadge status={r.status} /> },
    {
      key: "actions",
      label: "Actions",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" className="sa-btn sa-btn-secondary" onClick={() => setSelected(r)}>
            Details
          </button>
          {r.status !== "Contacted" && (
            <button
              type="button"
              className="sa-btn sa-btn-primary"
              disabled={busy}
              onClick={() => handleStatusChange(r.id, "Contacted")}
            >
              Contacted
            </button>
          )}
          {r.status !== "Scheduled" && (
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={busy}
              onClick={() => handleStatusChange(r.id, "Scheduled")}
            >
              Scheduled
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Demo Requests"
        subtitle="Inbound restaurant demo leads submitted from the public PIRNAV landing page."
        actions={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
            {state.loading ? "Refreshing..." : "Refresh"}
          </button>
        }
      />

      {actionBanner && (
        <div
          className={`sa-banner ${actionBanner.success ? "sa-banner-success" : actionBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
          role="alert"
        >
          {actionBanner.success ? "Demo request status updated." : actionBanner.error}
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
        rows={rows}
        searchPlaceholder="Search contact, restaurant, email, or phone..."
        filters={
          <select
            className="sa-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter demo requests by status"
          >
            {STATUS_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt === "all" ? "All Statuses" : opt}
              </option>
            ))}
          </select>
        }
      />

      <SaModal isOpen={Boolean(selected)} title="Demo Request Details" onClose={() => setSelected(null)}>
        {selected && (
          <div style={{ display: "grid", gap: 10, fontSize: 14 }}>
            <div><strong>Name:</strong> {selected.name}</div>
            <div><strong>Restaurant / Organization:</strong> {selected.restaurantOrOrg}</div>
            <div><strong>Email:</strong> {selected.email}</div>
            <div><strong>Phone:</strong> {selected.phone}</div>
            <div><strong>Branches:</strong> {selected.branchCount}</div>
            <div><strong>Status:</strong> <SaStatusBadge status={selected.status} /></div>
            <div><strong>Submitted:</strong> {selected.createdAt ? new Date(selected.createdAt).toLocaleString() : "—"}</div>
            <div><strong>Message / Requirements:</strong> {selected.message || "No additional notes provided."}</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end", marginTop: 8 }}>
              {["New", "Contacted", "Scheduled", "Closed"].map((st) => (
                <button
                  key={st}
                  type="button"
                  className={`sa-btn ${selected.status === st ? "sa-btn-primary" : "sa-btn-secondary"}`}
                  disabled={busy || selected.status === st}
                  onClick={() => handleStatusChange(selected.id, st)}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}
      </SaModal>
    </div>
  );
}
