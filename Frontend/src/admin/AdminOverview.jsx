import React, { useState, useEffect, useMemo } from "react";
import {
  LayoutDashboard,
  Utensils,
  Armchair,
  ChefHat,
  TrendingUp,
  Users,
  Package,
  FileText,
  Clock,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  IndianRupee,
  ShoppingBag,
  Boxes,
  Receipt,
  Plus,
  Sparkles,
  Smartphone,
  Banknote,
  CreditCard,
  Flame,
  Eye,
} from "lucide-react";
import { formatCurrency } from "../utils/formatCurrency";
import { getMenuItemImage, handleDishImageError } from "../utils/menuImageHelper";
import {
  dedupeOrders,
  formatInvoiceNumber,
  getOrderTimestamp,
  parseOrderToYMD,
  isSelfServiceOrder,
  isTakeawayOrder,
  isDineInOrder,
} from "../utils/orderDedupe";
import { compareTablesNaturally } from "../utils/tableSortHelper";
import { SkeletonDashboard } from "../common/Skeletons";
import { isDrinkItem } from "../kot/orderRouting";
import { TenantWorkspaceOverview } from "./modules/TenantWorkspaceOverview";
import { apiGetAdminSelfServiceOrders } from "../api/orderApi";
import { subscribeToRealtimeEvents } from "../realtime/realtimeService";

const isBarMenuItem = (item) => isDrinkItem(item);

