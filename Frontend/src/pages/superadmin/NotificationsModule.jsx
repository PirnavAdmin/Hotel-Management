import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  apiArchiveNotification,
  apiCreateNotification,
  apiGetNotificationById,
  apiGetNotifications,
  apiGetPlatformSettings,
  apiGetRegistrations,
  apiGetSaasBillingInvoices,
  apiGetSubscriptions,
  apiGetTenants,
  apiMarkAllNotificationsRead,
  apiMarkNotificationRead,
  createSuperAdminNotificationConnection,
} from "../../api/superAdminApi";
import { getSession, isAllowedForRoute } from "../../utils/auth";
import { decodeJwtClaims, isTokenExpired } from "../../utils/authSecurity";
import SaDateRangeFilter from "../../components/superadmin/SaDateRangeFilter";
import { toLocalYmd } from "../../utils/superAdminExport";
import {
  SaConfirmDialog,
  SaModal,
  SaModuleHeader,
  SaStateBanner,
  SaStatusBadge,
} from "../../components/superadmin/SuperAdminUI";

const EMPTY_CREATE_FORM = {
  title: "",
  message: "",
  category: "System",
  severity: "INFO",
  scope: "Platform",
  organizationId: "",
  actionModule: "",
  dedupeKey: "",
};

const NOTIFICATION_CATEGORIES = [
  "Registrations",
  "Subscriptions",
  "Billing",
  "Security",
  "System",
  "Announcements",
];

const ACTION_MODULE_OPTIONS = [
  { value: "", label: "None" },
  { value: "registrations", label: "Registrations" },
  { value: "subscriptions", label: "Subscriptions" },
  { value: "billing", label: "SaaS Billing" },
  { value: "tenants", label: "Tenants" },
  { value: "restaurants", label: "Restaurants & Brands" },
  { value: "audit-logs", label: "Audit Logs" },
  { value: "security", label: "Security & Access" },
  { value: "system-health", label: "System Health" },
  { value: "support", label: "Support" },
  { value: "settings", label: "Platform Settings" },
];

