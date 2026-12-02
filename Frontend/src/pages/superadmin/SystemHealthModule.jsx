import React, { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL, apiClient } from "../../api/apiConfig";
import { apiGetSystemHealth } from "../../api/superAdminApi";
import {
  SaModuleHeader,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const DEFAULT_SERVICE_INVENTORY = [
  { key: "auth", name: "Authentication Service", status: "Pending", detail: "Awaiting live health check..." },
  { key: "tenants", name: "Tenant Management", status: "Pending", detail: "Awaiting live health check..." },
  { key: "restaurants", name: "Restaurant Management", status: "Pending", detail: "Awaiting live health check..." },
  { key: "branches", name: "Branch Management", status: "Pending", detail: "Awaiting live health check..." },
  { key: "subscriptions", name: "Subscriptions", status: "Pending", detail: "Awaiting live health check..." },
  { key: "billing", name: "SaaS Billing", status: "Pending", detail: "Awaiting live health check..." },
  { key: "registrations", name: "Registration Onboarding", status: "Pending", detail: "Awaiting live health check..." },
  { key: "notifications", name: "Notification Services", status: "Pending", detail: "Awaiting live health check..." },
  { key: "backgroundJobs", name: "Background Jobs", status: "Pending", detail: "Awaiting live health check..." },
];

function formatUptime(totalSeconds) {
  const sec = Number(totalSeconds);
  if (!Number.isFinite(sec) || sec < 0) return "Unavailable";
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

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
  const [platformHealth, setPlatformHealth] = useState(null);
  const [platformHealthError, setPlatformHealthError] = useState("");
  const [endpointChecks, setEndpointChecks] = useState([
    { id: "health", label: "Platform System Health API", endpoint: "/api/v1/super-admin/system-health", result: null },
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

      const healthResPromise = apiGetSystemHealth();

      const targets = [
        { id: "health", label: "Platform System Health API", endpoint: "/api/v1/super-admin/system-health" },
        { id: "dashboard", label: "Platform Dashboard API", endpoint: "/api/v1/super-admin/dashboard/summary" },
        { id: "settings", label: "Platform Settings API", endpoint: "/api/v1/super-admin/settings" },
        { id: "roles", label: "Roles Registry API", endpoint: "/api/v1/roles" },
      ];

      const [healthRes, results] = await Promise.all([
        healthResPromise,
        Promise.all(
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
        ),
      ]);

      if (healthRes?.success && healthRes.data) {
        setPlatformHealth(healthRes.data);
        setPlatformHealthError("");
      } else {
        setPlatformHealth(null);
        setPlatformHealthError(healthRes?.error || "Unable to fetch platform system health.");
      }

      setRootPing(nextRootPing);
      setEndpointChecks(results);
      setLastCheckedAt(checkedTime);
      if (nextRootPing?.statusLabel === "Operational" || healthRes?.success || results.some((r) => r.result?.statusLabel === "Operational")) {
        setLastSuccessAt(checkedTime);
      }
    } finally {
      checkingRef.current = false;
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    runHealthChecks();
  }, [runHealthChecks]);

  const db = platformHealth?.database || null;
  const telemetry = platformHealth?.telemetry || null;
  const services = Array.isArray(platformHealth?.services) && platformHealth.services.length > 0
    ? platformHealth.services
    : DEFAULT_SERVICE_INVENTORY;
  const overallServicesBadge = platformHealth?.overallStatus === "Operational" ? "Active" : platformHealth ? "Pending" : "Neutral";

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <SaModuleHeader
        title="System Health & Monitoring"
        subtitle="Live Platform Health API diagnostics, MySQL stored procedure connectivity, service health, and runtime telemetry."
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

      {platformHealthError ? (
        <div className="sa-banner sa-banner-pending" role="status" style={{ marginBottom: 0 }}>
          <strong>Platform Health API Notice:</strong> {platformHealthError}
        </div>
      ) : (
        <div className="sa-banner sa-banner-success" role="status" style={{ marginBottom: 0 }}>
          <strong>Live Backend Health Connected:</strong> Reporting real API status, MySQL <code>{db?.databaseName || "hoteldb"}</code> connectivity, process uptime/memory telemetry, and 9 service probes. (Host CPU% and error-rate tracking remain unsupported.)
        </div>
      )}

      <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="sa-card">
          <div className="sa-kpi-label">Backend Root API</div>
          <div className="sa-kpi-value" style={{ fontSize: 18 }}>
            {platformHealth?.overallStatus || (rootPing ? rootPing.statusLabel : "Checking...")}
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>
            {rootPing
              ? `${rootPing.version ? `Version ${rootPing.version} · ` : ""}${rootPing.latencyMs !== null ? `${rootPing.latencyMs} ms` : rootPing.detail}`
              : platformHealth
                ? `${platformHealth.environment} · API ${platformHealth.apiVersion}`
                : "Running initial probe..."}
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-kpi-label">Database Connectivity</div>
          <div className="sa-kpi-value" style={{ fontSize: 18, color: db?.connected ? "#22c55e" : "#f59e0b" }}>
            {db ? (db.connected ? "Connected" : "Disconnected") : "Checking..."}
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>
            {db
              ? `${db.provider} (${db.databaseName}${db.serverVersion ? ` ${db.serverVersion}` : ""}) · ${db.latencyMs} ms · ${db.tableCount} tables · ${db.storedProcedureCount} SPs`
              : "Querying sp_saas_GetSystemHealth..."}
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-kpi-label">Uptime &amp; Memory</div>
          <div className="sa-kpi-value" style={{ fontSize: 18 }}>
            {telemetry ? formatUptime(telemetry.uptimeSeconds) : "Checking..."}
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>
            {telemetry
              ? `${telemetry.workingSetMb} MB RAM · ${telemetry.gcHeapMb} MB GC · ${telemetry.threadCount} threads · ${telemetry.recentAuditLogCount24h} audits (24h)`
              : "Loading process telemetry..."}
          </div>
        </div>

        <div className="sa-card">
          <div className="sa-kpi-label">Last Health Check</div>
          <div className="sa-kpi-value" style={{ fontSize: 15 }}>
            {lastCheckedAt ? new Date(lastCheckedAt).toLocaleTimeString() : "Checking..."}
          </div>
          <div style={{ fontSize: 11.5, color: "#94a3b8", marginTop: 4 }}>
            {lastSuccessAt ? `Last OK: ${new Date(lastSuccessAt).toLocaleTimeString()}` : "Awaiting check response"}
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
          <SaStatusBadge status={overallServicesBadge} />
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
              {services.map((svc) => (
                <tr key={svc.key || svc.name}>
                  <td style={{ fontWeight: 600 }}>{svc.name}</td>
                  <td><SaStatusBadge status={svc.status === "Operational" ? "Active" : svc.status} /></td>
                  <td style={{ fontSize: 12.5, color: "#94a3b8" }}>{svc.detail || svc.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="sa-card" aria-label="Application errors and audit logs link">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <div>
            <strong style={{ fontSize: 15, display: "block", marginBottom: 4 }}>Telemetry Coverage &amp; Audit Logs</strong>
            <span style={{ fontSize: 13, color: "#94a3b8" }}>
              Supported: DB connectivity/latency, process uptime, working-set RAM, GC heap, threads, and 24h audit count. Unsupported: host CPU% sampling &amp; application error-rate metrics.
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