export function AdminOverview({
  menuItems = [],
  tables = [],
  staffList = [],
  pastOrders = [],
  activeTakeawayKOTCount = 0,
  onNavigateTab,
  onOpenKOTView,
  onOpenItemModal,
  sharedRecordLoad = { tables: "ready", staff: "ready" },
  currentSession = null,
}) {
  const [salesRange, setSalesRange] = useState(7);
  const [liveSelfServiceOrders, setLiveSelfServiceOrders] = useState([]);

  useEffect(() => {
    let mounted = true;
    const branchCandidate = currentSession?.branchId ?? currentSession?.branch_id ?? null;
    const loadSelfService = async () => {
      try {
        const res = await apiGetAdminSelfServiceOrders({}, branchCandidate);
        if (!mounted || !res?.success) return;
        const rows = Array.isArray(res.data?.data)
          ? res.data.data
          : Array.isArray(res.data)
            ? res.data
            : [];
        setLiveSelfServiceOrders(rows);
      } catch {}
    };
    loadSelfService();
    window.addEventListener("avsr-orders-updated", loadSelfService);
    window.addEventListener("avsr-invoices-updated", loadSelfService);
    const unsub = subscribeToRealtimeEvents(({ name }) => {
      if (
        name.includes("SelfService") ||
        name.startsWith("selfservice:") ||
        name === "OrderUpdated" ||
        name === "ReceiveInvoiceUpdated"
      ) {
        loadSelfService();
      }
    });
    return () => {
      mounted = false;
      window.removeEventListener("avsr-orders-updated", loadSelfService);
      window.removeEventListener("avsr-invoices-updated", loadSelfService);
      unsub();
    };
  }, [currentSession]);
  // Live tables synced with props, localStorage, and floor events
  const [liveTables, setLiveTables] = useState(() => {
    if (Array.isArray(tables) && tables.length > 0) return tables;
    try {
      const raw = localStorage.getItem("gourmet_pos_tables_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return Array.isArray(tables) ? tables : [];
  });

  // Live menu items synced with props, localStorage, and menu events
  const [liveMenuItems, setLiveMenuItems] = useState(() => {
    if (Array.isArray(menuItems) && menuItems.length > 0) return menuItems;
    try {
      const raw = localStorage.getItem("gourmet_pos_menu_v1");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return Array.isArray(menuItems) ? menuItems : [];
  });

  // Load authoritative backend pastOrders first; tag any legacy localStorage entries clearly
  const [ordersList, setOrdersList] = useState(() => {
    if (Array.isArray(pastOrders) && pastOrders.length > 0) {
      return dedupeOrders(pastOrders);
    }
    try {
      const saved = localStorage.getItem("gourmet_pos_past_orders_v2_inr");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return dedupeOrders(
            parsed.map((o) => ({
              ...o,
              isLocalLegacyRecord: true,
              isOfficialBackendInvoice: false,
            }))
          );
        }
      }
    } catch {}
    return [];
  });
  // Track inventory items and low stock
  const [inventoryList, setInventoryList] = useState(() => {
    try {
      const raw = localStorage.getItem("gourmet_pos_inventory_v1");
      if (raw) return JSON.parse(raw);
    } catch {}
    return [];
  });

  useEffect(() => {
    if (Array.isArray(tables) && tables.length > 0) {
      setLiveTables(tables);
    }
  }, [tables]);

  useEffect(() => {
    if (Array.isArray(menuItems) && menuItems.length > 0) {
      setLiveMenuItems(menuItems);
    }
  }, [menuItems]);

  useEffect(() => {
    if (Array.isArray(pastOrders) && pastOrders.length > 0) {
      setOrdersList((current) => dedupeOrders([...pastOrders, ...(Array.isArray(current) ? current : [])]));
    }
  }, [pastOrders]);

  useEffect(() => {
    const syncFromStorage = (e) => {
      if (Array.isArray(e?.detail) && e.detail.length > 0) {
        setOrdersList((current) => dedupeOrders([...e.detail, ...(Array.isArray(current) ? current : [])]));
        return;
      }
      try {
        const saved = localStorage.getItem("gourmet_pos_past_orders_v2_inr");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const taggedLegacy = parsed.map((o) => ({
              ...o,
              isLocalLegacyRecord: true,
              isOfficialBackendInvoice: false,
            }));
            setOrdersList((current) => dedupeOrders([...(Array.isArray(current) ? current : []), ...taggedLegacy]));
          }
        }
      } catch {}
    };

    const syncInventory = (e) => {
      if (Array.isArray(e.detail)) {
        setInventoryList(e.detail);
      } else {
        try {
          const raw = localStorage.getItem("gourmet_pos_inventory_v1");
          if (raw) setInventoryList(JSON.parse(raw));
        } catch {}
      }
    };

    const syncTables = (e) => {
      if (Array.isArray(e?.detail) && e.detail.length > 0) {
        setLiveTables(e.detail);
        return;
      }
      try {
        const raw = localStorage.getItem("gourmet_pos_tables_v1");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) setLiveTables(parsed);
        }
      } catch {}
    };

    const syncMenu = (e) => {
      if (Array.isArray(e?.detail) && e.detail.length > 0) {
        setLiveMenuItems(e.detail);
        return;
      }
      try {
        const raw = localStorage.getItem("gourmet_pos_menu_v1");
        if (raw) {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed) && parsed.length > 0) setLiveMenuItems(parsed);
        }
      } catch {}
    };

    window.addEventListener("storage", syncFromStorage);
    window.addEventListener("focus", syncFromStorage);
    window.addEventListener("avsr-orders-updated", syncFromStorage);
    window.addEventListener("avsr-invoices-updated", syncFromStorage);
    window.addEventListener("avsr-inventory-updated", syncInventory);
    window.addEventListener("avsr-tables-updated", syncTables);
    window.addEventListener("avsr-menu-updated", syncMenu);

    return () => {
      window.removeEventListener("storage", syncFromStorage);
      window.removeEventListener("focus", syncFromStorage);
      window.removeEventListener("avsr-orders-updated", syncFromStorage);
      window.removeEventListener("avsr-invoices-updated", syncFromStorage);
      window.removeEventListener("avsr-inventory-updated", syncInventory);
      window.removeEventListener("avsr-tables-updated", syncTables);
      window.removeEventListener("avsr-menu-updated", syncMenu);
    };
  }, []);

  const cleanOrders = dedupeOrders([
    ...(Array.isArray(ordersList) ? ordersList : []),
    ...(Array.isArray(pastOrders) ? pastOrders : []),
  ]).filter((o) => {
    const s = String(o?.backendStatus ?? o?.status ?? o?.Status ?? o?.paymentStatus ?? "").trim().toLowerCase();
    return s !== "void" && s !== "voided" && s !== "cancelled" && s !== "canceled" && s !== "refunded";
  });
  const now = new Date();
  const todayYMD = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const todayUtcYMD = now.toISOString().slice(0, 10);

  const todayOrders = cleanOrders.filter((o) => {
    if (!o) return false;
    const ymd = parseOrderToYMD(o);
    if (ymd === todayYMD || ymd === todayUtcYMD) return true;
    const ts = getOrderTimestamp(o);
    if (ts > 0) {
      const d = new Date(ts);
      const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const utc = d.toISOString().slice(0, 10);
      return local === todayYMD || local === todayUtcYMD || utc === todayYMD || utc === todayUtcYMD;
    }
    return false;
  });
  const getOrderAmount = (order) =>
    Number(order?.grandTotal ?? order?.totalAmount ?? order?.total ?? order?.paidAmount) || 0;

  const todayRevenue = todayOrders.reduce(
    (sum, order) => sum + getOrderAmount(order),
    0
  );

  // Cash / UPI breakdown for today
  const todayCashRevenue = todayOrders
    .filter((o) => {
      const mode = String(o.paymentMethod || o.paymentMode || "").toLowerCase();
      return mode.includes("cash");
    })
    .reduce((sum, o) => sum + getOrderAmount(o), 0);

  const todayUpiRevenue = todayOrders
    .filter((o) => {
      const mode = String(o.paymentMethod || o.paymentMode || "").toLowerCase();
      return mode.includes("upi") || mode.includes("qr") || mode.includes("online");
    })
    .reduce((sum, o) => sum + getOrderAmount(o), 0);

  // ── All-time Order Distribution & Revenue Breakdown ──
  const totalDineInOrders = cleanOrders.filter(isDineInOrder).length;
  const totalTakeawayOrders = cleanOrders.filter(isTakeawayOrder).length;
  const settledSelfServiceOrders = cleanOrders.filter(isSelfServiceOrder);
  const activeSelfServiceList = useMemo(() => {
    if (!Array.isArray(liveSelfServiceOrders) || liveSelfServiceOrders.length === 0) {
      return settledSelfServiceOrders;
    }
    const map = new Map();
    for (const o of liveSelfServiceOrders) {
      const k = o?.orderId != null ? `id:${o.orderId}` : `num:${o?.orderNumber || ""}`;
      map.set(k, o);
    }
    for (const s of settledSelfServiceOrders) {
      const k = s?.orderId != null ? `id:${s.orderId}` : `num:${s?.orderNumber || ""}`;
      if (!map.has(k)) map.set(k, s);
    }
    return Array.from(map.values()).filter((o) => {
      const st = String(o?.status || o?.backendStatus || "").toLowerCase();
      return st !== "cancelled" && st !== "canceled" && st !== "void" && st !== "voided";
    });
  }, [liveSelfServiceOrders, settledSelfServiceOrders]);

  const totalSelfServiceOrders = activeSelfServiceList.length;
  const pendingSelfServiceCount = activeSelfServiceList.filter((o) => {
    const ps = String(o?.paymentStatus || o?.status || "").toLowerCase();
    return ps !== "paid" && ps !== "settled" && ps !== "completed";
  }).length;
  const allTotalRevenue = cleanOrders.reduce((sum, o) => sum + getOrderAmount(o), 0);
  const selfServiceRevenue = activeSelfServiceList
    .filter((o) => {
      const ps = String(o?.paymentStatus || o?.status || "").toLowerCase();
      return ps === "paid" || ps === "settled" || ps === "completed";
    })
    .reduce((sum, o) => sum + Number(o?.financials?.finalPayable ?? getOrderAmount(o)), 0);
  const paidOrdersCount = cleanOrders.filter((o) => {
    const raw = String(o.paymentStatus || o.status || "").toLowerCase();
    return raw.includes("paid") || raw.includes("settled") || raw.includes("completed");
  }).length;
  const pendingPaymentsCount =
    cleanOrders.filter((o) => {
      const raw = String(o.paymentStatus || o.status || "").toLowerCase();
      return raw.includes("pending") || raw.includes("unpaid");
    }).length + pendingSelfServiceCount;

  const isTableOccupied = (tbl) => {
    if (!tbl) return false;
    const rawStatus = String(tbl?.status || "").trim().toLowerCase();
    const hasActiveItems = Array.isArray(tbl?.items) && tbl.items.some(
      (i) => i && i.status !== "cancelled" && i.kotStatus !== "cancelled",
    );
    if (hasActiveItems) return true;
    if (["occupied", "dining", "billed"].includes(rawStatus)) return true;
    if (Number(tbl.guests || tbl.occupiedChairs) > 0 && !["reserved", "cleaning", "inactive", "vacant"].includes(rawStatus)) return true;
    return false;
  };

  const occupiedTables = liveTables.filter(isTableOccupied);
  const totalChairs = liveTables.reduce(
    (sum, t) => sum + (Number(t.capacity || t.capacityChairs || t.chairs) || 4),
    0
  );
  const occupiedChairs = occupiedTables.reduce(
    (sum, t) => sum + (Number(t.guests || t.persons || t.capacity || t.capacityChairs || t.chairs) || 0),
    0
  );

  const tablesWithOrders = liveTables.filter((t) => t.items && t.items.length > 0);
  const pendingKOTCount =
    tablesWithOrders.filter(
      (t) =>
        !t.items.every(
          (i) => i.kotStatus === "served" || i.kotStatus === "ready"
        )
    ).length + (Number(activeTakeawayKOTCount) || 0);

  const dineInMenuItems = liveMenuItems.filter((item) => !isBarMenuItem(item));
  const vegCount = dineInMenuItems.filter((i) => (i.dietaryType?.toUpperCase() === "VEG" || i.isVeg === true)).length;
  const nonVegCount = dineInMenuItems.filter((i) => (i.dietaryType?.toUpperCase() === "NON-VEG" || i.isVeg === false)).length;

  const lowStockItems = inventoryList.filter(
    (item) => Number(item.stock ?? item.currentStock ?? 0) <= Number(item.minThreshold ?? item.minimumThreshold ?? 5)
  );

  const averageOrderValue = todayOrders.length > 0 ? todayRevenue / todayOrders.length : 0;
  const salesSeries = Array.from({ length: salesRange }, (_, index) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (salesRange - 1 - index));
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
    const dayOrders = cleanOrders.filter((order) => parseOrderToYMD(order) === key);
    return {
      key,
      label: salesRange === 7
        ? date.toLocaleDateString("en-IN", { weekday: "short" })
        : salesRange === 15 || index % 5 === 0 || index === salesRange - 1
          ? String(date.getDate())
          : "",
      accessibleDate: date.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }),
      revenue: dayOrders.reduce((sum, order) => sum + getOrderAmount(order), 0),
      count: dayOrders.length,
    };
  });
  const periodRevenue = salesSeries.reduce((sum, day) => sum + day.revenue, 0);
  const periodOrderCount = salesSeries.reduce((sum, day) => sum + day.count, 0);
  const maxPeriodRevenue = Math.max(1, ...salesSeries.map((day) => day.revenue));
  const previousPeriodStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (salesRange * 2 - 1));
  const previousPeriodStartKey = `${previousPeriodStart.getFullYear()}-${String(previousPeriodStart.getMonth() + 1).padStart(2, "0")}-${String(previousPeriodStart.getDate()).padStart(2, "0")}`;
  const previousPeriodRevenue = cleanOrders.reduce((sum, order) => {
    const orderDate = parseOrderToYMD(order);
    return orderDate >= previousPeriodStartKey && orderDate < salesSeries[0].key
      ? sum + (Number(order.grandTotal ?? order.total ?? order.totalAmount) || 0)
      : sum;
  }, 0);
  const periodChangePercent = previousPeriodRevenue > 0
    ? ((periodRevenue - previousPeriodRevenue) / previousPeriodRevenue) * 100
    : null;

  if (
    (sharedRecordLoad.tables === "loading" && tables.length === 0) ||
    (sharedRecordLoad.staff === "loading" && staffList.length === 0)
  ) {
    return <SkeletonDashboard cards={4} />;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
      <style>{`
        @media (max-width: 1180px) { .admin-overview-kpis { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; } }
        @media (max-width: 900px) { .tenant-workspace-overview { grid-template-columns: minmax(0, 1fr) !important; } }
        @media (max-width: 820px) { .admin-overview-sales { grid-template-columns: minmax(0, 1fr) !important; } .admin-overview-week-summary { border-left: 0 !important; border-top: 1px solid var(--border-subtle); padding: .75rem 0 0 !important; } }
        @media (max-width: 560px) { .admin-overview-kpis { grid-template-columns: repeat(2, minmax(0, 1fr)) !important; } }
      `}</style>
      {/* 1. Overview Header Banner */}
      <TenantWorkspaceOverview currentSession={currentSession} />
      <div
        className="admin-overview-kpis"
        style={{
          background: "linear-gradient(135deg, color-mix(in srgb, var(--accent-amber) 15%, transparent) 0%, color-mix(in srgb, var(--accent-saffron) 8%, transparent) 100%)",
          border: "1px solid color-mix(in srgb, var(--accent-amber) 25%, transparent)",
          borderRadius: "12px",
          padding: "0.85rem 1.15rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "38px",
              height: "38px",
              borderRadius: "10px",
              background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-amber) 35%, transparent)",
              flexShrink: 0,
            }}
          >
            <LayoutDashboard size={20} color="#ffffff" />
          </div>
          <div>
            <h2
              style={{
                fontSize: "1.15rem",
                fontWeight: 800,
                color: "var(--text-main)",
                margin: 0,
              }}
            >
              Restaurant Dashboard
            </h2>
            <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", marginTop: "2px" }}>
              Live overview of sales, kitchen, dining floor, and inventory health
            </div>
          </div>
        </div>

        {/* Quick Action Navigation Buttons */}
        <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
          <button
            onClick={() => onNavigateTab("menu")}
            style={{
              background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
              color: "#ffffff",
              border: "none",
              borderRadius: "8px",
              padding: "0.42rem 0.85rem",
              fontSize: "0.76rem",
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              cursor: "pointer",
              boxShadow: "0 2px 8px color-mix(in srgb, var(--accent-amber) 30%, transparent)",
              height: "32px",
            }}
          >
            <Utensils size={14} />
            <span>Manage Menu</span>
          </button>

          <button
            onClick={() => onNavigateTab("tables")}
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              color: "var(--text-main)",
              borderRadius: "8px",
              padding: "0.42rem 0.85rem",
              fontSize: "0.76rem",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              cursor: "pointer",
              height: "32px",
              boxShadow: "var(--shadow-sm)",
            }}
          >
            <Armchair size={14} color="var(--accent-amber)" />
            <span>Floor Plan</span>
          </button>

          {typeof onOpenKOTView === "function" && (
            <button
              onClick={onOpenKOTView}
              style={{
                background: pendingKOTCount > 0 ? "rgba(239, 68, 68, 0.15)" : "var(--bg-card)",
                border: pendingKOTCount > 0 ? "1px solid rgba(239, 68, 68, 0.4)" : "1px solid var(--border-card)",
                color: pendingKOTCount > 0 ? "var(--danger)" : "var(--text-main)",
                borderRadius: "8px",
                padding: "0.42rem 0.85rem",
                fontSize: "0.76rem",
                fontWeight: 700,
                display: "flex",
                alignItems: "center",
                gap: "0.35rem",
                cursor: "pointer",
                height: "32px",
              }}
            >
              <ChefHat size={14} color={pendingKOTCount > 0 ? "#ef4444" : "var(--text-main)"} />
              <span>Live KOT ({pendingKOTCount})</span>
            </button>
          )}

          <button
            onClick={() => onNavigateTab("invoices")}
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              color: "var(--text-main)",
              borderRadius: "8px",
              padding: "0.42rem 0.85rem",
              fontSize: "0.76rem",
              fontWeight: 600,
              display: "flex",
              alignItems: "center",
              gap: "0.35rem",
              cursor: "pointer",
              height: "32px",
            }}
          >
            <Receipt size={14} color="var(--primary)" />
            <span>Invoices</span>
          </button>
        </div>
      </div>

      {/* ── Order Channels & Settlement Overview (Dine In, Takeaway, Self Service, Revenue, Paid, Pending) ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
          gap: "0.65rem",
          width: "100%",
        }}
      >
        {/* 1. Total Dine In Orders */}
        <div
          onClick={() => onNavigateTab("tables")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Tables & Dine In"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Total Dine In Orders
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: "var(--text-main)", marginTop: "2px" }}>
            {totalDineInOrders}
          </div>
          <div style={{ fontSize: "0.64rem", color: "var(--text-dim)", marginTop: "1px" }}>
            Dining floor orders
          </div>
        </div>

        {/* 2. Total Takeaway Orders */}
        <div
          onClick={() => onNavigateTab("takeaway")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Takeaway Orders"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Total Takeaway Orders
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: "var(--accent-amber)", marginTop: "2px" }}>
            {totalTakeawayOrders}
          </div>
          <div style={{ fontSize: "0.64rem", color: "var(--text-dim)", marginTop: "1px" }}>
            Parcel & takeaway
          </div>
        </div>

        {/* 3. Total Self Service Orders */}
        <div
          onClick={() => onNavigateTab("self_service")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Self Service Orders"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Total Self Service Orders
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: "var(--primary)", marginTop: "2px" }}>
            {totalSelfServiceOrders}
          </div>
          <div style={{ fontSize: "0.64rem", color: pendingSelfServiceCount > 0 ? "#f59e0b" : "var(--text-dim)", marginTop: "1px", fontWeight: pendingSelfServiceCount > 0 ? 700 : 400 }}>
            {pendingSelfServiceCount > 0 ? `${pendingSelfServiceCount} awaiting payment` : "Contactless kiosk"}
          </div>
        </div>

        {/* 4. Total Revenue */}
        <div
          onClick={() => onNavigateTab("invoices")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Invoices & Total Revenue"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Total Revenue
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: "var(--accent-amber-light)", marginTop: "2px" }}>
            {formatCurrency(allTotalRevenue)}
          </div>
          <div style={{ fontSize: "0.64rem", color: "var(--text-dim)", marginTop: "1px" }}>
            Gross settlements
          </div>
        </div>

        {/* 5. Self Service Revenue */}
        <div
          onClick={() => onNavigateTab("self_service")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Self Service Kiosk revenue"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Self Service Revenue
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: "var(--primary)", marginTop: "2px" }}>
            {formatCurrency(selfServiceRevenue)}
          </div>
          <div style={{ fontSize: "0.64rem", color: "var(--text-dim)", marginTop: "1px" }}>
            Kiosk sales
          </div>
        </div>

        {/* 6. Paid Orders */}
        <div
          onClick={() => onNavigateTab("invoices")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Paid Invoices"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Paid Orders
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: "var(--success)", marginTop: "2px" }}>
            {paidOrdersCount}
          </div>
          <div style={{ fontSize: "0.64rem", color: "var(--text-dim)", marginTop: "1px" }}>
            Fully collected
          </div>
        </div>

        {/* 7. Pending Payments */}
        <div
          onClick={() => onNavigateTab("invoices")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.85rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
          }}
          title="Click to view Pending Payments"
        >
          <div style={{ fontSize: "0.68rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
            Pending Payments
          </div>
          <div style={{ fontSize: "1.25rem", fontWeight: 850, color: pendingPaymentsCount > 0 ? "var(--danger)" : "var(--text-muted)", marginTop: "2px" }}>
            {pendingPaymentsCount}
          </div>
          <div style={{ fontSize: "0.64rem", color: "var(--text-dim)", marginTop: "1px" }}>
            {pendingPaymentsCount === 0 ? "All settled" : "Awaiting settlement"}
          </div>
        </div>
      </div>

      {/* 2. Five Operational Metric Cards - 1 Clean Row */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
          gap: "0.55rem",
          width: "100%",
        }}
      >
        {/* Card 1: Today's Revenue & Orders */}
        <div
          onClick={() => onNavigateTab("reports")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.75rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
            minWidth: 0,
            overflow: "hidden",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = "var(--accent-amber)";
            e.currentTarget.style.transform = "translateY(-2px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = "var(--border-card)";
            e.currentTarget.style.transform = "translateY(0)";
          }}
          title="Click to view today's revenue & sales reports"
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Today's Sales
            </span>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "6px",
                background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <IndianRupee size={12} color="var(--accent-amber)" />
            </div>
          </div>
          <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--accent-amber)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            ₹{todayRevenue.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div
            style={{
              fontSize: "0.66rem",
              color: "var(--text-muted)",
              marginTop: "2px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            <span>{todayOrders.length} Bills</span>
            <span style={{ margin: "0 3px" }}>•</span>
            <span style={{ color: "var(--success)" }}>₹{todayCashRevenue.toFixed(0)}</span>
            <span style={{ margin: "0 2px" }}>/</span>
            <span style={{ color: "#3b82f6" }}>₹{todayUpiRevenue.toFixed(0)}</span>
          </div>
        </div>

        {/* Card 2: Kitchen KOT Orders Live */}
        <div
          onClick={() => {
            if (typeof onOpenKOTView === "function") onOpenKOTView();
            else onNavigateTab("kot");
          }}
          style={{
            background: "var(--bg-card)",
            border: pendingKOTCount > 0 ? "1px solid rgba(239, 68, 68, 0.4)" : "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.75rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
            minWidth: 0,
            overflow: "hidden",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = "var(--danger)";
            e.currentTarget.style.transform = "translateY(-2px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = pendingKOTCount > 0 ? "rgba(239, 68, 68, 0.4)" : "var(--border-card)";
            e.currentTarget.style.transform = "translateY(0)";
          }}
          title="Click to view Kitchen KOT display"
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Kitchen KOT Live
            </span>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "6px",
                background: pendingKOTCount > 0 ? "rgba(239, 68, 68, 0.15)" : "rgba(100, 116, 139, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <ChefHat size={12} color={pendingKOTCount > 0 ? "#ef4444" : "var(--text-dim)"} />
            </div>
          </div>
          <div style={{ fontSize: "1.15rem", fontWeight: 800, color: pendingKOTCount > 0 ? "var(--danger)" : "var(--text-main)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {pendingKOTCount} {pendingKOTCount === 1 ? "Active KOT" : "Active KOTs"}
          </div>
          <div
            style={{
              fontSize: "0.66rem",
              color: pendingKOTCount > 0 ? "var(--danger)" : "var(--text-muted)",
              fontWeight: 600,
              marginTop: "2px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {pendingKOTCount > 0 ? `${tablesWithOrders.length} tables cooking` : "Kitchen all caught up"}
          </div>
        </div>

        {/* Card 3: Dining Tables & Seating */}
        <div
          onClick={() => onNavigateTab("tables")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.75rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
            minWidth: 0,
            overflow: "hidden",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = "var(--accent-amber)";
            e.currentTarget.style.transform = "translateY(-2px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = "var(--border-card)";
            e.currentTarget.style.transform = "translateY(0)";
          }}
          title="Click to view Dining Floor Plan"
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Floor Occupancy
            </span>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "6px",
                background: "rgba(16, 185, 129, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Armchair size={12} color="var(--success)" />
            </div>
          </div>
          <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--text-main)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {occupiedTables.length} / {liveTables.length} Tables
          </div>
          <div
            style={{
              fontSize: "0.66rem",
              color: occupiedTables.length > 0 ? "var(--accent-amber-light)" : "var(--status-vacant)",
              fontWeight: 600,
              marginTop: "2px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {occupiedChairs} seated ({totalChairs} seats)
          </div>
        </div>

        {/* Card 4: Inventory & Stock Status */}
        <div
          onClick={() => onNavigateTab("inventory")}
          style={{
            background: "var(--bg-card)",
            border: lowStockItems.length > 0 ? "1px solid rgba(239, 68, 68, 0.4)" : "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.75rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
            minWidth: 0,
            overflow: "hidden",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = lowStockItems.length > 0 ? "#ef4444" : "var(--accent-amber)";
            e.currentTarget.style.transform = "translateY(-2px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = lowStockItems.length > 0 ? "rgba(239, 68, 68, 0.4)" : "var(--border-card)";
            e.currentTarget.style.transform = "translateY(0)";
          }}
          title="Click to view Inventory & Stock Management"
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Inventory Health
            </span>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "6px",
                background: lowStockItems.length > 0 ? "rgba(239, 68, 68, 0.15)" : "rgba(16, 185, 129, 0.15)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Package size={12} color={lowStockItems.length > 0 ? "#ef4444" : "#10b981"} />
            </div>
          </div>
          <div style={{ fontSize: "1.15rem", fontWeight: 800, color: lowStockItems.length > 0 ? "var(--danger)" : "var(--text-main)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {inventoryList.length} {inventoryList.length === 1 ? "Item" : "Items"}
          </div>
          <div
            style={{
              fontSize: "0.66rem",
              color: lowStockItems.length > 0 ? "var(--danger)" : "var(--text-muted)",
              fontWeight: 600,
              marginTop: "2px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {lowStockItems.length > 0
              ? `⚠️ ${lowStockItems.length} Low Stock`
              : "All stock healthy"}
          </div>
        </div>

        {/* Card 5: Menu Catalog */}
        <div
          onClick={() => onNavigateTab("menu")}
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "10px",
            padding: "0.65rem 0.75rem",
            cursor: "pointer",
            transition: "all 0.15s ease",
            minWidth: 0,
            overflow: "hidden",
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.borderColor = "var(--accent-amber)";
            e.currentTarget.style.transform = "translateY(-2px)";
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.borderColor = "var(--border-card)";
            e.currentTarget.style.transform = "translateY(0)";
          }}
          title="Click to view Active Menu Catalog"
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.35rem",
            }}
          >
            <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              Menu Items
            </span>
            <div
              style={{
                width: "24px",
                height: "24px",
                borderRadius: "6px",
                background: "color-mix(in srgb, var(--accent-saffron) 15%, transparent)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <Utensils size={12} color="var(--accent-saffron)" />
            </div>
          </div>
          <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--text-main)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {dineInMenuItems.length} Dishes
          </div>
          <div
            style={{
              fontSize: "0.66rem",
              color: "var(--text-muted)",
              marginTop: "2px",
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {vegCount} Veg • {nonVegCount} Non-Veg
          </div>
        </div>
      </div>

      {/* 2.5 Sales trend */}
      <section
        className="admin-overview-sales"
        aria-label={`${salesRange} day sales performance`}
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1.7fr) minmax(220px, 0.8fr)",
          gap: "1rem",
          alignItems: "stretch",
          padding: "1rem 1.1rem",
          border: "1px solid var(--border-card)",
          borderRadius: "12px",
          background: "var(--bg-card)",
        }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: ".75rem", marginBottom: ".75rem", flexWrap: "wrap" }}>
            <div>
              <h3 style={{ margin: 0, color: "var(--text-main)", fontSize: ".95rem", fontWeight: 800 }}>Sales performance</h3>
              <p style={{ margin: ".2rem 0 0", color: "var(--text-muted)", fontSize: ".72rem" }}>Settled revenue for the last {salesRange} days</p>
            </div>
            <div role="radiogroup" aria-label="Sales chart date range" style={{ display: "flex", alignItems: "center", gap: ".15rem", padding: ".2rem", borderRadius: 9, border: "1px solid var(--border-card)", background: "var(--bg-primary)" }}>
              {[7, 15, 30].map((range) => <button key={range} type="button" role="radio" aria-checked={salesRange === range} onClick={() => setSalesRange(range)} style={{ minWidth: 42, padding: ".3rem .5rem", border: 0, borderRadius: 7, background: salesRange === range ? "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))" : "transparent", color: salesRange === range ? "var(--text-on-accent)" : "var(--text-muted)", fontSize: ".66rem", fontWeight: 800, cursor: "pointer" }}>{range}D</button>)}
            </div>
          </div>
          <div style={{ height: 132, display: "grid", gridTemplateColumns: `repeat(${salesRange}, minmax(0,1fr))`, alignItems: "end", gap: salesRange === 30 ? ".15rem" : salesRange === 15 ? ".35rem" : ".6rem", padding: ".2rem .1rem 0", borderBottom: "1px solid var(--border-card)" }}>
            {salesSeries.map((day, index) => {
              const barHeight = day.revenue > 0 ? Math.max(8, (day.revenue / maxPeriodRevenue) * 72) : 4;
              const compactAmount = day.revenue > 0
                ? `₹${new Intl.NumberFormat("en-IN", { notation: "compact", maximumFractionDigits: 1 }).format(day.revenue)}`
                : "₹0";
              const showAmount = salesRange !== 30 || index % 5 === 0 || day.revenue === maxPeriodRevenue;
              return (
                <div key={day.key} title={`${day.accessibleDate}: ${formatCurrency(day.revenue)} · ${day.count} bills`} style={{ height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: ".3rem", minWidth: 0 }}>
                  <span style={{ minHeight: ".7rem", color: "var(--text-main)", fontSize: salesRange === 30 ? ".5rem" : ".62rem", lineHeight: 1, fontWeight: 700, whiteSpace: "nowrap" }}>{showAmount ? compactAmount : ""}</span>
                  <span style={{ width: salesRange === 30 ? "min(100%, 16px)" : "min(100%, 34px)", height: `${barHeight}px`, minHeight: 4, borderRadius: "6px 6px 2px 2px", background: day.revenue > 0 ? "linear-gradient(180deg, var(--accent-amber-light), var(--accent-saffron))" : "var(--bg-tertiary)", boxShadow: day.revenue > 0 ? "0 3px 10px var(--accent-amber-glow)" : "none", transition: "height .2s ease" }} />
                  <span style={{ minHeight: ".7rem", color: "var(--text-main)", fontSize: salesRange === 30 ? ".52rem" : ".65rem", fontWeight: 600, paddingBottom: ".3rem" }}>{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div className="admin-overview-week-summary" style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: ".8rem", padding: ".2rem .25rem .2rem .9rem", borderLeft: "1px solid var(--border-subtle)" }}>
          <div><div style={{ color: "var(--text-muted)", fontSize: ".7rem", fontWeight: 700 }}>{salesRange} DAY REVENUE</div><strong style={{ display: "block", marginTop: ".2rem", color: "var(--accent-amber)", fontSize: "1.3rem", lineHeight: 1.15 }}>{formatCurrency(periodRevenue)}</strong></div>
          <div style={{ display: "flex", gap: "1.25rem", flexWrap: "wrap" }}>
            <div><div style={{ color: "var(--text-muted)", fontSize: ".68rem" }}>Bills</div><strong style={{ color: "var(--text-main)", fontSize: ".9rem" }}>{periodOrderCount}</strong></div>
            <div><div style={{ color: "var(--text-muted)", fontSize: ".68rem" }}>Daily average</div><strong style={{ color: "var(--text-main)", fontSize: ".9rem" }}>{formatCurrency(periodRevenue / salesRange)}</strong></div>
          </div>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: ".5rem", paddingTop: ".55rem", borderTop: "1px solid var(--border-card)" }}>
            <span style={{ color: "var(--text-muted)", fontSize: ".68rem" }}>vs previous {salesRange} days</span>
            <strong style={{ color: periodChangePercent === null ? "var(--text-muted)" : periodChangePercent >= 0 ? "var(--success)" : "var(--danger)", fontSize: ".75rem" }}>
              {periodChangePercent === null ? "No prior data" : `${periodChangePercent >= 0 ? "+" : ""}${periodChangePercent.toFixed(1)}%`}
            </strong>
          </div>
        </div>
      </section>

      {/* 3. Two Column Grid: Floor Tables Monitor & Signature Dishes */}
      <div className="responsive-card-grid" style={{ "--responsive-card-min": "340px", "--responsive-card-gap": "0.75rem" }}>
        {/* Floor Tables Status Card */}
        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "12px",
            padding: "0.9rem 1rem",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.75rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
              <Armchair size={16} color="var(--accent-amber)" />
              <h3
                style={{
                  fontSize: "0.92rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  margin: 0,
                }}
              >
                Live Dining Tables Grid
              </h3>
              <span
                style={{
                  fontSize: "0.68rem",
                  fontWeight: 700,
                  background: occupiedTables.length > 0 ? "color-mix(in srgb, var(--accent-amber) 15%, transparent)" : "rgba(16, 185, 129, 0.15)",
                  color: occupiedTables.length > 0 ? "var(--accent-amber-light)" : "var(--success)",
                  padding: "1px 6px",
                  borderRadius: "10px",
                }}
              >
                {occupiedTables.length} Occupied
              </span>
            </div>
            <button
              onClick={() => onNavigateTab("tables")}
              style={{
                background: "transparent",
                border: "none",
                color: "var(--accent-amber)",
                fontSize: "0.74rem",
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                gap: "2px",
              }}
            >
              <span>View All Floor</span>
              <ArrowRight size={12} />
            </button>
          </div>

          {/* Clean Tables Grid - Shows Tables starting from Table 1 without cutoffs */}
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(100px, 1fr))",
              gap: "0.5rem",
              maxHeight: "260px",
              overflowY: "auto",
              paddingRight: "2px",
            }}
          >
            {liveTables
              .slice()
              .sort(compareTablesNaturally)
              .map((tbl) => {
                const isOccupied = isTableOccupied(tbl);
                return (
                  <div
                    key={tbl.id || tbl.tableNumber || tbl.name}
                    onClick={() => onNavigateTab("tables")}
                    style={{
                      background: isOccupied
                        ? "color-mix(in srgb, var(--accent-amber) 12%, transparent)"
                        : "var(--bg-tertiary)",
                      border: isOccupied
                        ? "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)"
                        : "1px solid var(--border-subtle)",
                      borderRadius: "8px",
                      padding: "0.5rem 0.4rem",
                      textAlign: "center",
                      cursor: "pointer",
                      transition: "all 0.15s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "var(--accent-amber)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = isOccupied
                        ? "color-mix(in srgb, var(--accent-amber) 40%, transparent)"
                        : "var(--border-subtle)";
                    }}
                  >
                    <div
                      style={{
                        fontSize: "0.82rem",
                        fontWeight: 800,
                        color: isOccupied ? "var(--accent-amber)" : "var(--text-main)",
                      }}
                    >
                      {tbl.name || tbl.tableName || `Table ${tbl.id}`}
                    </div>
                    <div
                      style={{
                        fontSize: "0.64rem",
                        color: isOccupied ? "var(--accent-amber-light)" : "var(--status-vacant)",
                        marginTop: "2px",
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "3px",
                      }}
                    >
                      <span
                        style={{
                          width: "5px",
                          height: "5px",
                          borderRadius: "50%",
                          background: isOccupied ? "var(--accent-amber)" : "#10b981",
                        }}
                      />
                      {(() => {
                        const cap = Number(tbl.capacity || tbl.capacityChairs || tbl.chairs || 4);
                        const occupied = Number(
                          (Array.isArray(tbl.selectedSeats) && tbl.selectedSeats.length > 0 ? tbl.selectedSeats.length : null) ??
                          (tbl.occupiedChairs !== undefined && tbl.occupiedChairs !== null && Number(tbl.occupiedChairs) >= 0 ? Number(tbl.occupiedChairs) : null) ??
                          (tbl.guests !== undefined && tbl.guests !== null ? Number(tbl.guests) : null) ??
                          0
                        );
                        return (
                          <span>
                            {isOccupied ? `${cap}/${occupied} (${occupied} Seated)` : `${cap}/0 (Vacant)`}
                          </span>
                        );
                      })()}
                    </div>
                    <div
                      style={{
                        fontSize: "0.62rem",
                        color: "var(--text-muted)",
                        marginTop: "2px",
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {tbl.server || "Unassigned"}
                    </div>
                  </div>
                );
              })}
          </div>
        </div>

        {/* Top Signature Dishes */}
        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "12px",
            padding: "0.9rem 1rem",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "0.75rem",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
              <Utensils size={16} color="var(--accent-saffron)" />
              <h3
                style={{
                  fontSize: "0.92rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  margin: 0,
                }}
              >
                Signature Dishes Preview
              </h3>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
              {typeof onOpenItemModal === "function" && (
                <button
                  onClick={() => onOpenItemModal(null)}
                  style={{
                    background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                    border: "1px solid color-mix(in srgb, var(--accent-amber) 35%, transparent)",
                    color: "var(--accent-amber-light)",
                    borderRadius: "6px",
                    padding: "0.25rem 0.55rem",
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: "2px",
                  }}
                >
                  <Plus size={11} />
                  <span>Add Dish</span>
                </button>
              )}
              <button
                onClick={() => onNavigateTab("menu")}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--accent-saffron)",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  gap: "2px",
                }}
              >
                <span>Manage Menu</span>
                <ArrowRight size={12} />
              </button>
            </div>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "0.5rem",
              maxHeight: "260px",
              overflowY: "auto",
              paddingRight: "2px",
            }}
          >
            {dineInMenuItems.slice(0, 5).map((dish) => (
              <div
                key={dish.id}
                onClick={() => onNavigateTab("menu")}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.65rem",
                  padding: "0.45rem 0.65rem",
                  borderRadius: "8px",
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-subtle)",
                  cursor: "pointer",
                  transition: "all 0.15s ease",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = "var(--accent-amber)";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = "var(--border-subtle)";
                }}
              >
                <img
                  src={getMenuItemImage(dish)}
                  alt={dish.name}
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "7px",
                    objectFit: "cover",
                  }}
                  onError={(e) => handleDishImageError(e, dish)}
                />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: "0.82rem",
                      fontWeight: 700,
                      color: "var(--text-main)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {dish.name}
                  </div>
                  <div
                    style={{
                      fontSize: "0.68rem",
                      color: "var(--text-dim)",
                      marginTop: "1px",
                    }}
                  >
                    {dish.prepTime || "15 mins"} • {dish.category}
                    {Array.isArray(dish.recipe) && dish.recipe.length > 0 && (
                      <span style={{ color: "var(--accent-amber-light)", marginLeft: "4px" }}>
                        ({dish.recipe.length} ingr.)
                      </span>
                    )}
                  </div>
                </div>
                <div
                  style={{
                    fontSize: "0.84rem",
                    fontWeight: 800,
                    color: "var(--accent-amber)",
                    whiteSpace: "nowrap",
                  }}
                >
                  ₹{Number(dish.price).toFixed(2)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* 4. Recent Settlement Invoices & Live Billing Feed */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-card)",
          borderRadius: "12px",
          padding: "0.9rem 1.1rem",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: "0.75rem",
            flexWrap: "wrap",
            gap: "0.5rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Receipt size={17} color="var(--primary)" />
            <h3
              style={{
                fontSize: "0.94rem",
                fontWeight: 700,
                color: "var(--text-main)",
                margin: 0,
              }}
            >
              Recent Customer Billing Invoices
            </h3>
            <span
              style={{
                fontSize: "0.68rem",
                fontWeight: 700,
                background: "var(--primary-soft)",
                color: "var(--primary)",
                padding: "2px 7px",
                borderRadius: "10px",
              }}
            >
              {cleanOrders.length} Total Settled
            </span>
          </div>

          <button
            onClick={() => onNavigateTab("invoices")}
            style={{
              background: "transparent",
              border: "none",
              color: "var(--primary)",
              fontSize: "0.74rem",
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: "3px",
            }}
          >
            <span>View All Invoices in Detail</span>
            <ArrowRight size={13} />
          </button>
        </div>

        {cleanOrders.length === 0 ? (
          <div
            style={{
              padding: "1.5rem",
              textAlign: "center",
              background: "var(--bg-tertiary)",
              borderRadius: "8px",
              border: "1px dashed var(--border-subtle)",
              color: "var(--text-muted)",
              fontSize: "0.8rem",
            }}
          >
            No settled customer bills yet. Real-time payments from tables and takeaway orders will display here automatically.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <div style={{ minWidth: "750px" }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1.1fr 1.3fr 1.1fr 0.9fr 1.1fr 1.1fr 0.9fr",
                  padding: "0.45rem 0.75rem",
                  background: "var(--bg-tertiary)",
                  borderRadius: "6px",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  color: "var(--text-muted)",
                  textTransform: "uppercase",
                  letterSpacing: "0.04em",
                  marginBottom: "0.4rem",
                }}
              >
                <div>Invoice #</div>
                <div>Date & Time</div>
                <div>Table / Source</div>
                <div>Items</div>
                <div>Payment Mode</div>
                <div style={{ textAlign: "right" }}>Total Amount</div>
                <div style={{ textAlign: "right" }}>Status</div>
              </div>

              {cleanOrders.slice(0, 5).map((order) => {
                const mode = String(order.paymentMethod || order.paymentMode || "UPI").toUpperCase();
                const total = Number(order.grandTotal ?? order.total ?? 0);
                const invNumber = formatInvoiceNumber(order);
                const tableName = order.tableName || (order.tableId ? `Table ${order.tableId}` : "Takeaway / Direct");

                const ts = getOrderTimestamp(order);
                const d = ts > 0 ? new Date(ts) : null;
                const dateStr = d
                  ? d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })
                  : (order.date || "—");
                const timeStr = d
                  ? d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", hour12: true })
                  : (order.settledAt || "");

                return (
                  <div
                    key={order.id || invNumber}
                    onClick={() => onNavigateTab("invoices")}
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1.1fr 1.3fr 1.1fr 0.9fr 1.1fr 1.1fr 0.9fr",
                      alignItems: "center",
                      padding: "0.45rem 0.75rem",
                      background: "var(--bg-tertiary)",
                      borderRadius: "6px",
                      marginBottom: "0.35rem",
                      fontSize: "0.78rem",
                      cursor: "pointer",
                      border: "1px solid var(--border-subtle)",
                      transition: "all 0.15s ease",
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = "var(--accent-amber)";
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = "var(--border-subtle)";
                    }}
                  >
                    <div style={{ fontWeight: 700, color: "var(--text-main)" }}>
                      {invNumber}
                    </div>
                    <div>
                      <div style={{ color: "var(--text-main)", fontWeight: 600 }}>{dateStr}</div>
                      <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", marginTop: "1px" }}>{timeStr}</div>
                    </div>
                    <div style={{ color: "var(--text-muted)", fontWeight: 500 }}>
                      {tableName}
                    </div>
                    <div style={{ color: "var(--text-muted)" }}>
                      {Array.isArray(order.items) ? `${order.items.length} items` : "1 item"}
                    </div>
                    <div>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          padding: "2px 7px",
                          borderRadius: "4px",
                          fontSize: "0.68rem",
                          fontWeight: 700,
                          background: mode === "CASH" ? "rgba(16, 185, 129, 0.12)" : "var(--primary-soft)",
                          color: mode === "CASH" ? "var(--success)" : "var(--primary)",
                          border: mode === "CASH" ? "1px solid rgba(16, 185, 129, 0.3)" : "1px solid rgba(var(--primary-rgb), 0.3)",
                        }}
                      >
                        {mode === "CASH" ? <Banknote size={10} /> : <Smartphone size={10} />}
                        <span>{mode}</span>
                      </span>
                    </div>
                    <div style={{ textAlign: "right", fontWeight: 800, color: "var(--accent-amber)" }}>
                      ₹{total.toFixed(2)}
                    </div>
                    <div style={{ textAlign: "right" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "3px",
                          color: "var(--success)",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                        }}
                      >
                        <CheckCircle2 size={12} />
                        <span>Settled</span>
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
