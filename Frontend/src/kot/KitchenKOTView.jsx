import React, { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { LiveClock } from "../common/LiveClock";
import {
  ChefHat,
  Clock,
  Calendar,
  CheckCircle2,
  Flame,
  Search,
  AlertCircle,
  Check,
  Printer,
  Utensils,
  ArrowRight,
  RefreshCw,
  RotateCcw,
  BellRing,
  Filter,
  ArrowUpDown,
  X,
  Users,
  ChevronDown,
  ChevronRight,
  Sun,
  Moon,
  Smartphone,
  Phone,
  MessageSquare,
} from "lucide-react";
import {
  apiCompleteKitchenTicket,
  apiGetActiveKitchenTickets,
  apiStartKitchenTicket,
  apiUpdateKitchenItemStatus,
} from "../api/kitchenApi";
import {
  apiGetAdminSelfServiceOrders,
  apiUpdateSelfServiceOrderStatus,
} from "../api/orderApi";
import { isSelfServiceOrder } from "../utils/orderDedupe";
import { KOTModal } from "./KOTModal";
import { compareTablesNaturally } from "../utils/tableSortHelper";
import { createMenuItemLookup, findMenuItem, isBeverageCategory, isDrinkItem } from "./orderRouting";
import { ProfileDropdown } from "../common/ProfileDropdown";
import { ThemeToggle } from "../common/ThemeToggle";
import { SkeletonOrderTicket } from "../common/Skeletons";
import { subscribeToRealtimeEvents } from "../realtime/realtimeService";
import {
  announcePosVoiceEvent,
  publishPosVoiceAnnouncement,
  subscribeToPosVoiceAnnouncements,
} from "../utils/audio";
import {
  parseTimeToSeconds,
  formatElapsedTimer,
  getTimerUrgencyColor,
  formatDisplayTime,
} from "../utils/timer";
import { getBusinessDayKey } from "../utils/invoiceCounter";
import { consolidateOrderItems, isSameMenuItem } from "../utils/orderItemMatcher";
import { getUtcTimestampMilliseconds, toUtcIsoString } from "../utils/dateTime";

const formatCleanTableNum = (name, id) => {
  if (!name) return String(id ?? "");
  const num = String(name).replace(/^(Table|Spin)\s*[-–—]?\s*/i, "").trim();
  return num || String(id ?? "");
};

const formatCleanTableName = (name, id) => {
  const num = formatCleanTableNum(name, id);
  return `Spin - ${num}`;
};

const normalizeTableLabel = (value) => {
  const label = String(value ?? "").trim().toLowerCase()
    .replace(/^(table|t|spin)\s*[-–—]?\s*/i, "")
    .replace(/\s+/g, "");
  return /^\d+$/.test(label) ? String(Number(label)) : label;
};

export function KitchenKOTView({
  tables = [],
  pastOrders = [],
  currentTheme,
  onChangeTheme,
  onBackToFloor,
  onUpdateItemKotStatus,
  onCompleteTableKot,
  onOpenTableOrder,
  initialTableId = "all",
  currentSession = null,
  onLogout = null,
  restaurantName = "Restaurant",
  restaurantLogo = "",
  station = "kitchen",
  activeStation,
  onStationChange,
  menuItems = [],
  takeawayOrders = [],
}) {
  const [internalStation, setInternalStation] = useState(station || "kitchen");
  const currentStation = activeStation || internalStation;
  const handleStationChange = (newStation) => {
    setInternalStation(newStation);
    setSelectedTableFilter("all");
    if (typeof onStationChange === "function") {
      onStationChange(newStation);
    }
  };
  const menuLookup = useMemo(() => createMenuItemLookup(menuItems), [menuItems]);
  const isBarStation = currentStation === "bar";

  const getStoredSettings = () => {
    try {
      return JSON.parse(localStorage.getItem("gourmet_pos_settings_v1") || "{}");
    } catch {
      return {};
    }
  };
  const [liveSettings, setLiveSettings] = useState(getStoredSettings);

  useEffect(() => {
    const handleSettingsUpdate = () => setLiveSettings(getStoredSettings());
    window.addEventListener("storage", handleSettingsUpdate);
    window.addEventListener("restaurant-settings-updated", handleSettingsUpdate);
    return () => {
      window.removeEventListener("storage", handleSettingsUpdate);
      window.removeEventListener("restaurant-settings-updated", handleSettingsUpdate);
    };
  }, []);

  const effectiveLogo = restaurantLogo || liveSettings.logo || liveSettings.restaurantLogo || "/restaurant-logo.png";
  const effectiveRestaurantName =
    (restaurantName && !/^restaurant$/i.test(String(restaurantName).trim()))
      ? restaurantName
      : (liveSettings.restaurantName && !/^restaurant$/i.test(String(liveSettings.restaurantName).trim()) ? liveSettings.restaurantName : "Restaurant");
  const [selectedTableFilter, setSelectedTableFilter] =
    useState(initialTableId); // 'all' or table.id
  const [isTableFilterOpen, setIsTableFilterOpen] = useState(false);
  const tableFilterRef = useRef(null);
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'pending' | 'cooking' | 'completed'
  const [sortOrder, setSortOrder] = useState("recent-first"); // 'recent-first' (default: newest orders first) | 'oldest-first'
  const [searchQuery, setSearchQuery] = useState("");
  const [activePrintTable, setActivePrintTable] = useState(null);
  const [selectedDetailTicket, setSelectedDetailTicket] = useState(null);
  const [persistedKitchenTickets, setPersistedKitchenTickets] = useState([]);
  const [liveSelfServiceOrders, setLiveSelfServiceOrders] = useState([]);
  const [readyNotificationBanner, setReadyNotificationBanner] = useState(null);
  const [isKitchenLoading, setIsKitchenLoading] = useState(true);
  const [kitchenApiError, setKitchenApiError] = useState("");
  const kitchenFetchInProgress = useRef(false);
  const refreshKitchenTicketsRef = useRef(null);
  const pendingOrderVoiceEventsRef = useRef(new Map());
  const [orderVoiceEventRevision, setOrderVoiceEventRevision] = useState(0);
  const queueOrderVoiceEvent = useCallback((source) => {
    const event = source?.data ?? source?.Data ?? source;
    const orderId = event?.orderId ?? event?.OrderId ?? event?.id ?? event?.Id;
    if (orderId == null) return;

    const key = String(orderId);
    const pendingEvents = pendingOrderVoiceEventsRef.current;
    const existing = pendingEvents.get(key);
    pendingEvents.set(key, {
      orderId,
      dailyOrderNumber:
        event?.dailyOrderNumber ??
        event?.DailyOrderNumber ??
        existing?.dailyOrderNumber ??
        null,
    });
    if (pendingEvents.size > 200) {
      pendingEvents.delete(pendingEvents.keys().next().value);
    }
    setOrderVoiceEventRevision((revision) => revision + 1);
    window.dispatchEvent(new CustomEvent("avsr-kot-updated"));
  }, []);

  useEffect(
    () =>
      subscribeToPosVoiceAnnouncements((event) => {
        if (event.announcement === "order_received") {
          queueOrderVoiceEvent(event);
        } else if (event.announcement === "cooking_completed") {
          announcePosVoiceEvent(event);
        }
      }),
    [queueOrderVoiceEvent],
  );
  useEffect(() => {
    if (isBarStation || pendingOrderVoiceEventsRef.current.size === 0) return;

    for (const [key, event] of pendingOrderVoiceEventsRef.current) {
      const ticket = persistedKitchenTickets.find((item) =>
        String(item.backendOrderId ?? item.orderId ?? item.OrderId ?? item.ticketId ?? item.TicketId) === key,
      );
      const dailyOrderNumber =
        event.dailyOrderNumber ??
        ticket?.dailyOrderNumber ??
        ticket?.DailyOrderNumber;
      if (!ticket || !Number.isSafeInteger(Number(dailyOrderNumber)) || Number(dailyOrderNumber) < 1) continue;

      const voiceEvent = publishPosVoiceAnnouncement("order_received", {
        orderId: event.orderId,
        dailyOrderNumber: Number(dailyOrderNumber),
      });
      announcePosVoiceEvent(voiceEvent);
      pendingOrderVoiceEventsRef.current.delete(key);
    }
  }, [isBarStation, orderVoiceEventRevision, persistedKitchenTickets]);

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      if (kitchenFetchInProgress.current) return;
      kitchenFetchInProgress.current = true;
      try {
        if (import.meta.env.DEV) console.debug("[Kitchen] GET /api/v1/kitchen/active-tickets");
        const [result, ssRes] = await Promise.all([
          apiGetActiveKitchenTickets(),
          apiGetAdminSelfServiceOrders({}, currentSession?.branchId ?? currentSession?.branch_id ?? null).catch(() => null),
        ]);
        if (!cancelled && ssRes?.success) {
          const ssList = Array.isArray(ssRes.data?.data)
            ? ssRes.data.data
            : Array.isArray(ssRes.data)
              ? ssRes.data
              : [];
          setLiveSelfServiceOrders(ssList);
        }
        if (!result?.success || !Array.isArray(result.data)) {
          const message = result?.error || "The Kitchen API returned an unexpected response.";
          if (import.meta.env.DEV) console.error("[Kitchen] Ticket load failed", { status: result?.status, error: message });
          if (!cancelled) setKitchenApiError(message);
          return;
        }
        if (import.meta.env.DEV) console.debug("[Kitchen] Tickets loaded", {
          endpoint: "/api/v1/kitchen/active-tickets",
          status: result.status,
          count: result.data.length,
        });
        if (!cancelled) {
          setPersistedKitchenTickets(result.data);
          setKitchenApiError("");
          setIsKitchenLoading(false);
        }
      } catch (error) {
        if (!cancelled) setKitchenApiError(error?.message || "Could not load Kitchen tickets.");
      } finally {
        kitchenFetchInProgress.current = false;
        if (!cancelled) setIsKitchenLoading(false);
      }
    };
    refreshKitchenTicketsRef.current = refresh;
    refresh();
    const syncEventNames = new Set([
      "ReceiveNewKOT", "KotOrderCreated", "KotOrderUpdated", "KotOrderCancelled",
      "KotItemAdded", "KotItemUpdated", "KotItemDeleted", "ReceiveNewBOT",
      "ReceiveBarKotCreated", "BarKotCancelled", "ReceiveBarKotUpdated",
      "ReceiveBarKotTableUpdated", "ReceiveBarKotItemUpdated",
      "kot:created", "kot:itemUpdated", "kot:statusChanged", "KitchenStatusAlert", "TakeawayStatusUpdated",
      "SelfServicePaymentConfirmed", "selfservice:paymentConfirmed", "selfservice:statusChanged", "selfservice:orderReady",
    ]);
    let refreshTimer = null;
    const scheduleRefresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        refreshKitchenTicketsRef.current?.();
      }, 160);
    };
    const unsubscribe = subscribeToRealtimeEvents(({ name, payload }) => {
      if (syncEventNames.has(name)) scheduleRefresh();
      if (["ReceiveNewKOT", "KotOrderCreated", "kot:created"].includes(name)) {
        queueOrderVoiceEvent(payload);
      }
    });
    window.addEventListener("avsr:realtime-reconnected", scheduleRefresh);
    window.addEventListener("avsr-kot-updated", scheduleRefresh);
    window.addEventListener("avsr-tables-updated", scheduleRefresh);
    return () => {
      cancelled = true;
      if (refreshTimer) window.clearTimeout(refreshTimer);
      unsubscribe();
      window.removeEventListener("avsr:realtime-reconnected", scheduleRefresh);
      window.removeEventListener("avsr-kot-updated", scheduleRefresh);
      window.removeEventListener("avsr-tables-updated", scheduleRefresh);
      refreshKitchenTicketsRef.current = null;
    };
  }, [queueOrderVoiceEvent]);

  useEffect(() => {
    if (!isTableFilterOpen) return;

    const closeOnOutsideClick = (event) => {
      if (!tableFilterRef.current?.contains(event.target)) {
        setIsTableFilterOpen(false);
      }
    };
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsTableFilterOpen(false);
    };

    document.addEventListener("pointerdown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [isTableFilterOpen]);

  // Track dismissed paid completed tickets (if chef explicitly chooses to clear them from screen)
  const [dismissedPaidTicketIds, setDismissedPaidTicketIds] = useState(() => {
    try {
      const saved = localStorage.getItem("gourmet_kot_dismissed_tickets_v1");
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  const handleDismissTicket = (ticketId) => {
    setDismissedPaidTicketIds((prev) => {
      const updated = [...prev, ticketId];
      try {
        localStorage.setItem(
          "gourmet_kot_dismissed_tickets_v1",
          JSON.stringify(updated),
        );
      } catch {}
      return updated;
    });
  };

  // Keep past orders synced in real-time across tabs/windows
  const [syncedPastOrders, setSyncedPastOrders] = useState(() => {
    try {
      const saved = localStorage.getItem("gourmet_pos_past_orders_v2_inr");
      if (saved) return JSON.parse(saved);
    } catch {}
    return pastOrders;
  });

  useEffect(() => {
    setSyncedPastOrders(Array.isArray(pastOrders) ? pastOrders : []);
  }, [pastOrders]);

  useEffect(() => {
    const handleStorage = (e) => {
      if (e.key === "gourmet_pos_past_orders_v2_inr" && e.newValue) {
        try {
          setSyncedPastOrders(JSON.parse(e.newValue));
        } catch {}
      }
    };
    const pollInterval = setInterval(() => {
      try {
        const saved = localStorage.getItem("gourmet_pos_past_orders_v2_inr");
        if (saved) {
          const parsed = JSON.parse(saved);
          setSyncedPastOrders((prev) => {
            if (JSON.stringify(prev) !== saved) return parsed;
            return prev;
          });
        }
      } catch {}
    }, 1000);

    window.addEventListener("storage", handleStorage);
    return () => {
      window.removeEventListener("storage", handleStorage);
      clearInterval(pollInterval);
    };
  }, []);

  const [completedTimers, setCompletedTimers] = useState({});

  const effectivePastOrders =
    syncedPastOrders && syncedPastOrders.length > 0
      ? syncedPastOrders
      : pastOrders;

  // The Kitchen board uses persisted order-backed tickets as its source of truth.
  const getItemKotStatus = (item) =>
    String(item?.kotStatus ?? item?.KotStatus ?? item?.itemStatus ?? item?.ItemStatus ?? "").trim().toLowerCase();

  const isRequiredKitchenItem = (item) =>
    !["cancelled", "canceled", "void", "deleted"].includes(getItemKotStatus(item));

  const isItemReceived = (item) =>
    ["", "received", "new", "queued", "pending"].includes(getItemKotStatus(item));

  const isItemCooking = (item) => getItemKotStatus(item) === "cooking";

  const isItemCompleted = (item) =>
    ["ready", "served", "completed"].includes(getItemKotStatus(item));

  const getTicketStatus = (ticket) => {
    const items = Array.isArray(ticket?.items) ? ticket.items.filter(isRequiredKitchenItem) : [];
    if (items.some(isItemReceived)) return "received";
    if (items.some(isItemCooking)) return "cooking";
    if (items.length > 0 && items.every(isItemCompleted)) return "completed";

    const status = String(ticket?.ticketStatus ?? ticket?.status ?? "").trim().toLowerCase();
    if (["ready", "served", "completed"].includes(status)) return "completed";
    if (status === "cooking") return "cooking";
    return "received";
  };

  const getCookingElapsedSeconds = (ticket) => {
    if (!ticket) return 0;

    if (ticket.completedAt && ticket.cookingStartedAt) {
      return parseTimeToSeconds(ticket.cookingStartedAt, ticket.completedAt);
    }

    if (ticket.cookingStartedAt) {
      return parseTimeToSeconds(ticket.cookingStartedAt);
    }

    return 0;
  };

  const normalizePriority = (value) => {
    const normalized = String(value ?? "normal")
      .trim()
      .toLowerCase();

    if (["urgent", "asap", "critical", "emergency"].includes(normalized)) {
      return "urgent";
    }

    if (["high", "important", "priority"].includes(normalized)) {
      return "high";
    }

    return "normal";
  };

  const getPriorityMeta = (ticket) => {
    const rawPriority =
      ticket?.priority ??
      ticket?.orderPriority ??
      ticket?.items?.find((item) => item?.priority)?.priority ??
      ticket?.items?.[0]?.priority ??
      "normal";

    const value = normalizePriority(rawPriority);
    const priorityMap = {
      normal: {
        value: "normal",
        label: "NORMAL",
        emoji: "🟢",
        color: "#22c55e",
        bg: "rgba(34, 197, 94, 0.14)",
        border: "rgba(34, 197, 94, 0.45)",
      },
      high: {
        value: "high",
        label: "HIGH",
        emoji: "🟡",
        color: "var(--accent-amber-light)",
        bg: "color-mix(in srgb, var(--accent-amber-light) 14%, transparent)",
        border: "color-mix(in srgb, var(--accent-amber-light) 45%, transparent)",
      },
      urgent: {
        value: "urgent",
        label: "URGENT",
        emoji: "🔴",
        color: "var(--danger)",
        bg: "rgba(239, 68, 68, 0.14)",
        border: "rgba(239, 68, 68, 0.45)",
      },
    };

    return priorityMap[value] || priorityMap.normal;
  };

  const getPriorityWeight = (ticket) => {
    const value = getPriorityMeta(ticket).value;
    const weights = { normal: 1, high: 2, urgent: 3 };
    return weights[value] || 1;
  };

  const parsePrepMinutes = (value) => {
    if (!value) return 0;
    const match = String(value).match(/(\d+)\s*min/i);
    if (match) return Number(match[1]);
    const hourMatch = String(value).match(/(\d+)\s*hr/i);
    if (hourMatch) return Number(hourMatch[1]) * 60;
    return 0;
  };

  const getTicketExpectedPrepSeconds = (ticket) => {
    if (!ticket?.items || ticket.items.length === 0) return 0;
    const prepValues = ticket.items
      .map((item) => parsePrepMinutes(item?.prepTime ?? item?.expectedPrepTime))
      .filter((value) => value > 0);
    if (prepValues.length === 0) return 0;
    return Math.max(...prepValues) * 60;
  };

  const getDelayMeta = (ticket) => {
    if (!ticket?.cookingStartedAt) {
      return {
        isDelayed: false,
        isOnTime: false,
        diffSeconds: 0,
        label: "WAITING",
      };
    }

    const expectedSeconds = getTicketExpectedPrepSeconds(ticket);
    if (!expectedSeconds) {
      return {
        isDelayed: false,
        isOnTime: true,
        diffSeconds: 0,
        label: "ON TIME",
      };
    }

    const elapsedSeconds = getCookingElapsedSeconds(ticket);
    const diffSeconds = elapsedSeconds - expectedSeconds;

    if (diffSeconds <= 0) {
      return {
        isDelayed: false,
        isOnTime: true,
        diffSeconds,
        label: "ON TIME",
      };
    }

    return {
      isDelayed: true,
      isOnTime: false,
      diffSeconds,
      label: "DELAYED",
      deltaText: `+${formatElapsedTimer(diffSeconds)}`,
    };
  };

  // One visual card per persisted order batch. Table ID remains the floor-filter key;
  // the server order ID and batch are retained for Kitchen mutations.
  const [localTakeawayOrders, setLocalTakeawayOrders] = useState(() => {
    try {
      const raw = localStorage.getItem("gourmet_pos_takeaway_orders");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const handleTakeawayUpdate = () => {
      try {
        const raw = localStorage.getItem("gourmet_pos_takeaway_orders");
        setLocalTakeawayOrders(raw ? JSON.parse(raw) : []);
      } catch {}
    };
    window.addEventListener("avsr-takeaway-updated", handleTakeawayUpdate);
    window.addEventListener("avsr-kot-updated", handleTakeawayUpdate);
    window.addEventListener("avsr-tables-updated", handleTakeawayUpdate);
    window.addEventListener("storage", handleTakeawayUpdate);
    return () => {
      window.removeEventListener("avsr-takeaway-updated", handleTakeawayUpdate);
      window.removeEventListener("avsr-kot-updated", handleTakeawayUpdate);
      window.removeEventListener("avsr-tables-updated", handleTakeawayUpdate);
      window.removeEventListener("storage", handleTakeawayUpdate);
    };
  }, []);

  const updateLocalTakeawayItemStatus = (ticketKey, itemId, status) => {
    try {
      const raw = localStorage.getItem("gourmet_pos_takeaway_orders");
      const list = raw ? JSON.parse(raw) : [];
      const updated = list.map((ord) => {
        const orderKey = `takeaway-${ord.id || ord.orderId || ord.invoiceNo}`;
        if (orderKey === ticketKey || String(ord.id) === String(ticketKey).replace(/^takeaway-/, "")) {
          return {
            ...ord,
            items: (ord.items || []).map((it) => {
              if (!itemId || String(it.id) === String(itemId) || String(it.menuItemId) === String(itemId)) {
                return { ...it, kotStatus: status };
              }
              return it;
            }),
          };
        }
        return ord;
      });
      localStorage.setItem("gourmet_pos_takeaway_orders", JSON.stringify(updated));
      setLocalTakeawayOrders(updated);
      window.dispatchEvent(new CustomEvent("avsr-takeaway-updated"));
      window.dispatchEvent(new CustomEvent("avsr-kot-updated"));
    } catch {}
  };

  // Safe time parser that handles HH:MM AM/PM, UTC-naive ISO, full ISO, epoch, and clock strings
  const parseSafeTime = (timeVal) => {
    return getUtcTimestampMilliseconds(timeVal);
  };

  const getTicketTimeValue = (ticket) => {
    if (Number(ticket?.orderTimestamp) > 0) return Number(ticket.orderTimestamp);
    const value = ticket?.orderTime || ticket?.createdAt || ticket?.orderReceivedAt;
    if (!value) return 0;
    return parseSafeTime(value);
  };

  // 1. DINE-IN TABLES: Gather active tickets from POS floor tables
  const tableTickets = (Array.isArray(tables) ? tables : [])
    .filter((table) => {
      if (!table || !Array.isArray(table.items) || table.items.length === 0) return false;
      return table.items.some((item) => {
        if (!item) return false;
        const kotStatus = String(item.kotStatus || "").trim().toLowerCase();
        if (["cancelled", "canceled", "void", "deleted"].includes(kotStatus)) return false;
        // Strictly exclude cart drafts that have not been sent via Send KOT
        if (item.kotSent === false) return false;
        return Boolean(item.kotSent === true || ["received", "queued", "pending", "cooking", "ready", "served", "completed"].includes(kotStatus));
      });
    })
    .map((table) => {
      const rawActiveStationItems = (table.items || [])
        .filter((item) => {
          if (!item) return false;
          const kotStatus = String(item.kotStatus || "").trim().toLowerCase();
          if (["cancelled", "canceled", "void", "deleted"].includes(kotStatus)) return false;
          // Strictly exclude cart drafts that have not been sent via Send KOT
          if (item.kotSent === false) return false;
          const isSent = Boolean(item.kotSent === true || ["received", "queued", "pending", "cooking", "ready", "served", "completed"].includes(kotStatus));
          const isDrink = isDrinkItem(item, menuLookup);
          return (isBarStation ? isDrink : !isDrink) && isSent;
        })
        .map((item, idx) => ({
          ...item,
          id: item.id ?? item.orderItemId ?? `item-${table.id}-${idx}`,
          menuItemId: item.menuItemId ?? item.id,
          name: item.name || item.dishName || "Order Item",
          kotStatus: String(
            item.kotStatus ||
            (["received", "queued", "pending", "cooking", "ready", "served", "completed"].includes(String(item.kotStatus || "").toLowerCase()) ? item.kotStatus : "") ||
            "received",
          ).toLowerCase(),
          kotBatch: Number(item.kotBatch) || Number(table.kotBatch) || 1,
        }));

      const activeStationItems = consolidateOrderItems(rawActiveStationItems);

      if (activeStationItems.length === 0) return null;

      const orderTime = table.orderTime || null;
      const tableNorm = normalizeTableLabel(table.name || table.tableName || table.id);
      return {
        id: table.id,
        backendTableId: table.backendTableId ?? table.tableId ?? table.id,
        backendOrderId: table.backendOrderId ?? table.activeOrderId ?? table.id,
        orderType: "DineIn",
        kotBatch: Number(table.kotBatch) || 1,
        name: table.name || table.tableName || `Spin - ${tableNorm || table.id}`,
        section: table.section || "Main Hall",
        server: table.server || table.serverName || "Server",
        guests: Number(table.guests ?? table.occupiedChairs ?? 0) || (activeStationItems.length > 0 ? 1 : 0),
        orderTime,
        priority: table.priority || "normal",
        uniqueKey: `table-${tableNorm || table.id}`,
        isPaid: Boolean(table.isPaid),
        ticketType: "active",
        items: activeStationItems,
        orderTimestamp: parseSafeTime(table.orderTimestamp || table.orderTime),
      };
    })
    .filter(Boolean);

  // 2. TAKEAWAY ORDERS: Gather active tickets from takeaway orders
  const combinedTakeaway = [
    ...(Array.isArray(takeawayOrders) ? takeawayOrders : []),
    ...(Array.isArray(localTakeawayOrders) ? localTakeawayOrders : []),
    ...(Array.isArray(pastOrders) ? pastOrders.filter((o) => o && (o.orderType === "Takeaway" || o.tableName === "Takeaway")) : [])
  ];

  const seenTakeawayKeys = new Set();
  const uniqueTakeawayOrders = [];
  for (const ord of combinedTakeaway) {
    if (!ord) continue;
    const key = String(ord.invoiceNo || ord.id || ord.orderId || "");
    if (!key || seenTakeawayKeys.has(key)) continue;
    seenTakeawayKeys.add(key);
    uniqueTakeawayOrders.push(ord);
  }

  const takeawayTickets = uniqueTakeawayOrders
    .map((order) => {
      const fulfillment = String(order.fulfillmentStatus || "").toLowerCase();
      const status = String(order.status || "").toLowerCase();
      const isFinished =
        ["pickedup", "picked_up", "dispatched", "handedover", "completed", "settled", "closed", "delivered"].includes(fulfillment) ||
        ["completed", "settled", "closed", "delivered"].includes(status) ||
        Boolean(order.isCompleted || order.isPickedUp);
      if (isFinished) return null;

      const items = Array.isArray(order.items) ? order.items : [];
      const activeStationItems = items
        .filter((item) => {
          if (!item || ["cancelled", "canceled"].includes(getItemKotStatus(item))) return false;
          const isDrink = isDrinkItem(item, menuLookup);
          return isBarStation ? isDrink : !isDrink;
        })
        .map((item, idx) => ({
          ...item,
          id: item.id ?? item.orderItemId ?? `takeaway-item-${order.id || order.invoiceNo}-${idx}`,
          menuItemId: item.menuItemId ?? item.id,
          name: item.name || item.dishName || "Order Item",
          kotStatus: String(item.kotStatus || item.itemStatus || item.status || "received").toLowerCase(),
          kotBatch: 1,
        }));

      if (activeStationItems.length === 0) return null;

      const orderTime = toUtcIsoString(order.createdAt ?? order.CreatedAt ?? order.orderTime) ||
        order.orderTime || order.settledAt || order.date || null;
      const orderId = order.id || order.orderId || order.invoiceNo;
      return {
        id: `takeaway-${orderId}`,
        backendTableId: 0,
        backendOrderId: orderId,
        orderType: "Takeaway",
        kotBatch: 1,
        name: `Takeaway #${order.invoiceNo || orderId}`,
        section: "Takeaway",
        server: order.server || order.serverName || "Takeaway Counter",
        orderTime,
        priority: "urgent",
        uniqueKey: `takeaway-${orderId}`,
      isPaid: Boolean(order.isPaid ?? order.IsPaid) || ["paid", "settled"].includes(String(order.paymentStatus ?? order.PaymentStatus ?? order.status ?? order.Status ?? "").trim().toLowerCase()),
        ticketType: "active",
        items: activeStationItems,
        orderTimestamp: parseSafeTime(order.createdAt || order.CreatedAt || order.orderTimestamp || order.settledAt || order.date),
      };
    })
    .filter(Boolean);

  // 2B. SELF SERVICE ORDERS: Paid kiosk orders awaiting kitchen preparation
  const combinedSelfServiceOrders = [
    ...(Array.isArray(liveSelfServiceOrders) ? liveSelfServiceOrders : []),
    ...(Array.isArray(pastOrders) ? pastOrders.filter((o) => o && isSelfServiceOrder(o)) : []),
  ];
  const seenSelfServiceIds = new Set();
  const uniqueSelfServiceOrders = [];
  for (const ord of combinedSelfServiceOrders) {
    if (!ord) continue;
    const key = String(ord.orderId ?? ord.id ?? ord.orderNumber ?? "");
    if (!key || seenSelfServiceIds.has(key)) continue;
    seenSelfServiceIds.add(key);
    uniqueSelfServiceOrders.push(ord);
  }

  const selfServiceTicketsFromOrders = uniqueSelfServiceOrders
    .map((order) => {
      const payStatus = String(order.paymentStatus || order.PaymentStatus || "").trim().toLowerCase();
      const ordStatus = String(order.status || order.Status || "").trim().toLowerCase();
      const fulfillment = String(order.fulfillmentStatus || order.FulfillmentStatus || "").trim().toLowerCase();
      const isPaidOrder = payStatus === "paid" || ordStatus === "settled" || Boolean(order.isPaid);
      if (!isPaidOrder) return null;
      if (["completed", "pickedup", "cancelled", "canceled"].includes(fulfillment) || ["cancelled", "canceled", "void"].includes(ordStatus)) {
        return null;
      }

      const items = (Array.isArray(order.items) ? order.items : [])
        .filter((item) => item && !["cancelled", "canceled", "served"].includes(getItemKotStatus(item)))
        .map((item, idx) => ({
          ...item,
          id: item.orderItemId ?? item.id ?? `ss-item-${order.orderId ?? order.id}-${idx}`,
          menuItemId: item.menuItemId ?? item.id,
          name: item.name || item.dishName || "Order Item",
          kotStatus: String(item.kotStatus || item.itemStatus || "queued").toLowerCase(),
          kotBatch: 1,
        }));

      if (items.length === 0) return null;

      const orderId = order.orderId ?? order.id;
      const orderNumber = order.orderNumber || `ORD-${orderId}`;
      const orderTime = toUtcIsoString(order.createdAt || order.CreatedAt || order.orderTime) ||
        order.createdAt || order.CreatedAt || order.orderTime || order.date || null;

      return {
        id: `selfservice-${orderId}`,
        backendTableId: 0,
        backendOrderId: orderId,
        orderNumber,
        dailyOrderNumber: order.dailyOrderNumber ?? order.DailyOrderNumber ?? null,
        orderType: "SelfService",
        kotBatch: 1,
        name: `Self Service #${orderNumber}`,
        section: "Self Service",
        server: "Self Service Kiosk",
        customerName: order.customerName || "",
        customerPhone: order.customerPhone || "",
        orderTime,
        priority: "urgent",
        uniqueKey: `selfservice-${orderId}`,
        isPaid: true,
        ticketType: "active",
        items,
        orderTimestamp: parseSafeTime(orderTime),
      };
    })
    .filter(Boolean);

  // 3. API TICKETS: Map persisted API kitchen tickets
  const apiTickets = (Array.isArray(persistedKitchenTickets) ? persistedKitchenTickets : []).map((ticket) => {
    const orderId = ticket.orderId ?? ticket.OrderId ?? ticket.ticketId ?? ticket.TicketId;
    const backendTableId = ticket.tableId ?? ticket.TableId ?? orderId;
    const ticketName = ticket.tableName || ticket.TableName || "";
    const rawOrderTime = ticket.orderTime || ticket.OrderTime || ticket.createdAt || ticket.CreatedAt || ticket.orderReceivedAt;
    const orderTime = toUtcIsoString(rawOrderTime) || rawOrderTime || null;
    const rawOrderType = ticket.orderType || ticket.OrderType || "";
    const isSelfService =
      String(rawOrderType).toLowerCase() === "selfservice" ||
      String(ticketName).toLowerCase().includes("self service") ||
      String(ticketName).toLowerCase().includes("selfservice") ||
      String(ticket.section || ticket.sectionArea || "").toLowerCase().includes("self service");
    const isTakeaway =
      !isSelfService &&
      (String(rawOrderType).toLowerCase() === "takeaway" ||
        String(ticketName).toLowerCase().includes("takeaway") ||
        String(ticket.section || ticket.sectionArea || "").toLowerCase().includes("takeaway") ||
        ticket.tableId === 0 ||
        ticket.TableId === 0);
    const orderType = isSelfService ? "SelfService" : isTakeaway ? "Takeaway" : (rawOrderType || "DineIn");

    // CRITICAL: NEVER match a dining table if this is a Takeaway or SelfService order!
    const ticketLabel = normalizeTableLabel(ticketName || backendTableId);
    const localTable = !isTakeaway && !isSelfService
      ? tables.find((table) => {
          const idMatches = [table.backendTableId, table.tableId, table.id]
            .filter((id) => id !== undefined && id !== null)
            .some((id) => String(id) === String(backendTableId));
          const tableLabels = [table.name, table.tableName, table.tableNumber]
            .map(normalizeTableLabel)
            .filter(Boolean);
          return idMatches || (ticketLabel && tableLabels.includes(ticketLabel));
        })
      : null;

    const tableNorm = ticketLabel || normalizeTableLabel(localTable?.name || localTable?.id || backendTableId);
    const tableId = isSelfService
      ? `selfservice-${orderId}`
      : isTakeaway
        ? `takeaway-${orderId}`
        : (localTable?.id ?? backendTableId);
    const batch = Number(ticket.kotBatch) || 1;
    const resolvedOrderNo = ticket.orderNumber || ticket.OrderNumber || ticket.invoiceNo || `ORD-${orderId}`;
    const displayName = isSelfService
      ? `Self Service #${resolvedOrderNo}`
      : isTakeaway
        ? `Takeaway #${resolvedOrderNo}`
        : (localTable?.name || (ticketName ? formatCleanTableName(ticketName, tableNorm) : `Spin - ${tableNorm || tableId}`));

    return {
      id: tableId,
      backendTableId: isTakeaway || isSelfService ? 0 : backendTableId,
      backendOrderId: orderId,
      orderNumber: resolvedOrderNo,
      dailyOrderNumber:
        ticket.dailyOrderNumber ??
        ticket.DailyOrderNumber ??
        localTable?.dailyOrderNumber ??
        localTable?.DailyOrderNumber ??
        null,
      orderType,
      kotBatch: batch,
      ticketStatus: ticket.ticketStatus || ticket.TicketStatus || ticket.status || ticket.Status,
      name: displayName,
      section: isSelfService ? "Self Service" : isTakeaway ? "Takeaway" : (ticket.section || ticket.sectionArea || "Main Hall"),
      server: ticket.serverName || (isSelfService ? "Self Service Kiosk" : isTakeaway ? "Takeaway Counter" : "Server"),
      guests: Number(ticket.guests ?? ticket.Guests ?? localTable?.guests ?? 0) || (isTakeaway || isSelfService ? 1 : (Array.isArray(ticket.items) && ticket.items.length > 0 ? 1 : 0)),
      customerName: ticket.customerName || ticket.CustomerName || "",
      customerPhone: ticket.customerPhone || ticket.CustomerPhone || "",
      cookingStartedAt: ticket.cookingStartedAt || ticket.CookingStartedAt || null,
      completedAt: ticket.completedAt || ticket.CompletedAt || null,
      orderTime,
      priority: isTakeaway || isSelfService ? "urgent" : (ticket.priority || "normal"),
      uniqueKey: isSelfService
        ? `selfservice-${orderId}`
        : isTakeaway
          ? `takeaway-${orderId}`
          : `table-${tableNorm || tableId}`,
      isPaid: isSelfService ? String(ticket.paymentStatus || ticket.PaymentStatus || "").toLowerCase() === "paid" : false,
      ticketType: "active",
      items: consolidateOrderItems((Array.isArray(ticket.items) ? ticket.items : []).filter((item) => {
        const isDrink = isDrinkItem(item, menuLookup);
        const status = getItemKotStatus(item);
        if (isSelfService) {
          return !isBarStation && !["cancelled", "canceled", "served"].includes(status);
        }
        return (
          (isBarStation ? isDrink : !isDrink) &&
          !["cancelled", "canceled"].includes(status)
        );
      }).map((item) => ({
        ...item,
        id: item.id ?? item.Id ?? item.orderItemId ?? item.OrderItemId,
        menuItemId: item.menuItemId ?? item.MenuItemId,
        name: item.name || item.Name || item.dishName || item.DishName || "Order Item",
        kotStatus: String(item.kotStatus || item.KotStatus || item.itemStatus || item.ItemStatus || ticket.ticketStatus || ticket.TicketStatus || "queued").toLowerCase(),
        kotBatch: Number(item.kotBatch ?? item.KotBatch) || batch,
      }))),
      orderTimestamp: parseSafeTime(orderTime),
    };
  }).filter((ticket) => {
    if (!ticket || ticket.items.length === 0) return false;
    const rawType = String(ticket.orderType).toLowerCase();
    if (rawType === "takeaway" || rawType === "selfservice") return true;

    // Reject stale tickets older than 18 hours
    if (ticket.orderTimestamp && (Date.now() - ticket.orderTimestamp > 18 * 60 * 60 * 1000)) {
      return false;
    }

    // Check against floor tables:
    const norm = normalizeTableLabel(ticket.name || ticket.id);
    const floorTable = tables.find((table) => {
      const tNorm = normalizeTableLabel(table.name || table.tableName || table.tableNumber || table.id);
      return tNorm === norm || String(table.id) === String(ticket.id) || String(table.backendTableId) === String(ticket.backendTableId);
    });

    // If floor table exists and is completely vacant with 0 items, do not show stale ghost orders
    if (floorTable && floorTable.status === "vacant" && (!floorTable.items || floorTable.items.length === 0)) {
      const ageMs = Date.now() - (ticket.orderTimestamp || 0);
      if (ageMs > 5 * 60 * 1000) return false;
    }

    return tables.length === 0 || Boolean(floorTable) || tables.some((table) => String(table.id) === String(ticket.id));
  });

  // Combined Self Service tickets (API + live paid self-service fallback, deduplicated)
  const selfServiceTickets = (() => {
    const map = new Map();
    selfServiceTicketsFromOrders.forEach((t) => {
      map.set(String(t.uniqueKey), t);
    });
    apiTickets.forEach((t) => {
      if (String(t.orderType).toLowerCase() === "selfservice") {
        const key = String(t.uniqueKey);
        const existing = map.get(key);
        map.set(key, {
          ...(existing || {}),
          ...t,
          customerName: t.customerName || existing?.customerName || "",
          customerPhone: t.customerPhone || existing?.customerPhone || "",
          orderNumber: t.orderNumber || existing?.orderNumber || "",
          dailyOrderNumber: t.dailyOrderNumber ?? existing?.dailyOrderNumber ?? null,
          isPaid: t.isPaid || existing?.isPaid || true,
        });
      }
    });
    return Array.from(map.values());
  })();

  // Merge tickets: Table tickets + Takeaway tickets + SelfService tickets + API tickets
  const mergedActiveMap = new Map();
  if (currentStation === "self_service") {
    selfServiceTickets.forEach((t) => {
      mergedActiveMap.set(String(t.uniqueKey), t);
    });
  } else if (currentStation === "takeaway") {
    // Strictly Takeaway station:
    takeawayTickets.forEach((t) => {
      mergedActiveMap.set(String(t.uniqueKey), t);
    });
    apiTickets.forEach((t) => {
      if (String(t.orderType).toLowerCase() === "takeaway") {
        const key = String(t.uniqueKey);
        const existing = mergedActiveMap.get(key);
        mergedActiveMap.set(key, { ...(existing || {}), ...t });
      }
    });
  } else {
    // Strictly Dine-in Table station:
    // Helper to get normalized canonical table key (e.g. "table-1", "table-4")
    const getCanonicalDineInKey = (t) => {
      const norm = normalizeTableLabel(t.name || t.tableName || t.tableNumber || t.id);
      return `table-${norm || t.id || "unknown"}`;
    };

    tableTickets.forEach((t) => {
      const canonicalKey = getCanonicalDineInKey(t);
      mergedActiveMap.set(canonicalKey, { ...t, uniqueKey: canonicalKey });
    });

    apiTickets.forEach((t) => {
      const tType = String(t.orderType).toLowerCase();
      if (tType !== "takeaway" && tType !== "selfservice") {
        const canonicalKey = getCanonicalDineInKey(t);
        const localTicket = mergedActiveMap.get(canonicalKey);

        const resolvedName = (localTicket?.name && !/^Table\s*\d+$/i.test(localTicket.name))
          ? localTicket.name
          : (t.name || localTicket?.name || `Spin - ${normalizeTableLabel(t.name || t.id)}`);

        const mergedItems = (t.items || []).map((apiItem) => {
          const localItem = localTicket?.items?.find((li) =>
            String(li.menuItemId ?? li.id) === String(apiItem.menuItemId ?? apiItem.id) ||
            (li.name && apiItem.name && li.name.trim().toLowerCase() === apiItem.name.trim().toLowerCase())
          );
          if (localItem) {
            const localStatus = String(localItem.kotStatus || "").toLowerCase();
            const apiStatus = String(apiItem.kotStatus || "").toLowerCase();
            if (localStatus === "ready" && apiStatus !== "ready") {
              return { ...apiItem, kotStatus: "ready" };
            }
            if (localStatus === "cooking" && (apiStatus === "queued" || apiStatus === "received")) {
              return { ...apiItem, kotStatus: "cooking" };
            }
          }
          return apiItem;
        });

        // Retain any local items in flight that the API hasn't returned yet
        const apiItemIds = new Set(
          (t.items || []).map((i) => String(i.menuItemId ?? i.id ?? i.name).toLowerCase())
        );
        const unSyncedLocalItems = (localTicket?.items || []).filter(
          (li) => !apiItemIds.has(String(li.menuItemId ?? li.id ?? li.name).toLowerCase())
        );

        mergedActiveMap.set(canonicalKey, {
          ...(localTicket || {}),
          ...t,
          uniqueKey: canonicalKey,
          name: resolvedName,
          items: [...mergedItems, ...unSyncedLocalItems],
        });
      }
    });
  }

  const activeTickets = Array.from(mergedActiveMap.values());

  // Combined List: Only Active Orders from POS
  const allKitchenTickets = activeTickets.sort((a, b) => {
    const priorityDelta = getPriorityWeight(b) - getPriorityWeight(a);
    if (priorityDelta !== 0) return priorityDelta;

    const timeA = getTicketTimeValue(a);
    const timeB = getTicketTimeValue(b);
    if (sortOrder === "recent-first") {
      if (timeB !== timeA) return timeB - timeA; // Descending: Most recent orders show first!
      return (b.id || 0) - (a.id || 0);
    } else {
      if (timeA !== timeB) return timeA - timeB; // Ascending: Oldest orders show first
      return (a.id || 0) - (b.id || 0);
    }
  });

  // Auto-record completion timer for any completed ticket that doesn't have one so it STOPS ticking immediately
  useEffect(() => {
    allKitchenTickets.forEach((t) => {
      const requiredItems = Array.isArray(t.items) ? t.items.filter(isRequiredKitchenItem) : [];
      const isDone = requiredItems.length > 0 && requiredItems.every(isItemCompleted);
      const key = t.uniqueKey || `table-${t.id}`;
      if (isDone) {
        setCompletedTimers((prev) => {
          if (prev[key]) return prev;
          let stoppedVal = t.completedDuration;
          if (!stoppedVal && t.orderTime) {
            const sec = parseTimeToSeconds(t.orderTime, t.completedAt);
            stoppedVal = formatElapsedTimer(sec);
          }
          return { ...prev, [key]: stoppedVal || "Ready" };
        });
      } else {
        // Clean up stale completed timer if order is still active or new item was added
        setCompletedTimers((prev) => {
          if (!prev[key] && !prev[t.id] && !prev[`table-${t.id}`]) return prev;
          const copy = { ...prev };
          delete copy[key];
          delete copy[t.id];
          delete copy[`table-${t.id}`];
          return copy;
        });
      }
    });
  }, [allKitchenTickets]);

  // Filtered tickets based on selected table number, status, and search query
  const ticketsMatchingOtherFilters = allKitchenTickets.filter((t) => {
    // 1. Table Number or Takeaway Filter:
    if (selectedTableFilter === "takeaway") {
      if (String(t.orderType).toLowerCase() !== "takeaway") return false;
    } else if (selectedTableFilter !== "all") {
      const matchId = String(t.id) === String(selectedTableFilter) || String(t.backendTableId) === String(selectedTableFilter);
      const matchName =
        t.name &&
        (t.name === selectedTableFilter ||
          t.name.toLowerCase() === String(selectedTableFilter).toLowerCase() ||
          (singleSelectedTable?.name && t.name.toLowerCase() === singleSelectedTable.name.toLowerCase()));
      if (!matchId && !matchName) {
        return false;
      }
    }

    // 2. Search query filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchesTable =
        (t.name || "").toLowerCase().includes(q) ||
        (t.section || "").toLowerCase().includes(q) ||
        (t.server || "").toLowerCase().includes(q);
      const matchesItem =
        t.items &&
        t.items.some((item) => (item.name || "").toLowerCase().includes(q));
      if (!matchesTable && !matchesItem) return false;
    }

    return true;
  });

  const selectedStatus = statusFilter === "pending" ? "received" : statusFilter;
  const filteredTables = statusFilter === "all"
    ? ticketsMatchingOtherFilters
    : ticketsMatchingOtherFilters.filter((ticket) => getTicketStatus(ticket) === selectedStatus);

  // Kitchen stats: accurately reflect Received -> Cooking -> Completed
  const totalOrdersCount = ticketsMatchingOtherFilters.length;
  const pendingOrdersCount = ticketsMatchingOtherFilters.filter((t) => getTicketStatus(t) === "received").length;
  const cookingOrdersCount = ticketsMatchingOtherFilters.filter((t) => getTicketStatus(t) === "cooking").length;
  const completedOrdersCount = ticketsMatchingOtherFilters.filter((t) => getTicketStatus(t) === "completed").length;
  // Auto-switch to "Received" tab when a new KOT arrives
  const prevPendingRef = useRef(pendingOrdersCount);
  useEffect(() => {
    if (pendingOrdersCount > prevPendingRef.current) {
      setStatusFilter("pending"); // Automatically switch tab to 'Received'
    }
    prevPendingRef.current = pendingOrdersCount;
  }, [pendingOrdersCount]);

  // Real-time synced ticket for popup details modal (matching uniqueKey, table ID, or name)
  const activeModalTicket = selectedDetailTicket
    ? allKitchenTickets.find((t) => {
        if (!t) return false;
        if (t.uniqueKey && t.uniqueKey === selectedDetailTicket.uniqueKey) return true;
        if (t.id != null && (String(t.id) === String(selectedDetailTicket.id) || `table-${t.id}` === String(selectedDetailTicket.uniqueKey))) return true;
        if (t.backendOrderId != null && String(t.backendOrderId) === String(selectedDetailTicket.backendOrderId)) return true;
        if (t.name && selectedDetailTicket.name && t.name.trim().toLowerCase() === selectedDetailTicket.name.trim().toLowerCase()) return true;
        return false;
      }) || selectedDetailTicket
    : null;

  const findKitchenTicket = (ticketKey, fallbackTicket = null) => {
    if (!ticketKey && !fallbackTicket) return null;
    const cleanKey = String(ticketKey || "").replace(/^table-/, "");
    const found = allKitchenTickets.find((ticket) => {
      if (!ticket) return false;
      if (ticketKey && (ticket.uniqueKey === ticketKey || String(ticket.id) === String(ticketKey) || String(ticket.backendOrderId) === String(ticketKey))) {
        return true;
      }
      if (cleanKey && (String(ticket.id) === cleanKey || String(ticket.backendOrderId) === cleanKey || `table-${ticket.id}` === String(ticketKey))) {
        return true;
      }
      if (fallbackTicket) {
        if (fallbackTicket.uniqueKey && ticket.uniqueKey === fallbackTicket.uniqueKey) return true;
        if (fallbackTicket.id != null && String(ticket.id) === String(fallbackTicket.id)) return true;
        if (fallbackTicket.backendOrderId != null && String(ticket.backendOrderId) === String(fallbackTicket.backendOrderId)) return true;
        if (ticket.name && fallbackTicket.name && ticket.name.trim().toLowerCase() === fallbackTicket.name.trim().toLowerCase()) return true;
      }
      if (selectedDetailTicket) {
        if (selectedDetailTicket.uniqueKey && (ticket.uniqueKey === selectedDetailTicket.uniqueKey || ticketKey === selectedDetailTicket.uniqueKey)) return true;
        if (selectedDetailTicket.id != null && (String(ticket.id) === String(selectedDetailTicket.id) || cleanKey === String(selectedDetailTicket.id))) return true;
        if (selectedDetailTicket.name && ticket.name && selectedDetailTicket.name.trim().toLowerCase() === ticket.name.trim().toLowerCase()) return true;
      }
      return false;
    });
    return found || fallbackTicket || selectedDetailTicket || null;
  };

  const reportKitchenActionError = (result, action) => {
    const message = result?.error || `${action} failed. Please retry.`;
    setKitchenApiError(message);
    if (import.meta.env.DEV) console.error(`[Kitchen] ${action} failed`, { status: result?.status, error: message });
  };

  const handleStartCooking = async (ticketKey, itemId = null, fallbackTicket = null) => {
    const ticket = findKitchenTicket(ticketKey, fallbackTicket) || fallbackTicket || activeModalTicket || selectedDetailTicket;
    if (!ticket) return;

    const isTakeaway = String(ticket.orderType).toLowerCase() === "takeaway" || String(ticketKey).startsWith("takeaway-");
    const isSelfService = String(ticket.orderType).toLowerCase() === "selfservice" || String(ticketKey).startsWith("selfservice-");
    const targetItem = itemId && ticket.items.find((item) => String(item.id) === String(itemId) || String(item.menuItemId) === String(itemId));

    const nowTimeStr = new Date().toISOString();

    // 1. Immediately update selectedDetailTicket in modal state for real-time responsiveness
    setSelectedDetailTicket((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        cookingStartedAt: prev.cookingStartedAt || nowTimeStr,
        items: (prev.items || []).map((it) => {
          if (!itemId || String(it.id) === String(itemId) || String(it.menuItemId) === String(itemId)) {
            return { ...it, kotStatus: "cooking" };
          }
          return it;
        }),
      };
    });

    // Optimistically update persisted tickets cache so UI never reverts before server roundtrip
    setPersistedKitchenTickets((prev) => {
      if (!Array.isArray(prev)) return prev;
      return prev.map((t) => {
        const matches =
          String(t.orderId ?? t.OrderId) === String(ticket.backendOrderId) ||
          String(t.tableId ?? t.TableId) === String(ticket.backendTableId) ||
          String(t.tableId ?? t.TableId) === String(ticket.id) ||
          (t.tableName && ticket.name && t.tableName.trim().toLowerCase() === ticket.name.trim().toLowerCase());
        if (!matches) return t;
        return {
          ...t,
          ticketStatus: "cooking",
          items: (t.items || []).map((it) => {
            if (!itemId || String(it.id ?? it.orderItemId) === String(itemId) || String(it.menuItemId) === String(itemId)) {
              return { ...it, kotStatus: "cooking", itemStatus: "cooking" };
            }
            return it;
          }),
        };
      });
    });

    // 2. Immediately update local orders/tables state
    if (isSelfService) {
      setLiveSelfServiceOrders((prev) =>
        (Array.isArray(prev) ? prev : []).map((ord) =>
          String(ord.orderId ?? ord.id) === String(ticket.backendOrderId)
            ? {
                ...ord,
                fulfillmentStatus: "Preparing",
                items: (ord.items || []).map((it) =>
                  !itemId || String(it.orderItemId ?? it.id) === String(itemId) || String(it.menuItemId) === String(itemId)
                    ? { ...it, kotStatus: "cooking" }
                    : it
                ),
              }
            : ord
        )
      );
    } else if (isTakeaway) {
      updateLocalTakeawayItemStatus(ticketKey, itemId, "cooking");
      onUpdateItemKotStatus?.(ticketKey, "cooking", targetItem?.menuItemId ?? targetItem?.id ?? itemId);
    } else {
      const cleanKey = String(ticketKey).replace(/^table-/, "");
      const normKey = normalizeTableLabel(cleanKey);
      const localTableId = tables.find((table) =>
        String(table.backendTableId ?? table.id) === String(ticket.backendTableId) ||
        String(table.id) === String(ticket.id) ||
        String(table.id) === cleanKey ||
        normalizeTableLabel(table.name || table.tableName || table.id) === normKey ||
        `table-${table.id}` === String(ticketKey) ||
        (table.name && ticket.name && table.name.trim().toLowerCase() === ticket.name.trim().toLowerCase())
      )?.id ?? ticket.id;
      onUpdateItemKotStatus?.(localTableId, "cooking", targetItem?.menuItemId ?? targetItem?.id ?? itemId);
    }

    // 3. Asynchronously attempt backend sync without blocking the kitchen staff UI
    if (ticket.backendOrderId && Number.isFinite(Number(ticket.backendOrderId))) {
      try {
        if (itemId != null && targetItem && Number.isFinite(Number(targetItem.id)) && targetItem.kotId) {
          await apiUpdateKitchenItemStatus(targetItem.id, "cooking");
        } else if (itemId == null) {
          const hasKotId = (ticket.items || []).some((it) => it.kotId);
          if (isSelfService && !hasKotId) {
            await apiUpdateSelfServiceOrderStatus(ticket.backendOrderId, "Preparing", "", currentSession?.branchId ?? null);
          } else {
            await apiStartKitchenTicket(ticket.backendOrderId, ticket.kotBatch);
          }
        }
      } catch (error) {
        if (import.meta.env.DEV) console.warn("[Kitchen] Offline fallback used for start-cooking:", error?.message);
      }
    }

    refreshKitchenTicketsRef.current?.();
  };

  const handleCompletePreparation = async (ticketKey, itemId = null, fallbackTicket = null) => {
    const currentTable = findKitchenTicket(ticketKey, fallbackTicket) || fallbackTicket || activeModalTicket || selectedDetailTicket;
    if (!currentTable) return;
    const nowTimeStr = new Date().toISOString();

    let durationStr = null;
    const startTime = currentTable?.cookingStartedAt || currentTable?.orderTime;
    if (currentTable && startTime) {
      const elapsedSec = parseTimeToSeconds(startTime, nowTimeStr);
      durationStr = formatElapsedTimer(elapsedSec);
    }

    // Only lock completed duration if all items on the table will be prepared
    const willAllBeReady =
      !itemId ||
      (currentTable?.items &&
        currentTable.items.every((i) => String(i.id) === String(itemId) || String(i.menuItemId) === String(itemId) || isItemCompleted(i)));
    const isTakeaway = String(currentTable.orderType).toLowerCase() === "takeaway" || String(ticketKey).startsWith("takeaway-");
    const isSelfService = String(currentTable.orderType).toLowerCase() === "selfservice" || String(ticketKey).startsWith("selfservice-");
    const targetItem = itemId && currentTable.items.find((item) => String(item.id) === String(itemId) || String(item.menuItemId) === String(itemId));
    const shouldAnnounceCookingCompleted =
      willAllBeReady &&
      (currentTable.items || []).some((item) => !isItemCompleted(item)) &&
      !isBarStation &&
      !isTakeaway &&
      !isSelfService;

    if (willAllBeReady && durationStr) {
      setCompletedTimers((prev) => ({
        ...prev,
        [ticketKey]: durationStr,
        [`table-${currentTable.id}`]: durationStr,
        ...(currentTable?.uniqueKey ? { [currentTable.uniqueKey]: durationStr } : {}),
      }));
    }

    // 1. Immediately update modal ticket state
    setSelectedDetailTicket((prev) => {
      if (!prev) return prev;
      return {
        ...prev,
        completedAt: willAllBeReady ? (prev.completedAt || nowTimeStr) : prev.completedAt,
        completedDuration: willAllBeReady ? (prev.completedDuration || durationStr) : prev.completedDuration,
        items: (prev.items || []).map((it) => {
          if (!itemId || String(it.id) === String(itemId) || String(it.menuItemId) === String(itemId)) {
            return { ...it, kotStatus: "ready" };
          }
          return it;
        }),
      };
    });

    // Optimistically update persisted tickets cache so UI never reverts
    setPersistedKitchenTickets((prev) => {
      if (!Array.isArray(prev)) return prev;
      return prev.map((t) => {
        const matches =
          String(t.orderId ?? t.OrderId) === String(currentTable.backendOrderId) ||
          String(t.tableId ?? t.TableId) === String(currentTable.backendTableId) ||
          String(t.tableId ?? t.TableId) === String(currentTable.id) ||
          (t.tableName && currentTable.name && t.tableName.trim().toLowerCase() === currentTable.name.trim().toLowerCase());
        if (!matches) return t;
        return {
          ...t,
          ticketStatus: willAllBeReady ? "ready" : t.ticketStatus,
          items: (t.items || []).map((it) => {
            if (!itemId || String(it.id ?? it.orderItemId) === String(itemId) || String(it.menuItemId) === String(itemId)) {
              return { ...it, kotStatus: "ready", itemStatus: "ready" };
            }
            return it;
          }),
        };
      });
    });

    // 2. Immediately update local tables / takeaway / self-service orders
    if (isSelfService) {
      setLiveSelfServiceOrders((prev) =>
        (Array.isArray(prev) ? prev : []).map((ord) =>
          String(ord.orderId ?? ord.id) === String(currentTable.backendOrderId)
            ? {
                ...ord,
                fulfillmentStatus: willAllBeReady ? "Ready" : ord.fulfillmentStatus,
                items: (ord.items || []).map((it) =>
                  !itemId || String(it.orderItemId ?? it.id) === String(itemId) || String(it.menuItemId) === String(itemId)
                    ? { ...it, kotStatus: "ready" }
                    : it
                ),
              }
            : ord
        )
      );
    } else if (isTakeaway) {
      updateLocalTakeawayItemStatus(ticketKey, itemId, "ready");
      onUpdateItemKotStatus?.(ticketKey, "ready", targetItem?.menuItemId ?? targetItem?.id ?? itemId);
      onCompleteTableKot?.(ticketKey, targetItem?.menuItemId ?? targetItem?.id ?? itemId, durationStr, nowTimeStr);
    } else {
      const cleanKey = String(ticketKey).replace(/^table-/, "");
      const normKey = normalizeTableLabel(cleanKey);
      const localTableId = tables.find((table) =>
        String(table.backendTableId ?? table.id) === String(currentTable.backendTableId) ||
        String(table.id) === String(currentTable.id) ||
        String(table.id) === cleanKey ||
        normalizeTableLabel(table.name || table.tableName || table.id) === normKey ||
        `table-${table.id}` === String(ticketKey) ||
        (table.name && currentTable.name && table.name.trim().toLowerCase() === currentTable.name.trim().toLowerCase())
      )?.id ?? currentTable.id;
      onCompleteTableKot?.(localTableId, targetItem?.menuItemId ?? targetItem?.id ?? itemId, durationStr, nowTimeStr);
      onUpdateItemKotStatus?.(localTableId, "ready", targetItem?.menuItemId ?? targetItem?.id ?? itemId);
    }

    if (shouldAnnounceCookingCompleted) {
      publishPosVoiceAnnouncement("cooking_completed", {
        orderId: currentTable.backendOrderId,
        dailyOrderNumber: currentTable.dailyOrderNumber,
        kotBatch: currentTable.kotBatch,
      });
    }

    // 3. Asynchronously sync backend if available & surface Self-Service Ready notification
    if (currentTable.backendOrderId && Number.isFinite(Number(currentTable.backendOrderId))) {
      try {
        let apiRes = null;
        if (itemId != null && targetItem && Number.isFinite(Number(targetItem.id)) && targetItem.kotId) {
          apiRes = await apiUpdateKitchenItemStatus(targetItem.id, "ready");
        } else if (itemId == null) {
          const hasKotId = (currentTable.items || []).some((it) => it.kotId);
          if (isSelfService && !hasKotId) {
            apiRes = await apiUpdateSelfServiceOrderStatus(currentTable.backendOrderId, "Ready", "", currentSession?.branchId ?? null);
          } else {
            apiRes = await apiCompleteKitchenTicket(currentTable.backendOrderId, currentTable.kotBatch);
          }
        }
        const notif = apiRes?.data?.notification;
        if (isSelfService && willAllBeReady) {
          const phone = notif?.customerPhone || currentTable.customerPhone || "";
          const orderNo = notif?.orderNumber || currentTable.orderNumber || `ORD-${currentTable.backendOrderId}`;
          const msgText = notif?.message || `Your Self-Service order ${orderNo} is READY for pickup at the counter!`;
          setReadyNotificationBanner({
            orderNumber: orderNo,
            customerName: notif?.customerName || currentTable.customerName || "Guest",
            customerPhone: phone,
            message: msgText,
            smsDispatched: Boolean(notif?.smsDispatched),
            statusMessage: notif?.statusMessage || (phone ? `Ready alert triggered for ${phone}` : "Order marked Ready!"),
          });
        }
      } catch (error) {
        if (import.meta.env.DEV) console.warn("[Kitchen] Offline fallback used for complete preparation:", error?.message);
      }
    }

    refreshKitchenTicketsRef.current?.();
  };

  const handleResetToReceived = async (ticketKey, itemId = null) => {
    const ticket = findKitchenTicket(ticketKey);
    if (!ticket) return;
    setCompletedTimers((prev) => {
      const copy = { ...prev };
      delete copy[ticketKey];
      delete copy[`table-${ticket.id}`];
      return copy;
    });

    const isTakeaway = String(ticket.orderType).toLowerCase() === "takeaway" || String(ticketKey).startsWith("takeaway-");
    const isSelfService = String(ticket.orderType).toLowerCase() === "selfservice" || String(ticketKey).startsWith("selfservice-");
    const targetItem = itemId && ticket.items.find((item) => String(item.id) === String(itemId) || String(item.menuItemId) === String(itemId));

    // 1. Immediately update modal ticket state
    setSelectedDetailTicket((prev) => {
      if (!prev) return prev;
      const matchesModal =
        prev.uniqueKey === ticketKey ||
        String(prev.id) === String(ticket.id) ||
        `table-${prev.id}` === String(ticketKey) ||
        (prev.name && ticket.name && prev.name.trim().toLowerCase() === ticket.name.trim().toLowerCase());
      if (!matchesModal) return prev;

      return {
        ...prev,
        cookingStartedAt: null,
        completedAt: null,
        completedDuration: null,
        items: (prev.items || []).map((it) => {
          if (!itemId || String(it.id) === String(itemId) || String(it.menuItemId) === String(itemId)) {
            return { ...it, kotStatus: "received" };
          }
          return it;
        }),
      };
    });

    // 2. Immediately update local tables / takeaway
    if (isTakeaway) {
      updateLocalTakeawayItemStatus(ticketKey, itemId, "received");
      onUpdateItemKotStatus?.(ticketKey, "received", targetItem?.menuItemId ?? targetItem?.id ?? itemId);
    } else {
      const cleanKey = String(ticketKey).replace(/^table-/, "");
      const normKey = normalizeTableLabel(cleanKey);
      const localTableId = tables.find((table) =>
        String(table.backendTableId ?? table.id) === String(ticket.backendTableId) ||
        String(table.id) === String(ticket.id) ||
        String(table.id) === cleanKey ||
        normalizeTableLabel(table.name || table.tableName || table.id) === normKey ||
        `table-${table.id}` === String(ticketKey) ||
        (table.name && ticket.name && table.name.trim().toLowerCase() === ticket.name.trim().toLowerCase())
      )?.id ?? ticket.id;
      onUpdateItemKotStatus?.(localTableId, "received", targetItem?.menuItemId ?? targetItem?.id ?? itemId);
    }

    // 3. Asynchronously sync backend if available
    if (ticket.backendOrderId && Number.isFinite(Number(ticket.backendOrderId))) {
      try {
        const targetItems = itemId
          ? ticket.items.filter((item) => String(item.id) === String(itemId) || String(item.menuItemId) === String(itemId))
          : ticket.items.filter((item) => !isItemCompleted(item));
        await Promise.all(
          targetItems
            .filter((item) => Number.isFinite(Number(item.id)))
            .map((item) => apiUpdateKitchenItemStatus(item.id, "queued")),
        );
      } catch (error) {
        if (import.meta.env.DEV) console.warn("[Kitchen] Offline fallback used for reset item:", error?.message);
      }
    }

    refreshKitchenTicketsRef.current?.();
  };

  // Toggle single dish status: Received -> Cooking -> Prepared
  const handleToggleItemStatus = (tableId, item, fallbackTicket = null) => {
    if (isItemReceived(item)) {
      handleStartCooking(tableId, item.id, fallbackTicket);
    } else if (isItemCooking(item)) {
      handleCompletePreparation(tableId, item.id, fallbackTicket);
    } else {
      handleResetToReceived(tableId, item.id, fallbackTicket);
    }
  };

  // Selected table specific data when a single table is isolated
  const singleSelectedTable =
    selectedTableFilter === "takeaway"
      ? { name: "Takeaway Orders", id: "takeaway" }
      : selectedTableFilter !== "all"
        ? tables.find(
            (t) =>
              String(t.id) === String(selectedTableFilter) ||
              String(t.backendTableId) === String(selectedTableFilter) ||
              t.name === selectedTableFilter ||
              (t.name && String(t.name).trim().toLowerCase() === String(selectedTableFilter).trim().toLowerCase()),
          ) ||
          allKitchenTickets.find(
            (t) =>
              String(t.id) === String(selectedTableFilter) ||
              String(t.backendTableId) === String(selectedTableFilter) ||
              t.name === selectedTableFilter ||
              (t.name && String(t.name).trim().toLowerCase() === String(selectedTableFilter).trim().toLowerCase()),
          )
        : null;

  // Keep primary card text readable in both dark and light themes.
  const isLightTheme = currentTheme === "light-bistro";
  const cardPrimaryText = isLightTheme ? "#1f2937" : "#ffffff";

  return (
    <>
      <style>{`
        .kot-start-cooking-button {
          background: var(--accent-amber);
          color: var(--on-primary, var(--accent-on, #ffffff));
          font-weight: 600;
          font-size: 0.78rem;
          line-height: 1.2;
          box-shadow: 0 1px 4px rgba(194, 65, 12, 0.22);
          transition: background-color 0.15s ease, box-shadow 0.15s ease;
        }

        .kot-start-cooking-button:hover {
          background: var(--accent-saffron);
          color: var(--on-primary, var(--accent-on, #ffffff));
          box-shadow: 0 2px 6px rgba(194, 65, 12, 0.28);
        }

        .kot-start-cooking-button:active {
          background: var(--accent-amber);
        }

        .kot-start-cooking-button:focus-visible {
          outline: 2px solid #ffffff;
          outline-offset: 2px;
        }

        .kot-start-cooking-button:disabled {
          background: var(--accent-amber);
          color: var(--on-primary, var(--accent-on, #ffffff));
          cursor: not-allowed;
          opacity: 0.7;
        }

        .kot-start-cooking-button > *,
        .kot-start-cooking-button svg {
          color: var(--on-primary, var(--accent-on, #ffffff)) !important;
        }

        .kot-start-cooking-button svg {
          stroke: currentColor !important;
        }

        .kot-cards-grid {
          width: 100%;
          min-width: 0;
          display: grid;
          grid-template-columns: repeat(5, minmax(0, 1fr));
          column-gap: 0.85rem;
          row-gap: 0.7rem;
          align-items: stretch;
        }

        @media (max-width: 1500px) { .kot-cards-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
        @media (max-width: 1100px) { .kot-cards-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
        @media (max-width: 800px) { .kot-cards-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
        @media (max-width: 560px) { .kot-cards-grid { grid-template-columns: minmax(0, 1fr); } }

        .kot-cards-grid--single {
          grid-template-columns: minmax(0, min(100%, 260px));
          justify-content: center;
        }

        .kot-order-card {
          width: 100%;
          min-width: 0;
        }

        .kot-order-card--compact {
          box-sizing: border-box;
          display: flex;
          flex-direction: column;
          gap: 0.3rem;
          padding: 0.4rem 0.55rem;
          min-height: 0;
        }

        .kot-compact-header {
          display: grid;
          grid-template-columns: minmax(0, 1fr) max-content;
          align-items: center;
          column-gap: 0.3rem;
          min-width: 0;
          min-height: 0;
        }

        .kot-compact-leading {
          display: grid;
          grid-template-columns: 66px minmax(0, 1fr);
          align-items: center;
          column-gap: 0.3rem;
          min-width: 0;
        }

        .kot-compact-table-badge {
          display: grid;
          place-items: center;
          width: 66px;
          min-height: 34px;
          padding: 0.22rem 0.2rem;
          box-sizing: border-box;
          border-radius: 7px;
          font-size: 0.78rem;
          font-weight: 900;
          line-height: 1.1;
          flex-shrink: 0;
          text-align: center;
          overflow-wrap: normal;
        }

        .kot-compact-table-badge > span {
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .kot-compact-table-badge small {
          max-width: 100%;
          font-size: 0.46rem;
          letter-spacing: 0.06em;
          line-height: 1.1;
          white-space: nowrap;
        }

        .kot-compact-copy {
          min-width: 0;
        }

        .kot-compact-title,
        .kot-compact-order-number {
          display: block;
          min-width: 0;
        }

        .kot-compact-title {
          font-size: 0.82rem;
          line-height: 1.15;
          min-width: 0;
          display: -webkit-box;
          -webkit-box-orient: vertical;
          -webkit-line-clamp: 2;
          overflow: hidden;
          overflow-wrap: anywhere;
          word-break: normal;
        }

        .kot-compact-order-number {
          margin-top: 1px;
          color: var(--text-muted);
          font-size: 0.69rem;
          line-height: 1.15;
          max-width: 100%;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .kot-compact-status {
          display: inline-flex;
          align-items: center;
          justify-self: end;
          flex-shrink: 0;
          gap: 0.38rem;
          min-width: max-content;
          white-space: nowrap;
          font-size: 0.72rem;
          font-weight: 750;
        }

        .kot-compact-status-dot {
          width: 8px;
          height: 8px;
          flex: 0 0 8px;
          border-radius: 50%;
          background: var(--kot-status-color);
          box-shadow: 0 0 0 3px color-mix(in srgb, var(--kot-status-color) 14%, transparent);
        }

        .kot-compact-meta {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto;
          align-items: center;
          gap: 0.4rem;
          min-width: 0;
          min-height: 0;
          color: var(--text-muted);
          font-size: 0.72rem;
          line-height: 1.2;
        }

        .kot-compact-meta > :first-child {
          min-width: 0;
          overflow-wrap: anywhere;
        }

        .kot-compact-meta > :last-child {
          justify-self: end;
          white-space: nowrap;
        }

        .kot-compact-view-button {
          justify-self: stretch;
          align-self: stretch;
          margin-top: auto;
          width: 100%;
          min-height: 27px;
          padding: 0.25rem 0.65rem;
          border: 1px solid var(--border-card);
          border-radius: 7px;
          background: var(--bg-tertiary);
          color: var(--text-main);
          font-size: 0.72rem;
          font-weight: 750;
          line-height: 1;
          white-space: nowrap;
          cursor: pointer;
        }

        @media (max-width: 640px) {
          .kot-status-sticky {
            position: sticky;
            top: 0;
            z-index: 100;
            display: flex;
            align-items: center;
            gap: 0.5rem;
            width: 100%;
            max-width: 100%;
            min-width: 0;
            overflow-x: auto;
            overflow-y: hidden;
            flex-shrink: 0;
            background: var(--bg-primary);
            padding: 3px 0;
            -webkit-overflow-scrolling: touch;
          }

          .kot-status-filter {
            width: max-content !important;
            min-width: max-content !important;
            flex-shrink: 0 !important;
            flex-wrap: nowrap !important;
          }

          .kot-status-filter button {
            flex: 0 0 auto !important;
            white-space: nowrap !important;
          }

          .kot-cards-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
          justify-content: stretch;
          gap: 0.65rem !important;
          }

          .kot-order-card {
            width: 100% !important;
          }

          .kot-order-card--compact {
            padding: 0.55rem 0.7rem;
          }

          .kot-compact-header { column-gap: 0.45rem; }
          .kot-compact-leading { grid-template-columns: 72px minmax(0, 1fr); column-gap: 0.45rem; }
          .kot-compact-status { gap: 0.3rem; font-size: 0.72rem; }
          .kot-compact-title { font-size: 0.84rem; }
          .kot-compact-order-number { font-size: 0.7rem; }
        }

        @media (max-width: 560px) {
          .kot-cards-grid { grid-template-columns: minmax(0, 1fr) !important; }
        }

        @media (max-width: 360px) {
          .kot-compact-leading { grid-template-columns: 60px minmax(0, 1fr); }
          .kot-compact-table-badge { width: 60px; }
          .kot-compact-status { gap: 0.25rem; font-size: 0.64rem; }
        }
      `}</style>

      <div
        style={{
          display: "flex",
          flexDirection: "column",
          height: "100vh",
          background: "var(--bg-primary)",
          backgroundImage:
            "radial-gradient(ellipse 90% 40% at 50% -10%, color-mix(in srgb, var(--accent-amber) 8%, transparent), transparent 75%)",
          overflow: "hidden",
        }}
      >
        {/* ================= 1. KOT TOP NAVIGATION & HEADER ================= */}
        <div
          className="kds-main-header"
          style={{
            background: "var(--bg-secondary)",
            backdropFilter: "blur(12px)",
            position: "relative",
            zIndex: 20,
            borderBottom: "1.5px solid var(--border-subtle)",
            boxShadow: "var(--shadow-md)",
            padding: "0.85rem 1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "1rem",
            flexShrink: 0,
          }}
        >
          {/* Left: Brand Title */}
          <div className="kds-main-header-brand" style={{ display: "flex", alignItems: "center", gap: "1rem" }}>
            <div
              style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}
            >
              {effectiveLogo ? (
                <img
                  src={effectiveLogo}
                  alt={`${effectiveRestaurantName || "Restaurant"} logo`}
                  style={{ width: 54, height: 54, objectFit: "contain", borderRadius: 10, background: "var(--bg-secondary)", padding: "2px" }}
                />
              ) : (
              <div
                style={{
                  background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                  color: "#ffffff",
                  padding: "8px",
                  borderRadius: "10px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  boxShadow: "0 4px 14px color-mix(in srgb, var(--accent-amber) 45%, transparent)",
                }}
              >
                <ChefHat size={26} />
              </div>
              )}
              <div>
                <div
                  className="kds-main-header-title-line"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: "0.6rem",
                    flexWrap: "wrap",
                    rowGap: "0.45rem",
                  }}
                >
                  <h1
                    style={{
                      fontSize: "1.3rem",
                      fontWeight: 900,
                      color: "var(--text-main)",
                      lineHeight: 1.1,
                      letterSpacing: "-0.02em",
                    }}
                  >
                    {effectiveRestaurantName}
                  </h1>
                  <span
                    style={{
                      background: "color-mix(in srgb, var(--accent-amber) 18%, transparent)",
                      color: "var(--accent-amber-light)",
                      border: "1.5px solid var(--accent-amber)",
                      fontSize: "0.7rem",
                      fontWeight: 900,
                      padding: "2px 9px",
                      borderRadius: "12px",
                      letterSpacing: "0.05em",
                      boxShadow: "0 0 10px color-mix(in srgb, var(--accent-amber) 20%, transparent)",
                    }}
                  >
                    KITCHEN DISPLAY SYSTEM (KDS)
                  </span>
                </div>
                <p
                  style={{
                    fontSize: "0.74rem",
                    color: "var(--text-muted)",
                    marginTop: "2px",
                  }}
                >
                  {isBarStation
                    ? "Live Bar Order Tickets · Active POS beverage orders awaiting preparation"
                    : currentStation === "self_service"
                    ? "Live Self-Service Kiosk Tickets · Paid self-service orders awaiting preparation & pickup alert"
                    : currentStation === "takeaway"
                    ? "Live Takeaway Order Tickets · Active pickup orders awaiting preparation"
                    : "Live Dine-In Table Order Tickets · Active table orders awaiting preparation"}
                </p>
              </div>
            </div>
          </div>

          {/* Center: Station Switcher Navigation */}
          <div
            className="kds-station-toggle"
            role="tablist"
            aria-label="KOT Station switcher"
          >
            <button
              type="button"
              role="tab"
              aria-selected={currentStation === "kitchen"}
              onClick={() => handleStationChange("kitchen")}
            >
              🍳 Dine-In KOT ({tableTickets.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={currentStation === "takeaway"}
              onClick={() => handleStationChange("takeaway")}
            >
              🥡 Takeaway KOT ({takeawayTickets.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={currentStation === "self_service"}
              onClick={() => handleStationChange("self_service")}
            >
              📱 Self Service KOT ({selfServiceTickets.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={currentStation === "bar"}
              onClick={() => handleStationChange("bar")}
            >
              🍸 Bar BOT
            </button>
          </div>

          {/* Right Controls: Date & Time, Theme Toggle, Profile Dropdown (Identical sequence to Admin & POS) */}
          <div
            className="kds-main-header-utilities"
            style={{
              display: "flex",
              alignItems: "center",
              gap: "0.65rem",
              flexWrap: "nowrap",
              marginLeft: "auto",
            }}
          >
            {/* Live Kitchen Clock with Radiant Glow */}
            <div
              style={{
                height: "36px",
                boxSizing: "border-box",
                background: "var(--bg-tertiary)",
                border: "1.5px solid var(--accent-amber)",
                boxShadow: "0 0 12px var(--accent-amber-glow)",
                padding: "0 0.85rem",
                borderRadius: "9px",
                display: "flex",
                alignItems: "center",
                gap: "0.45rem",
                color: "var(--accent-amber-light)",
                fontWeight: 800,
                fontSize: "0.82rem",
                fontFamily: "monospace",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              <LiveClock variant="pos" locale="en-IN" showYear={false} />
            </div>

            {/* Shared theme control */}
            {onChangeTheme && (<ThemeToggle currentTheme={currentTheme} onChangeTheme={onChangeTheme}/>
            )}

            {/* Profile Dropdown Pill with Details & Logout (Far Right Corner) */}
            <ProfileDropdown
              currentSession={currentSession}
              onLogout={onLogout}
              role="kot"
            />
          </div>
        </div>

        {/* ================= 2. KOT SUB-TOOLBAR (Search, Status Pills, Table Dropdown & Sort Order) ================= */}
        <div
          style={{
            background: "var(--bg-tertiary)",
            borderBottom: "1px solid var(--border-subtle)",
            padding: "0.55rem 1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
            flexShrink: 0,
          }}
        >
          {/* Search table or dish */}
          <div style={{ position: "relative", width: "230px", flexShrink: 0 }}>
            <Search
              size={15}
              color="var(--text-dim)"
              style={{ position: "absolute", left: "10px", top: "10px" }}
            />
            <input
              type="text"
              placeholder="Search table or dish..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              style={{
                width: "100%",
                padding: "0.48rem 0.75rem 0.48rem 2rem",
                background: "var(--bg-secondary)",
                border: "1.5px solid var(--border-subtle)",
                borderRadius: "var(--radius-sm)",
                color: "var(--text-main)",
                fontSize: "0.82rem",
                fontWeight: 600,
                outline: "none",
              }}
            />
          </div>

          {/* Quick status filters with Crystal-Clear High-Contrast Number Badges */}
          <div className="kot-status-sticky">
            <div
              className="kot-status-filter"
              style={{
                display: "flex",
                background: "var(--bg-secondary)",
                padding: "3px",
                borderRadius: "var(--radius-sm)",
                border: "1.5px solid var(--border-subtle)",
                boxShadow: "0 2px 8px rgba(0,0,0,0.25)",
              }}
            >
              {[
                {
                  id: "all",
                  label: "All Orders",
                  count: totalOrdersCount,
                  dot: "var(--accent-amber-light)",
                  badgeColor: "var(--accent-amber-light)",
                  badgeBg: "color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                  badgeBorder: "color-mix(in srgb, var(--accent-amber) 50%, transparent)",
                },
                {
                  id: "pending",
                  label: "Received",
                  count: pendingOrdersCount,
                  dot: "var(--accent-amber)",
                  badgeColor: "var(--accent-amber-light)",
                  badgeBg: "color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                  badgeBorder: "color-mix(in srgb, var(--accent-amber) 50%, transparent)",
                },
                {
                  id: "cooking",
                  label: "Cooking",
                  count: cookingOrdersCount,
                  dot: "var(--accent-saffron)",
                  badgeColor: "var(--accent-amber-light)",
                  badgeBg: "color-mix(in srgb, var(--accent-saffron) 25%, transparent)",
                  badgeBorder: "color-mix(in srgb, var(--accent-saffron) 50%, transparent)",
                },
                {
                  id: "completed",
                  label: "Completed",
                  count: completedOrdersCount,
                  dot: "#22c55e",
                  badgeColor: "#86efac",
                  badgeBg: "rgba(34, 197, 94, 0.2)",
                  badgeBorder: "rgba(34, 197, 94, 0.45)",
                },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setStatusFilter(tab.id)}
                  style={{
                    padding: "0.42rem 0.85rem",
                    borderRadius: "5px",
                    fontSize: "0.8rem",
                    fontWeight: statusFilter === tab.id ? 800 : 700,
                    background:
                      statusFilter === tab.id
                        ? "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))"
                        : "transparent",
                    color:
                      statusFilter === tab.id ? "#ffffff" : "var(--text-main)",
                    border: "none",
                    display: "flex",
                    alignItems: "center",
                    gap: "0.45rem",
                    cursor: "pointer",
                    boxShadow:
                      statusFilter === tab.id
                        ? "0 2px 10px color-mix(in srgb, var(--accent-saffron) 35%, transparent)"
                        : "none",
                    transition: "all 0.15s ease",
                  }}
                >
                  {tab.dot && (
                    <span
                      style={{
                        width: "7px",
                        height: "7px",
                        borderRadius: "50%",
                        background: tab.dot,
                        boxShadow: `0 0 6px ${tab.dot}`,
                      }}
                    />
                  )}
                  <span style={{ fontWeight: 800 }}>{tab.label}</span>
                  <span
                    style={{
                      background:
                        statusFilter === tab.id ? "rgba(255, 255, 255, 0.22)" : tab.badgeBg,
                      color:
                        statusFilter === tab.id ? "#ffffff" : tab.badgeColor,
                      border:
                        statusFilter === tab.id
                          ? "1px solid rgba(255, 255, 255, 0.38)"
                          : `1px solid ${tab.badgeBorder}`,
                      padding: "2px 7px",
                      borderRadius: "8px",
                      fontSize: "0.72rem",
                      fontWeight: 900,
                      minWidth: "20px",
                      textAlign: "center",
                    }}
                  >
                    {tab.count}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div
            ref={tableFilterRef}
            style={{ position: "relative", flexShrink: 0 }}
          >
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={isTableFilterOpen}
              onClick={() => setIsTableFilterOpen((open) => !open)}
              style={{
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
                padding: "0.42rem 0.7rem",
                borderRadius: "var(--radius-sm)",
                background: "var(--bg-secondary)",
                border: "1.5px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)",
                color: "var(--text-main)",
                fontSize: "0.8rem",
                fontWeight: 800,
                whiteSpace: "nowrap",
                cursor: "pointer",
              }}
              title="Filter orders by table"
            >
              <Filter size={15} color="var(--accent-amber)" />
              <span>
                {selectedTableFilter === "all"
                  ? "All Tables"
                  : singleSelectedTable?.name || "Selected Table"}
              </span>
              <ChevronDown size={14} color="var(--text-muted)" />
            </button>
            {isTableFilterOpen && (
              <div
                role="menu"
                style={{
                  position: "absolute",
                  top: "calc(100% + 6px)",
                  right: 0,
                  zIndex: 500,
                  width: "240px",
                  maxWidth: "calc(100vw - 32px)",
                  maxHeight: "min(60vh, 360px)",
                  overflowY: "auto",
                  padding: "5px",
                  borderRadius: "8px",
                  background: "var(--bg-secondary)",
                  border: "1px solid var(--border-subtle)",
                  boxShadow: "0 12px 30px rgba(0, 0, 0, 0.35)",
                }}
              >
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={selectedTableFilter === "all"}
                  onClick={() => {
                    setSelectedTableFilter("all");
                    setIsTableFilterOpen(false);
                  }}
                  style={{
                    width: "100%",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    padding: "0.55rem 0.65rem",
                    border: "none",
                    borderRadius: "5px",
                    background:
                      selectedTableFilter === "all"
                        ? "color-mix(in srgb, var(--accent-amber) 18%, transparent)"
                        : "transparent",
                    color: isLightTheme ? "#1f2937" : "var(--text-main)",
                    fontSize: "0.8rem",
                    fontWeight: 800,
                    fontFamily: "inherit",
                    textAlign: "left",
                    cursor: "pointer",
                  }}
                >
                  <span>All Tables & Orders</span>
                  <span
                    style={{
                      color: "var(--accent-amber-light)",
                      fontSize: "0.72rem",
                      fontWeight: 800,
                    }}
                  >
                    {allKitchenTickets.length}
                  </span>
                </button>
                {/* Takeaway Orders Filter */}
                {(() => {
                  const takeawayTicketsList = allKitchenTickets.filter(
                    (t) => String(t.orderType).toLowerCase() === "takeaway",
                  );
                  const isSelected = selectedTableFilter === "takeaway";
                  return (
                    <button
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      onClick={() => {
                        setSelectedTableFilter("takeaway");
                        setIsTableFilterOpen(false);
                      }}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.55rem",
                        padding: "0.55rem 0.65rem",
                        border: "none",
                        borderRadius: "5px",
                        background: isSelected
                          ? "color-mix(in srgb, var(--accent-amber) 18%, transparent)"
                          : "transparent",
                        color: isLightTheme ? "#1f2937" : "var(--text-main)",
                        fontSize: "0.8rem",
                        fontWeight: isSelected ? 800 : 700,
                        fontFamily: "inherit",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <span style={{ fontSize: "0.95rem" }}>🥡</span>
                      <span style={{ flex: 1, fontWeight: 800 }}>Takeaway Orders</span>
                      {takeawayTicketsList.length > 0 && (
                        <span
                          style={{
                            background: "color-mix(in srgb, var(--accent-amber) 20%, transparent)",
                            color: "var(--accent-amber)",
                            border: "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                            fontSize: "0.7rem",
                            fontWeight: 800,
                            padding: "1px 6px",
                            borderRadius: "10px",
                          }}
                        >
                          {takeawayTicketsList.length}
                        </span>
                      )}
                    </button>
                  );
                })()}
                {tables.slice().sort(compareTablesNaturally).map((table) => {
                  const matchingTickets = allKitchenTickets.filter(
                    (ticket) =>
                      String(ticket.id) === String(table.id) ||
                      ticket.name === table.name,
                  );
                  const itemCount = matchingTickets.reduce(
                    (total, ticket) => total + (ticket.items?.length || 0),
                    0,
                  );
                  const isSelected =
                    String(selectedTableFilter) === String(table.id) ||
                    selectedTableFilter === table.name;
                  const tableDot = matchingTickets.some(
                    (ticket) =>
                      Array.isArray(ticket?.items) && ticket.items.some(isItemCooking),
                  )
                    ? "var(--accent-saffron)"
                    : matchingTickets.length > 0
                      ? "var(--accent-amber)"
                      : "#64748b";

                  return (
                    <button
                      key={table.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isSelected}
                      onClick={() => {
                        setSelectedTableFilter(table.id);
                        setIsTableFilterOpen(false);
                      }}
                      style={{
                        width: "100%",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.55rem",
                        padding: "0.55rem 0.65rem",
                        border: "none",
                        borderRadius: "5px",
                        background: isSelected
                          ? "color-mix(in srgb, var(--accent-amber) 18%, transparent)"
                          : "transparent",
                        color: isLightTheme ? "#1f2937" : "var(--text-main)",
                        fontSize: "0.8rem",
                        fontWeight: isSelected ? 800 : 700,
                        fontFamily: "inherit",
                        textAlign: "left",
                        cursor: "pointer",
                      }}
                    >
                      <span
                        style={{
                          width: "7px",
                          height: "7px",
                          flexShrink: 0,
                          borderRadius: "50%",
                          background: tableDot,
                        }}
                      />
                      <span style={{ flex: 1 }}>{table.name}</span>
                      {itemCount > 0 && (
                        <span
                          style={{
                            color: "var(--accent-amber-light)",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                          }}
                        >
                          {itemCount} {itemCount === 1 ? "item" : "items"}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Time-Wise Chronological Sorting Button */}
          <button
            onClick={() =>
              setSortOrder((prev) =>
                prev === "recent-first" ? "oldest-first" : "recent-first",
              )
            }
            title="Click to toggle sorting: Most Recent First vs Oldest First"
            style={{
              padding: "0.42rem 0.85rem",
              borderRadius: "var(--radius-sm)",
              fontSize: "0.8rem",
              fontWeight: 800,
              background:
                sortOrder === "recent-first"
                  ? "linear-gradient(135deg, color-mix(in srgb, var(--accent-amber) 22%, transparent), color-mix(in srgb, var(--accent-saffron) 16%, transparent))"
                  : "var(--bg-secondary)",
              color: "var(--accent-amber-light)",
              border: "1.5px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)",
              display: "flex",
              alignItems: "center",
              gap: "0.45rem",
              cursor: "pointer",
              boxShadow: "0 2px 8px rgba(0,0,0,0.3)",
              transition: "all 0.15s ease",
              whiteSpace: "nowrap",
            }}
          >
            <Clock size={14} color="var(--accent-amber-light)" />
            <span>
              {sortOrder === "recent-first"
                ? "🕒 Recent First"
                : "⏳ Oldest First"}
            </span>
            <ArrowUpDown size={13} style={{ opacity: 0.85 }} />
          </button>
        </div>

        {/* ================= 2. ACTIVE ISOLATION NOTIFICATION BANNER ================= */}
        {selectedTableFilter !== "all" && (
          <div
            style={{
              background: "color-mix(in srgb, var(--accent-amber) 10%, transparent)",
              borderBottom: "1px solid color-mix(in srgb, var(--accent-amber) 25%, transparent)",
              padding: "0.5rem 1.5rem",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              fontSize: "0.82rem",
              color: "var(--accent-amber-light)",
            }}
          >
            <div
              style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}
            >
              <span style={{ fontWeight: 800 }}>📌 Filtering:</span>
              <span>
                Showing only order received for{" "}
                <strong>
                  {singleSelectedTable?.name || `Table ${selectedTableFilter}`}
                </strong>
              </span>
            </div>
            <button
              onClick={() => setSelectedTableFilter("all")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--text-main)",
                fontSize: "0.78rem",
                fontWeight: 700,
                textDecoration: "underline",
                cursor: "pointer",
              }}
            >
              Show All Tables
            </button>
          </div>
        )}

        {/* ================= 4. KOT ORDERS DISPLAY CARDS ================= */}
        <div
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "0.75rem 1rem",
            minHeight: 0,
          }}
        >
          {kitchenApiError && (
            <div
              role="alert"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: "0.75rem",
                padding: "0.7rem 0.9rem",
                marginBottom: "0.75rem",
                border: "1px solid rgba(239, 68, 68, 0.35)",
                borderRadius: "8px",
                background: "rgba(239, 68, 68, 0.1)",
                color: "var(--text-main)",
                fontSize: "0.82rem",
              }}
            >
              <span>Kitchen data could not be refreshed: {kitchenApiError}</span>
              <button
                type="button"
                onClick={() => refreshKitchenTicketsRef.current?.()}
                style={{
                  flexShrink: 0,
                  padding: "0.35rem 0.65rem",
                  border: "1px solid var(--border-card)",
                  borderRadius: "6px",
                  background: "var(--bg-tertiary)",
                  color: "var(--text-main)",
                  cursor: "pointer",
                }}
              >
                Retry
              </button>
            </div>
          )}
          {readyNotificationBanner && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
                gap: "0.75rem",
                padding: "0.8rem 1rem",
                marginBottom: "0.85rem",
                border: "1.5px solid rgba(16, 185, 129, 0.5)",
                borderRadius: "10px",
                background: "rgba(16, 185, 129, 0.12)",
                color: "var(--text-main)",
                fontSize: "0.82rem",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flex: "1 1 280px" }}>
                <CheckCircle2 size={18} color="#10b981" style={{ flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 800 }}>
                    Order {readyNotificationBanner.orderNumber} marked READY!
                  </div>
                  <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "2px" }}>
                    {readyNotificationBanner.statusMessage}
                    {readyNotificationBanner.customerPhone ? ` • Phone: ${readyNotificationBanner.customerPhone}` : ""}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                {readyNotificationBanner.customerPhone && (
                  <>
                    <a
                      href={`https://wa.me/${String(readyNotificationBanner.customerPhone).replace(/[^\d]/g, "").replace(/^(\d{10})$/, "91$1")}?text=${encodeURIComponent(readyNotificationBanner.message)}`}
                      target="_blank"
                      rel="noreferrer"
                      style={{
                        padding: "0.38rem 0.75rem",
                        borderRadius: "7px",
                        background: "#16a34a",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: "0.74rem",
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                      }}
                    >
                      <MessageSquare size={13} />
                      <span>WhatsApp Customer</span>
                    </a>
                    <a
                      href={`sms:${readyNotificationBanner.customerPhone}?body=${encodeURIComponent(readyNotificationBanner.message)}`}
                      style={{
                        padding: "0.38rem 0.75rem",
                        borderRadius: "7px",
                        background: "var(--bg-tertiary)",
                        border: "1px solid var(--border-card)",
                        color: "var(--text-main)",
                        fontWeight: 700,
                        fontSize: "0.74rem",
                        textDecoration: "none",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.35rem",
                      }}
                    >
                      <Phone size={13} />
                      <span>SMS</span>
                    </a>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setReadyNotificationBanner(null)}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text-muted)",
                    cursor: "pointer",
                    padding: "4px",
                  }}
                >
                  <X size={16} />
                </button>
              </div>
            </div>
          )}
          {isKitchenLoading && filteredTables.length === 0 ? (
            <div className="kot-cards-grid app-skeleton-kot-grid" role="status" aria-label="Loading Kitchen tickets">
              {Array.from({ length: selectedTableFilter !== "all" ? 1 : 4 }, (_, index) => <SkeletonOrderTicket key={index} />)}
            </div>
          ) : filteredTables.length === 0 ? (
            /* Empty State */
            <div
              style={{
                textAlign: "center",
                padding: "3rem 1.5rem",
                color: "var(--text-dim)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "1rem",
              }}
            >
              <div
                style={{
                  width: "60px",
                  height: "60px",
                  borderRadius: "50%",
                  background: "color-mix(in srgb, var(--accent-amber) 12%, transparent)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  border: "1px solid color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                }}
              >
                <CheckCircle2 size={34} color="var(--status-vacant)" />
              </div>

              <div>
                <h3
                  style={{
                    fontSize: "1.2rem",
                    fontWeight: 800,
                    color: "var(--text-main)",
                  }}
                >
                  {kitchenApiError
                      ? "Kitchen tickets are unavailable"
                      : selectedTableFilter !== "all"
                    ? `No Orders Received for ${singleSelectedTable?.name || `Table ${selectedTableFilter}`} Yet!`
                    : "No Pending KOT Orders in Kitchen!"}
                </h3>
                <p
                  style={{
                    fontSize: "0.8rem",
                    color: "var(--text-muted)",
                    maxWidth: "420px",
                    marginTop: "0.35rem",
                  }}
                >
                  {kitchenApiError
                      ? "Reconnect to the Kitchen API and retry to load server-saved tickets."
                      : selectedTableFilter !== "all"
                    ? `Open ${singleSelectedTable?.name || `Table ${selectedTableFilter}`} on the dining floor to add biryanis and dishes, then click "Send KOT".`
                    : "All kitchen tickets are currently prepared or no tables have placed orders. Click any table button above to inspect."}
                </p>
              </div>

              <div
                style={{
                  display: "flex",
                  gap: "0.65rem",
                  marginTop: "0.35rem",
                }}
              >
                {selectedTableFilter !== "all" &&
                  singleSelectedTable &&
                  onOpenTableOrder && (
                    <button
                      onClick={() => onOpenTableOrder(singleSelectedTable.id)}
                      style={{
                        padding: "0.55rem 1.1rem",
                        borderRadius: "var(--radius-sm)",
                        background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: "0.8rem",
                        border: "none",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.35rem",
                        cursor: "pointer",
                        boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                      }}
                    >
                      <Utensils size={15} />
                      <span>Go to {singleSelectedTable.name} & Add Dishes</span>
                    </button>
                  )}

                {selectedTableFilter !== "all" && (
                  <button
                    onClick={() => setSelectedTableFilter("all")}
                    style={{
                      padding: "0.55rem 1rem",
                      borderRadius: "var(--radius-sm)",
                      background: "var(--bg-tertiary)",
                      color: "var(--text-main)",
                      fontWeight: 600,
                      fontSize: "0.8rem",
                      border: "1px solid var(--border-subtle)",
                      cursor: "pointer",
                    }}
                  >
                    View All Kitchen Orders
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* Compact Cards Grid matching Image 2 UI */
            <div
              className={`kot-cards-grid${selectedTableFilter !== "all" ? " kot-cards-grid--single" : ""}`}
            >
              {filteredTables.map((tbl) => {
                const ticketStatus = getTicketStatus(tbl);
                const isCooking = ticketStatus === "cooking";
                const compactStatus = ticketStatus === "completed"
                  ? { label: "Completed", color: "#22c55e" }
                  : ticketStatus === "cooking"
                    ? { label: "Cooking", color: "var(--accent-amber)" }
                    : { label: "Received", color: "#ef4444" };
                const orderTimeLabel = formatDisplayTime(tbl.orderTime);
                const isSelfServiceOrder = String(tbl.orderType).toLowerCase() === "selfservice";
                const isTakeawayOrder = !isSelfServiceOrder && String(tbl.orderType).toLowerCase() === "takeaway";

                return (
                  <article
                    key={tbl.uniqueKey || tbl.id}
                    className={`kot-order-card kot-order-card--compact${isCooking ? " kot-order-card--cooking" : ""}`}
                    style={{
                      background: isLightTheme ? "#ffffff" : "var(--bg-card, #131d31)",
                      color: cardPrimaryText,
                      border: `1px solid ${compactStatus.color}66`,
                      borderRadius: "var(--radius-md, 10px)",
                      boxShadow: isLightTheme ? "0 2px 8px rgba(15,23,42,.06)" : "0 4px 14px rgba(0,0,0,.16)",
                      "--kot-status-color": compactStatus.color,
                    }}
                  >
                    <div className="kot-compact-header">
                      <div className="kot-compact-leading">
                        <span
                          className="kot-compact-table-badge"
                          style={{
                            background: isSelfServiceOrder ? "rgba(56, 189, 248, 0.16)" : `${compactStatus.color}1c`,
                            color: isSelfServiceOrder ? "#38bdf8" : compactStatus.color,
                          }}
                        >
                          <small>{isSelfServiceOrder ? "SELF" : isTakeawayOrder ? "TAKEAWAY" : "TABLE"}</small>
                          <span>{isSelfServiceOrder ? "KIOSK" : isTakeawayOrder ? "ORDER" : formatCleanTableNum(tbl.name, tbl.id)}</span>
                        </span>
                        <div className="kot-compact-copy">
                          {!isTakeawayOrder && !isSelfServiceOrder && (
                            <strong className="kot-compact-title">{formatCleanTableName(tbl.name, tbl.id)}</strong>
                          )}
                          {isSelfServiceOrder && (
                            <strong className="kot-compact-title">
                              {tbl.customerName || "Self Service Guest"}
                              {tbl.customerPhone ? ` • ${tbl.customerPhone}` : ""}
                            </strong>
                          )}
                          <span className="kot-compact-order-number">
                            Order #{tbl.orderNumber || tbl.backendOrderId || tbl.id}
                          </span>
                        </div>
                      </div>
                      <span className="kot-compact-status" style={{ color: "var(--kot-status-color)" }}>
                        <span aria-hidden="true" className="kot-compact-status-dot" />
                        {compactStatus.label}
                      </span>
                    </div>
                    <div className="kot-compact-meta">
                      <span>{orderTimeLabel}</span>
                      <span>{Array.isArray(tbl.items) ? tbl.items.length : 0} {(tbl.items?.length ?? 0) === 1 ? "item" : "items"}</span>
                    </div>
                    <button
                      className="kot-compact-view-button"
                      type="button"
                      onClick={(event) => { event.stopPropagation(); setSelectedDetailTicket(tbl); }}
                    >
                      View Order
                    </button>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        {/* ================= 5. PRINT KOT MODAL IF TRIGGERED ================= */}
        {activePrintTable && (
          <KOTModal
            table={activePrintTable}
            restaurantName={effectiveRestaurantName}
            restaurantLogo={effectiveLogo}
            onClose={() => setActivePrintTable(null)}
          />
        )}

        {/* ================= 6. TICKET / ORDER DETAILS POPUP MODAL ================= */}
        {activeModalTicket &&
          (() => {
            const modalTicket = {
              ...activeModalTicket,
              items: consolidateOrderItems(activeModalTicket.items || []),
            };
            const requiredItems = Array.isArray(modalTicket.items)
              ? modalTicket.items.filter(isRequiredKitchenItem)
              : [];
            const allServed = requiredItems.length > 0 && requiredItems.every(isItemCompleted);
            const isCooking = requiredItems.some(isItemCooking);
            const isReceived = !allServed && !isCooking;

            const elapsedSec = modalTicket.orderTime
              ? parseTimeToSeconds(modalTicket.orderTime)
              : 0;
            const elapsedFormatted = formatElapsedTimer(elapsedSec);
            const urgency = getTimerUrgencyColor(elapsedSec);

            let stoppedDuration = modalTicket.completedDuration;
            if (!stoppedDuration && modalTicket.completedAt) {
              stoppedDuration = formatElapsedTimer(
                parseTimeToSeconds(
                  modalTicket.orderTime,
                  modalTicket.completedAt,
                ),
              );
            }
            if (!stoppedDuration && completedTimers[modalTicket.id]) {
              stoppedDuration = completedTimers[modalTicket.id];
            }
            if (
              !stoppedDuration &&
              completedTimers[`table-${modalTicket.id}`]
            ) {
              stoppedDuration = completedTimers[`table-${modalTicket.id}`];
            }
            if (!stoppedDuration && completedTimers[modalTicket.uniqueKey]) {
              stoppedDuration = completedTimers[modalTicket.uniqueKey];
            }

            let cookingStartedDisplay = modalTicket.cookingStartedAt;
            if (!cookingStartedDisplay) {
              if (isCooking) {
                cookingStartedDisplay = "Started";
              } else if (allServed) {
                cookingStartedDisplay = "—";
              } else {
                cookingStartedDisplay = "In Queue";
              }
            }

            let completedTimeDisplay = modalTicket.completedAt;
            if (!completedTimeDisplay && allServed) {
              completedTimeDisplay = "Ready";
            }

            const modalPreparedCount = requiredItems.filter(isItemCompleted).length;
            const modalTotalCount = requiredItems.length;

            let statusBadgeText = "";
            let statusBadgeColor = "#fb923c";
            let statusBadgeBg = "color-mix(in srgb, var(--accent-saffron) 22%, transparent)";
            let statusBadgeBorder = "color-mix(in srgb, var(--accent-saffron) 55%, transparent)";

            const isSelfServiceModal = String(modalTicket.orderType).toLowerCase() === "selfservice" ||
              String(modalTicket.section).toLowerCase().includes("self service") ||
              String(modalTicket.name).toLowerCase().includes("self service");
            const isTakeawayModal = !isSelfServiceModal && (
              String(modalTicket.orderType).toLowerCase() === "takeaway" ||
              String(modalTicket.section).toLowerCase() === "takeaway" ||
              String(modalTicket.name).toLowerCase().includes("takeaway")
            );

            if (allServed) {
              statusBadgeText = isSelfServiceModal
                ? "READY FOR PICKUP (NOTIFIED)"
                : isTakeawayModal
                  ? "READY FOR PICKUP"
                  : "PREPARATION COMPLETED";
              statusBadgeColor = "var(--success)";
              statusBadgeBg = "rgba(16, 185, 129, 0.22)";
              statusBadgeBorder = "rgba(16, 185, 129, 0.55)";
            } else if (isCooking) {
              statusBadgeText =
                modalPreparedCount > 0
                  ? `COOKING (${modalPreparedCount}/${modalTotalCount} PREPARED)`
                  : "COOKING IN PROGRESS";
              statusBadgeColor = "#fb923c";
              statusBadgeBg = "color-mix(in srgb, var(--accent-saffron) 22%, transparent)";
              statusBadgeBorder = "color-mix(in srgb, var(--accent-saffron) 55%, transparent)";
            } else {
              statusBadgeText =
                modalPreparedCount > 0
                  ? `ORDER RECEIVED (${modalPreparedCount}/${modalTotalCount} PREPARED)`
                  : "ORDER RECEIVED";
            }

            return (
              <div
                onClick={() => {
                  if (!isCooking) setSelectedDetailTicket(null);
                }}
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "var(--modal-overlay)",
                  backdropFilter: "blur(8px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 105,
                  padding: "1rem",
                  animation: "fadeIn 0.15s ease",
                }}
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  style={{
                    background: "var(--bg-secondary, #0e1726)",
                    border: "1.5px solid var(--accent-amber, var(--accent-amber))",
                    boxShadow:
                      "0 25px 60px rgba(0,0,0,0.7), 0 0 30px color-mix(in srgb, var(--accent-amber) 20%, transparent)",
                    borderRadius: "16px",
                    width: "100%",
                    maxWidth: "560px",
                    maxHeight: "90vh",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                  }}
                >
                  {/* Modal Header */}
                  <div
                    style={{
                      background: isLightTheme
                        ? "#f8fafc"
                        : "linear-gradient(135deg, var(--bg-tertiary) 0%, var(--bg-secondary) 100%)",
                      padding: "1rem 1.25rem",
                      borderBottom: isLightTheme
                        ? "1.5px solid #e2e8f0"
                        : "1.5px solid rgba(var(--surface-rgb),0.1)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.75rem",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.75rem",
                      }}
                    >
                      <div
                        style={{
                          background: isTakeawayModal
                            ? "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))"
                            : "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                          color: "#ffffff",
                          padding: "0.4rem 0.75rem",
                          borderRadius: "8px",
                          fontWeight: 900,
                          fontSize: "1.1rem",
                          textAlign: "center",
                          boxShadow: "0 3px 10px rgba(0,0,0,0.4)",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          minWidth: "50px",
                        }}
                      >
                        <span
                          style={{
                            fontSize: "0.52rem",
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            opacity: 0.9,
                          }}
                        >
                          {isSelfServiceModal ? "SELF" : isTakeawayModal ? "TAKEOUT" : "TABLE"}
                        </span>
                        <span>{isSelfServiceModal ? "KIOSK" : isTakeawayModal ? "PICKUP" : modalTicket.name.replace(/Table\s*/i, "")}</span>
                      </div>

                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.5rem",
                            flexWrap: "wrap",
                          }}
                        >
                          <h2
                            style={{
                              fontSize: "1.25rem",
                              fontWeight: 900,
                              color: cardPrimaryText,
                              margin: 0,
                            }}
                          >
                            {isSelfServiceModal
                              ? `Order #${modalTicket.orderNumber || modalTicket.backendOrderId}`
                              : "Order Details"}
                          </h2>
                          <span
                            style={{
                              background: isLightTheme
                                ? allServed
                                  ? "rgba(16, 185, 129, 0.12)"
                                  : "color-mix(in srgb, var(--accent-saffron) 12%, transparent)"
                                : statusBadgeBg,
                              color: isLightTheme
                                ? allServed
                                  ? "#047857"
                                  : "var(--accent-amber)"
                                : statusBadgeColor,
                              border: `1px solid ${isLightTheme ? (allServed ? "rgba(5, 150, 105, 0.45)" : "rgba(194, 65, 12, 0.4)") : statusBadgeBorder}`,
                              padding: "2px 8px",
                              borderRadius: "10px",
                              fontSize: "0.68rem",
                              fontWeight: 900,
                            }}
                          >
                            {statusBadgeText}
                          </span>
                        </div>
                        <div
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--text-muted, #94a3b8)",
                            marginTop: "3px",
                          }}
                        >
                          📍 {modalTicket.section} • 👤{" "}
                          <strong style={{ color: cardPrimaryText }}>
                            {isSelfServiceModal
                              ? (modalTicket.customerName || "Kiosk Guest")
                              : modalTicket.server}
                          </strong>
                          {isSelfServiceModal && modalTicket.customerPhone ? (
                            <>
                              {" "}• 📞 <strong style={{ color: cardPrimaryText }}>{modalTicket.customerPhone}</strong>
                            </>
                          ) : (
                            <> • 👥 {modalTicket.capacity || 4} Guests</>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => setSelectedDetailTicket(null)}
                      style={{
                        background: isLightTheme
                          ? "#ffffff"
                          : "rgba(var(--surface-rgb),0.08)",
                        border: isLightTheme
                          ? "1px solid #cbd5e1"
                          : "1px solid rgba(var(--surface-rgb),0.15)",
                        color: isLightTheme ? "var(--text-dim)" : "var(--text-muted)",
                        width: "32px",
                        height: "32px",
                        borderRadius: "8px",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                        flexShrink: 0,
                      }}
                      title="Close Details Modal"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Modal Body */}
                  <div
                    style={{
                      padding: "1.25rem",
                      overflowY: "auto",
                      display: "flex",
                      flexDirection: "column",
                      gap: "1rem",
                      flex: 1,
                    }}
                  >
                    {/* 1. Lifecycle Timeline / Timestamps */}
                    <div>
                      <div
                        style={{
                          fontSize: "0.74rem",
                          fontWeight: 800,
                          color: "var(--text-muted, #94a3b8)",
                          textTransform: "uppercase",
                          letterSpacing: "0.06em",
                          marginBottom: "0.6rem",
                          display: "flex",
                          alignItems: "center",
                          gap: "6px",
                        }}
                      >
                        <Clock size={13} />
                        <span>Order Lifecycle & Timestamps</span>
                      </div>
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
                          gap: "0.55rem",
                        }}
                      >
                        {/* Received */}
                        <div
                          style={{
                            background: "color-mix(in srgb, var(--accent-amber) 12%, transparent)",
                            border: "1.5px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)",
                            borderRadius: "10px",
                            padding: "0.65rem 0.35rem",
                            textAlign: "center",
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "3px",
                              color: isLightTheme ? "#92400e" : "var(--accent-amber-light)",
                              fontSize: "0.68rem",
                              fontWeight: 800,
                              letterSpacing: "0.02em",
                              whiteSpace: "nowrap",
                            }}
                          >
                            <Clock size={11} style={{ flexShrink: 0 }} />
                            <span>RECEIVED</span>
                          </div>
                          <div
                            style={{
                              fontSize: "0.94rem",
                              fontWeight: 900,
                              color: cardPrimaryText,
                              fontFamily: "monospace",
                              marginTop: "4px",
                              marginBottom: "2px",
                              whiteSpace: "normal",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {formatDisplayTime(modalTicket.orderTime)}
                          </div>
                          <div
                            style={{
                              fontSize: "0.68rem",
                              color: isLightTheme ? "#92400e" : "var(--accent-amber-light)",
                              fontWeight: 700,
                              whiteSpace: "normal",
                              overflowWrap: "anywhere",
                            }}
                          >
                            Kitchen Queue
                          </div>
                        </div>

                        {/* Cooking */}
                        <div
                          style={{
                            background:
                              isCooking || allServed
                                ? "rgba(255, 123, 0, 0.12)"
                                : "rgba(var(--surface-rgb),0.04)",
                            border:
                              isCooking || allServed
                                ? "1.5px solid rgba(255, 123, 0, 0.45)"
                                : "1px solid rgba(var(--surface-rgb),0.12)",
                            borderRadius: "10px",
                            padding: "0.65rem 0.35rem",
                            textAlign: "center",
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "3px",
                              color:
                                isCooking || allServed
                                ? isLightTheme
                                  ? "var(--accent-amber)"
                                  : "#fb923c"
                                : "var(--text-muted)",
                              fontSize: "0.68rem",
                              fontWeight: 800,
                              letterSpacing: "0.02em",
                              whiteSpace: "nowrap",
                            }}
                          >
                            <Flame size={11} style={{ flexShrink: 0 }} />
                            <span>COOKING</span>
                          </div>
                          <div
                            style={{
                              fontSize: "0.94rem",
                              fontWeight: 900,
                              color:
                                isCooking ||
                                allServed ||
                                modalTicket.cookingStartedAt
                                ? cardPrimaryText
                                : isLightTheme
                                  ? "#64748b"
                                  : "var(--text-dim)",
                              fontFamily: "monospace",
                              marginTop: "4px",
                              marginBottom: "2px",
                              whiteSpace: "normal",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {formatDisplayTime(cookingStartedDisplay)}
                          </div>
                          <div
                            style={{
                              fontSize: "0.68rem",
                              color: isCooking
                                ? isLightTheme
                                  ? "var(--accent-amber)"
                                  : "#fb923c"
                                : isLightTheme
                                  ? "#64748b"
                                  : "var(--text-dim)",
                              fontWeight: 700,
                              whiteSpace: "normal",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {isCooking
                              ? "Active Cooking"
                              : allServed
                                ? "Cooked"
                                : "Waiting"}
                          </div>
                        </div>

                        {/* Completed */}
                        <div
                          style={{
                            background:
                              allServed
                                ? "rgba(16, 185, 129, 0.14)"
                                : "rgba(var(--surface-rgb),0.04)",
                            border:
                              allServed
                                ? "1.5px solid rgba(16, 185, 129, 0.5)"
                                : "1px solid rgba(var(--surface-rgb),0.12)",
                            borderRadius: "10px",
                            padding: "0.65rem 0.35rem",
                            textAlign: "center",
                            minWidth: 0,
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: "3px",
                              color:
                                allServed
                                ? isLightTheme
                                  ? "#047857"
                                  : "#34d399"
                                : "var(--text-muted)",
                              fontSize: "0.68rem",
                              fontWeight: 800,
                              letterSpacing: "0.02em",
                              whiteSpace: "nowrap",
                            }}
                          >
                            <CheckCircle2 size={11} style={{ flexShrink: 0 }} />
                            <span>COMPLETED</span>
                          </div>
                          <div
                            style={{
                              fontSize: "0.94rem",
                              fontWeight: 900,
                              color:
                                allServed
                                ? isLightTheme
                                  ? "#047857"
                                  : "#34d399"
                                : isLightTheme
                                  ? "#64748b"
                                  : "var(--text-dim)",
                              fontFamily: "monospace",
                              marginTop: "4px",
                              marginBottom: "2px",
                              whiteSpace: "normal",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {allServed
                              ? formatDisplayTime(completedTimeDisplay)
                              : isCooking
                                ? modalPreparedCount > 0
                                  ? `Cooking (${modalPreparedCount}/${modalTotalCount})`
                                  : "Cooking"
                                : modalPreparedCount > 0
                                  ? `${modalPreparedCount}/${modalTotalCount} Ready`
                                  : "Pending"}
                          </div>
                          <div
                            style={{
                              fontSize: "0.68rem",
                              color: isLightTheme ? "#047857" : "var(--success)",
                              fontWeight: 800,
                              fontFamily: "monospace",
                              whiteSpace: "normal",
                              overflowWrap: "anywhere",
                            }}
                          >
                            {(allServed) &&
                            stoppedDuration
                              ? `(${stoppedDuration})`
                              : !allServed && modalTicket.orderTime
                                ? `(${elapsedFormatted})`
                                : ""}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* 2. Complete Ordered Dishes List */}
                    <div>
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          fontSize: "0.72rem",
                          fontWeight: 800,
                          color: "var(--text-muted, #94a3b8)",
                          textTransform: "uppercase",
                          letterSpacing: "0.06em",
                          marginBottom: "0.5rem",
                        }}
                      >
                        <span>
                          🍽️ Ordered Dishes ({modalTicket.items?.length || 0})
                        </span>
                        <span>Click status to update</span>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: "0.5rem",
                        }}
                      >
                        {modalTicket.items &&
                          modalTicket.items.map((item, idx) => {
                            const itemReady = isItemCompleted(item);
                            const itemCooking = isItemCooking(item);

                            return (
                              <div
                                key={idx}
                                style={{
                                  background: itemReady
                                    ? "rgba(16, 185, 129, 0.12)"
                                    : itemCooking
                                      ? "rgba(255, 123, 0, 0.12)"
                                      : "rgba(var(--surface-rgb),0.04)",
                                  borderRadius: "8px",
                                  padding: "0.65rem 0.85rem",
                                  border: itemReady
                                    ? "1.5px solid rgba(16, 185, 129, 0.45)"
                                    : itemCooking
                                      ? "1.5px solid rgba(255, 123, 0, 0.45)"
                                      : "1px solid rgba(var(--surface-rgb),0.1)",
                                  animation: itemCooking
                                    ? "kot-cooking-pulse 1.8s ease-in-out infinite"
                                    : "none",
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "space-between",
                                  gap: "0.75rem",
                                }}
                              >
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "0.65rem",
                                    flex: 1,
                                    minWidth: 0,
                                  }}
                                >
                                  <span
                                    style={{
                                      background: itemReady
                                        ? "linear-gradient(135deg, #10b981, #059669)"
                                        : itemCooking
                                          ? "linear-gradient(135deg, #ff7b00, var(--accent-saffron))"
                                          : "linear-gradient(135deg, var(--accent-amber), var(--accent-amber))",
                                      color: "#ffffff",
                                      padding: "2px 7px",
                                      borderRadius: "6px",
                                      fontWeight: 900,
                                      fontSize: "0.85rem",
                                      minWidth: "28px",
                                      textAlign: "center",
                                    }}
                                  >
                                    {item.quantity}x
                                  </span>

                                  <div style={{ minWidth: 0 }}>
                                    <div
                                      style={{
                                        fontSize: "0.92rem",
                                        fontWeight: 800,
                                        color: cardPrimaryText,
                                        lineHeight: 1.25,
                                      }}
                                    >
                                      {item.name}
                                    </div>
                                    {item.notes && (
                                      <div
                                        style={{
                                          fontSize: "0.72rem",
                                          color: "var(--danger)",
                                          fontWeight: 700,
                                          marginTop: "2px",
                                          background: "rgba(239, 68, 68, 0.15)",
                                          padding: "2px 6px",
                                          borderRadius: "4px",
                                          display: "inline-flex",
                                          alignItems: "center",
                                          gap: "3px",
                                        }}
                                      >
                                        <span>⚠️</span>
                                        <strong>{item.notes}</strong>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "0.6rem",
                                    flexShrink: 0,
                                  }}
                                >
                                  <button
                                    onClick={() =>
                                      handleToggleItemStatus(
                                        modalTicket.uniqueKey,
                                        item,
                                        modalTicket,
                                      )
                                    }
                                    style={{
                                      fontSize: "0.72rem",
                                      fontWeight: 800,
                                      padding: "4px 9px",
                                      borderRadius: "6px",
                                      textTransform: "uppercase",
                                      background: itemReady
                                        ? "rgba(16, 185, 129, 0.25)"
                                        : itemCooking
                                          ? "rgba(255, 123, 0, 0.25)"
                                          : "color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                                      color: itemReady
                                        ? "#34d399"
                                        : itemCooking
                                          ? "#ff9248"
                                          : "var(--accent-amber-light)",
                                      border: itemReady
                                        ? "1.5px solid #10b981"
                                        : itemCooking
                                          ? "1.5px solid #ff7b00"
                                          : "1.5px solid var(--accent-amber)",
                                      cursor: "pointer",
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "3px",
                                      whiteSpace: "nowrap",
                                    }}
                                    title="Click to advance status"
                                  >
                                    {itemReady
                                      ? "✓ Prepared"
                                      : itemCooking
                                        ? "🔥 Cooking"
                                        : "📥 Received"}
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                      </div>
                    </div>

                    {/* 3. Settlement info if paid */}
                    {modalTicket.isPaid && (
                      <div
                        style={{
                          background: "rgba(16, 185, 129, 0.12)",
                          border: "1.5px solid rgba(16, 185, 129, 0.4)",
                          borderRadius: "8px",
                          padding: "0.75rem 1rem",
                          fontSize: "0.82rem",
                          color: cardPrimaryText,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                        }}
                      >
                        <div>
                          <div
                            style={{
                              fontWeight: 800,
                              color: isLightTheme ? "#047857" : "var(--success)",
                            }}
                          >
                            💰 Bill Paid & Settled
                          </div>
                          <div
                            style={{
                              fontSize: "0.72rem",
                              color:
                                currentTheme === "light-bistro"
                                  ? "#64748b"
                                  : "var(--text-dim)",
                              marginTop: "2px",
                            }}
                          >
                            Payment Method:{" "}
                            {(
                              modalTicket.paymentMethod || "cash"
                            ).toUpperCase()}{" "}
                            • Settled At: {modalTicket.settledAt}
                          </div>
                        </div>
                        {modalTicket.invoiceNo && (
                          <span
                            style={{
                              fontSize: "0.74rem",
                              fontWeight: 800,
                              color: "var(--accent-amber-light)",
                              background: "#000000",
                              padding: "3px 8px",
                              borderRadius: "6px",
                            }}
                          >
                            #{modalTicket.invoiceNo}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Modal Footer Controls */}
                  <div
                    style={{
                      background: isLightTheme ? "#f1f5f9" : "rgba(0,0,0,0.4)",
                      borderTop: isLightTheme
                        ? "1px solid #cbd5e1"
                        : "1px solid rgba(var(--surface-rgb),0.1)",
                      padding: "0.85rem 1.25rem",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: "0.65rem",
                      flexWrap: "wrap",
                    }}
                  >
                    <button
                      onClick={() => {
                        setActivePrintTable(modalTicket);
                      }}
                      style={{
                        padding: "0.55rem 0.95rem",
                        borderRadius: "var(--radius-sm)",
                        background: isLightTheme
                          ? "#ffffff"
                          : "rgba(var(--surface-rgb),0.08)",
                        border: isLightTheme
                          ? "1px solid #cbd5e1"
                          : "1px solid rgba(var(--surface-rgb),0.18)",
                        color: isLightTheme ? "#1f2937" : "#ffffff",
                        fontWeight: 700,
                        fontSize: "0.8rem",
                        display: "flex",
                        alignItems: "center",
                        gap: "0.4rem",
                        cursor: "pointer",
                      }}
                    >
                      <Printer size={15} />
                      <span>Print KOT Slip</span>
                    </button>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: "0.5rem",
                      }}
                    >
                      {isReceived && (
                        <button
                          onClick={() => handleStartCooking(modalTicket.uniqueKey, null, modalTicket)}
                          style={{
                            padding: "0.55rem 1.1rem",
                            borderRadius: "var(--radius-sm)",
                            background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                            color: "#ffffff",
                            fontWeight: 800,
                            fontSize: "0.82rem",
                            border: "none",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.4rem",
                            cursor: "pointer",
                            boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                          }}
                        >
                          <Flame size={15} />
                          <span>
                            {modalPreparedCount > 0
                              ? `Start Cooking Remaining (${modalTotalCount - modalPreparedCount})`
                              : "Start Cooking"}
                          </span>
                        </button>
                      )}

                      {isCooking && (
                        <button
                          onClick={() =>
                            handleCompletePreparation(modalTicket.uniqueKey, null, modalTicket)
                          }
                          style={{
                            padding: "0.55rem 1.1rem",
                            borderRadius: "var(--radius-sm)",
                            background: "linear-gradient(135deg, #10b981, #059669)",
                            color: "#ffffff",
                            fontWeight: 800,
                            fontSize: "0.82rem",
                            border: "none",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.4rem",
                            cursor: "pointer",
                            boxShadow: "0 3px 12px rgba(16, 185, 129, 0.4)",
                          }}
                        >
                          <CheckCircle2 size={15} />
                          <span>
                            {isSelfServiceModal
                              ? (modalPreparedCount > 0
                                  ? `Mark Remaining Ready & Notify (${modalTotalCount - modalPreparedCount})`
                                  : "Mark Ready & Notify Customer")
                              : isTakeawayModal
                                ? (modalPreparedCount > 0
                                    ? `Mark Remaining Ready for Pickup (${modalTotalCount - modalPreparedCount})`
                                    : "Mark Ready for Pickup")
                                : (modalPreparedCount > 0
                                    ? `Mark Remaining Prepared (${modalTotalCount - modalPreparedCount})`
                                    : "Mark All Prepared")}
                          </span>
                        </button>
                      )}

                      <button
                        onClick={() => setSelectedDetailTicket(null)}
                        style={{
                          padding: "0.55rem 1rem",
                          borderRadius: "var(--radius-sm)",
                          background: "var(--bg-tertiary, #1e293b)",
                          color: "var(--text-main, #ffffff)",
                          fontWeight: 700,
                          fontSize: "0.8rem",
                          border: "1px solid var(--border-subtle, var(--neutral-border))",
                          cursor: "pointer",
                        }}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })()}
      </div>
    </>
  );
}
