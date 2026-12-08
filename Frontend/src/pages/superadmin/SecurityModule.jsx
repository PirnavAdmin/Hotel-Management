import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import {
  apiDisableMfa,
  apiGetMfaStatus,
  apiStartMfaEnrollment,
  apiVerifyMfaEnrollment,
} from "../../api/authApi";
import {
  apiGetPlatformAuditLogs,
  apiGetSecurityOverview,
  apiGetSessionById,
  apiGetSessions,
  apiGetSuperAdminUsers,
  apiGetTenants,
  apiRevokeSession,
  apiRevokeUserSessions,
  apiUnlockUserAccount,
} from "../../api/superAdminApi";
import SaDateRangeFilter from "../../components/superadmin/SaDateRangeFilter";
import {
  SaConfirmDialog,
  SaDataTable,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const PRIVILEGED_ROLES = new Set(["PlatformSuperAdmin", "OrgAdmin", "RestaurantAdmin", "Admin"]);

const SECURITY_AUDIT_MATRIX = [
  {
    key: "session-revocation",
    name: "Session Issuance & Server-Side Revocation",
    status: "Active",
    detail: "Staff/Admin JWTs embed a session key (sid) backed by user_sessions and verified on every request.",
  },
  {
    key: "password-invalidation",
    name: "Password-Change & Reset Session Invalidation",
    status: "Active",
    detail: "Password changes and OTP resets revoke active user_sessions rows immediately.",
  },
  {
    key: "session-expiration",
    name: "Session Expiration Enforcement",
    status: "Active",
    detail: "Enforces JWT expiry (ClockSkew = 0) alongside server-side UserSession.ExpiresAt checks.",
  },
  {
    key: "audit-events",
    name: "Security & Revocation Audit Trail",
    status: "Active",
    detail: "Login events, password changes, and individual/bulk session revocations are written to audit_logs.",
  },
  {
    key: "mfa",
    name: "Multi-Factor Authentication (MFA)",
    status: "Active",
    detail: "TOTP (RFC 6238) enrollment with qr/otpauth:// provisioning, AES-256-GCM encrypted secrets, hashed single-use recovery codes, and password + OTP disable verification.",
  },
  {
    key: "staff-lockout",
    name: "Staff Login Failure Tracking & Lockout",
    status: "Active",
    detail: "Sliding-window rate limiting, configurable failed-login attempt counters, temporary lockout with automatic expiration, security audit logging, and Super Admin unlock recovery.",
  },
  {
    key: "suspicious-login",
    name: "Suspicious Login Detection",
    status: "Unavailable",
    detail: "Backend dependency: Anomaly detection for unusual IP/device patterns is not yet implemented.",
  },
];

function formatTimestamp(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString();
}

function getSessionBadgeStatus(status) {
  const s = String(status || "").toLowerCase();
  if (s === "active") return "Active";
  if (s === "revoked") return "Revoked";
  return "Expired";
}

function getAuditBadgeVariant(status) {
  if (status === "Active") return "sa-badge-active";
  if (status === "Separate Phase") return "sa-badge-pending";
  return "sa-badge-neutral";
}

export default function SecurityModule({ onNavigateModule }) {
  const [directoryState, setDirectoryState] = useState({
    loading: true,
    usersRes: null,
    tenantsRes: null,
    auditRes: null,
    securityRes: null,
  });

  const [mfaState, setMfaState] = useState({
    loading: true,
    status: null,
    error: "",
    enrollment: null, // { otpAuthUri, manualEntryKey, qrDataUrl }
    verifyCode: "",
    recoveryCodes: null, // shown once after successful verify
    disableOpen: false,
    disablePassword: "",
    disableCode: "",
    disableUseRecovery: false,
    mfaBusy: false,
  });

  const [sessionsState, setSessionsState] = useState({
    loading: true,
    res: null,
  });

  // Session query filters + pagination
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");
  const [userFilter, setUserFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [orgFilter, setOrgFilter] = useState("all");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);

  // Action feedback & dialogs
  const [actionBanner, setActionBanner] = useState(null);
  const [busy, setBusy] = useState(false);
  const actionLockRef = useRef(false);

  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailState, setDetailState] = useState({ loading: false, res: null, session: null });

  const [revokeTarget, setRevokeTarget] = useState(null);
  const [revokeAllTarget, setRevokeAllTarget] = useState(null);
  const [unlockTarget, setUnlockTarget] = useState(null);
  const [selectedBulkUserId, setSelectedBulkUserId] = useState("");

  const loadMfaStatus = useCallback(async () => {
    setMfaState((prev) => ({ ...prev, loading: true, error: "" }));
    const res = await apiGetMfaStatus();
    if (res?.success) {
      setMfaState((prev) => ({
        ...prev,
        loading: false,
        status: res.data,
        error: "",
      }));
    } else {
      setMfaState((prev) => ({
        ...prev,
        loading: false,
        error: res?.error || "Unable to fetch MFA status.",
      }));
    }
  }, []);

  const loadDirectoryData = useCallback(async () => {
    const [usersRes, tenantsRes, auditRes, securityRes] = await Promise.all([
      apiGetSuperAdminUsers(),
      apiGetTenants({ pageSize: 100 }),
      apiGetPlatformAuditLogs({ pageSize: 25 }),
      apiGetSecurityOverview({ hours: 24 }),
    ]);
    setDirectoryState({ loading: false, usersRes, tenantsRes, auditRes, securityRes });
  }, []);

  const loadSessions = useCallback(async () => {
    if (dateRange.error) return;
    const params = {
      page,
      pageSize,
    };
    if (appliedSearch.trim()) params.search = appliedSearch.trim();
    if (userFilter !== "all") params.userId = userFilter;
    if (statusFilter !== "all") params.status = statusFilter;
    if (orgFilter !== "all") params.organizationId = orgFilter;
    if (dateRange.startDate) params.fromDate = dateRange.startDate;
    if (dateRange.endDate) params.toDate = dateRange.endDate;

    const res = await apiGetSessions(params);
    setSessionsState({ loading: false, res });
    if (res?.success) {
      const nextTotalPages = Math.max(1, Number(res.data?.totalPages || 1));
      if (page > nextTotalPages) {
        setPage(nextTotalPages);
      }
    }
  }, [page, pageSize, appliedSearch, userFilter, statusFilter, orgFilter, dateRange.startDate, dateRange.endDate, dateRange.error]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadDirectoryData();
        loadMfaStatus();
      }
    });
    return () => {
      active = false;
    };
  }, [loadDirectoryData, loadMfaStatus]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) loadSessions();
    });
    return () => {
      active = false;
    };
  }, [loadSessions]);

  const handleRefreshAll = async () => {
    setDirectoryState((prev) => ({ ...prev, loading: true }));
    setSessionsState((prev) => ({ ...prev, loading: true }));
    await Promise.all([loadDirectoryData(), loadSessions(), loadMfaStatus()]);
  };

  const securityOverview = directoryState.securityRes?.success ? directoryState.securityRes.data : null;
  const securitySummary = securityOverview?.summary || null;

  const securityUserById = useMemo(() => {
    const map = new Map();
    const secUsers = Array.isArray(securityOverview?.users) ? securityOverview.users : [];
    secUsers.forEach((su) => map.set(Number(su.userId), su));
    return map;
  }, [securityOverview]);

  const users = useMemo(() => {
    const baseUsers = directoryState.usersRes?.success
      ? (() => {
          const d = directoryState.usersRes.data;
          return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
        })()
      : Array.isArray(securityOverview?.users)
        ? securityOverview.users
        : [];

    return baseUsers.map((u) => {
      const sec = securityUserById.get(Number(u.userId));
      return sec ? { ...u, ...sec } : u;
    });
  }, [directoryState.usersRes, securityOverview, securityUserById]);

  const lockedAccounts = useMemo(
    () => (Array.isArray(securityOverview?.lockedAccounts) ? securityOverview.lockedAccounts : []),
    [securityOverview]
  );

  const securityAuditEvents = useMemo(() => {
    const secEvents = Array.isArray(securityOverview?.recentSecurityEvents)
      ? securityOverview.recentSecurityEvents
      : [];
    if (secEvents.length > 0) return secEvents;
    if (!directoryState.auditRes?.success) return [];
    const d = directoryState.auditRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [securityOverview, directoryState.auditRes]);

  const orgOptions = useMemo(() => {
    if (!directoryState.tenantsRes?.success) return [];
    const d = directoryState.tenantsRes.data;
    const raw = Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
    const seen = new Set();
    return raw
      .map((t) => ({
        id: String(t.organizationId ?? t.id),
        name: t.organizationName || `Org #${t.organizationId ?? t.id}`,
      }))
      .filter((o) => {
        if (!o.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      });
  }, [directoryState.tenantsRes]);

  const privilegedUsers = useMemo(
    () => users.filter((u) => PRIVILEGED_ROLES.has(u.roleName)),
    [users]
  );

  const activeUsersCount = useMemo(
    () => users.filter((u) => u.isActive).length,
    [users]
  );

  const sessionsPayload = sessionsState.res?.success ? sessionsState.res.data : null;
  const sessions = useMemo(
    () => (Array.isArray(sessionsPayload?.items) ? sessionsPayload.items : []),
    [sessionsPayload]
  );

  const totalSessions = Number(sessionsPayload?.totalCount || 0);
  const totalPages = Math.max(1, Number(sessionsPayload?.totalPages || 1));
  const activeSessionsCount = sessionsPayload?.activeCount ?? null;
  const revokedSessionsCount = Number(sessionsPayload?.revokedCount || 0);
  const expiredSessionsCount = Number(sessionsPayload?.expiredCount || 0);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    setPage(1);
    setAppliedSearch(searchInput);
  };

  const handleClearFilters = () => {
    setSearchInput("");
    setAppliedSearch("");
    setUserFilter("all");
    setStatusFilter("all");
    setOrgFilter("all");
    setDateRange({ preset: "all", startDate: "", endDate: "", error: "" });
    setPage(1);
  };

  const handleOpenSessionDetails = async (sessionRow) => {
    if (!sessionRow?.id) return;
    setDetailModalOpen(true);
    setDetailState({ loading: true, res: null, session: sessionRow });
    const res = await apiGetSessionById(sessionRow.id);
    setDetailState({
      loading: false,
      res,
      session: res.success && res.data ? res.data : sessionRow,
    });
  };

  const handleConfirmRevokeSession = async (reasonInput) => {
    if (!revokeTarget || busy || actionLockRef.current) return;
    const reason = String(reasonInput || "").trim();
    if (!reason) {
      setActionBanner({ success: false, message: "A revocation reason is required for audit compliance." });
      return;
    }

    actionLockRef.current = true;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiRevokeSession(revokeTarget.id, { reason });
      if (res.success) {
        const updatedSession = res.data?.session ?? (res.data?.sessionId || res.data?.id ? res.data : null);
        setActionBanner({
          success: true,
          message: `Session #${revokeTarget.id} (${revokeTarget.username}) revoked successfully.`,
        });
        if (detailModalOpen && detailState.session?.id === revokeTarget.id && updatedSession) {
          setDetailState({ loading: false, res, session: updatedSession });
        }
        setRevokeTarget(null);
        await Promise.all([loadSessions(), loadDirectoryData()]);
      } else {
        setRevokeTarget(null);
        setActionBanner({
          success: false,
          message: res.error || "Unable to revoke the selected session.",
        });
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleConfirmRevokeUserSessions = async (reasonInput) => {
    if (!revokeAllTarget || busy || actionLockRef.current) return;
    const reason = String(reasonInput || "").trim();
    if (!reason) {
      setActionBanner({ success: false, message: "A revocation reason is required to revoke user sessions." });
      return;
    }

    actionLockRef.current = true;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiRevokeUserSessions(revokeAllTarget.userId, {
        reason,
        excludeCurrentSession: true,
      });
      if (res.success) {
        const count = Number(res.data?.revokedCount || 0);
        setActionBanner({
          success: true,
          message: `Revoked ${count} active session(s) for ${revokeAllTarget.username}.`,
        });
        setRevokeAllTarget(null);
        setSelectedBulkUserId("");
        if (detailModalOpen && detailState.session?.userId === revokeAllTarget.userId) {
          setDetailModalOpen(false);
        }
        await Promise.all([loadSessions(), loadDirectoryData()]);
      } else {
        setRevokeAllTarget(null);
        setActionBanner({
          success: false,
          message: res.error || "Unable to revoke user sessions.",
        });
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleConfirmUnlockUser = async (reasonInput) => {
    if (!unlockTarget || busy || actionLockRef.current) return;
    const reason = String(reasonInput || "").trim();
    if (!reason) {
      setActionBanner({ success: false, message: "An unlock reason is required for security audit compliance." });
      return;
    }

    actionLockRef.current = true;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiUnlockUserAccount(unlockTarget.userId, { reason });
      if (res.success) {
        setActionBanner({
          success: true,
          message: `Account @${unlockTarget.username} unlocked and failed-attempt counters cleared.`,
        });
        setUnlockTarget(null);
        await Promise.all([loadDirectoryData(), loadSessions()]);
      } else {
        setUnlockTarget(null);
        setActionBanner({
          success: false,
          message: res.error || "Unable to unlock user account.",
        });
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleStartMfaEnrollment = async () => {
    if (mfaState.mfaBusy) return;
    setMfaState((prev) => ({ ...prev, mfaBusy: true, error: "", recoveryCodes: null }));
    try {
      const res = await apiStartMfaEnrollment();
      if (!res?.success || !res.data?.otpAuthUri) {
        setMfaState((prev) => ({
          ...prev,
          mfaBusy: false,
          error: res?.error || res?.data?.message || "Unable to initiate MFA enrollment.",
        }));
        return;
      }
      const qrDataUrl = await QRCode.toDataURL(res.data.otpAuthUri, { width: 180, margin: 1 });
      setMfaState((prev) => ({
        ...prev,
        mfaBusy: false,
        enrollment: {
          otpAuthUri: res.data.otpAuthUri,
          manualEntryKey: res.data.manualEntryKey,
          qrDataUrl,
        },
        verifyCode: "",
      }));
    } catch {
      setMfaState((prev) => ({
        ...prev,
        mfaBusy: false,
        error: "Unable to generate authenticator QR provisioning data.",
      }));
    }
  };

  const handleVerifyMfaEnrollment = async (e) => {
    e.preventDefault();
    if (mfaState.mfaBusy) return;
    const code = String(mfaState.verifyCode || "").trim();
    if (!code) {
      setMfaState((prev) => ({ ...prev, error: "Enter the 6-digit code shown in your authenticator app." }));
      return;
    }
    setMfaState((prev) => ({ ...prev, mfaBusy: true, error: "" }));
    const res = await apiVerifyMfaEnrollment(code);
    if (res?.success) {
      const codes = Array.isArray(res.data?.recoveryCodes) ? res.data.recoveryCodes : [];
      setMfaState((prev) => ({
        ...prev,
        mfaBusy: false,
        enrollment: null,
        verifyCode: "",
        recoveryCodes: codes,
      }));
      setActionBanner({
        success: true,
        message: "TOTP MFA is now enabled on your Super Admin account. Save your recovery codes immediately.",
      });
      await Promise.all([loadMfaStatus(), loadDirectoryData()]);
    } else {
      setMfaState((prev) => ({
        ...prev,
        mfaBusy: false,
        error: res?.error || res?.data?.message || "Invalid verification code.",
      }));
    }
  };

  const handleConfirmDisableMfa = async (e) => {
    e.preventDefault();
    if (mfaState.mfaBusy) return;
    if (!mfaState.disablePassword || !String(mfaState.disableCode || "").trim()) {
      setMfaState((prev) => ({
        ...prev,
        error: "Current password and a valid authenticator or recovery code are required.",
      }));
      return;
    }
    setMfaState((prev) => ({ ...prev, mfaBusy: true, error: "" }));
    const code = String(mfaState.disableCode || "").trim();
    const res = await apiDisableMfa({
      password: mfaState.disablePassword,
      otpCode: mfaState.disableUseRecovery ? "" : code,
      recoveryCode: mfaState.disableUseRecovery ? code : "",
    });
    if (res?.success) {
      setMfaState((prev) => ({
        ...prev,
        mfaBusy: false,
        disableOpen: false,
        disablePassword: "",
        disableCode: "",
        disableUseRecovery: false,
        recoveryCodes: null,
      }));
      setActionBanner({
        success: true,
        message: "MFA has been disabled and other active sessions were revoked.",
      });
      await Promise.all([loadMfaStatus(), loadDirectoryData(), loadSessions()]);
    } else {
      setMfaState((prev) => ({
        ...prev,
        mfaBusy: false,
        error: res?.error || res?.data?.message || "Unable to disable MFA.",
      }));
    }
  };

  const handleBulkUserSelectRevoke = () => {
    if (!selectedBulkUserId) return;
    const u = users.find((item) => String(item.userId) === String(selectedBulkUserId));
    if (!u) return;
    setRevokeAllTarget({
      userId: u.userId,
      username: u.username || u.fullName || `User #${u.userId}`,
    });
  };

  const directoryFailed =
    !directoryState.loading &&
    directoryState.usersRes &&
    !directoryState.usersRes.success &&
    !sessionsState.res?.success;

  const sessionColumns = [
    {
      key: "user",
      label: "User",
      render: (row) => (
        <div>
          <div style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            <span>{row.fullName || row.username}</span>
            {row.isCurrentSession && (
              <span className="sa-badge sa-badge-active" style={{ fontSize: 10 }}>
                Current
              </span>
            )}
          </div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            @{row.username} · {row.roleName || "Unknown Role"}
          </div>
        </div>
      ),
    },
    {
      key: "tenant",
      label: "Organization Scope",
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.organizationName || "Platform / Global"}</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>Key: {row.sessionKeyPrefix || "—"}</div>
        </div>
      ),
    },
    {
      key: "device",
      label: "Device & IP",
      render: (row) => (
        <div>
          <div style={{ fontWeight: 600 }}>{row.deviceSummary || "Unknown Client"}</div>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>IP: {row.ipAddress || "Not recorded"}</div>
        </div>
      ),
    },
    {
      key: "status",
      label: "Status",
      render: (row) => (
        <div>
          <SaStatusBadge status={getSessionBadgeStatus(row.status)} />
          {row.status === "Revoked" && row.revocationReason && (
            <div style={{ fontSize: 11.5, color: "#fca5a5", marginTop: 4, maxWidth: 190 }}>
              {row.revocationReason}
            </div>
          )}
        </div>
      ),
    },
    {
      key: "activity",
      label: "Created / Last Activity",
      render: (row) => (
        <div style={{ fontSize: 12.5 }}>
          <div>Created: {formatTimestamp(row.createdAt)}</div>
          <div style={{ color: "#94a3b8" }}>Active: {formatTimestamp(row.lastActivityAt)}</div>
          <div style={{ color: "#64748b" }}>Expires: {formatTimestamp(row.expiresAt)}</div>
        </div>
      ),
    },
    {
      key: "actions",
      label: "Actions",
      render: (row) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            style={{ padding: "5px 9px", fontSize: 12 }}
            onClick={() => handleOpenSessionDetails(row)}
          >
            Details
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-danger"
            style={{ padding: "5px 9px", fontSize: 12 }}
            disabled={busy || row.status !== "Active"}
            title={row.status !== "Active" ? `Session is already ${row.status}` : "Revoke this session"}
            onClick={() => setRevokeTarget(row)}
          >
            Revoke
          </button>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            style={{ padding: "5px 9px", fontSize: 12 }}
            disabled={busy}
            onClick={() =>
              setRevokeAllTarget({
                userId: row.userId,
                username: row.username || row.fullName || `User #${row.userId}`,
              })
            }
          >
            Revoke All
          </button>
        </div>
      ),
    },
  ];

  const privilegedColumns = [
    { key: "fullName", label: "Name", render: (r) => <strong>{r.fullName}</strong> },
    { key: "username", label: "Username" },
    {
      key: "roleName",
      label: "Role",
      render: (r) => <span className="sa-badge sa-badge-neutral">{r.roleName}</span>,
    },
    { key: "email", label: "Email" },
    {
      key: "isActive",
      label: "Account Status",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <SaStatusBadge status={r.isActive ? "Active" : "Inactive"} />
          {r.isLocked ? (
            <span className="sa-badge sa-badge-danger">Locked</span>
          ) : Number(r.failedLoginAttempts || 0) > 0 ? (
            <span className="sa-badge sa-badge-pending">Failed: {r.failedLoginAttempts}</span>
          ) : null}
        </div>
      ),
    },
    {
      key: "mfaEnabled",
      label: "MFA Status",
      render: (r) =>
        typeof r.mfaEnabled === "boolean" ? (
          <span className={`sa-badge ${r.mfaEnabled ? "sa-badge-active" : "sa-badge-neutral"}`}>
            {r.mfaEnabled ? "MFA Enabled" : "Not Enrolled"}
          </span>
        ) : (
          <span className="sa-badge sa-badge-neutral">Unavailable</span>
        ),
    },
    {
      key: "sessionActions",
      label: "Security Control",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            style={{ padding: "5px 9px", fontSize: 12 }}
            onClick={() => {
              setUserFilter(String(r.userId));
              setPage(1);
            }}
          >
            Filter Sessions
          </button>
          {r.isLocked && (
            <button
              type="button"
              className="sa-btn sa-btn-primary"
              style={{ padding: "5px 9px", fontSize: 12 }}
              disabled={busy}
              onClick={() =>
                setUnlockTarget({
                  userId: r.userId,
                  username: r.username || r.fullName || `User #${r.userId}`,
                  failedLoginAttempts: r.failedLoginAttempts || 0,
                  lockoutUntil: r.lockoutUntil,
                })
              }
            >
              Unlock Account
            </button>
          )}
          <button
            type="button"
            className="sa-btn sa-btn-danger"
            style={{ padding: "5px 9px", fontSize: 12 }}
            disabled={busy}
            onClick={() =>
              setRevokeAllTarget({
                userId: r.userId,
                username: r.username || r.fullName || `User #${r.userId}`,
              })
            }
          >
            Revoke All
          </button>
        </div>
      ),
    },
  ];

  const lockedColumns = [
    {
      key: "username",
      label: "User",
      render: (r) => (
        <div>
          <strong>{r.fullName || r.username}</strong>
          <div style={{ fontSize: 12, color: "#94a3b8" }}>
            @{r.username} · {r.roleName || "Staff"}
          </div>
        </div>
      ),
    },
    { key: "organizationName", label: "Organization", render: (r) => r.organizationName || "Platform / Global" },
    {
      key: "failedLoginAttempts",
      label: "Failed Attempts",
      render: (r) => <span className="sa-badge sa-badge-danger">{r.failedLoginAttempts || 0} failed</span>,
    },
    { key: "lockoutUntil", label: "Locked Until", render: (r) => formatTimestamp(r.lockoutUntil) },
    { key: "lastFailedLoginAt", label: "Last Failure", render: (r) => formatTimestamp(r.lastFailedLoginAt) },
    {
      key: "actions",
      label: "Recovery",
      render: (r) => (
        <button
          type="button"
          className="sa-btn sa-btn-primary"
          style={{ padding: "5px 10px", fontSize: 12 }}
          disabled={busy}
          onClick={() =>
            setUnlockTarget({
              userId: r.userId,
              username: r.username || r.fullName || `User #${r.userId}`,
              failedLoginAttempts: r.failedLoginAttempts || 0,
              lockoutUntil: r.lockoutUntil,
            })
          }
        >
          Unlock Account
        </button>
      ),
    },
  ];

  const auditColumns = [
    { key: "timestamp", label: "Timestamp", render: (r) => formatTimestamp(r.timestamp || r.createdAt) },
    { key: "username", label: "Actor", render: (r) => r.username || r.actorName || "System" },
    {
      key: "action",
      label: "Action",
      render: (r) => (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <strong>{r.action || "—"}</strong>
          {r.severity && (
            <span className={`sa-badge ${r.severity === "WARN" ? "sa-badge-pending" : "sa-badge-neutral"}`} style={{ fontSize: 10 }}>
              {r.severity}
            </span>
          )}
        </div>
      ),
    },
    { key: "ipAddress", label: "IP / Entity", render: (r) => r.ipAddress || r.entityType || r.targetType || "—" },
    { key: "details", label: "Details", render: (r) => r.details || r.description || "—" },
  ];

  return (
    <div>
      <SaModuleHeader
        title="Security & Access / Session Management"
        subtitle="Inspect active user sessions, enforce immediate JWT revocation, audit account protections, and monitor privileged accounts."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={directoryState.loading || sessionsState.loading}
              onClick={handleRefreshAll}
            >
              {directoryState.loading || sessionsState.loading ? "Refreshing..." : "Refresh All"}
            </button>
            {typeof onNavigateModule === "function" && (
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={() => onNavigateModule("audit-logs")}
              >
                Full Audit Logs
              </button>
            )}
          </div>
        }
      />

      {actionBanner && (
        <div
          className={`sa-banner ${actionBanner.success ? "sa-banner-success" : "sa-banner-error"}`}
          role="status"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}
        >
          <span>{actionBanner.message}</span>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            style={{ padding: "3px 8px", fontSize: 12 }}
            onClick={() => setActionBanner(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {directoryFailed && (
        <SaStateBanner
          loading={false}
          error={directoryState.usersRes?.error}
          endpoint={directoryState.usersRes?.endpoint}
          onRetry={handleRefreshAll}
        />
      )}

      {/* KPI Summary Cards */}
      <div className="sa-kpi-grid" style={{ marginBottom: 18 }}>
        <div className="sa-kpi-card">
          <div className="sa-kpi-label">Active Sessions</div>
          <div className="sa-kpi-value">
            {sessionsState.res?.success && activeSessionsCount !== null ? activeSessionsCount : "Unavailable"}
          </div>
          <div className="sa-kpi-sub">
            {sessionsState.res?.success
              ? `Revoked: ${revokedSessionsCount} · Expired: ${expiredSessionsCount}`
              : "Session API unreachable"}
          </div>
        </div>
        <div className="sa-kpi-card">
          <div className="sa-kpi-label">Total Users</div>
          <div className="sa-kpi-value">{users.length}</div>
          <div className="sa-kpi-sub">
            Active: {activeUsersCount} · Inactive: {Math.max(0, users.length - activeUsersCount)}
          </div>
        </div>
        <div className="sa-kpi-card">
          <div className="sa-kpi-label">Privileged Accounts</div>
          <div className="sa-kpi-value">{privilegedUsers.length}</div>
          <div className="sa-kpi-sub">SuperAdmin, OrgAdmin & RestaurantAdmin</div>
        </div>
        <div className="sa-kpi-card">
          <div className="sa-kpi-label">Failed Staff Logins (24h)</div>
          <div className="sa-kpi-value">
            {securitySummary ? Number(securitySummary.failedLoginsWindow || 0) : "Unavailable"}
          </div>
          <div className="sa-kpi-sub">
            {securitySummary
              ? `Lockout events triggered: ${Number(securitySummary.lockoutEventsWindow || 0)}`
              : "Security overview endpoint unreachable"}
          </div>
        </div>
        <div className="sa-kpi-card">
          <div className="sa-kpi-label">Locked Staff Accounts</div>
          <div className="sa-kpi-value">
            {securitySummary ? Number(securitySummary.currentlyLockedCount || 0) : "Unavailable"}
          </div>
          <div className="sa-kpi-sub">
            {securitySummary
              ? `MFA Enrolled: ${Number(securitySummary.mfaEnabledCount || 0)} / ${Number(securitySummary.totalUsers || 0)}`
              : "Security overview endpoint unreachable"}
          </div>
        </div>
        <div className="sa-kpi-card">
          <div className="sa-kpi-label">Privileged MFA Adoption</div>
          <div className="sa-kpi-value">
            {securitySummary
              ? `${Number(securitySummary.privilegedMfaEnabledCount || 0)} / ${Number(securitySummary.privilegedUsersCount || 0)}`
              : "Unavailable"}
          </div>
          <div className="sa-kpi-sub">TOTP enrolled across SuperAdmin & Admin roles</div>
        </div>
      </div>

      {/* Personal Super Admin TOTP MFA Self-Service */}
      <section className="sa-card" style={{ marginBottom: 18 }} aria-label="Multi-factor authentication management">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>Your Account Two-Factor Authentication (TOTP MFA)</strong>
            <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
              Protect your Super Admin credentials with an authenticator app and encrypted recovery codes.
            </div>
          </div>
          {mfaState.loading ? (
            <span className="sa-badge sa-badge-neutral">Checking MFA...</span>
          ) : mfaState.status?.mfaEnabled ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span className="sa-badge sa-badge-active">
                MFA Enabled ({Number(mfaState.status?.recoveryCodesRemaining || 0)} recovery codes left)
              </span>
              <button
                type="button"
                className="sa-btn sa-btn-danger"
                disabled={mfaState.mfaBusy}
                onClick={() =>
                  setMfaState((prev) => ({
                    ...prev,
                    disableOpen: true,
                    disablePassword: "",
                    disableCode: "",
                    disableUseRecovery: false,
                    error: "",
                  }))
                }
              >
                Disable MFA
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="sa-btn sa-btn-primary"
              disabled={mfaState.mfaBusy || Boolean(mfaState.enrollment)}
              onClick={handleStartMfaEnrollment}
            >
              {mfaState.mfaBusy ? "Preparing..." : "Enable TOTP MFA"}
            </button>
          )}
        </div>

        {mfaState.error && (
          <div className="sa-banner sa-banner-error" role="alert" style={{ marginBottom: 10 }}>
            {mfaState.error}
          </div>
        )}

        {mfaState.enrollment && (
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "auto 1fr",
              gap: 16,
              alignItems: "center",
              padding: 14,
              borderRadius: 10,
              background: "rgba(15, 23, 42, 0.55)",
              border: "1px solid rgba(148, 163, 184, 0.2)",
            }}
          >
            {mfaState.enrollment.qrDataUrl && (
              <img
                src={mfaState.enrollment.qrDataUrl}
                alt="Authenticator QR Code"
                width={180}
                height={180}
                style={{ borderRadius: 8, background: "#fff", padding: 6 }}
              />
            )}
            <form onSubmit={handleVerifyMfaEnrollment} style={{ display: "grid", gap: 10 }}>
              <div style={{ fontSize: 13 }}>
                <strong>1. Scan QR Code</strong> using Google Authenticator, Authy, 1Password, or Microsoft Authenticator.
              </div>
              <div style={{ fontSize: 12, color: "#94a3b8", wordBreak: "break-all" }}>
                <strong>Manual setup key:</strong> <code>{mfaState.enrollment.manualEntryKey}</code>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <input
                  type="text"
                  inputMode="numeric"
                  className="sa-input"
                  aria-label="Authenticator 6-digit verification code"
                  placeholder="Enter 6-digit code"
                  value={mfaState.verifyCode}
                  onChange={(e) => setMfaState((prev) => ({ ...prev, verifyCode: e.target.value }))}
                  style={{ maxWidth: 210 }}
                />
                <button type="submit" className="sa-btn sa-btn-primary" disabled={mfaState.mfaBusy}>
                  {mfaState.mfaBusy ? "Verifying..." : "Verify & Activate MFA"}
                </button>
                <button
                  type="button"
                  className="sa-btn sa-btn-secondary"
                  disabled={mfaState.mfaBusy}
                  onClick={() => setMfaState((prev) => ({ ...prev, enrollment: null, verifyCode: "", error: "" }))}
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        )}

        {Array.isArray(mfaState.recoveryCodes) && mfaState.recoveryCodes.length > 0 && (
          <div
            style={{
              marginTop: 12,
              padding: 14,
              borderRadius: 10,
              background: "rgba(234, 179, 8, 0.08)",
              border: "1px solid rgba(234, 179, 8, 0.35)",
            }}
          >
            <strong style={{ display: "block", marginBottom: 6, fontSize: 13.5 }}>
              Save Your Single-Use Recovery Codes Now (Shown Once)
            </strong>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
                gap: 8,
                fontFamily: "monospace",
                fontSize: 13,
              }}
            >
              {mfaState.recoveryCodes.map((code) => (
                <code
                  key={code}
                  style={{
                    padding: "6px 8px",
                    borderRadius: 6,
                    background: "rgba(15, 23, 42, 0.7)",
                    textAlign: "center",
                  }}
                >
                  {code}
                </code>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Honest Security Capabilities Audit */}
      <section className="sa-card" style={{ marginBottom: 18 }} aria-label="Account security audit">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
          <div>
            <strong style={{ fontSize: 15 }}>Account Security Capabilities Audit</strong>
            <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
              Verified server-side security controls and documented dependencies across the authentication pipeline.
            </div>
          </div>
        </div>
        <div className="sa-grid-2">
          {SECURITY_AUDIT_MATRIX.map((cap) => (
            <div
              key={cap.key}
              style={{
                padding: "10px 12px",
                borderRadius: 10,
                background: "rgba(15, 23, 42, 0.55)",
                border: "1px solid rgba(148, 163, 184, 0.16)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                gap: 10,
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{cap.name}</div>
                <div style={{ fontSize: 12, color: "#94a3b8", marginTop: 3, lineHeight: 1.45 }}>{cap.detail}</div>
              </div>
              <span className={`sa-badge ${getAuditBadgeVariant(cap.status)}`} style={{ flexShrink: 0 }}>
                {cap.status}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Active & Historical User Sessions */}
      <section className="sa-card" style={{ marginBottom: 18 }} aria-label="User sessions management">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div>
            <strong style={{ fontSize: 15.5 }}>User Sessions & Live JWT Revocation</strong>
            <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
              Revoking a session immediately invalidates its JWT (sid claim) across protected APIs.
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select
              className="sa-select"
              aria-label="Select user to revoke all sessions"
              value={selectedBulkUserId}
              onChange={(e) => setSelectedBulkUserId(e.target.value)}
              style={{ minWidth: 210 }}
            >
              <option value="">Select user for bulk revoke...</option>
              {users.map((u) => (
                <option key={u.userId} value={String(u.userId)}>
                  @{u.username} ({u.roleName})
                </option>
              ))}
            </select>
            <button
              type="button"
              className="sa-btn sa-btn-danger"
              disabled={!selectedBulkUserId || busy}
              onClick={handleBulkUserSelectRevoke}
            >
              Revoke All Sessions for User
            </button>
          </div>
        </div>

        {/* Filter Bar */}
        <form
          onSubmit={handleSearchSubmit}
          className="sa-filter-bar"
          style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
        >
          <input
            type="search"
            className="sa-input"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search username, email, IP, device, key prefix..."
            aria-label="Search sessions"
            style={{ minWidth: 230, flex: "1 1 230px" }}
          />
          <button type="submit" className="sa-btn sa-btn-secondary">
            Search
          </button>

          <select
            className="sa-select"
            aria-label="Filter sessions by status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All States</option>
            <option value="Active">Active</option>
            <option value="Revoked">Revoked</option>
            <option value="Expired">Expired</option>
          </select>

          <select
            className="sa-select"
            aria-label="Filter sessions by user"
            value={userFilter}
            onChange={(e) => {
              setUserFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Users</option>
            {users.map((u) => (
              <option key={u.userId} value={String(u.userId)}>
                @{u.username} ({u.roleName})
              </option>
            ))}
          </select>

          <select
            className="sa-select"
            aria-label="Filter sessions by organization"
            value={orgFilter}
            onChange={(e) => {
              setOrgFilter(e.target.value);
              setPage(1);
            }}
          >
            <option value="all">All Organizations</option>
            {orgOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>

          <SaDateRangeFilter
            preset={dateRange.preset}
            startDate={dateRange.startDate}
            endDate={dateRange.endDate}
            onChange={(next) => {
              setDateRange(next);
              setPage(1);
            }}
            ariaLabel="Filter sessions by activity date"
          />

          <button type="button" className="sa-btn sa-btn-secondary" onClick={handleClearFilters}>
            Clear Filters
          </button>
        </form>

        <SaStateBanner
          loading={sessionsState.loading}
          integrationPending={sessionsState.res?.integrationPending}
          error={sessionsState.res && !sessionsState.res.success ? sessionsState.res.error : ""}
          endpoint={sessionsState.res?.endpoint}
          empty={!sessionsState.loading && sessionsState.res?.success && sessions.length === 0}
          emptyMessage="No user sessions matched the selected filters."
          onRetry={loadSessions}
        />

        {!sessionsState.loading && sessions.length > 0 && (
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  {sessionColumns.map((col) => (
                    <th key={col.key}>{col.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {sessions.map((row, idx) => (
                  <tr
                    key={row.id ?? idx}
                    className="sa-row-enter"
                    style={{ "--sa-row-idx": Math.min(idx, 12) }}
                  >
                    {sessionColumns.map((col) => (
                      <td key={col.key}>
                        {col.render ? col.render(row) : String(row?.[col.key] ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="sa-pagination" style={{ marginTop: 10 }}>
          <span>
            Showing {sessions.length} of {totalSessions} session(s) (Page {page} of {totalPages})
          </span>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <select
              className="sa-select"
              aria-label="Sessions per page"
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setPage(1);
              }}
              style={{ minHeight: 34, padding: "4px 8px", fontSize: 12.5 }}
            >
              {[10, 15, 25, 50].map((sz) => (
                <option key={sz} value={sz}>
                  {sz} / page
                </option>
              ))}
            </select>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={page <= 1 || sessionsState.loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              Previous
            </button>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={page >= totalPages || sessionsState.loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            >
              Next
            </button>
          </div>
        </div>
      </section>

      {/* Currently Locked Staff/Admin Accounts */}
      <section className="sa-card" style={{ marginBottom: 18 }} aria-label="Locked staff accounts">
        <div style={{ marginBottom: 10 }}>
          <strong style={{ fontSize: 15 }}>Locked Accounts & Recovery ({lockedAccounts.length})</strong>
          <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
            Accounts currently locked due to repeated failed login or MFA verification attempts. Unlocking resets failure counters with an audit trail entry.
          </div>
        </div>
        <SaDataTable
          columns={lockedColumns}
          rows={lockedAccounts}
          loading={directoryState.loading}
          rowKey={(r) => `locked-${r.userId}`}
          emptyMessage="No accounts are currently locked."
        />
      </section>

      {/* Privileged Accounts Table */}
      <section className="sa-card" style={{ marginBottom: 18 }} aria-label="Privileged accounts">
        <div style={{ marginBottom: 10 }}>
          <strong style={{ fontSize: 15 }}>Privileged Accounts ({privilegedUsers.length})</strong>
          <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
            Platform Super Admin, Organization Admin, and Restaurant Admin identities.
          </div>
        </div>
        <SaDataTable
          columns={privilegedColumns}
          rows={privilegedUsers}
          loading={directoryState.loading}
          rowKey={(r) => r.userId}
          emptyMessage="No privileged accounts returned."
        />
      </section>

      {/* Security-Related Audit Events */}
      <section className="sa-card" aria-label="Security audit events">
        <div style={{ marginBottom: 10 }}>
          <strong style={{ fontSize: 15 }}>Recent Platform Security & Audit Events</strong>
          <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
            Failed logins, account lockouts, unlock actions, MFA lifecycle events, session revocations, and password changes recorded in audit_logs.
          </div>
        </div>
        <SaDataTable
          columns={auditColumns}
          rows={securityAuditEvents}
          loading={directoryState.loading}
          rowKey={(r, idx) => r.logId || r.auditLogId || r.id || idx}
          emptyMessage="No audit log events available."
        />
      </section>

      {/* Session Details Modal */}
      <SaModal
        isOpen={detailModalOpen}
        title="Session Details"
        subtitle={
          detailState.session
            ? `Session #${detailState.session.id} · @${detailState.session.username}`
            : undefined
        }
        onClose={() => {
          if (!busy) setDetailModalOpen(false);
        }}
      >
        {detailState.loading && <div className="sa-banner sa-banner-neutral">Loading session metadata...</div>}
        {!detailState.loading && detailState.res && !detailState.res.success && (
          <SaStateBanner
            loading={false}
            integrationPending={detailState.res.integrationPending}
            error={detailState.res.error}
            endpoint={detailState.res.endpoint}
          />
        )}
        {detailState.session && (
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <SaStatusBadge status={getSessionBadgeStatus(detailState.session.status)} />
              <span className="sa-badge sa-badge-neutral">{detailState.session.roleName || "Unknown Role"}</span>
              {detailState.session.isCurrentSession && (
                <span className="sa-badge sa-badge-active">Current Session</span>
              )}
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 10,
                fontSize: 13,
                padding: 12,
                borderRadius: 10,
                background: "rgba(15, 23, 42, 0.55)",
                border: "1px solid rgba(148, 163, 184, 0.16)",
              }}
            >
              <div>
                <strong>User:</strong> {detailState.session.fullName || detailState.session.username} (@
                {detailState.session.username})
              </div>
              <div>
                <strong>Email:</strong> {detailState.session.email || "—"}
              </div>
              <div>
                <strong>Organization:</strong> {detailState.session.organizationName || "Platform / Global"}
              </div>
              <div>
                <strong>Session Key Prefix:</strong> <code>{detailState.session.sessionKeyPrefix || "—"}</code>
              </div>
              <div>
                <strong>Device / Browser:</strong> {detailState.session.deviceSummary || "Unknown Client"}
              </div>
              <div>
                <strong>IP Address:</strong> {detailState.session.ipAddress || "Not recorded"}
              </div>
              <div>
                <strong>Created:</strong> {formatTimestamp(detailState.session.createdAt)}
              </div>
              <div>
                <strong>Last Activity:</strong> {formatTimestamp(detailState.session.lastActivityAt)}
              </div>
              <div>
                <strong>Expires At:</strong> {formatTimestamp(detailState.session.expiresAt)}
              </div>
              <div>
                <strong>Revoked At:</strong> {formatTimestamp(detailState.session.revokedAt)}
              </div>
              <div>
                <strong>Revoked By:</strong> {detailState.session.revokedByUsername || "—"}
              </div>
              <div>
                <strong>Revocation Reason:</strong> {detailState.session.revocationReason || "—"}
              </div>
            </div>

            {detailState.session.userAgent && (
              <div style={{ fontSize: 12, color: "#94a3b8", wordBreak: "break-word" }}>
                <strong>User-Agent:</strong> {detailState.session.userAgent}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
              {detailState.session.status === "Active" && (
                <button
                  type="button"
                  className="sa-btn sa-btn-danger"
                  disabled={busy}
                  onClick={() => setRevokeTarget(detailState.session)}
                >
                  Revoke This Session
                </button>
              )}
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                disabled={busy}
                onClick={() =>
                  setRevokeAllTarget({
                    userId: detailState.session.userId,
                    username: detailState.session.username || `User #${detailState.session.userId}`,
                  })
                }
              >
                Revoke All Sessions for User
              </button>
            </div>
          </div>
        )}
      </SaModal>

      {/* Account Unlock Confirm Dialog */}
      <SaConfirmDialog
        isOpen={Boolean(unlockTarget)}
        title="Unlock Locked Staff/Admin Account"
        message={
          unlockTarget
            ? `Unlock "@${unlockTarget.username}" (${unlockTarget.failedLoginAttempts} failed attempts, locked until ${formatTimestamp(unlockTarget.lockoutUntil)}) and reset its failure counter?`
            : ""
        }
        confirmLabel="Unlock Account"
        requireReason
        busy={busy}
        onCancel={() => {
          if (!busy) setUnlockTarget(null);
        }}
        onConfirm={handleConfirmUnlockUser}
      />

      {/* Disable MFA Confirmation Modal */}
      <SaModal
        isOpen={mfaState.disableOpen}
        title="Disable Two-Factor Authentication"
        subtitle="Confirm your current password and a valid authenticator or recovery code. Other active sessions will be revoked."
        onClose={() => {
          if (!mfaState.mfaBusy) {
            setMfaState((prev) => ({ ...prev, disableOpen: false, error: "" }));
          }
        }}
      >
        <form onSubmit={handleConfirmDisableMfa} style={{ display: "grid", gap: 12 }}>
          {mfaState.error && (
            <div className="sa-banner sa-banner-error" role="alert">
              {mfaState.error}
            </div>
          )}
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-disable-mfa-pw">
              Current Password
            </label>
            <input
              id="sa-disable-mfa-pw"
              type="password"
              className="sa-input"
              required
              value={mfaState.disablePassword}
              onChange={(e) => setMfaState((prev) => ({ ...prev, disablePassword: e.target.value }))}
              placeholder="Enter current password"
            />
          </div>
          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-disable-mfa-code">
              {mfaState.disableUseRecovery ? "Recovery Code" : "6-Digit Authenticator Code"}
            </label>
            <input
              id="sa-disable-mfa-code"
              type="text"
              className="sa-input"
              required
              value={mfaState.disableCode}
              onChange={(e) => setMfaState((prev) => ({ ...prev, disableCode: e.target.value }))}
              placeholder={mfaState.disableUseRecovery ? "XXXX-XXXX" : "123456"}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={mfaState.mfaBusy}
              onClick={() =>
                setMfaState((prev) => ({
                  ...prev,
                  disableUseRecovery: !prev.disableUseRecovery,
                  disableCode: "",
                }))
              }
            >
              {mfaState.disableUseRecovery ? "Use Authenticator Code" : "Use Recovery Code"}
            </button>
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                disabled={mfaState.mfaBusy}
                onClick={() => setMfaState((prev) => ({ ...prev, disableOpen: false, error: "" }))}
              >
                Cancel
              </button>
              <button type="submit" className="sa-btn sa-btn-danger" disabled={mfaState.mfaBusy}>
                {mfaState.mfaBusy ? "Disabling..." : "Confirm Disable MFA"}
              </button>
            </div>
          </div>
        </form>
      </SaModal>

      {/* Individual Session Revocation Dialog */}
      <SaConfirmDialog
        isOpen={Boolean(revokeTarget)}
        title="Revoke User Session"
        message={
          revokeTarget
            ? `Revoke session #${revokeTarget.id} for "@${revokeTarget.username}" (${revokeTarget.deviceSummary || "Unknown Client"})? The session JWT will immediately stop being accepted on all protected endpoints.`
            : ""
        }
        confirmLabel="Revoke Session"
        danger
        requireReason
        busy={busy}
        onCancel={() => {
          if (!busy) setRevokeTarget(null);
        }}
        onConfirm={handleConfirmRevokeSession}
      />

      {/* Bulk User Session Revocation Dialog */}
      <SaConfirmDialog
        isOpen={Boolean(revokeAllTarget)}
        title="Revoke All Active User Sessions"
        message={
          revokeAllTarget
            ? `Revoke all active sessions for "@${revokeAllTarget.username}" (excluding your own current Super Admin session if applicable)? Existing tokens for this user will immediately fail server-side authentication.`
            : ""
        }
        confirmLabel="Revoke All Sessions"
        danger
        requireReason
        busy={busy}
        onCancel={() => {
          if (!busy) setRevokeAllTarget(null);
        }}
        onConfirm={handleConfirmRevokeUserSessions}
      />
    </div>
  );
}
