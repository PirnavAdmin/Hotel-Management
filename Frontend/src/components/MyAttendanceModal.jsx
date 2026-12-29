import React, { useCallback, useEffect, useState } from "react";
import { Clock, Coffee, LogOut, X } from "lucide-react";
import {
  apiBreakEnd,
  apiBreakStart,
  apiCheckInStaff,
  apiCheckOutStaff,
  apiGetMyAttendance,
} from "../api/attendanceApi";

function formatMins(mins) {
  const m = Math.max(0, Number(mins) || 0);
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${rem}m`;
}

export function MyAttendanceModal({ isOpen, onClose, currentSession }) {
  const [range, setRange] = useState("week");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState({ items: [], totalNetMinutes: 0, totalOvertimeMinutes: 0, totalBreakMinutes: 0 });

  const staffId = Number(currentSession?.userId || currentSession?.id || 0);

  const load = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    setError("");
    try {
      const res = await apiGetMyAttendance(range);
      const payload = res?.data?.data ?? res?.data;
      if (res?.success && res?.data?.success !== false && payload && Array.isArray(payload.items)) {
        setData(payload);
      } else {
        setError(res?.error || res?.data?.message || res?.message || "Failed to load attendance.");
      }
    } catch (err) {
      setError(err?.message || "Failed to load attendance.");
    } finally {
      setLoading(false);
    }
  }, [isOpen, range]);

  useEffect(() => {
    load();
  }, [load]);

  if (!isOpen) return null;

  const activeShift = (data.items || []).find((r) => !r.checkOut);
  const onBreak = Boolean(activeShift?.breakStart && !activeShift?.breakEnd);

  const runAction = async (fn) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const res = await fn();
      if (!res?.success || res?.data?.success === false) {
        setError(res?.error || res?.data?.message || res?.message || "Action failed.");
      } else {
        await load();
      }
    } catch (err) {
      setError(err?.message || "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div style={{ background: "var(--bg-card, #111827)", color: "var(--text-main, #f9fafb)", borderRadius: 14, width: "100%", maxWidth: 640, maxHeight: "88vh", overflowY: "auto", padding: 20, border: "1px solid var(--border-color, #374151)" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <Clock size={18} style={{ color: "var(--primary, #f59e0b)" }} />
            <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>My Attendance</h3>
          </div>
          <button onClick={onClose} style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer" }} aria-label="Close">
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
          {["day", "week", "month"].map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              style={{
                padding: "6px 12px",
                borderRadius: 8,
                border: "1px solid var(--border-color, #374151)",
                background: range === r ? "var(--primary, #f59e0b)" : "transparent",
                color: range === r ? "var(--primary-foreground, #ffffff)" : "inherit",
                fontWeight: 600,
                cursor: "pointer",
                textTransform: "capitalize",
              }}
            >
              {r}
            </button>
          ))}
          {range === "day" && (
          <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
            {!activeShift ? (
              <button
                disabled={busy || !staffId}
                onClick={() => runAction(() => apiCheckInStaff(staffId))}
                style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "var(--primary, #f59e0b)", color: "var(--primary-foreground, #ffffff)", fontWeight: 600, cursor: "pointer" }}
              >
                Check In
              </button>
            ) : (
              <>
                <button
                  disabled={busy}
                  onClick={() => runAction(() => (onBreak ? apiBreakEnd(staffId) : apiBreakStart(staffId)))}
                  style={{ padding: "6px 12px", borderRadius: 8, border: "1px solid var(--border-color, #374151)", background: "transparent", color: "inherit", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <Coffee size={14} /> {onBreak ? "End Break" : "Start Break"}
                </button>
                <button
                  disabled={busy}
                  onClick={() => runAction(() => apiCheckOutStaff(staffId, activeShift.attendanceId))}
                  style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "#dc2626", color: "#fff", fontWeight: 600, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
                >
                  <LogOut size={14} /> Check Out
                </button>
              </>
            )}
          </div>
          )}
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10, marginBottom: 14 }}>
          <div style={{ padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ fontSize: 11, opacity: 0.7 }}>Net Hours</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{formatMins(data.totalNetMinutes)}</div>
          </div>
          <div style={{ padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ fontSize: 11, opacity: 0.7 }}>Break Time</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{formatMins(data.totalBreakMinutes)}</div>
          </div>
          <div style={{ padding: 10, borderRadius: 10, background: "rgba(255,255,255,0.04)" }}>
            <div style={{ fontSize: 11, opacity: 0.7 }}>Overtime</div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>{formatMins(data.totalOvertimeMinutes)}</div>
          </div>
        </div>

        {error && <div style={{ color: "#f87171", marginBottom: 10, fontSize: 13 }}>{error}</div>}
        {loading ? (
          <div style={{ padding: 16, textAlign: "center", opacity: 0.7 }}>Loading...</div>
        ) : (data.items || []).length === 0 ? (
          <div style={{ padding: 16, textAlign: "center", opacity: 0.7 }}>No attendance records for this period.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {(data.items || []).map((row) => (
              <div key={row.attendanceId} style={{ padding: 10, borderRadius: 10, border: "1px solid var(--border-color, #374151)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8, fontSize: 13 }}>
                <div>
                  <div style={{ fontWeight: 600 }}>{new Date(row.checkIn).toLocaleDateString()} • {row.status}</div>
                  <div style={{ opacity: 0.75 }}>
                    In: {new Date(row.checkIn).toLocaleTimeString()} | Out: {row.checkOut ? new Date(row.checkOut).toLocaleTimeString() : "Active"}
                  </div>
                </div>
                <div style={{ textAlign: "right" }}>
                  <div>Net: {formatMins(row.netMinutes)}</div>
                  <div style={{ opacity: 0.75 }}>Break: {row.breakMinutes || 0}m • OT: {formatMins(row.overtimeMinutes)}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