function generateDedupeKey() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `sa-notif-${crypto.randomUUID()}`;
  }
  return `sa-notif-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function SeverityBadge({ severity }) {
  const s = String(severity || "INFO").toUpperCase();
  const variant =
    s === "CRITICAL"
      ? "sa-badge-danger"
      : s === "WARNING"
        ? "sa-badge-pending"
        : "sa-badge-active";
  return <span className={`sa-badge ${variant}`}>{s}</span>;
}

function NotificationStatusBadge({ status }) {
  const s = String(status || "Unread").trim();
  const low = s.toLowerCase();
  const variant =
    low === "unread"
      ? "sa-badge-pending"
      : low === "read"
        ? "sa-badge-active"
        : "sa-badge-neutral";
  return <span className={`sa-badge ${variant}`}>{s}</span>;
}

function validateCreateForm(form) {
  const errors = {};
  const title = String(form.title || "").trim();
  if (title.length < 3 || title.length > 200) {
    errors.title = "Title must be between 3 and 200 characters.";
  }
  const message = String(form.message || "").trim();
  if (message.length < 3 || message.length > 2000) {
    errors.message = "Message must be between 3 and 2000 characters.";
  }
  if (form.scope === "Tenant" && !form.organizationId) {
    errors.organizationId = "Select a tenant organization for Tenant-scoped notifications.";
  }
  return errors;
}

const EMPTY_REALTIME_PATCH = {
  inserted: [],
  patchedById: {},
  unreadDelta: 0,
  totalDelta: 0,
  markAllReadUnreadCount: null,
};

function readValidSuperAdminContext() {
  if (typeof window === "undefined") return { token: "", userId: null };
  let token = "";
  let session = getSession();
  try {
    token = String(localStorage.getItem("avsr_jwt_token") || "").trim();
    if (!session) {
      session = JSON.parse(localStorage.getItem("avsr_admin_session") || "null");
    }
  } catch {
    session = null;
  }
  if (!token || isTokenExpired(token) || !isAllowedForRoute(session, "/super-admin")) {
    return { token: "", userId: null };
  }
  const claims = decodeJwtClaims(token);
  const rawUid = session?.userId ?? claims?.userId ?? claims?.nameid ?? claims?.sub ?? null;
  const uid = Number(rawUid);
  return {
    token,
    userId: Number.isFinite(uid) && uid > 0 ? uid : null,
  };
}

function matchesSearchAndDateFilters(item, filters) {
  if (!item) return false;
  const q = String(filters.searchQuery || "").trim().toLowerCase();
  if (q) {
    const haystack = [
      item.title,
      item.message,
      item.category,
      item.sourceType,
      item.organizationName,
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(q)) return false;
  }
  if (filters.fromDate || filters.toDate) {
    const createdMs = item.createdAt ? Date.parse(item.createdAt) : NaN;
    if (!Number.isFinite(createdMs)) return false;
    if (filters.fromDate) {
      const fromMs = Date.parse(`${filters.fromDate}T00:00:00.000Z`);
      if (Number.isFinite(fromMs) && createdMs < fromMs) return false;
    }
    if (filters.toDate) {
      const toMs = Date.parse(`${filters.toDate}T23:59:59.999Z`);
      if (Number.isFinite(toMs) && createdMs > toMs) return false;
    }
  }
  return true;
}

function matchesCurrentNotificationFilters(item, filters) {
  if (!item) return false;
  const st = String(item.status || "Unread");
  if (filters.statusFilter === "active" && st.toLowerCase() === "archived") return false;
  if (
    filters.statusFilter !== "all" &&
    filters.statusFilter !== "active" &&
    st.toLowerCase() !== String(filters.statusFilter).toLowerCase()
  ) {
    return false;
  }
  if (
    filters.severityFilter !== "all" &&
    String(item.severity || "").toUpperCase() !== String(filters.severityFilter).toUpperCase()
  ) {
    return false;
  }
  if (
    filters.inboxCategoryFilter !== "all" &&
    String(item.category || "").toLowerCase() !== String(filters.inboxCategoryFilter).toLowerCase()
  ) {
    return false;
  }
  if (
    filters.scopeFilter !== "all" &&
    String(item.scope || "").toLowerCase() !== String(filters.scopeFilter).toLowerCase()
  ) {
    return false;
  }
  if (
    filters.scopeFilter !== "Platform" &&
    filters.orgFilter !== "all" &&
    String(item.organizationId ?? "") !== String(filters.orgFilter)
  ) {
    return false;
  }
  return matchesSearchAndDateFilters(item, filters);
}

function matchesMarkAllReadScope(item, payload) {
  if (!item) return false;
  if (
    payload.organizationId !== undefined &&
    payload.organizationId !== null &&
    String(item.organizationId ?? "") !== String(payload.organizationId)
  ) {
    return false;
  }
  if (
    payload.scope &&
    String(item.scope || "").toLowerCase() !== String(payload.scope).toLowerCase()
  ) {
    return false;
  }
  if (
    payload.category &&
    String(item.category || "").toLowerCase() !== String(payload.category).toLowerCase()
  ) {
    return false;
  }
  if (
    payload.severity &&
    String(item.severity || "").toUpperCase() !== String(payload.severity).toUpperCase()
  ) {
    return false;
  }
  return true;
}

function getRealtimeBadgeMeta(status) {
  switch (status) {
    case "connected":
      return { label: "Live Push: Connected", className: "sa-badge-active" };
    case "reconnecting":
    case "connecting":
      return { label: "Live Push: Reconnecting...", className: "sa-badge-pending" };
    default:
      return { label: "Live Push: Offline (API Fallback)", className: "sa-badge-neutral" };
  }
}

export default function NotificationsModule({ onNavigateModule }) {
  const [sectionTab, setSectionTab] = useState("all");

  // Server-backed inbox filter & pagination state
  const [statusFilter, setStatusFilter] = useState("active");
  const [severityFilter, setSeverityFilter] = useState("all");
  const [inboxCategoryFilter, setInboxCategoryFilter] = useState("all");
  const [scopeFilter, setScopeFilter] = useState("all");
  const [orgFilter, setOrgFilter] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [dateRange, setDateRange] = useState({ preset: "all", startDate: "", endDate: "", error: "" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Notification inbox state
  const [inboxState, setInboxState] = useState({ loading: true, res: null });
  const [tenantsList, setTenantsList] = useState([]);
  const [realtimeStatus, setRealtimeStatus] = useState("disconnected");
  const [realtimePatch, setRealtimePatch] = useState(EMPTY_REALTIME_PATCH);
  const [liveToast, setLiveToast] = useState(null);

  const realtimeConnRef = useRef(null);
  const connectedTokenRef = useRef("");
  const currentUserIdRef = useRef(null);
  const inboxItemsRef = useRef([]);
  const seenEventIdsRef = useRef(new Set());
  const loadInboxRef = useRef(null);
  const filterSnapshotRef = useRef({});

  // Live operational alerts state (preserved)
  const [alertsState, setAlertsState] = useState({
    loading: true,
    regsRes: null,
    subsRes: null,
    billingRes: null,
    settingsRes: null,
  });

  // Modals & action state
  const [selectedNotification, setSelectedNotification] = useState(null);
  const [detailState, setDetailState] = useState({ loading: false, res: null });
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE_FORM);
  const [createErrors, setCreateErrors] = useState({});
  const [createBanner, setCreateBanner] = useState(null);
  const [archiveTarget, setArchiveTarget] = useState(null);
  const [actionBanner, setActionBanner] = useState(null);
  const [busy, setBusy] = useState(false);
  const actionLockRef = useRef(false);

  const loadInbox = useCallback(async () => {
    if (dateRange.error) return;
    setInboxState((s) => ({ ...s, loading: true }));
    const res = await apiGetNotifications({
      status: statusFilter,
      severity: severityFilter,
      category: inboxCategoryFilter,
      scope: scopeFilter !== "all" ? scopeFilter : undefined,
      organizationId: scopeFilter !== "Platform" && orgFilter !== "all" ? orgFilter : undefined,
      search: searchQuery.trim() || undefined,
      fromDate: dateRange.startDate || undefined,
      toDate: dateRange.endDate || undefined,
      page,
      pageSize,
    });
    setInboxState({ loading: false, res });
    if (res?.success) {
      setRealtimePatch(EMPTY_REALTIME_PATCH);
    }
  }, [
    statusFilter,
    severityFilter,
    inboxCategoryFilter,
    scopeFilter,
    orgFilter,
    searchQuery,
    dateRange.startDate,
    dateRange.endDate,
    dateRange.error,
    page,
    pageSize,
  ]);

  const loadOperationalAlerts = useCallback(async () => {
    setAlertsState((s) => ({ ...s, loading: true }));
    const [regsRes, subsRes, billingRes, settingsRes, tenantsRes] = await Promise.all([
      apiGetRegistrations({ status: "all" }),
      apiGetSubscriptions(),
      apiGetSaasBillingInvoices({ status: "all" }),
      apiGetPlatformSettings(),
      apiGetTenants({ status: "all" }),
    ]);
    setAlertsState({ loading: false, regsRes, subsRes, billingRes, settingsRes });
    if (tenantsRes?.success) {
      const items = Array.isArray(tenantsRes.data)
        ? tenantsRes.data
        : Array.isArray(tenantsRes.data?.items)
          ? tenantsRes.data.items
          : [];
      setTenantsList(items);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadInbox(), loadOperationalAlerts()]);
  }, [loadInbox, loadOperationalAlerts]);

  useEffect(() => {
    loadInboxRef.current = loadInbox;
    filterSnapshotRef.current = {
      statusFilter,
      severityFilter,
      inboxCategoryFilter,
      scopeFilter,
      orgFilter,
      searchQuery,
      fromDate: dateRange.startDate,
      toDate: dateRange.endDate,
      page,
    };
  }, [
    loadInbox,
    statusFilter,
    severityFilter,
    inboxCategoryFilter,
    scopeFilter,
    orgFilter,
    searchQuery,
    dateRange.startDate,
    dateRange.endDate,
    page,
  ]);

  useEffect(() => {
    loadInbox();
  }, [loadInbox]);

  const recordSeenEventId = useCallback((eventId) => {
    if (!eventId) return true;
    const seen = seenEventIdsRef.current;
    if (seen.has(eventId)) return false;
    if (seen.size >= 250) {
      const oldestKey = seen.values().next().value;
      if (oldestKey !== undefined) seen.delete(oldestKey);
    }
    seen.add(eventId);
    return true;
  }, []);

  const handleRealtimeEvent = useCallback(
    (eventName, payload) => {
      if (!payload || eventName === "Connected" || eventName === "SessionRevoked") return;
      if (!recordSeenEventId(payload.eventId)) {
        return;
      }

      if (eventName === "NotificationsAllRead") {
        const isSameActorOrGlobal =
          !payload.actorUserId ||
          !currentUserIdRef.current ||
          Number(payload.actorUserId) === Number(currentUserIdRef.current);

        setRealtimePatch((prev) => {
          const nextPatched = { ...prev.patchedById };
          const nextInserted = prev.inserted.map((n) => {
            if (
              String(n.status || "").toLowerCase() === "unread" &&
              matchesMarkAllReadScope(n, payload)
            ) {
              return { ...n, status: "Read", isRead: true, readAt: n.readAt || payload.timestamp || new Date().toISOString() };
            }
            return n;
          });

          inboxItemsRef.current.forEach((item) => {
            const id = item.notificationId ?? item.id;
            const current = nextPatched[id] ? { ...item, ...nextPatched[id] } : item;
            if (
              String(current.status || "").toLowerCase() === "unread" &&
              matchesMarkAllReadScope(current, payload)
            ) {
              nextPatched[id] = {
                ...current,
                status: "Read",
                isRead: true,
                readAt: current.readAt || payload.timestamp || new Date().toISOString(),
              };
            }
          });

          return {
            ...prev,
            unreadDelta: 0,
            markAllReadUnreadCount:
              isSameActorOrGlobal && payload.unreadCount !== undefined
                ? Number(payload.unreadCount)
                : null,
            inserted: nextInserted,
            patchedById: nextPatched,
          };
        });
        loadInboxRef.current?.();
        return;
      }

      const incoming = payload.notification;
      const incomingId = incoming?.notificationId ?? incoming?.id;
      if (!incoming || !incomingId) return;

      if (eventName === "NotificationCreated") {
        const filters = filterSnapshotRef.current;
        const canPrependDirectly =
          filters.page === 1 &&
          !String(filters.searchQuery || "").trim() &&
          !filters.fromDate &&
          !filters.toDate &&
          matchesCurrentNotificationFilters(incoming, filters);

        const existsInBase = inboxItemsRef.current.some(
          (n) => (n.notificationId ?? n.id) === incomingId
        );

        setRealtimePatch((prev) => {
          const alreadyInserted = prev.inserted.some(
            (n) => (n.notificationId ?? n.id) === incomingId
          );
          const alreadyPatched = Boolean(prev.patchedById[incomingId]);
          const isNewToClient = !existsInBase && !alreadyInserted && !alreadyPatched;
          const shouldIncrementUnread =
            isNewToClient && String(incoming.status || "").toLowerCase() === "unread";
          const shouldPrepend = canPrependDirectly && !existsInBase && !alreadyInserted;

          return {
            ...prev,
            unreadDelta: prev.unreadDelta + (shouldIncrementUnread ? 1 : 0),
            totalDelta: prev.totalDelta + (isNewToClient && matchesCurrentNotificationFilters(incoming, filters) ? 1 : 0),
            markAllReadUnreadCount: null,
            inserted: shouldPrepend ? [incoming, ...prev.inserted] : prev.inserted,
          };
        });

        setLiveToast({
          id: incomingId,
          severity: incoming.severity || "INFO",
          title: incoming.title || "New platform notification",
        });

        if (!canPrependDirectly) {
          loadInboxRef.current?.();
        }
        return;
      }

      if (eventName === "NotificationRead" || eventName === "NotificationArchived") {
        const filters = filterSnapshotRef.current;
        const stFilter = String(filters.statusFilter || "");

        setRealtimePatch((prev) => {
          const baseItem = inboxItemsRef.current.find(
            (n) => (n.notificationId ?? n.id) === incomingId
          );
          const insertedItem = prev.inserted.find(
            (n) => (n.notificationId ?? n.id) === incomingId
          );
          const knownItem = prev.patchedById[incomingId] || insertedItem || baseItem || null;
          const previousStatus = knownItem ? String(knownItem.status || "").toLowerCase() : "";
          const nextStatus = String(incoming.status || "").toLowerCase();
          const statusActuallyChanged = !knownItem || previousStatus !== nextStatus;

          let wasPreviouslyUnread = false;
          if (knownItem) {
            wasPreviouslyUnread = previousStatus === "unread";
          } else if (eventName === "NotificationRead") {
            wasPreviouslyUnread = payload.wasUnread !== false;
          } else {
            wasPreviouslyUnread = payload.wasUnread === true;
          }

          const nextDelta =
            statusActuallyChanged && wasPreviouslyUnread && nextStatus !== "unread"
              ? prev.unreadDelta - 1
              : prev.unreadDelta;

          let nextTotalDelta = prev.totalDelta;
          if (statusActuallyChanged) {
            const wasInFiltered = knownItem
              ? matchesCurrentNotificationFilters(knownItem, filters)
              : false;
            const nowInFiltered = matchesCurrentNotificationFilters(incoming, filters);
            if (wasInFiltered && !nowInFiltered) {
              nextTotalDelta -= 1;
            } else if (!wasInFiltered && nowInFiltered) {
              nextTotalDelta += 1;
            }
          }

          return {
            ...prev,
            unreadDelta: nextDelta,
            totalDelta: nextTotalDelta,
            markAllReadUnreadCount: null,
            inserted: prev.inserted.map((n) =>
              (n.notificationId ?? n.id) === incomingId ? { ...n, ...incoming } : n
            ),
            patchedById: {
              ...prev.patchedById,
              [incomingId]: incoming,
            },
          };
        });

        setSelectedNotification((curr) =>
          curr && (curr.notificationId ?? curr.id) === incomingId
            ? { ...curr, ...incoming }
            : curr
        );

        const shouldRefresh =
          (eventName === "NotificationRead" && (stFilter === "Unread" || stFilter === "Read")) ||
          (eventName === "NotificationArchived" && stFilter !== "all");
        if (shouldRefresh) {
          loadInboxRef.current?.();
        }
      }
    },
    [recordSeenEventId]
  );

  useEffect(() => {
    let expiryTimer = null;

    const clearExpiryTimer = () => {
      if (expiryTimer && typeof window !== "undefined") {
        window.clearTimeout(expiryTimer);
      }
      expiryTimer = null;
    };

    const stopRealtimeClient = () => {
      clearExpiryTimer();
      connectedTokenRef.current = "";
      if (realtimeConnRef.current) {
        realtimeConnRef.current.stop();
        realtimeConnRef.current = null;
      }
    };

    const handleUnauthorizedOrRevoked = (reason) => {
      stopRealtimeClient();
      setRealtimeStatus("disconnected");
      if (typeof window !== "undefined") {
        window.dispatchEvent(
          new CustomEvent("avsr-auth-expired", {
            detail: { endpoint: "/hubs/super-admin-notifications", reason },
          })
        );
      }
    };

    const scheduleTokenExpiry = (token) => {
      clearExpiryTimer();
      const claims = decodeJwtClaims(token);
      const expSec = Number(claims?.exp);
      if (!Number.isFinite(expSec)) return;
      const msUntilExpiry = expSec * 1000 - Date.now();
      if (msUntilExpiry <= 0) {
        handleUnauthorizedOrRevoked("JWT session expired.");
        return;
      }
      // Clamp setTimeout to 24h max signed 32-bit int safety
      const safeDelay = Math.min(msUntilExpiry, 2147483000);
      expiryTimer = window.setTimeout(() => {
        if (Date.now() >= expSec * 1000) {
          handleUnauthorizedOrRevoked("JWT session expired.");
        } else {
          scheduleTokenExpiry(token);
        }
      }, safeDelay);
    };

    const startOrRestartConnection = () => {
      const ctx = readValidSuperAdminContext();
      currentUserIdRef.current = ctx.userId;

      if (!ctx.token) {
        stopRealtimeClient();
        setRealtimeStatus("disconnected");
        return;
      }

      if (realtimeConnRef.current && connectedTokenRef.current === ctx.token) {
        return;
      }

      stopRealtimeClient();
      connectedTokenRef.current = ctx.token;
      scheduleTokenExpiry(ctx.token);

      const client = createSuperAdminNotificationConnection({
        getAccessToken: () => readValidSuperAdminContext().token,
        onEvent: handleRealtimeEvent,
        onStatusChange: (status) => setRealtimeStatus(status),
        onReconnected: () => {
          loadInboxRef.current?.();
        },
        onSessionRevoked: (payload) => {
          handleUnauthorizedOrRevoked(payload?.reason || "Session revoked.");
        },
        onAuthError: () => {
          handleUnauthorizedOrRevoked("Authentication rejected by notification hub.");
        },
      });
      realtimeConnRef.current = client;
      client.start();
    };

    startOrRestartConnection();

    const handleAuthOrStorageChange = () => {
      startOrRestartConnection();
    };

    const handleAuthExpired = () => {
      stopRealtimeClient();
      setRealtimeStatus("disconnected");
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        const ctx = readValidSuperAdminContext();
        if (!ctx.token) {
          stopRealtimeClient();
          return;
        }
        realtimeConnRef.current?.verifySession?.();
      }
    };

    window.addEventListener("avsr-auth-changed", handleAuthOrStorageChange);
    window.addEventListener("avsr-auth-expired", handleAuthExpired);
    window.addEventListener("storage", handleAuthOrStorageChange);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("avsr-auth-changed", handleAuthOrStorageChange);
      window.removeEventListener("avsr-auth-expired", handleAuthExpired);
      window.removeEventListener("storage", handleAuthOrStorageChange);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      stopRealtimeClient();
    };
  }, [handleRealtimeEvent]);

  // Graceful periodic API fallback ONLY while SignalR live push is offline/reconnecting.
  useEffect(() => {
    if (realtimeStatus === "connected") return undefined;
    if (!readValidSuperAdminContext().token) return undefined;
    const timer = window.setInterval(() => {
      if (readValidSuperAdminContext().token) {
        loadInboxRef.current?.();
      }
    }, 30000);
    return () => window.clearInterval(timer);
  }, [realtimeStatus]);

  useEffect(() => {
    loadOperationalAlerts();
  }, [loadOperationalAlerts]);

  const inboxData = inboxState.res?.success ? inboxState.res.data : null;
  const baseItems = useMemo(
    () =>
      inboxData
        ? Array.isArray(inboxData.items)
          ? inboxData.items
          : Array.isArray(inboxData)
            ? inboxData
            : []
        : [],
    [inboxData]
  );

  useEffect(() => {
    inboxItemsRef.current = baseItems;
  }, [baseItems]);

  const notifications = useMemo(() => {
    const patchedBase = baseItems.map((item) => {
      const id = item.notificationId ?? item.id;
      const patch = realtimePatch.patchedById[id];
      return patch ? { ...item, ...patch } : item;
    });

    const baseIds = new Set(patchedBase.map((n) => n.notificationId ?? n.id));
    const uniqueInserted = realtimePatch.inserted.filter(
      (n) => !baseIds.has(n.notificationId ?? n.id)
    );

    const combined = [...uniqueInserted, ...patchedBase];
    const filtered = combined.filter((item) =>
      matchesCurrentNotificationFilters(item, {
        statusFilter,
        severityFilter,
        inboxCategoryFilter,
        scopeFilter,
        orgFilter,
        searchQuery,
        fromDate: dateRange.startDate,
        toDate: dateRange.endDate,
      })
    );
    return page === 1 ? filtered.slice(0, pageSize) : filtered;
  }, [
    baseItems,
    realtimePatch,
    statusFilter,
    severityFilter,
    inboxCategoryFilter,
    scopeFilter,
    orgFilter,
    searchQuery,
    dateRange.startDate,
    dateRange.endDate,
    page,
    pageSize,
  ]);

  const totalCount =
    inboxData && inboxData.totalCount !== undefined
      ? Math.max(0, Number(inboxData.totalCount) + realtimePatch.totalDelta)
      : notifications.length;
  const apiUnreadCount =
    inboxData && inboxData.unreadCount !== undefined ? Number(inboxData.unreadCount) : null;
  const unreadCount =
    realtimePatch.markAllReadUnreadCount !== null
      ? realtimePatch.markAllReadUnreadCount
      : apiUnreadCount !== null
        ? Math.max(0, apiUnreadCount + realtimePatch.unreadDelta)
        : null;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));

  useEffect(() => {
    if (inboxState.res?.success && page > totalPages) {
      setPage(totalPages);
    }
  }, [inboxState.res?.success, page, totalPages]);

  const orgOptions = useMemo(() => {
    const seen = new Set();
    return tenantsList
      .map((t) => ({
        id: String(t.organizationId ?? t.id),
        name: t.organizationName || `Org #${t.organizationId ?? t.id}`,
      }))
      .filter((o) => {
        if (!o.id || seen.has(o.id)) return false;
        seen.add(o.id);
        return true;
      });
  }, [tenantsList]);

  const registrations = useMemo(() => {
    if (!alertsState.regsRes?.success) return [];
    const d = alertsState.regsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [alertsState.regsRes]);

  const subscriptions = useMemo(() => {
    if (!alertsState.subsRes?.success) return [];
    const d = alertsState.subsRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [alertsState.subsRes]);

  const invoices = useMemo(() => {
    if (!alertsState.billingRes?.success) return [];
    const d = alertsState.billingRes.data;
    return Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : [];
  }, [alertsState.billingRes]);

  const settings = alertsState.settingsRes?.success ? alertsState.settingsRes.data : null;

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

  const handleOpenDetails = async (item) => {
    setSelectedNotification(item);
    setDetailState({ loading: true, res: null });
    const res = await apiGetNotificationById(item.notificationId ?? item.id);
    setDetailState({ loading: false, res });
    if (res.success && res.data) {
      setSelectedNotification(res.data);
    }
  };

  const handleMarkRead = async (item) => {
    if (!item || busy || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiMarkNotificationRead(item.notificationId ?? item.id);
      if (res.success) {
        setActionBanner({ success: true, message: `Marked "${item.title}" as read.` });
        if (selectedNotification && (selectedNotification.notificationId ?? selectedNotification.id) === (item.notificationId ?? item.id)) {
          setSelectedNotification(res.data || { ...selectedNotification, status: "Read" });
        }
        await loadInbox();
      } else {
        setActionBanner(res);
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleMarkAllRead = async () => {
    if (busy || actionLockRef.current || !unreadCount) return;
    actionLockRef.current = true;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiMarkAllNotificationsRead({
        scope: scopeFilter !== "all" ? scopeFilter : undefined,
        organizationId: scopeFilter !== "Platform" && orgFilter !== "all" ? Number(orgFilter) : undefined,
        category: inboxCategoryFilter !== "all" ? inboxCategoryFilter : undefined,
        severity: severityFilter !== "all" ? severityFilter : undefined,
      });
      if (res.success) {
        const updated = Number(res.data?.updatedCount ?? 0);
        setActionBanner({
          success: true,
          message: updated > 0 ? `Marked ${updated} notification(s) as read.` : "No unread notifications matched.",
        });
        await loadInbox();
      } else {
        setActionBanner(res);
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const handleConfirmArchive = async () => {
    if (!archiveTarget || busy || actionLockRef.current) return;
    actionLockRef.current = true;
    setBusy(true);
    setActionBanner(null);
    try {
      const res = await apiArchiveNotification(archiveTarget.notificationId ?? archiveTarget.id);
      if (res.success) {
        setActionBanner({ success: true, message: `Archived "${archiveTarget.title}".` });
        if (
          selectedNotification &&
          (selectedNotification.notificationId ?? selectedNotification.id) ===
            (archiveTarget.notificationId ?? archiveTarget.id)
        ) {
          setSelectedNotification(null);
        }
        setArchiveTarget(null);
        await loadInbox();
      } else {
        setActionBanner(res);
        setArchiveTarget(null);
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const openCreateNotificationModal = () => {
    setCreateForm({
      ...EMPTY_CREATE_FORM,
      organizationId: orgFilter !== "all" ? orgFilter : "",
      scope: orgFilter !== "all" ? "Tenant" : "Platform",
      dedupeKey: generateDedupeKey(),
    });
    setCreateErrors({});
    setCreateBanner(null);
    setCreateModalOpen(true);
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    if (busy || actionLockRef.current) return;
    const errors = validateCreateForm(createForm);
    if (Object.keys(errors).length > 0) {
      setCreateErrors(errors);
      return;
    }

    actionLockRef.current = true;
    setBusy(true);
    setCreateBanner(null);
    setActionBanner(null);
    try {
      const payload = {
        title: createForm.title.trim(),
        message: createForm.message.trim(),
        category: createForm.category,
        severity: createForm.severity,
        scope: createForm.scope,
        organizationId: createForm.scope === "Tenant" && createForm.organizationId ? Number(createForm.organizationId) : null,
        actionModule: createForm.actionModule || null,
        dedupeKey: createForm.dedupeKey.trim() || undefined,
      };
      const res = await apiCreateNotification(payload);
      if (res.success) {
        setCreateModalOpen(false);
        setCreateForm(EMPTY_CREATE_FORM);
        setActionBanner({
          success: true,
          message: res.deduplicated
            ? `Duplicate submission prevented — returned existing notification "${payload.title}".`
            : `Notification "${payload.title}" created.`,
        });
        setPage(1);
        await loadInbox();
      } else {
        setCreateBanner(res);
      }
    } finally {
      actionLockRef.current = false;
      setBusy(false);
    }
  };

  const firstAlertsErrorRes = [
    alertsState.regsRes,
    alertsState.subsRes,
    alertsState.billingRes,
    alertsState.settingsRes,
  ].find((r) => r && !r.success);

  const showSection = (key) => sectionTab === "all" || sectionTab === key;

  const handleReconnectLive = () => {
    if (realtimeConnRef.current) {
      realtimeConnRef.current.start();
    }
    loadInbox();
  };

  const realtimeBadge = getRealtimeBadgeMeta(realtimeStatus);

  return (
    <div style={{ display: "grid", gap: 18 }}>
      <SaModuleHeader
        title="Notifications & Platform Alerts"
        subtitle="Persistent Super Admin notification inbox plus real-time SignalR push updates and live operational alerts."
        actions={
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span className={`sa-badge ${realtimeBadge.className}`} role="status" aria-live="polite">
              {realtimeBadge.label}
            </span>
            {realtimeStatus !== "connected" && (
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                onClick={handleReconnectLive}
              >
                Reconnect Live
              </button>
            )}
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={refreshAll}
              disabled={inboxState.loading || alertsState.loading}
            >
              {inboxState.loading || alertsState.loading ? "Refreshing..." : "Refresh"}
            </button>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              onClick={handleMarkAllRead}
              disabled={busy || !unreadCount}
            >
              Mark All Read ({unreadCount ?? 0})
            </button>
            <button type="button" className="sa-btn sa-btn-primary" onClick={openCreateNotificationModal}>
              + New Notification
            </button>
          </div>
        }
      />

      {liveToast && (
        <div
          className="sa-banner sa-banner-info"
          role="status"
          style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}
        >
          <span>
            Real-time notification arrived: <strong>[{liveToast.severity}]</strong> {liveToast.title}
          </span>
          <button
            type="button"
            className="sa-btn sa-btn-secondary"
            style={{ padding: "3px 8px", fontSize: 12 }}
            onClick={() => setLiveToast(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {actionBanner && (
        <div
          className={`sa-banner ${
            actionBanner.success
              ? "sa-banner-success"
              : actionBanner.integrationPending
                ? "sa-banner-pending"
                : "sa-banner-error"
          }`}
          role={actionBanner.success ? "status" : "alert"}
        >
          {actionBanner.success ? actionBanner.message : actionBanner.error}
        </div>
      )}

      <div className="sa-kpi-grid" style={{ marginBottom: 0 }}>
        <div className="sa-card">
          <div className="sa-kpi-label">Unread Notification Inbox</div>
          <div className="sa-kpi-value">
            {inboxState.res?.success && unreadCount !== null ? unreadCount : "Unavailable"}
          </div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Pending Registrations</div>
          <div className="sa-kpi-value">{alertsState.regsRes?.success ? regAlerts.pending.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expiring ≤ 7 Days</div>
          <div className="sa-kpi-value">{alertsState.subsRes?.success ? subAlerts.expiring7.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expiring 8–30 Days</div>
          <div className="sa-kpi-value">{alertsState.subsRes?.success ? subAlerts.expiring30.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Expired Subscriptions</div>
          <div className="sa-kpi-value">{alertsState.subsRes?.success ? subAlerts.expired.length : "Unavailable"}</div>
        </div>
        <div className="sa-card">
          <div className="sa-kpi-label">Overdue / Failed Invoices</div>
          <div className="sa-kpi-value">
            {alertsState.billingRes?.success ? `${billingAlerts.overdue.length} / ${billingAlerts.failed.length}` : "Unavailable"}
          </div>
        </div>
      </div>

      <div className="sa-toolbar" role="tablist" aria-label="Filter alert categories">
        {[
          { id: "all", label: "All Sections" },
          { id: "inbox", label: `Notification Inbox (${totalCount})` },
          { id: "registrations", label: "Registrations" },
          { id: "subscriptions", label: "Subscriptions" },
          { id: "billing", label: "Billing" },
          { id: "announcements", label: "System & Capabilities" },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={sectionTab === t.id}
            className={`sa-btn ${sectionTab === t.id ? "sa-btn-primary" : "sa-btn-secondary"}`}
            onClick={() => setSectionTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {showSection("inbox") && (
        <section className="sa-card" aria-label="Persistent notification inbox" style={{ display: "grid", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <div>
              <strong style={{ fontSize: 16 }}>Platform Notification Inbox</strong>
              <div style={{ fontSize: 12.5, color: "#94a3b8" }}>
                Persistent notifications with read/unread tracking, severity levels, tenant scoping, and archive controls.
              </div>
            </div>
            <span style={{ fontSize: 12.5, color: "#94a3b8" }}>
              Unread: <strong>{unreadCount ?? "Unavailable"}</strong> · Matching: <strong>{totalCount}</strong>
            </span>
          </div>

          <div className="sa-toolbar" style={{ marginBottom: 0 }}>
            <input
              type="search"
              className="sa-input"
              style={{ minWidth: 210, flex: "1 1 220px", maxWidth: 320 }}
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setPage(1);
              }}
              placeholder="Search title, message, or tenant..."
              aria-label="Search notifications"
            />
            <select
              className="sa-select"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter notifications by status"
            >
              <option value="active">Active (Unread + Read)</option>
              <option value="Unread">Unread Only</option>
              <option value="Read">Read Only</option>
              <option value="Archived">Archived</option>
              <option value="all">All Statuses</option>
            </select>
            <select
              className="sa-select"
              value={severityFilter}
              onChange={(e) => {
                setSeverityFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter notifications by severity"
            >
              <option value="all">All Severities</option>
              <option value="CRITICAL">CRITICAL</option>
              <option value="WARNING">WARNING</option>
              <option value="INFO">INFO</option>
            </select>
            <select
              className="sa-select"
              value={inboxCategoryFilter}
              onChange={(e) => {
                setInboxCategoryFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter notifications by category"
            >
              <option value="all">All Categories</option>
              {NOTIFICATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              className="sa-select"
              value={scopeFilter}
              onChange={(e) => {
                const nextScope = e.target.value;
                setScopeFilter(nextScope);
                if (nextScope === "Platform") {
                  setOrgFilter("all");
                }
                setPage(1);
              }}
              aria-label="Filter notifications by scope"
            >
              <option value="all">All Scopes</option>
              <option value="Platform">Platform-Wide</option>
              <option value="Tenant">Tenant-Scoped</option>
            </select>
            <select
              className="sa-select"
              value={orgFilter}
              disabled={scopeFilter === "Platform"}
              onChange={(e) => {
                setOrgFilter(e.target.value);
                setPage(1);
              }}
              aria-label="Filter notifications by organization"
            >
              <option value="all">All Tenants</option>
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
              scopeLabel="Server-side date filter"
              ariaLabel="Filter notifications by date"
            />
          </div>

          <SaStateBanner
            loading={inboxState.loading}
            integrationPending={inboxState.res?.integrationPending}
            error={inboxState.res && !inboxState.res.success ? inboxState.res.error : ""}
            endpoint={inboxState.res?.endpoint}
            empty={!inboxState.loading && inboxState.res?.success && notifications.length === 0}
            emptyMessage="No notifications match the selected filters."
            onRetry={loadInbox}
          />

          {notifications.length > 0 && (
            <div style={{ display: "grid", gap: 8 }}>
              {notifications.map((n) => {
                const isUnread = String(n.status || "").toLowerCase() === "unread";
                const isArchived = String(n.status || "").toLowerCase() === "archived";
                return (
                  <div
                    key={n.notificationId ?? n.id}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "flex-start",
                      gap: 12,
                      flexWrap: "wrap",
                      padding: "12px 14px",
                      borderRadius: 10,
                      background: isUnread ? "rgba(11, 114, 134, 0.14)" : "rgba(15, 23, 42, 0.45)",
                      border: isUnread
                        ? "1px solid rgba(109, 199, 211, 0.42)"
                        : "1px solid rgba(148, 163, 184, 0.14)",
                    }}
                  >
                    <div style={{ display: "grid", gap: 6, flex: "1 1 320px", minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <SeverityBadge severity={n.severity} />
                        <NotificationStatusBadge status={n.status} />
                        <span className="sa-badge sa-badge-neutral">{n.category}</span>
                        <span style={{ fontSize: 12, color: "#94a3b8" }}>
                          {n.organizationName || (n.organizationId ? `Org #${n.organizationId}` : "Platform")}
                        </span>
                        <span style={{ fontSize: 12, color: "#94a3b8" }}>
                          · {n.createdAt ? new Date(n.createdAt).toLocaleString() : "—"}
                        </span>
                      </div>
                      <div style={{ fontWeight: isUnread ? 800 : 600, fontSize: 14.5 }}>{n.title}</div>
                      <div style={{ fontSize: 13, color: "#cbd5e1", lineHeight: 1.45 }}>{n.message}</div>
                    </div>

                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                      <button
                        type="button"
                        className="sa-btn sa-btn-secondary"
                        onClick={() => handleOpenDetails(n)}
                      >
                        Details
                      </button>
                      {isUnread && (
                        <button
                          type="button"
                          className="sa-btn sa-btn-primary"
                          disabled={busy}
                          onClick={() => handleMarkRead(n)}
                        >
                          Mark Read
                        </button>
                      )}
                      {!isArchived && (
                        <button
                          type="button"
                          className="sa-btn sa-btn-secondary"
                          disabled={busy}
                          onClick={() => setArchiveTarget(n)}
                        >
                          Archive
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="sa-pagination" style={{ marginTop: 4 }}>
            <span>
              Showing {notifications.length} of {totalCount} notification(s) (Page {page} of {totalPages})
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <select
                className="sa-select"
                aria-label="Notifications per page"
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                style={{ minHeight: 34, padding: "4px 8px", fontSize: 12.5 }}
              >
                {[10, 20, 50].map((size) => (
                  <option key={size} value={size}>
                    {size} / page
                  </option>
                ))}
              </select>
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                disabled={page <= 1 || inboxState.loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </button>
              <button
                type="button"
                className="sa-btn sa-btn-secondary"
                disabled={page >= totalPages || inboxState.loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </div>
        </section>
      )}

      {firstAlertsErrorRes && (
        <SaStateBanner
          loading={false}
          integrationPending={firstAlertsErrorRes.integrationPending}
          error={firstAlertsErrorRes.error}
          endpoint={firstAlertsErrorRes.endpoint}
          onRetry={loadOperationalAlerts}
        />
      )}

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
              Calculated from actual <code>expiresAt</code> dates (cancelled excluded).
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
        <section className="sa-card" aria-label="Notification, audit, and system capabilities">
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <strong style={{ fontSize: 15 }}>Platform Announcements, Audit &amp; Notification Capabilities</strong>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {typeof onNavigateModule === "function" && (
                <>
                  <button type="button" className="sa-btn sa-btn-secondary" onClick={() => onNavigateModule("audit-logs")}>
                    Audit Logs
                  </button>
                  <button type="button" className="sa-btn sa-btn-secondary" onClick={() => onNavigateModule("system-health")}>
                    System Health
                  </button>
                  <button type="button" className="sa-btn sa-btn-secondary" onClick={() => onNavigateModule("settings")}>
                    Manage in Platform Settings
                  </button>
                </>
              )}
            </div>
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
              <span>
                <strong>Centralized Notification Inbox / Read-Unread / Archive / Audit Trail:</strong>{" "}
                API-backed via <code>/api/v1/super-admin/notifications</code>
              </span>
              <SaStatusBadge status={inboxState.res?.success ? "Active" : "Pending"} />
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span>
                <strong>Real-Time Push Delivery (SignalR Super Admin Channel):</strong>{" "}
                Live channel via <code>/hubs/super-admin-notifications</code> ({realtimeBadge.label})
              </span>
              <SaStatusBadge
                status={
                  realtimeStatus === "connected"
                    ? "Active"
                    : realtimeStatus === "reconnecting" || realtimeStatus === "connecting"
                      ? "Pending"
                      : "Inactive"
                }
              />
            </div>
          </div>
        </section>
      )}

      {/* Notification Details Modal */}
      <SaModal
        isOpen={Boolean(selectedNotification)}
        title="Notification Details"
        onClose={() => {
          setSelectedNotification(null);
          setDetailState({ loading: false, res: null });
        }}
        footer={
          selectedNotification && (
            <>
              {selectedNotification.actionModule && typeof onNavigateModule === "function" && (
                <button
                  type="button"
                  className="sa-btn sa-btn-secondary"
                  onClick={() => {
                    const mod = selectedNotification.actionModule;
                    const recId = selectedNotification.actionRecordId;
                    setSelectedNotification(null);
                    onNavigateModule(mod, recId ? { recordId: recId, organizationId: selectedNotification.organizationId } : null);
                  }}
                >
                  Open {selectedNotification.actionModule}
                </button>
              )}
              {String(selectedNotification.status || "").toLowerCase() === "unread" && (
                <button
                  type="button"
                  className="sa-btn sa-btn-primary"
                  disabled={busy}
                  onClick={() => handleMarkRead(selectedNotification)}
                >
                  {busy ? "Updating..." : "Mark as Read"}
                </button>
              )}
              {String(selectedNotification.status || "").toLowerCase() !== "archived" && (
                <button
                  type="button"
                  className="sa-btn sa-btn-danger"
                  disabled={busy}
                  onClick={() => setArchiveTarget(selectedNotification)}
                >
                  Archive
                </button>
              )}
            </>
          )
        }
      >
        {selectedNotification && (
          <div style={{ display: "grid", gap: 12, fontSize: 14 }}>
            {detailState.loading && (
              <div style={{ fontSize: 12.5, color: "#94a3b8" }}>Loading latest notification details...</div>
            )}
            {detailState.res && !detailState.res.success && (
              <div className="sa-banner sa-banner-error" role="alert" style={{ marginBottom: 0 }}>
                {detailState.res.error}
              </div>
            )}

            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <SeverityBadge severity={selectedNotification.severity} />
              <NotificationStatusBadge status={selectedNotification.status} />
              <span className="sa-badge sa-badge-neutral">{selectedNotification.category}</span>
            </div>

            <div style={{ fontSize: 17, fontWeight: 800 }}>{selectedNotification.title}</div>
            <div style={{ whiteSpace: "pre-wrap", lineHeight: 1.55 }}>{selectedNotification.message}</div>

            <div
              style={{
                borderTop: "1px solid rgba(148,163,184,0.2)",
                paddingTop: 10,
                display: "grid",
                gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                gap: 8,
                fontSize: 13,
              }}
            >
              <div>
                <strong>Scope:</strong> {selectedNotification.scope || "Platform"}
              </div>
              <div>
                <strong>Organization:</strong>{" "}
                {selectedNotification.organizationName || "Platform-Wide"}
              </div>
              <div>
                <strong>Source:</strong> {selectedNotification.sourceType || "AdminManual"}
                {selectedNotification.sourceRecordId ? ` (#${selectedNotification.sourceRecordId})` : ""}
              </div>
              <div>
                <strong>Created:</strong>{" "}
                {selectedNotification.createdAt ? new Date(selectedNotification.createdAt).toLocaleString() : "—"}
              </div>
              <div>
                <strong>Read At:</strong>{" "}
                {selectedNotification.readAt ? new Date(selectedNotification.readAt).toLocaleString() : "Not read yet"}
              </div>
              <div>
                <strong>Archived At:</strong>{" "}
                {selectedNotification.archivedAt ? new Date(selectedNotification.archivedAt).toLocaleString() : "—"}
              </div>
            </div>
          </div>
        )}
      </SaModal>

      {/* Create Administrative Notification Modal */}
      <SaModal
        isOpen={createModalOpen}
        title="Create Administrative Notification"
        onClose={() => {
          if (!busy) setCreateModalOpen(false);
        }}
      >
        <form onSubmit={handleCreateSubmit} className="sa-form-grid" noValidate>
          {createBanner && !createBanner.success && (
            <div
              className={`sa-banner sa-field-full ${createBanner.integrationPending ? "sa-banner-pending" : "sa-banner-error"}`}
              role="alert"
              style={{ marginBottom: 0 }}
            >
              {createBanner.error}
            </div>
          )}

          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-notif-title">Title *</label>
            <input
              id="sa-notif-title"
              className="sa-input"
              required
              maxLength={200}
              value={createForm.title}
              onChange={(e) => {
                setCreateForm((p) => ({ ...p, title: e.target.value }));
                setCreateErrors((prev) => ({ ...prev, title: "" }));
              }}
              placeholder="e.g. Scheduled Gateway Maintenance"
            />
            {createErrors.title && <span style={{ color: "#fca5a5", fontSize: 12 }}>{createErrors.title}</span>}
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-notif-category">Category</label>
            <select
              id="sa-notif-category"
              className="sa-select"
              value={createForm.category}
              onChange={(e) => setCreateForm((p) => ({ ...p, category: e.target.value }))}
            >
              {NOTIFICATION_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-notif-severity">Severity</label>
            <select
              id="sa-notif-severity"
              className="sa-select"
              value={createForm.severity}
              onChange={(e) => setCreateForm((p) => ({ ...p, severity: e.target.value }))}
            >
              <option value="INFO">INFO</option>
              <option value="WARNING">WARNING</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-notif-scope">Scope</label>
            <select
              id="sa-notif-scope"
              className="sa-select"
              value={createForm.scope}
              onChange={(e) =>
                setCreateForm((p) => ({
                  ...p,
                  scope: e.target.value,
                  organizationId: e.target.value === "Platform" ? "" : p.organizationId,
                }))
              }
            >
              <option value="Platform">Platform-Wide</option>
              <option value="Tenant">Tenant-Specific</option>
            </select>
          </div>

          <div className="sa-field">
            <label className="sa-label" htmlFor="sa-notif-module">Linked Module (Optional)</label>
            <select
              id="sa-notif-module"
              className="sa-select"
              value={createForm.actionModule}
              onChange={(e) => setCreateForm((p) => ({ ...p, actionModule: e.target.value }))}
            >
              {ACTION_MODULE_OPTIONS.map((opt) => (
                <option key={opt.value || "none"} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {createForm.scope === "Tenant" && (
            <div className="sa-field sa-field-full">
              <label className="sa-label" htmlFor="sa-notif-org">Target Tenant / Organization *</label>
              <select
                id="sa-notif-org"
                className="sa-select"
                value={createForm.organizationId}
                onChange={(e) => {
                  setCreateForm((p) => ({ ...p, organizationId: e.target.value }));
                  setCreateErrors((prev) => ({ ...prev, organizationId: "" }));
                }}
              >
                <option value="">Select organization...</option>
                {orgOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} (#{o.id})
                  </option>
                ))}
              </select>
              {createErrors.organizationId && (
                <span style={{ color: "#fca5a5", fontSize: 12 }}>{createErrors.organizationId}</span>
              )}
            </div>
          )}

          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-notif-message">Message *</label>
            <textarea
              id="sa-notif-message"
              className="sa-textarea"
              required
              maxLength={2000}
              value={createForm.message}
              onChange={(e) => {
                setCreateForm((p) => ({ ...p, message: e.target.value }));
                setCreateErrors((prev) => ({ ...prev, message: "" }));
              }}
              placeholder="Provide actionable alert details for platform administrators..."
            />
            {createErrors.message && <span style={{ color: "#fca5a5", fontSize: 12 }}>{createErrors.message}</span>}
          </div>

          <div className="sa-field sa-field-full">
            <label className="sa-label" htmlFor="sa-notif-dedupe">Idempotency / Dedupe Key (Optional)</label>
            <input
              id="sa-notif-dedupe"
              className="sa-input"
              maxLength={120}
              value={createForm.dedupeKey}
              onChange={(e) => setCreateForm((p) => ({ ...p, dedupeKey: e.target.value }))}
              placeholder="Auto-generated per modal open to prevent duplicate submissions"
            />
          </div>

          <div className="sa-field sa-field-full" style={{ flexDirection: "row", justifyContent: "flex-end", gap: 10 }}>
            <button
              type="button"
              className="sa-btn sa-btn-secondary"
              disabled={busy}
              onClick={() => setCreateModalOpen(false)}
            >
              Cancel
            </button>
            <button type="submit" className="sa-btn sa-btn-primary" disabled={busy}>
              {busy ? "Creating..." : "Create Notification"}
            </button>
          </div>
        </form>
      </SaModal>

      {/* Archive / Dismiss Confirmation Dialog */}
      <SaConfirmDialog
        isOpen={Boolean(archiveTarget)}
        title="Archive Notification"
        message={
          archiveTarget
            ? `Are you sure you want to archive "${archiveTarget.title}"? Archived notifications are moved out of the active inbox and recorded in the audit log.`
            : ""
        }
        confirmLabel="Archive Notification"
        danger
        busy={busy}
        onCancel={() => {
          if (!busy) setArchiveTarget(null);
        }}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
