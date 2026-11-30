import React, { useCallback, useRef, useState } from "react";
import { API_BASE_URL, apiClient } from "../../api/apiConfig";
import {
  SaModuleHeader,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const SERVICE_INVENTORY = [
  { name: "Authentication Service", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Tenant Management", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Restaurant Management", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Branch Management", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Subscriptions", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "SaaS Billing", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Registration Onboarding", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Notification Services", status: "Not Monitored", note: "Not monitored by the current backend API." },
  { name: "Background Jobs", status: "Not Monitored", note: "Not monitored by the current backend API." },
];

function classifyEndpointResult(res, elapsedMs) {
  if (res?.success) {
    return {
      statusLabel: "Operational",
      badgeStatus: "Active",
      httpStatus: res.status || 200,
      latencyMs: elapsedMs,
      detail: "Endpoint responded successfully.",
    };
  }
  const code = Number(res?.status || 0);
  if (code === 401 || code === 403) {
    return {
      statusLabel: "Auth Required",
      badgeStatus: "Pending",
      httpStatus: code,
      latencyMs: elapsedMs,
      detail: "Authentication or PlatformSuperAdmin claim rejected (not a backend outage).",
    };
  }
  if (code === 0 || code === 502 || code === 503 || code === 504) {
    return {
      statusLabel: "Unavailable",
      badgeStatus: "Inactive",
      httpStatus: code || "Network",
      latencyMs: elapsedMs,
      detail: "Backend unreachable or network timeout.",
    };
  }
  return {
    statusLabel: "Degraded",
    badgeStatus: "Pending",
    httpStatus: code,
    latencyMs: elapsedMs,
    detail: "Endpoint returned an application error status.",
  };
}

function sanitizeErrorMessage(msg) {
  const text = String(msg || "").trim();
  if (!text) return "";
  if (text.length > 140 || /Exception|StackTrace|Microsoft\.|System\./i.test(text)) {
    return "Endpoint returned an error response (details omitted).";
  }
  return text;
}

export default function SystemHealthModule({ onNavigateModule }) {
  const [checking, setChecking] = useState(false);
  const checkingRef = useRef(false);
  const [lastCheckedAt, setLastCheckedAt] = useState(null);
  const [lastSuccessAt, setLastSuccessAt] = useState(null);
  const [rootPing, setRootPing] = useState(null);
  const [endpointChecks, setEndpointChecks] = useState([
    { id: "dashboard", label: "Platform Dashboard API", endpoint: "/api/v1/super-admin/dashboard/summary", result: null },
    { id: "settings", label: "Platform Settings API", endpoint: "/api/v1/super-admin/settings", result: null },
    { id: "roles", label: "Roles Registry API", endpoint: "/api/v1/roles", result: null },
  ]);

  const runHealthChecks = useCallback(async () => {
    if (checkingRef.current) return;
    checkingRef.current = true;
    setChecking(true);

    try {
      const checkedTime = new Date().toISOString();

      let nextRootPing = null;
      if (API_BASE_URL) {
        const t0 = performance.now();
        const res = await apiClient("/", {
          skipDefaultAuth: true,
          headers: { Accept: "application/json" },
        });
        const elapsed = Math.round(performance.now() - t0);
        const classified = classifyEndpointResult(res, elapsed);
        nextRootPing = {
          ...classified,
          service: res?.data?.service || null,
          version: res?.data?.version || null,
          serverTimestamp: res?.data?.timestamp || null,
          error: res?.success ? "" : sanitizeErrorMessage(res?.error),
        };
      } else {
        nextRootPing = {
          statusLabel: "Unknown",
          badgeStatus: "Neutral",
          httpStatus: "—",
          latencyMs: null,
          detail: "Skipped in same-origin proxy mode (API_BASE_URL is relative).",
          error: "",
        };
      }

      const targets = [
        { id: "dashboard", label: "Platform Dashboard API", endpoint: "/api/v1/super-admin/dashboard/summary" },
        { id: "settings", label: "Platform Settings API", endpoint: "/api/v1/super-admin/settings" },
        { id: "roles", label: "Roles Registry API", endpoint: "/api/v1/roles" },
      ];

      const results = await Promise.all(
        targets.map(async (t) => {
          const t0 = performance.now();
          const res = await apiClient(t.endpoint);
          const elapsed = Math.round(performance.now() - t0);
          return {
            ...t,
            result: {
              ...classifyEndpointResult(res, elapsed),
              error: res?.success ? "" : sanitizeErrorMessage(res?.error),
            },
          };
        })
      );

      setRootPing(nextRootPing);
      setEndpointChecks(results);
      setLastCheckedAt(checkedTime);
      if (nextRootPing?.statusLabel === "Operational" || results.some((r) => r.result?.statusLabel === "Operational")) {
        setLastSuccessAt(checkedTime);
      }
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, []);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <SaModuleHeader
        title="System Health & Monitoring"
        subtitle="Frontend-measured endpoint availability checks and explicit backend monitoring capability status."
        actions={
          <button
            type="button"
            className="sa-btn sa-btn-primary"
            onClick={runHealthChecks}
            disabled={checking}
          >
            {checking ? "Checking..." : "Refresh Health"}
          </button>
        }
      />

      <div className="sa-banner sa-banner-pending" role="status" style={{ marginBottom: 0 }}>
        <strong>Manual Endpoint Checks Only:</strong> Continuous background polling, database probes, CPU/memory, uptime percentages, and application error telemetry are not exposed by the backend API.
      </div>

      <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="sa-card">
          <div className="sa-kpi-label">Backend Root API</div>
          <div className="sa-kpi-value" style={{ fontSize: 18 }}>
            {rootPing ? rootPing.statusLabel : "Unknown"}
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>
            {rootPing
              ? `${rootPing.version ? `Version ${rootPing.version} · ` : ""}${rootPing.latencyMs !== null ? `${rootPing.latencyMs} ms` : rootPing.detail}`
              : "Never checked (click Refresh Health)"}
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-kpi-label">Database Connectivity</div>
          <div className="sa-kpi-value" style={{ fontSize: 18, color: "#94a3b8" }}>Unavailable</div>
          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
            Database connectivity monitoring is unavailable through the current API.
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-kpi-label">Application Errors</div>
          <div className="sa-kpi-value" style={{ fontSize: 18, color: "#94a3b8" }}>Unavailable</div>
          <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 4 }}>
            Backend error telemetry API not available.
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-kpi-label">Last Health Check</div>
          <div className="sa-kpi-value" style={{ fontSize: 15 }}>
            {lastCheckedAt ? new Date(lastCheckedAt).toLocaleTimeString() : "Never checked"}
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>
            {lastSuccessAt ? `Last OK: ${new Date(lastSuccessAt).toLocaleTimeString()}` : "No successful check yet"}
          </div>
        </div>
      </div>

      <section className="sa-card" aria-label="Frontend-measured endpoint availability">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <strong style={{ fontSize: 15 }}>Frontend-Measured Endpoint Availability</strong>
          <span style={{ fontSize: 12, color: "#94a3b8" }}>
            Distinguishes 2xx Operational, 401/403 Auth Required, and Network/5xx Unavailable
          </span>
        </div>

        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Check</th>
                <th>Endpoint</th>
                <th>Status</th>
                <th>HTTP</th>
                <th>Measured Latency</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {endpointChecks.map((item) => {
                const r = item.result;
                return (
                  <tr key={item.id}>
                    <td style={{ fontWeight: 600 }}>{item.label}</td>
                    <td><code>{item.endpoint}</code></td>
                    <td>
                      <SaStatusBadge status={r ? r.statusLabel : "Unknown"} />
                    </td>
                    <td>{r ? r.httpStatus : "—"}</td>
                    <td>{r && r.latencyMs !== null ? `${r.latencyMs} ms` : "—"}</td>
                    <td style={{ fontSize: 12.5, color: "#cbd5e1" }}>
                      {r ? (r.error || r.detail) : "Never checked — click Refresh Health"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sa-card" aria-label="Service health monitoring status">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <strong style={{ fontSize: 15 }}>Service Health Status</strong>
          <span className="sa-badge sa-badge-neutral">Not Monitored</span>
        </div>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>Platform Service</th>
                <th>Health Status</th>
                <th>Monitoring Capability</th>
              </tr>
            </thead>
            <tbody>
              {SERVICE_INVENTORY.map((svc) => (
                <tr key={svc.name}>
                  <td style={{ fontWeight: 600 }}>{svc.name}</td>
                  <td><SaStatusBadge status={svc.status} /></td>
                  <td style={{ fontSize: 12.5, color: "#94a3b8" }}>{svc.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sa-card" aria-label="Application errors and audit logs link">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <strong style={{ fontSize: 15, display: "block", marginBottom: 4 }}>Application Error &amp; Telemetry Dependencies</strong>
            <span style={{ fontSize: 13, color: "#94a3b8" }}>
              CPU, memory, uptime, database health, and structured application error logs are not exposed by existing APIs. Ordinary administrative events are available in Audit Logs.
            </span>
          </div>
          {typeof onNavigateModule === "function" && (
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={() => onNavigateModule("audit-logs")}
            >
              View Audit Logs
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
