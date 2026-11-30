import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  apiGetPlatformSettings,
  apiGetRegistrations,
  apiGetSaasBillingInvoices,
  apiGetSubscriptions,
} from "../../api/superAdminApi";
import { toLocalYmd } from "../../utils/superAdminExport";
import {
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

export default function NotificationsModule({ onNavigateModule }) {
  const [category, setCategory] = useState("all");
  const [state, setState] = useState({
    loading: true,
    regsRes: null,
    subsRes: null,
    billingRes: null,
    settingsRes: null,
  });

  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }));
    const [regsRes, subsRes, billingRes, settingsRes] = await Promise.all([
      apiGetRegistrations({ status: "all" }),
      apiGetSubscriptions(),
      apiGetSaasBillingInvoices({ status: "all" }),
      apiGetPlatformSettings(),
    ]);
    setState({ loading: false, regsRes, subsRes, billingRes, settingsRes });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const registrations = useMemo(() => {
    if (!state.regsRes?.success) return [];
    const d = state.regsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.regsRes]);

  const subscriptions = useMemo(() => {
    if (!state.subsRes?.success) return [];
    const d = state.subsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.subsRes]);

  const invoices = useMemo(() => {
    if (!state.billingRes?.success) return [];
    const d = state.billingRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [state.billingRes]);

  const settings = state.settingsRes?.success ? state.settingsRes.data : null;

  const regAlerts = useMemo(() => {
    const pending = registrations.filter((r) => String(r.status || "").toLowerCase().includes("pending"));
    const approved = registrations.filter((r) => String(r.status || "").toLowerCase().includes("approv"));
    const rejected = registrations.filter((r) => String(r.status || "").toLowerCase().includes("reject"));
    return { pending, approvedCount: approved.length, rejectedCount: rejected.length };
  }, [registrations]);

  const subAlerts = useMemo(() => {
    const todayYmd = toLocalYmd(new Date());
    const d7 = new Date();
    d7.setDate(d7.getDate() + 7);
    const ymd7 = toLocalYmd(d7);
    const d30 = new Date();
    d30.setDate(d30.getDate() + 30);
    const ymd30 = toLocalYmd(d30);

    const expired = [];
    const expiring7 = [];
    const expiring30 = [];

    subscriptions.forEach((s) => {
      const st = String(s.status || "").toLowerCase();
      if (st === "cancelled" || st === "canceled") return;
      const exp = toLocalYmd(s.expiresAt);
      if (st === "expired" || (exp && exp < todayYmd)) {
        expired.push(s);
      } else if (exp && exp >= todayYmd && exp <= ymd7) {
        expiring7.push(s);
      } else if (exp && exp > ymd7 && exp <= ymd30) {
        expiring30.push(s);
      }
    });

    return { expired, expiring7, expiring30 };
  }, [subscriptions]);

  const billingAlerts = useMemo(() => {
    const pending = [];
    const overdue = [];
    const failed = [];
    const paid = [];
    const cancelled = [];

    invoices.forEach((inv) => {
      const st = String(inv.status || "").trim().toLowerCase();
      if (st === "failed") failed.push(inv);
      else if (st === "overdue") overdue.push(inv);
      else if (st === "pending") pending.push(inv);
      else if (st === "paid") paid.push(inv);
      else if (st === "cancelled" || st === "canceled" || st === "void") cancelled.push(inv);
    });

    return { pending, overdue, failed, paidCount: paid.length, cancelledCount: cancelled.length };
  }, [invoices]);

  const firstErrorRes = [state.regsRes, state.subsRes, state.billingRes, state.settingsRes].find(
    (r) => r && !r.success
  );

  const showSection = (key) => category === "all" || category === key;

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <SaModuleHeader
        title="Notifications & Platform Alerts"
        subtitle="Live operational alerts from Registrations, Subscriptions, and SaaS Billing, plus platform notification capabilities."
        actions={
          <button type="button" className="sa-btn sa-btn-secondary" onClick={load} disabled={state.loading}>
            {state.loading ? "Refreshing..." : "Refresh"}
          </button>
        }
      />

      <SaStateBanner
        loading={state.loading}
        integrationPending={firstErrorRes?.integrationPending}
        error={firstErrorRes ? firstErrorRes.error : ""}
        endpoint={firstErrorRes?.endpoint}
        onRetry={load}
      />

      <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="sa-card">
          <div className="sa-kpi-label">Pending Registrations</div>
          <div className="sa-kpi-value">{state.regsRes?.success ? regAlerts.pending.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expiring ≤ 7 Days</div>
          <div className="sa-kpi-value">{state.subsRes?.success ? subAlerts.expiring7.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expiring 8–30 Days</div>
          <div className="sa-kpi-value">{state.subsRes?.success ? subAlerts.expiring30.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expired Subscriptions</div>
          <div className="sa-kpi-value">{state.subsRes?.success ? subAlerts.expired.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Overdue / Failed Invoices</div>
          <div className="sa-kpi-value">
            {state.billingRes?.success ? `${billingAlerts.overdue.length} / ${billingAlerts.failed.length}` : "Unavailable"}
          </div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Unread Notification Inbox</div>
          <div className="sa-kpi-value" style={{ fontSize: 16, color: "#94a3b8" }}>Unavailable</div>
          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>Backend dependency</div>
        </div>
      </div>

      <div className="sa-toolbar" role="tablist" aria-label="Filter alert categories">
        {[
          { id: "all", label: "All Categories" },
          { id: "registrations", label: "Registrations" },
          { id: "subscriptions", label: "Subscriptions" },
          { id: "billing", label: "Billing" },
          { id: "announcements", label: "Announcements & Capabilities" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={category === t.id}
            className={`sa-btn ${category === t.id ? "sa-btn-primary" : "sa-btn-secondary"}`}
            onClick={() => setCategory(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showSection("registrations") && (
        <section className="sa-card" aria-label="Registration alerts">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <strong style={{ fontSize: 15 }}>Registration Queue Alerts</strong>
            <span style={{ fontSize: 12.5, color: "#94a3b8" }}>
              Pending: {regAlerts.pending.length} · Approved: {regAlerts.approvedCount} · Rejected: {regAlerts.rejectedCount}
            </span>
          </div>
          {regAlerts.pending.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: "#94a3b8" }}>No pending registrations awaiting review.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {regAlerts.pending.map((r) => (
                <div
                  key={r.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(15, 23, 42, 0.45)",
                    border: "1px solid rgba(148, 163, 184, 0.14)",
                    fontSize: 13,
                  }}
                >
                  <div>
                    <strong>{r.restaurantName}</strong> ({r.organizationName}) — Owner: {r.ownerName} · <SaStatusBadge status={r.status} />
                  </div>
                  {typeof onNavigateModule === "function" && (
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      onClick={() => onNavigateModule("registrations", { registrationId: r.id })}
                    >
                      Review Registration
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showSection("subscriptions") && (
        <section className="sa-card" aria-label="Subscription expiry alerts">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <strong style={{ fontSize: 15 }}>Subscription Expiry &amp; Expired Alerts</strong>
            <span style={{ fontSize: 12, color: "#94a3b8" }}>
              Calculated from actual <code>expiresAt</code> dates (cancelled excluded). Reminder delivery requires backend support.
            </span>
          </div>
          {subAlerts.expired.length === 0 && subAlerts.expiring7.length === 0 && subAlerts.expiring30.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: "#94a3b8" }}>No expired or soon-to-expire subscriptions within 30 days.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {[
                ...subAlerts.expired.map((s) => ({ ...s, alertLabel: "Expired" })),
                ...subAlerts.expiring7.map((s) => ({ ...s, alertLabel: "Expiring ≤ 7d" })),
                ...subAlerts.expiring30.map((s) => ({ ...s, alertLabel: "Expiring 8–30d" })),
              ].map((s) => (
                <div
                  key={s.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(15, 23, 42, 0.45)",
                    border: "1px solid rgba(148, 163, 184, 0.14)",
                    fontSize: 13,
                  }}
                >
                  <div>
                    <strong>{s.organizationName}</strong> ({s.planName}) — Expires: {s.expiresAt || "Unavailable"} · <SaStatusBadge status={s.alertLabel === "Expired" ? "Expired" : "Pending"} />
                  </div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    {typeof onNavigateModule === "function" && (
                      <button
                        type="button"
                        className="sa-btn sa-btn-secondary"
                        onClick={() => onNavigateModule("subscriptions", { subscriptionId: s.id })}
                      >
                        Open Subscription
                      </button>
                    )}
                    {s.organizationId && typeof onNavigateModule === "function" && (
                      <button
                        type="button"
                        className="sa-btn sa-btn-secondary"
                        onClick={() => onNavigateModule("tenants", { tenantId: s.organizationId })}
                      >
                        View Tenant
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showSection("billing") && (
        <section className="sa-card" aria-label="Billing and payment alerts">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <strong style={{ fontSize: 15 }}>SaaS Billing &amp; Payment Status Alerts</strong>
            <span style={{ fontSize: 12.5, color: "#94a3b8" }}>
              Pending: {billingAlerts.pending.length} · Overdue: {billingAlerts.overdue.length} · Failed: {billingAlerts.failed.length} · Paid: {billingAlerts.paidCount} · Cancelled/Void: {billingAlerts.cancelledCount}
            </span>
          </div>
          {billingAlerts.overdue.length === 0 && billingAlerts.failed.length === 0 ? (
            <p style={{ margin: 0, fontSize: 13.5, color: "#94a3b8" }}>No overdue or failed SaaS invoices in the loaded dataset.</p>
          ) : (
            <div style={{ display: "grid", gap: 8 }}>
              {[...billingAlerts.failed, ...billingAlerts.overdue].map((inv) => (
                <div
                  key={inv.id}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    flexWrap: "wrap",
                    padding: "8px 10px",
                    borderRadius: 8,
                    background: "rgba(15, 23, 42, 0.45)",
                    border: "1px solid rgba(148, 163, 184, 0.14)",
                    fontSize: 13,
                  }}
                >
                  <div>
                    <strong>{inv.invoiceNumber}</strong> — {inv.organizationName} · ₹{Number(inv.amount || 0).toLocaleString("en-IN")} · Due: {inv.dueDate || "—"} · <SaStatusBadge status={inv.status} />
                  </div>
                  {typeof onNavigateModule === "function" && (
                    <button
                      type="button"
                      className="sa-btn sa-btn-secondary"
                      onClick={() =>
                        onNavigateModule("billing", { invoiceId: inv.id, organizationId: inv.organizationId })
                      }
                    >
                      View Invoice
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showSection("announcements") && (
        <section className="sa-card" aria-label="Notification and announcement capabilities">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <strong style={{ fontSize: 15 }}>Platform Announcements &amp; Notification Capabilities</strong>
            {typeof onNavigateModule === "function" && (
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={() => onNavigateModule("settings")}
              >
                Manage in Platform Settings
              </button>
            )}
          </div>
          <div style={{ display: "grid", gap: 8, fontSize: 13 }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span>
                <strong>Registration Admin Email Setting:</strong>{" "}
                {settings ? (settings.notifyOnRegistration ? "Enabled" : "Disabled") : "Unavailable"}
              </span>
              <SaStatusBadge status={settings ? (settings.notifyOnRegistration ? "Active" : "Inactive") : "Unavailable"} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span>
                <strong>Global Maintenance Banner:</strong>{" "}
                {settings
                  ? settings.maintenanceBannerEnabled
                    ? settings.maintenanceBannerText || "Enabled (no message set)"
                    : "Disabled"
                  : "Unavailable"}
              </span>
              <SaStatusBadge status={settings ? (settings.maintenanceBannerEnabled ? "Active" : "Inactive") : "Unavailable"} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span><strong>Centralized Notification Inbox / Read-Unread / Delivery History:</strong> Requires backend notification APIs</span>
              <SaStatusBadge status="Unavailable" />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span><strong>Scheduled / Targeted Tenant Announcements:</strong> Requires backend announcement APIs</span>
              <SaStatusBadge status="Unavailable" />
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
