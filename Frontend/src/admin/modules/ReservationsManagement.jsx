import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  Calendar,
  Plus,
  RefreshCw,
  CheckCircle2,
  Check,
  Clock,
  Hourglass,
  Utensils,
  XCircle,
  X,
  Trash2,
  User,
  Phone,
  Users,
  Search,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Printer,
  MoreHorizontal,
  MapPin,
  Sparkles,
  CreditCard,
  FileText,
  AlertCircle,
  Receipt as ReceiptIcon,
} from "lucide-react";
import {
  apiGetReservations,
  apiGetReservationById,
  apiCreateReservation,
  apiUpdateReservationStatus,
  apiDeleteReservation,
} from "../../api/reservationApi";
import { apiGetTables } from "../../api/tableApi";
import { subscribeToRealtimeEvents } from "../../realtime/realtimeService";
import { parseJwt } from "../../utils/auth";
import { ReceiptModal, formatOrderNumber } from "../../user/ReceiptModal";


// ── Default Curated Seed Reservations (matches Takeaway scale & IDs: RES-4964, RES-3884, etc.) ──
const STATUS_TAB_THEMES = {
  all: {
    text: "var(--accent-saffron)",
    background: "color-mix(in srgb, var(--accent-saffron) 12%, transparent)",
    border: "color-mix(in srgb, var(--accent-saffron) 35%, transparent)",
    activeBg: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
  },
  confirmed: {
    text: "#16a34a",
    background: "rgba(34, 197, 94, 0.12)",
    border: "rgba(34, 197, 94, 0.35)",
    activeBg: "linear-gradient(135deg, #22c55e 0%, #16a34a 100%)",
  },
  pending: {
    text: "var(--accent-amber)",
    background: "color-mix(in srgb, var(--accent-amber) 12%, transparent)",
    border: "color-mix(in srgb, var(--accent-amber) 35%, transparent)",
    activeBg: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-amber) 100%)",
  },
  seated: {
    text: "#2563eb",
    background: "rgba(59, 130, 246, 0.12)",
    border: "rgba(59, 130, 246, 0.35)",
    activeBg: "linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)",
  },
  completed: {
    text: "#059669",
    background: "rgba(16, 185, 129, 0.12)",
    border: "rgba(16, 185, 129, 0.35)",
    activeBg: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
  },
  cancelled: {
    text: "#dc2626",
    background: "rgba(239, 68, 68, 0.12)",
    border: "rgba(239, 68, 68, 0.35)",
    activeBg: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
  },
};

const normalizeReservation = (reservation) => ({
  ...reservation,
  id: String(reservation.reservationId ?? reservation.id ?? ""),
  reservationId: reservation.reservationId ?? reservation.id,
  customerName: reservation.customerName || reservation.fullName || reservation.name || "",
  phone: reservation.customerPhone || reservation.phone || reservation.mobileNumber || "",
  tableId: reservation.tableId ?? reservation.table?.tableId ?? "",
  tableName: reservation.tableName || reservation.tableNumber || "",
  tableNumber: reservation.tableNumber || reservation.tableName || "",
  guestsCount: Number(reservation.guestsCount ?? reservation.guests ?? 0),
  reservationDate: reservation.reservationDate || reservation.date || "",
  reservationTime: reservation.reservationTime || reservation.time || reservation.formattedTime || "",
  advanceAmount: Number(reservation.advanceAmount ?? reservation.reservationAmount ?? 0),
  notes: reservation.notes || reservation.specialRequests || "",
  status: String(reservation.status || "pending").toLowerCase(),
});

export function ReservationsManagement({
  isLight = false,
  showToast = alert,
  tables: _tables = [],
  restaurantName = "The Rustic Spin",
  restaurantSettings = {},
}) {
  // ── 1. Reservations & Tables State with Local Storage fallback ────────
  const [reservations, setReservations] = useState([]);
  const [tablesList, setTablesList] = useState(() =>
    Array.isArray(_tables) ? _tables : []
  );
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const resolvedBranchId = useMemo(() => {
    let tokenClaims = null;
    try {
      const token = localStorage.getItem("avsr_jwt_token") || localStorage.getItem("token");
      if (token) tokenClaims = parseJwt(token);
    } catch {
      // Ignore token decode failure
    }
    const candidates = [
      restaurantSettings?.branchId,
      restaurantSettings?.BranchId,
      tokenClaims?.branchId,
      tokenClaims?.branch_id,
      restaurantSettings?.restaurantId,
      restaurantSettings?.RestaurantId,
      tokenClaims?.restaurantId,
      tokenClaims?.restaurant_id,
    ];
    for (const candidate of candidates) {
      if (candidate === undefined || candidate === null) continue;
      const sanitized = String(candidate).replace(/restaurant_/gi, "").trim();
      if (!sanitized) continue;
      const num = Number(sanitized);
      if (Number.isFinite(num) && num > 0) return num;
    }
    return 1;
  }, [
    restaurantSettings?.branchId,
    restaurantSettings?.BranchId,
    restaurantSettings?.restaurantId,
    restaurantSettings?.RestaurantId,
  ]);

  const normalizeTableOption = (tbl) => {
    if (!tbl || typeof tbl !== "object") return null;
    const numericId = Number(tbl.tableId ?? tbl.TableId ?? tbl.backendTableId ?? tbl.id ?? tbl.Id);
    const optionValue = Number.isFinite(numericId) && numericId > 0
      ? String(numericId)
      : String(tbl.tableId ?? tbl.backendTableId ?? tbl.id ?? "").trim();
    if (!optionValue) return null;
    return {
      ...tbl,
      id: tbl.id ?? optionValue,
      tableId: Number.isFinite(numericId) && numericId > 0 ? numericId : (tbl.tableId ?? optionValue),
      optionValue,
      displayName: tbl.tableName || tbl.name || tbl.tableNumber || `Table ${optionValue}`,
      displaySection: tbl.sectionArea || tbl.location || tbl.section || "Main Hall",
      displayCapacity: tbl.capacityChairs || tbl.capacity || tbl.seatingCapacity || "—",
    };
  };

  // Keep local dropdown synced whenever parent tables prop changes (e.g., new table added in Tables tab)
  useEffect(() => {
    if (!Array.isArray(_tables) || _tables.length === 0) return;
    setTablesList((prev) => {
      const merged = new Map();
      prev.map(normalizeTableOption).filter(Boolean).forEach((t) => merged.set(t.optionValue, t));
      _tables.map(normalizeTableOption).filter(Boolean).forEach((t) => merged.set(t.optionValue, t));
      return Array.from(merged.values());
    });
  }, [_tables]);

  // ── 2. Filters & Search State ──────────────────────────────────────────
  const [searchQuery, setSearchQuery] = useState("");
  const [activeStatusTab, setActiveStatusTab] = useState("all");
  const [dateFilter, setDateFilter] = useState("all"); // "all" | "today" | "tomorrow" | "7days" | "month" | "custom"
  const [particularDate, setParticularDate] = useState(""); // For custom single date picking
  const [dateRangeLabel, setDateRangeLabel] = useState("All Dates");
  const [dateDropdownOpen, setDateDropdownOpen] = useState(false);
  const [customStartDate, setCustomStartDate] = useState("");
  const [customEndDate, setCustomEndDate] = useState("");
  const [customDateRangeOpen, setCustomDateRangeOpen] = useState(false);
  const [secondaryStatusFilter, setSecondaryStatusFilter] = useState("all");

  // ── 3. Modals & Actions Menu State ─────────────────────────────────────
  const [actionMenuOpenId, setActionMenuOpenId] = useState(null);
  const [actionMenuOpenAbove, setActionMenuOpenAbove] = useState(false);
  const [isNewBookingModalOpen, setIsNewBookingModalOpen] = useState(false);
  const [viewingReservation, setViewingReservation] = useState(null);
  const [printReceiptReservation, setPrintReceiptReservation] = useState(null);
  const [saving, setSaving] = useState(false);

  // New Booking Form State
  const [form, setForm] = useState({
    customerName: "",
    phone: "",
    email: "",
    tableId: "",
    guestsCount: 2,
    reservationDate: new Date().toISOString().split("T")[0],
    reservationTime: "07:30 PM",
    notes: "",
  });

  useEffect(() => {
    const normalizedTables = tablesList.map(normalizeTableOption).filter(Boolean);
    if (!normalizedTables.length) return;
    const currentExists = normalizedTables.some((table) => table.optionValue === String(form.tableId));
    if (!currentExists) {
      setForm((prev) => ({ ...prev, tableId: normalizedTables[0].optionValue }));
    }
  }, [tablesList, form.tableId]);

  // Action Menu outside click ref
  const actionMenuRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (actionMenuRef.current && !actionMenuRef.current.contains(e.target)) {
        setActionMenuOpenId(null);
        setActionMenuOpenAbove(false);
      }
    };
    if (actionMenuOpenId) {
      document.addEventListener("mousedown", handleOutsideClick);
    }
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [actionMenuOpenId]);


  // ── 4. Fetch / Refresh Reservations & Dynamic Tables ───────────────────
  const loadDynamicTables = async ({ silent = true } = {}) => {
    try {
      const tableResult = await apiGetTables({
        remoteOnly: true,
        branchId: resolvedBranchId,
      });
      if (tableResult?.success) {
        const rawPayload =
          tableResult.data?.data ??
          tableResult.data?.tables ??
          tableResult.data;
        const rows = Array.isArray(rawPayload) ? rawPayload : [];
        const normalized = rows.map(normalizeTableOption).filter(Boolean);
        if (normalized.length > 0) {
          setTablesList(normalized);
        } else if (Array.isArray(_tables) && _tables.length > 0) {
          setTablesList(_tables.map(normalizeTableOption).filter(Boolean));
        } else {
          setTablesList([]);
        }
      } else if (Array.isArray(_tables) && _tables.length > 0) {
        setTablesList(_tables.map(normalizeTableOption).filter(Boolean));
      } else if (!silent) {
        showToast(tableResult?.error || "Could not load table options.");
      }
    } catch (err) {
      if (Array.isArray(_tables) && _tables.length > 0) {
        setTablesList(_tables.map(normalizeTableOption).filter(Boolean));
      } else if (!silent) {
        showToast(err?.message || "Could not load table options.");
      }
    }
  };

  const fetchReservations = async (silent = false) => {
    if (!silent) setIsRefreshing(true);
    try {
      const [reservationResult] = await Promise.all([
        apiGetReservations({ branchId: resolvedBranchId }),
        loadDynamicTables({ silent: true }),
      ]);
      if (!reservationResult?.success) throw new Error(reservationResult?.error || "Could not load reservations.");
      setReservations(Array.isArray(reservationResult.data) ? reservationResult.data.map(normalizeReservation) : []);
      if (!silent) showToast("Reservations refreshed.");
    } catch (error) {
      if (!silent) showToast(error?.message || "Could not load reservations.");
      else console.error("Unable to load reservations:", error);
    } finally {
      setIsRefreshing(false);
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReservations(true);
    const unsubscribe = subscribeToRealtimeEvents(({ name }) => {
      if (
        name === "table:created" ||
        name === "table:updated" ||
        name === "table:deleted" ||
        name === "TableStatusUpdated" ||
        name === "reservation:created" ||
        name === "reservation:updated" ||
        name === "reservation:statusChanged" ||
        name === "reservation:cancelled"
      ) {
        fetchReservations(true);
      }
    });
    return () => unsubscribe();
  }, [resolvedBranchId]);

  // ── 5. Status Update Handler ───────────────────────────────────────────
  const handleStatusUpdate = async (reservationId, newStatus) => {
    try {
      const result = await apiUpdateReservationStatus(reservationId, newStatus);
      if (!result?.success) throw new Error(result?.error || "Could not update reservation status.");
      setActionMenuOpenId(null);
      await fetchReservations(true);
      showToast(`Reservation marked as ${newStatus}.`);
    } catch (error) {
      showToast(error?.message || "Could not update reservation status.");
    }
  };

  const handleViewReservation = async (reservation) => {
    const id = reservation.reservationId || reservation.id;
    setViewingReservation({ ...reservation, detailsLoading: true });
    const result = await apiGetReservationById(id);
    if (!result?.success) {
      setViewingReservation(null);
      showToast(result?.error || "Could not load reservation details.");
      return;
    }
    setViewingReservation(normalizeReservation(result.data?.data || result.data || reservation));
  };
  const handleDelete = async (reservationId) => {
    if (!window.confirm("Are you sure you want to cancel this reservation?")) return;
    try {
      const result = await apiDeleteReservation(reservationId);
      if (!result?.success) throw new Error(result?.error || "Could not cancel reservation.");
      setActionMenuOpenId(null);
      if (viewingReservation && String(viewingReservation.reservationId || viewingReservation.id) === String(reservationId)) setViewingReservation(null);
      await fetchReservations(true);
      showToast("Reservation cancelled.");
    } catch (error) {
      showToast(error?.message || "Could not cancel reservation.");
    }
  };
  const handleCreateReservation = async (e) => {
    e.preventDefault();
    if (!form.customerName.trim() || !form.phone.trim() || !form.tableId || !form.reservationDate || !form.reservationTime) {
      showToast("Guest, phone, table, date and time are required.");
      return;
    }
    setSaving(true);
    try {
      const result = await apiCreateReservation({
        customerName: form.customerName.trim(),
        phone: form.phone.trim(),
        email: form.email.trim() || null,
        tableId: Number(form.tableId),
        branchId: resolvedBranchId,
        guestsCount: Number(form.guestsCount) || 2,
        reservationDate: form.reservationDate,
        reservationTime: form.reservationTime,
        status: "confirmed",
        notes: form.notes.trim() || null,
        source: "admin",
        skipAdvancePayment: true,
      });
      if (!result?.success) throw new Error(result?.error || "Could not create reservation.");
      setIsNewBookingModalOpen(false);
      setForm({ customerName: "", phone: "", email: "", tableId: String(tablesList[0]?.optionValue || tablesList[0]?.tableId || tablesList[0]?.id || ""), guestsCount: 2, reservationDate: new Date().toISOString().split("T")[0], reservationTime: "07:30 PM", notes: "" });
      await fetchReservations(true);
      showToast("Table reservation created successfully.");
    } catch (error) {
      showToast(error?.message || "Could not create reservation.");
    } finally {
      setSaving(false);
    }
  };
  const [currentPage, setCurrentPage] = useState(1);
  const PAGE_SIZE = 10;

  // ── 8. Robust Filter Logic (Safe String Conversions to Prevent .toLowerCase Crashes) ──
  const filteredReservations = useMemo(() => {
    let list = [...reservations];

    // Status Tab Filter
    if (activeStatusTab !== "all") {
      list = list.filter(
        (r) => String(r.status || "").toLowerCase() === activeStatusTab.toLowerCase()
      );
    }

    // Secondary Status Dropdown Filter
    if (secondaryStatusFilter !== "all") {
      list = list.filter(
        (r) => String(r.status || "").toLowerCase() === secondaryStatusFilter.toLowerCase()
      );
    }

    // Date Range / Particular Date Filter
    const todayStr = new Date().toISOString().split("T")[0];
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toISOString().split("T")[0];

    if (dateFilter === "today") {
      list = list.filter((r) => String(r.reservationDate || r.date || "").startsWith(todayStr));
    } else if (dateFilter === "tomorrow") {
      list = list.filter((r) => String(r.reservationDate || r.date || "").startsWith(tomorrowStr));
    } else if (dateFilter === "7days") {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const sevenDaysAgoStr = sevenDaysAgo.toISOString().split("T")[0];
      list = list.filter((r) => {
        const d = String(r.reservationDate || r.date || "");
        return d >= sevenDaysAgoStr && d <= todayStr;
      });
    } else if (dateFilter === "month") {
      const currentMonth = todayStr.slice(0, 7);
      list = list.filter((r) => String(r.reservationDate || r.date || "").startsWith(currentMonth));
    } else if (dateFilter === "custom") {
      if (particularDate) {
        list = list.filter((r) => String(r.reservationDate || r.date || "").startsWith(particularDate));
      } else if (customStartDate && customEndDate) {
        list = list.filter((r) => {
          const d = String(r.reservationDate || r.date || "");
          return d >= customStartDate && d <= customEndDate;
        });
      }
    }

    // Text Search Filter with 100% Safe String Conversion
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter((r) => {
        const idStr = String(r.reservationId ?? r.id ?? "").toLowerCase();
        const nameStr = String(r.customerName ?? r.name ?? r.customer ?? "").toLowerCase();
        const phoneStr = String(r.phone ?? r.customerPhone ?? "").toLowerCase();
        const tableStr = String(r.tableName ?? (r.tableNumber ? `Table ${r.tableNumber}` : r.tableId ? `Table ${r.tableId}` : "")).toLowerCase();
        const notesStr = String(r.notes ?? r.specialRequests ?? "").toLowerCase();
        const statusStr = String(r.status ?? "").toLowerCase();
        const dateStr = String(r.reservationDate ?? r.date ?? "").toLowerCase();
        const timeStr = String(r.reservationTime ?? r.time ?? "").toLowerCase();
        return (
          idStr.includes(q) ||
          nameStr.includes(q) ||
          phoneStr.includes(q) ||
          tableStr.includes(q) ||
          notesStr.includes(q) ||
          statusStr.includes(q) ||
          dateStr.includes(q) ||
          timeStr.includes(q)
        );
      });
    }

    return list;
  }, [
    reservations,
    activeStatusTab,
    secondaryStatusFilter,
    dateFilter,
    particularDate,
    customStartDate,
    customEndDate,
    searchQuery,
  ]);

  const totalPages = Math.max(1, Math.ceil(filteredReservations.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const pageStart = (safePage - 1) * PAGE_SIZE;
  const paginatedReservations = useMemo(
    () => filteredReservations.slice(pageStart, pageStart + PAGE_SIZE),
    [filteredReservations, pageStart]
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [activeStatusTab, secondaryStatusFilter, dateFilter, particularDate, customStartDate, customEndDate, searchQuery]);

  // ── 9. KPI Metrics Calculation ─────────────────────────────────────────
  const metrics = useMemo(() => {
    const count = (status) => reservations.filter((r) => String(r.status || "").toLowerCase() === status).length;
    return { total: reservations.length, confirmed: count("confirmed"), pending: count("pending"), seated: count("seated"), completed: count("completed"), cancelled: count("cancelled") };
  }, [reservations]);
  // Tab badge counts
  const tabCounts = useMemo(() => {
    return {
      all: reservations.length,
      confirmed: reservations.filter((r) => String(r.status).toLowerCase() === "confirmed").length,
      pending: reservations.filter((r) => String(r.status).toLowerCase() === "pending").length,
      seated: reservations.filter((r) => String(r.status).toLowerCase() === "seated").length,
      completed: reservations.filter((r) => String(r.status).toLowerCase() === "completed").length,
      cancelled: reservations.filter((r) => String(r.status).toLowerCase() === "cancelled").length,
    };
  }, [reservations]);

  // Status Badge Helper
  const getStatusBadge = (status) => {
    const s = String(status || "").toLowerCase();
    switch (s) {
      case "confirmed":
        return {
          label: "Confirmed",
          color: "#10b981",
          bg: "rgba(16, 185, 129, 0.12)",
          border: "rgba(16, 185, 129, 0.35)",
          icon: CheckCircle2,
        };
      case "seated":
        return {
          label: "Seated",
          color: "#3b82f6",
          bg: "rgba(59, 130, 246, 0.12)",
          border: "rgba(59, 130, 246, 0.35)",
          icon: Utensils,
        };
      case "completed":
        return {
          label: "Completed",
          color: "#059669",
          bg: "rgba(5, 150, 105, 0.12)",
          border: "rgba(5, 150, 105, 0.35)",
          icon: Check,
        };
      case "cancelled":
        return {
          label: "Cancelled",
          color: "#ef4444",
          bg: "rgba(239, 68, 68, 0.12)",
          border: "rgba(239, 68, 68, 0.35)",
          icon: XCircle,
        };
      case "pending":
      default:
        return {
          label: "Pending",
          color: "var(--accent-amber)",
          bg: "color-mix(in srgb, var(--accent-amber) 12%, transparent)",
          border: "color-mix(in srgb, var(--accent-amber) 35%, transparent)",
          icon: Hourglass,
        };
    }
  };

  // ── 10. Table Data Prepared for ReceiptModal (Invoice & Bill Print) ───
  const receiptTableData = useMemo(() => {
    if (!printReceiptReservation) return null;
    const r = printReceiptReservation;

    const resId = String(r.reservationId || r.id || "RES-1000");
    const tableName = String(
      r.tableName || (r.tableNumber ? `Table ${r.tableNumber}` : `Table ${r.tableId || 1}`)
    );
    const advancePaid = Number(r.advanceAmount) || 0;

    const items = [
      {
        name: `Table Reservation Booking Deposit (${tableName})`,
        quantity: 1,
        price: advancePaid,
      },
    ];

    const subtotal = advancePaid;
    const taxAmount = Math.round(subtotal * 0.05 * 100) / 100;
    const serviceChargeAmount = 0;
    const grandTotal = subtotal;

    return {
      id: resId,
      invoiceNo: formatOrderNumber(resId),
      name: tableName,
      tableName: tableName,
      tableNumber: r.tableNumber || r.tableId || "",
      section: r.section || "Fine Dining",
      server: "Host Staff",
      guests: Number(r.guestsCount || r.guests || 2),
      date: r.reservationDate || r.date || new Date().toISOString().split("T")[0],
      orderTime: r.reservationTime || r.time || "07:30 PM",
      status: r.status === "cancelled" ? "Cancelled" : "Completed",
      isPaid: true,
      settled: true,
      settledAt: r.createdAt || new Date().toISOString(),
      paymentMethod: String(r.paymentMethod || "UPI (PAID)").toUpperCase(),
      customer: String(r.customerName || "Guest"),
      customerPhone: String(r.phone || r.customerPhone || ""),
      items,
      subtotal,
      taxAmount,
      serviceCharge: 0,
      serviceChargeAmount: 0,
      grandTotal,
    };
  }, [printReceiptReservation]);

  const reservationModalColors = isLight
    ? {
        overlay: "rgba(23, 32, 51, 0.35)",
        surface: "#ffffff",
        border: "#e1e7f0",
        header: "linear-gradient(135deg, color-mix(in srgb, var(--accent-saffron) 10%, transparent) 0%, color-mix(in srgb, var(--accent-amber) 6%, transparent) 100%)",
        text: "#0f172a",
        muted: "#64748b",
        secondary: "#334155",
        inset: "#f8fafc",
        notes: "#334155",
        input: "#ffffff",
        inputBorder: "#cbd5e1",
        label: "#334155",
        cancelBackground: "#f1f5f9",
        shadow: "0 25px 60px rgba(15, 23, 42, 0.25)",
      }
    : {
        overlay: "rgba(0, 0, 0, 0.75)",
        surface: "#18181b",
        border: "#27272a",
        header: "linear-gradient(135deg, color-mix(in srgb, var(--accent-saffron) 18%, transparent) 0%, color-mix(in srgb, var(--accent-amber) 8%, transparent) 100%)",
        text: "#f8fafc",
        muted: "#94a3b8",
        secondary: "#cbd5e1",
        inset: "rgba(255, 255, 255, 0.03)",
        notes: "#cbd5e1",
        input: "#27272a",
        inputBorder: "#3f3f46",
        label: "#cbd5e1",
        cancelBackground: "rgba(255, 255, 255, 0.06)",
        shadow: "0 25px 60px rgba(0, 0, 0, 0.8)",
      };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "1.25rem",
        color: "var(--text-main)",
        fontFamily: "inherit",
      }}
    >
      {/* ── 1. Top Header Banner (Matches Takeaway Orders Banner) ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
          <div
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#fff",
              boxShadow: "0 4px 12px color-mix(in srgb, var(--accent-saffron) 30%, transparent)",
              flexShrink: 0,
            }}
          >
            <Calendar size={24} />
          </div>
          <div>
            <h1
              style={{
                margin: 0,
                fontSize: "1.45rem",
                fontWeight: 700,
                letterSpacing: "-0.01em",
                color: "var(--text-main, #f8fafc)",
                lineHeight: 1.2,
              }}
            >
              Table Reservations
            </h1>
            <p
              style={{
                margin: "0.2rem 0 0",
                fontSize: "0.84rem",
                color: "var(--text-muted, #94a3b8)",
              }}
            >
              Schedule dining room bookings, manage guest arrivals, and track table allocations
            </p>
          </div>
        </div>

        {/* Top Right Controls: Date Range Selector & + Book Table Button */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          {/* Date Selector Dropdown */}
          <div style={{ position: "relative" }}>
            <button
              type="button"
              onClick={() => setDateDropdownOpen(!dateDropdownOpen)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.55rem",
                height: "42px",
                padding: "0 1rem",
                borderRadius: "10px",
                border: "1px solid var(--border-card, #27272a)",
                background: "var(--bg-card, #18181b)",
                color: "var(--text-main, #f8fafc)",
                fontSize: "0.84rem",
                fontWeight: 500,
                cursor: "pointer",
                boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04)",
                transition: "all 0.15s ease",
              }}
            >
              <Calendar size={15} color="var(--accent-saffron)" />
              <span>{dateRangeLabel}</span>
              <ChevronDown size={14} style={{ opacity: 0.6 }} />
            </button>

            {dateDropdownOpen && (
              <div
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 6px)",
                  background: "var(--bg-card, #18181b)",
                  border: "1px solid var(--border-card, #27272a)",
                  borderRadius: "10px",
                  boxShadow: "0 10px 25px rgba(0, 0, 0, 0.4)",
                  padding: "0.4rem",
                  zIndex: 50,
                  minWidth: "220px",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.2rem",
                }}
              >
                {[
                  { label: "All Dates", value: "all" },
                  { label: "Today", value: "today" },
                  { label: "Tomorrow", value: "tomorrow" },
                  { label: "Last 7 Days", value: "7days" },
                  { label: "This Month (Nov 2026)", value: "month" },
                ].map((preset) => (
                  <button
                    key={preset.value}
                    type="button"
                    onClick={() => {
                      setDateFilter(preset.value);
                      setDateRangeLabel(preset.label);
                      setParticularDate("");
                      setDateDropdownOpen(false);
                      setCustomDateRangeOpen(false);
                    }}
                    style={{
                      textAlign: "left",
                      padding: "0.55rem 0.85rem",
                      borderRadius: "6px",
                      border: "none",
                      background: dateFilter === preset.value && !particularDate ? "color-mix(in srgb, var(--accent-saffron) 15%, transparent)" : "transparent",
                      color: dateFilter === preset.value && !particularDate ? "var(--accent-saffron)" : "var(--text-main, #f8fafc)",
                      fontSize: "0.82rem",
                      fontWeight: dateFilter === preset.value && !particularDate ? 600 : 400,
                      cursor: "pointer",
                    }}
                  >
                    {preset.label}
                  </button>
                ))}

                <button
                  type="button"
                  onClick={() => setCustomDateRangeOpen((open) => !open)}
                  style={{
                    textAlign: "left",
                    padding: "0.55rem 0.85rem",
                    borderRadius: "6px",
                    border: "none",
                    background: customDateRangeOpen || dateFilter === "custom" ? "color-mix(in srgb, var(--accent-saffron) 15%, transparent)" : "transparent",
                    color: customDateRangeOpen || dateFilter === "custom" ? "var(--accent-saffron)" : "var(--text-main, #f8fafc)",
                    fontSize: "0.82rem",
                    fontWeight: customDateRangeOpen || dateFilter === "custom" ? 600 : 400,
                    cursor: "pointer",
                  }}
                >
                  📅 Pick Particular Date / Range
                </button>

                {customDateRangeOpen && (
                  <div
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      gap: "0.5rem",
                      padding: "0.5rem 0.45rem 0.35rem",
                      borderTop: "1px solid var(--border-card, #27272a)",
                    }}
                  >
                    <label style={{ display: "flex", flexDirection: "column", gap: "0.25rem", color: "var(--text-muted, #94a3b8)", fontSize: "0.72rem" }}>
                      Exact Date
                      <input
                        type="date"
                        value={particularDate}
                        onChange={(e) => {
                          const val = e.target.value;
                          setParticularDate(val);
                          setDateFilter("custom");
                          setDateRangeLabel(val ? `Date: ${val}` : "Particular Date");
                          setDateDropdownOpen(false);
                        }}
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "0.45rem",
                          border: "1px solid var(--border-card, #27272a)",
                          borderRadius: "6px",
                          background: "var(--bg-secondary, #27272a)",
                          color: "var(--text-main, #f8fafc)",
                          cursor: "pointer",
                        }}
                      />
                    </label>

                    <div style={{ height: "1px", background: "var(--border-card, #27272a)", margin: "2px 0" }} />

                    <div style={{ fontSize: "0.72rem", color: "var(--text-muted, #94a3b8)" }}>Or Date Range:</div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.35rem" }}>
                      <input
                        type="date"
                        value={customStartDate}
                        placeholder="From"
                        onChange={(e) => setCustomStartDate(e.target.value)}
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "0.35rem",
                          border: "1px solid var(--border-card, #27272a)",
                          borderRadius: "6px",
                          background: "var(--bg-secondary, #27272a)",
                          color: "var(--text-main, #f8fafc)",
                          fontSize: "0.75rem",
                        }}
                      />
                      <input
                        type="date"
                        value={customEndDate}
                        placeholder="To"
                        onChange={(e) => setCustomEndDate(e.target.value)}
                        style={{
                          width: "100%",
                          boxSizing: "border-box",
                          padding: "0.35rem",
                          border: "1px solid var(--border-card, #27272a)",
                          borderRadius: "6px",
                          background: "var(--bg-secondary, #27272a)",
                          color: "var(--text-main, #f8fafc)",
                          fontSize: "0.75rem",
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      disabled={!customStartDate || !customEndDate || customStartDate > customEndDate}
                      onClick={() => {
                        setDateFilter("custom");
                        setDateRangeLabel(`${customStartDate} to ${customEndDate}`);
                        setParticularDate("");
                        setDateDropdownOpen(false);
                      }}
                      style={{
                        padding: "0.45rem",
                        borderRadius: "6px",
                        border: "none",
                        background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                        color: "#fff",
                        fontSize: "0.78rem",
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Apply Range
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* + Book Table Button */}
          <button
            type="button"
            onClick={() => {
              loadDynamicTables({ silent: true });
              setIsNewBookingModalOpen(true);
            }}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.45rem",
              height: "42px",
              padding: "0 1.25rem",
              borderRadius: "10px",
              border: "none",
              background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
              color: "#fff",
              fontSize: "0.88rem",
              fontWeight: 600,
              cursor: "pointer",
              boxShadow: "0 3px 10px color-mix(in srgb, var(--accent-saffron) 35%, transparent)",
              transition: "transform 0.15s ease",
            }}
            onMouseEnter={(e) => (e.currentTarget.style.transform = "translateY(-1px)")}
            onMouseLeave={(e) => (e.currentTarget.style.transform = "translateY(0)")}
          >
            <Plus size={16} strokeWidth={2.5} />
            <span>Book Table</span>
          </button>
        </div>
      </div>

      {/* ── 2. Key Metrics / KPI Summary Cards ── */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: "0.75rem",
        }}
      >
        {[
          { label: "Total Reservations", value: metrics.total, icon: Calendar, color: "var(--accent-saffron)", tint: "color-mix(in srgb, var(--accent-amber) 12%, transparent)" },
          { label: "Confirmed", value: metrics.confirmed, icon: CheckCircle2, color: "#16a34a", tint: "rgba(34, 197, 94, 0.12)" },
          { label: "Pending", value: metrics.pending, icon: Hourglass, color: "var(--accent-amber)", tint: "color-mix(in srgb, var(--accent-amber) 12%, transparent)" },
          { label: "Seated", value: metrics.seated, icon: Utensils, color: "#2563eb", tint: "rgba(59, 130, 246, 0.12)" },
          { label: "Completed", value: metrics.completed, icon: Check, color: "#059669", tint: "rgba(16, 185, 129, 0.12)" },
          { label: "Cancelled", value: metrics.cancelled, icon: XCircle, color: "#dc2626", tint: "rgba(239, 68, 68, 0.12)" },
        ].map(({ label, value, icon: Icon, color, tint }) => (
          <div
            key={label}
            style={{
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              borderRadius: "12px",
              padding: "0.75rem 0.85rem",
              display: "flex",
              alignItems: "center",
              gap: "0.7rem",
              boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(0, 0, 0, 0.02)",
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: "40px",
                height: "40px",
                borderRadius: "50%",
                background: tint,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: color,
                flexShrink: 0,
              }}
            >
              <Icon size={20} />
            </div>
            <div style={{ minWidth: 0, overflow: "hidden" }}>
              <div
                style={{
                  fontSize: "0.74rem",
                  color: "var(--text-muted)",
                  fontWeight: 600,
                  whiteSpace: "nowrap",
                }}
              >
                {label}
              </div>
              <div
                style={{
                  fontSize: "1.35rem",
                  fontWeight: 800,
                  marginTop: "0.1rem",
                  color: color === "var(--accent-saffron)" ? "var(--text-main)" : color,
                  whiteSpace: "nowrap",
                  letterSpacing: "-0.02em",
                  lineHeight: 1.1,
                }}
              >
                {value}
              </div>
            </div>
          </div>
        ))}
      </div>
      {/* ── 3. Status Filter Tabs (Vibrant Colors for Each Status) ── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: "0.6rem",
          overflowX: "auto",
          paddingBottom: "0.2rem",
        }}
      >
        {[
          { key: "all", label: "All Bookings", count: tabCounts.all, icon: Calendar },
          { key: "confirmed", label: "Confirmed", count: tabCounts.confirmed, icon: CheckCircle2 },
          { key: "pending", label: "Pending", count: tabCounts.pending, icon: Hourglass },
          { key: "seated", label: "Seated", count: tabCounts.seated, icon: Utensils },
          { key: "completed", label: "Completed", count: tabCounts.completed, icon: Check },
          { key: "cancelled", label: "Cancelled", count: tabCounts.cancelled, icon: XCircle },
        ].map((tab) => {
          const isActive = activeStatusTab.toLowerCase() === tab.key.toLowerCase();
          const Icon = tab.icon;
          const theme = STATUS_TAB_THEMES[tab.key] || STATUS_TAB_THEMES.all;

          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveStatusTab(tab.key)}
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                height: "38px",
                padding: "0 1.05rem",
                borderRadius: "10px",
                border: `1px solid ${theme.border}`,
                background: isActive
                  ? theme.activeBg
                  : `linear-gradient(${theme.background}, ${theme.background}), var(--bg-card)`,
                color: isActive ? "#ffffff" : theme.text,
                fontSize: "0.84rem",
                fontWeight: isActive ? 600 : 500,
                cursor: "pointer",
                whiteSpace: "nowrap",
                boxShadow: isActive ? `0 3px 8px ${theme.border}` : "none",
                transition: "all 0.15s ease",
              }}
            >
              <Icon size={14} />
              <span>
                {tab.label} ({tab.count})
              </span>
            </button>
          );
        })}
      </div>

      {/* ── 4. Search & Filter Controls Bar ──────────────────── */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: "0.75rem",
        }}
      >
        {/* Search input with 100% crash protection */}
        <div
          style={{
            position: "relative",
            flex: "1 1 320px",
            maxWidth: "480px",
          }}
        >
          <Search
            size={16}
            style={{
              position: "absolute",
              left: "0.95rem",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--text-muted)",
              pointerEvents: "none",
            }}
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Reservation ID, Guest, Phone or Table..."
            style={{
              width: "100%",
              height: "42px",
              padding: "0 2rem 0 2.5rem",
              borderRadius: "10px",
              border: "1px solid var(--border-card)",
              background: "var(--bg-card)",
              color: "var(--text-main)",
              fontSize: "0.84rem",
              outline: "none",
              boxSizing: "border-box",
            }}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              style={{
                position: "absolute",
                right: "10px",
                top: "50%",
                transform: "translateY(-50%)",
                background: "transparent",
                border: "none",
                color: "var(--text-muted)",
                cursor: "pointer",
              }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        {/* Dropdown Filters, Particular Date Picker, and Refresh Button */}
        <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
          {/* Quick Date Select */}
          <select
            value={dateFilter}
            onChange={(e) => {
              const val = e.target.value;
              setDateFilter(val);
              if (val === "custom") {
                if (!particularDate) {
                  setParticularDate(new Date().toISOString().split("T")[0]);
                }
                setDateRangeLabel("Custom Date");
              } else {
                setParticularDate("");
                const labelMap = {
                  all: "All Dates",
                  today: "Today",
                  tomorrow: "Tomorrow",
                  "7days": "Last 7 Days",
                  month: "This Month",
                };
                setDateRangeLabel(labelMap[val] || "All Dates");
              }
            }}
            style={{
              height: "42px",
              padding: "0 1rem",
              borderRadius: "10px",
              border: "1px solid var(--border-card)",
              background: "var(--bg-card)",
              color: "var(--text-main)",
              fontSize: "0.83rem",
              fontWeight: 500,
              cursor: "pointer",
              outline: "none",
            }}
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="tomorrow">Tomorrow</option>
            <option value="7days">Last 7 Days</option>
            <option value="month">This Month</option>
            <option value="custom">📅 Particular Date...</option>
          </select>

          {/* Particular Date Picker (Appears when Particular Date is selected) */}
          {dateFilter === "custom" && (
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <input
                type="date"
                value={particularDate}
                onChange={(e) => {
                  setParticularDate(e.target.value);
                  setDateRangeLabel(e.target.value ? `Date: ${e.target.value}` : "Custom Date");
                }}
                style={{
                  height: "42px",
                  padding: "0 0.85rem",
                  borderRadius: "10px",
                  border: "1.5px solid var(--accent-saffron)",
                  background: "var(--bg-card)",
                  color: "var(--text-main)",
                  fontSize: "0.83rem",
                  fontWeight: 600,
                  outline: "none",
                  cursor: "pointer",
                  boxShadow: "0 0 10px color-mix(in srgb, var(--accent-saffron) 25%, transparent)",
                }}
                title="Select specific reservation date"
              />
              {particularDate && (
                <button
                  type="button"
                  onClick={() => {
                    setParticularDate("");
                    setDateFilter("all");
                    setDateRangeLabel("All Dates");
                  }}
                  title="Clear specific date"
                  style={{
                    height: "42px",
                    width: "36px",
                    borderRadius: "10px",
                    border: "1px solid var(--border-card)",
                    background: "var(--bg-card)",
                    color: "var(--text-muted)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          )}

          {/* Secondary Status Filter */}
          <select
            value={secondaryStatusFilter}
            onChange={(e) => setSecondaryStatusFilter(e.target.value)}
            style={{
              height: "42px",
              padding: "0 1rem",
              borderRadius: "10px",
              border: "1px solid var(--border-card)",
              background: "var(--bg-card)",
              color: "var(--text-main)",
              fontSize: "0.83rem",
              fontWeight: 500,
              cursor: "pointer",
              outline: "none",
            }}
          >
            <option value="all">All Status</option>
            <option value="confirmed">Confirmed</option>
            <option value="pending">Pending</option>
            <option value="seated">Seated</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>

          {/* Refresh Button */}
          <button
            type="button"
            onClick={() => fetchReservations(false)}
            title="Refresh reservations from server"
            style={{
              height: "42px",
              width: "42px",
              borderRadius: "10px",
              border: "1px solid var(--border-card)",
              background: "var(--bg-card)",
              color: "var(--text-main)",
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "transform 0.2s ease",
            }}
          >
            <RefreshCw
              size={16}
              style={{
                animation: isRefreshing ? "spin 0.8s linear infinite" : "none",
              }}
            />
          </button>
        </div>
      </div>

      {/* ── 5. Main Table: Table Reservations ────────────────── */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-card)",
          borderRadius: "14px",
          overflow: "hidden",
          boxShadow: "0 1px 3px rgba(0, 0, 0, 0.04), 0 4px 12px rgba(0, 0, 0, 0.02)",
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              tableLayout: "fixed",
              borderCollapse: "separate",
              borderSpacing: 0,
              textAlign: "left",
              fontSize: "0.73rem",
            }}
          >
            <colgroup>
              <col style={{ width: "4%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "16%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "11%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "15%" }} />
              <col style={{ width: "10%" }} />
              <col style={{ width: "10%" }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  #
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  RESERVATION ID
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  GUEST NAME
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  PHONE
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  TABLE
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  GUESTS
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  DATE & TIME
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", whiteSpace: "nowrap" }}>
                  STATUS
                </th>
                <th style={{ padding: "0.48rem 0.45rem", borderBottom: "1px solid var(--border-card)", color: "var(--text-muted)", fontSize: "0.66rem", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.025em", textAlign: "right", whiteSpace: "nowrap" }}>
                  ACTIONS
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedReservations.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    style={{
                      padding: "3.5rem 1rem",
                      textAlign: "center",
                      color: "var(--text-muted)",
                    }}
                  >
                    <Calendar size={36} color="var(--accent-saffron)" style={{ margin: "0 auto 0.75rem", display: "block", opacity: 0.8 }} />
                    <div style={{ fontSize: "1rem", fontWeight: 700, color: "var(--text-main)", marginBottom: "0.25rem" }}>
                      {loading ? "Loading reservations…" : "No reservations found"}
                    </div>
                    <p style={{ margin: 0, fontSize: "0.84rem" }}>
                      {loading ? "Fetching reservations from the backend." : "Try adjusting your search query, status filters or date range."}
                    </p>
                  </td>
                </tr>
              ) : (
                paginatedReservations.map((r, index) => {
                  const resId = String(r.reservationId || r.id || `RES-${index + 1000}`);
                  const badge = getStatusBadge(r.status);
                  const BadgeIcon = badge.icon;
                  const isMenuOpen = actionMenuOpenId === resId;

                  return (
                    <tr
                      key={resId || index}
                      onClick={() => {
                        setActionMenuOpenId(null);
                        handleViewReservation(r);
                      }}
                      style={{
                        borderBottom: "1px solid var(--border-card, #27272a)",
                        transition: "background 0.15s ease",
                        cursor: "pointer",
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-secondary, #27272a)")}
                      onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                    >
                      {/* Row Index */}
                      <td style={{ padding: "0.4rem 0.45rem", color: "var(--text-muted, #94a3b8)", fontSize: "0.72rem", whiteSpace: "nowrap" }}>
                        {pageStart + index + 1}
                      </td>

                      {/* Reservation ID */}
                      <td style={{ padding: "0.4rem 0.45rem", fontWeight: 700, color: "var(--text-main, #f8fafc)", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            fontFamily: "monospace",
                            letterSpacing: "-0.01em",
                            color: "var(--accent-saffron)",
                          }}
                        >
                          {resId}
                        </span>
                      </td>

                      {/* Guest Name */}
                      <td style={{ padding: "0.4rem 0.45rem", whiteSpace: "nowrap" }}>
                        <div style={{ fontWeight: 650, color: "var(--text-main, #f8fafc)", display: "inline-flex", alignItems: "center", gap: "0.4rem", whiteSpace: "nowrap" }}>
                          <div
                            style={{
                              width: "20px",
                              height: "20px",
                              borderRadius: "50%",
                              background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                              color: "var(--accent-saffron)",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              fontSize: "0.65rem",
                              fontWeight: 800,
                              flexShrink: 0,
                            }}
                          >
                            {(String(r.customerName || "G"))[0].toUpperCase()}
                          </div>
                          <span>{r.customerName || "Guest"}</span>
                        </div>
                      </td>

                      {/* Phone */}
                      <td style={{ padding: "0.4rem 0.45rem", color: "var(--text-muted, #94a3b8)", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                          <Phone size={13} color="#94a3b8" />
                          {r.phone || r.customerPhone || "—"}
                        </span>
                      </td>

                      {/* Table */}
                      <td style={{ padding: "0.4rem 0.45rem", fontWeight: 600, color: "var(--text-main, #f8fafc)", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            background: "rgba(255, 255, 255, 0.04)",
                            border: "1px solid var(--border-card, #27272a)",
                            padding: "0.15rem 0.45rem",
                            borderRadius: "6px",
                            fontSize: "0.7rem",
                            whiteSpace: "nowrap",
                          }}
                        >
                          <MapPin size={12} color="var(--accent-saffron)" style={{ flexShrink: 0 }} />
                          {r.tableName || (r.tableNumber ? `Table #${r.tableNumber}` : `Table ${r.tableId}`)}
                        </span>
                      </td>

                      {/* Guests Count */}
                      <td style={{ padding: "0.4rem 0.45rem", color: "var(--text-main, #f8fafc)", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.35rem" }}>
                          <Users size={14} color="var(--accent-amber)" />
                          <strong>{r.guestsCount || r.guests || 2}</strong> Guests
                        </span>
                      </td>

                      {/* Date & Time */}
                      <td style={{ padding: "0.4rem 0.45rem", color: "var(--text-main, #f8fafc)", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", whiteSpace: "nowrap" }}>
                          <span>{r.reservationDate || r.date || "Today"}</span>
                          <span style={{ fontSize: "0.7rem", color: "var(--text-muted, #94a3b8)", display: "inline-flex", alignItems: "center", gap: "0.25rem" }}>
                            <Clock size={12} color="var(--accent-saffron)" />
                            {r.reservationTime || r.time || "07:30 PM"}
                          </span>
                        </span>
                      </td>

                      {/* Status Badge */}
                      <td style={{ padding: "0.4rem 0.45rem", whiteSpace: "nowrap" }}>
                        <span
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            padding: "0.28rem 0.65rem",
                            borderRadius: "999px",
                            background: badge.bg,
                            color: badge.color,
                            border: `1px solid ${badge.border}`,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                          }}
                        >
                          <BadgeIcon size={12} />
                          {badge.label}
                        </span>
                      </td>

                      {/* Actions: Eye Icon (Opens ReceiptModal Bill), Printer, More Menu */}
                      <td onClick={(e) => e.stopPropagation()} style={{ padding: "0.4rem 0.45rem", textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "0.4rem" }}>
                          {/* Eye Icon -> Opens the 5th picture Invoice & Bill Print (ReceiptModal) */}
                          <button
                            type="button"
                            onClick={() => setPrintReceiptReservation(r)}
                            title="View / Print Tax Invoice Bill"
                            style={{
                              width: "32px",
                              height: "32px",
                              borderRadius: "8px",
                              border: "1px solid var(--border-card, #27272a)",
                              background: "rgba(255, 255, 255, 0.04)",
                              color: "var(--text-main, #f8fafc)",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              transition: "all 0.15s ease",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.borderColor = "var(--accent-saffron)";
                              e.currentTarget.style.color = "var(--accent-saffron)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.borderColor = "var(--border-card, #27272a)";
                              e.currentTarget.style.color = "var(--text-main, #f8fafc)";
                            }}
                          >
                            <Eye size={15} />
                          </button>

                          {/* Print Icon -> Opens the same Invoice & Bill Print (ReceiptModal) */}
                          <button
                            type="button"
                            onClick={() => setPrintReceiptReservation(r)}
                            title="Print Tax Invoice Bill"
                            style={{
                              width: "32px",
                              height: "32px",
                              borderRadius: "8px",
                              border: "1px solid var(--border-card, #27272a)",
                              background: "rgba(255, 255, 255, 0.04)",
                              color: "var(--text-main, #f8fafc)",
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              transition: "all 0.15s ease",
                            }}
                            onMouseEnter={(e) => {
                              e.currentTarget.style.borderColor = "var(--accent-saffron)";
                              e.currentTarget.style.color = "var(--accent-saffron)";
                            }}
                            onMouseLeave={(e) => {
                              e.currentTarget.style.borderColor = "var(--border-card, #27272a)";
                              e.currentTarget.style.color = "var(--text-main, #f8fafc)";
                            }}
                          >
                            <Printer size={15} />
                          </button>

                          {/* More Horizontal Dropdown Button */}
                          <div style={{ position: "relative" }}>
                            <button
                              type="button"
                              onClick={() => setActionMenuOpenId(isMenuOpen ? null : resId)}
                              title="Actions"
                              style={{
                                width: "32px",
                                height: "32px",
                                borderRadius: "8px",
                                border: "1px solid var(--border-card, #27272a)",
                                background: isMenuOpen ? "color-mix(in srgb, var(--accent-saffron) 15%, transparent)" : "rgba(255, 255, 255, 0.04)",
                                color: isMenuOpen ? "var(--accent-saffron)" : "var(--text-main, #f8fafc)",
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                justifyContent: "center",
                                transition: "all 0.15s ease",
                              }}
                            >
                              <MoreHorizontal size={15} />
                            </button>

                            {/* Dropdown Menu (Matches Takeaway Actions Dropdown) */}
                            {isMenuOpen && (
                              <div
                                ref={actionMenuRef}
                                style={{
                                  position: "absolute",
                                  right: 0,
                                  top: "calc(100% + 5px)",
                                  background: "var(--bg-card, #ffffff)",
                                  border: "1px solid var(--border-card, #cbd5e1)",
                                  borderRadius: "10px",
                                  boxShadow: "0 10px 30px rgba(0, 0, 0, 0.25)",
                                  padding: "0.35rem",
                                  minWidth: "195px",
                                  zIndex: 100,
                                  display: "flex",
                                  flexDirection: "column",
                                  gap: "0.15rem",
                                  textAlign: "left",
                                }}
                              >

                                {r.status !== "confirmed" && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(resId, "confirmed")}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "0.5rem",
                                      padding: "0.5rem 0.75rem",
                                      borderRadius: "6px",
                                      border: "none",
                                      background: "transparent",
                                      color: "#10b981",
                                      fontSize: "0.8rem",
                                      cursor: "pointer",
                                      fontWeight: 600,
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(16, 185, 129, 0.12)")}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                                  >
                                    <CheckCircle2 size={14} />
                                    <span>Mark as Confirmed</span>
                                  </button>
                                )}

                                {r.status !== "seated" && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(resId, "seated")}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "0.5rem",
                                      padding: "0.5rem 0.75rem",
                                      borderRadius: "6px",
                                      border: "none",
                                      background: "transparent",
                                      color: "#3b82f6",
                                      fontSize: "0.8rem",
                                      cursor: "pointer",
                                      fontWeight: 600,
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(59, 130, 246, 0.12)")}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                                  >
                                    <Utensils size={14} />
                                    <span>Mark as Seated</span>
                                  </button>
                                )}

                                {r.status !== "completed" && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(resId, "completed")}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "0.5rem",
                                      padding: "0.5rem 0.75rem",
                                      borderRadius: "6px",
                                      border: "none",
                                      background: "transparent",
                                      color: "#059669",
                                      fontSize: "0.8rem",
                                      cursor: "pointer",
                                      fontWeight: 600,
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(5, 150, 105, 0.12)")}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                                  >
                                    <Check size={14} />
                                    <span>Mark as Completed</span>
                                  </button>
                                )}

                                {r.status !== "cancelled" && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusUpdate(resId, "cancelled")}
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "0.5rem",
                                      padding: "0.5rem 0.75rem",
                                      borderRadius: "6px",
                                      border: "none",
                                      background: "transparent",
                                      color: "#ef4444",
                                      fontSize: "0.8rem",
                                      cursor: "pointer",
                                      fontWeight: 600,
                                    }}
                                    onMouseEnter={(e) => (e.currentTarget.style.background = "rgba(239, 68, 68, 0.12)")}
                                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                                  >
                                    <XCircle size={14} />
                                    <span>Cancel Reservation</span>
                                  </button>
                                )}

                                <div style={{ height: "1px", background: "var(--border-card, #cbd5e1)", margin: "0.2rem 0" }} />

                                <button
                                  type="button"
                                  onClick={() => handleDelete(resId)}
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "0.5rem",
                                    padding: "0.5rem 0.75rem",
                                    borderRadius: "6px",
                                    border: "none",
                                    background: "transparent",
                                    color: "#94a3b8",
                                    fontSize: "0.78rem",
                                    cursor: "pointer",
                                  }}
                                  onMouseEnter={(e) => (e.currentTarget.style.color = "#ef4444")}
                                  onMouseLeave={(e) => (e.currentTarget.style.color = "#94a3b8")}
                                >
                                  <Trash2 size={13} />
                                  <span>Delete Record</span>
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {filteredReservations.length > 0 && (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: "0.75rem",
              padding: "0.65rem 1rem",
              borderTop: "1px solid var(--border-card, #27272a)",
              background: "var(--bg-secondary, #202024)",
              fontSize: "0.7rem",
              color: "var(--text-muted, #94a3b8)",
            }}
          >
            <span>
              Showing <strong style={{ color: "var(--text-main, #f8fafc)" }}>{pageStart + 1}</strong>–
              <strong style={{ color: "var(--text-main, #f8fafc)" }}>{Math.min(pageStart + PAGE_SIZE, filteredReservations.length)}</strong> of{" "}
              <strong style={{ color: "var(--text-main, #f8fafc)" }}>{filteredReservations.length}</strong> reservations
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: "0.35rem" }}>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                style={{
                  padding: "0.3rem 0.65rem",
                  borderRadius: "6px",
                  border: "1px solid var(--border-card, #27272a)",
                  background: "var(--bg-card, #18181b)",
                  color: safePage <= 1 ? "var(--text-dim, #52525b)" : "var(--text-main, #f8fafc)",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  cursor: safePage <= 1 ? "not-allowed" : "pointer",
                }}
              >
                Prev
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1)
                .filter((pNum) => pNum === 1 || pNum === totalPages || Math.abs(pNum - safePage) <= 1)
                .map((pNum, idx, arr) => (
                  <React.Fragment key={pNum}>
                    {idx > 0 && arr[idx - 1] !== pNum - 1 && (
                      <span style={{ padding: "0 0.25rem", color: "var(--text-dim, #52525b)" }}>…</span>
                    )}
                    <button
                      type="button"
                      onClick={() => setCurrentPage(pNum)}
                      style={{
                        minWidth: "28px",
                        padding: "0.3rem 0.5rem",
                        borderRadius: "6px",
                        border: pNum === safePage ? "1px solid var(--accent-saffron)" : "1px solid var(--border-card, #27272a)",
                        background: pNum === safePage ? "var(--accent-saffron)" : "var(--bg-card, #18181b)",
                        color: pNum === safePage ? "#ffffff" : "var(--text-main, #f8fafc)",
                        fontSize: "0.72rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                    >
                      {pNum}
                    </button>
                  </React.Fragment>
                ))}
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                style={{
                  padding: "0.3rem 0.65rem",
                  borderRadius: "6px",
                  border: "1px solid var(--border-card, #27272a)",
                  background: "var(--bg-card, #18181b)",
                  color: safePage >= totalPages ? "var(--text-dim, #52525b)" : "var(--text-main, #f8fafc)",
                  fontSize: "0.72rem",
                  fontWeight: 700,
                  cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ── 6. Modal: "+ Book Table" (New Reservation Modal) ── */}
      {isNewBookingModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: reservationModalColors.overlay,
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: reservationModalColors.surface,
              border: `1px solid ${reservationModalColors.border}`,
              borderRadius: "16px",
              width: "100%",
              maxWidth: "520px",
              boxShadow: reservationModalColors.shadow,
              overflow: "hidden",
            }}
          >
            {/* Modal Header */}
            <div
              style={{
                padding: "1.1rem 1.4rem",
                background: reservationModalColors.header,
                borderBottom: `1px solid ${reservationModalColors.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <Calendar size={20} color="var(--accent-saffron)" />
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: reservationModalColors.text }}>
                    New Table Reservation
                  </h3>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.75rem" }}>
                    Reserve a dining table at {restaurantName}
                  </small>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewBookingModalOpen(false)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: reservationModalColors.muted,
                  cursor: "pointer",
                  padding: "4px",
                }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateReservation} style={{ padding: "1.25rem 1.4rem" }}>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem", marginBottom: "0.85rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                    Guest Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Ramesh Kumar"
                    value={form.customerName}
                    onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.55rem 0.75rem",
                      background: reservationModalColors.input,
                      border: `1px solid ${reservationModalColors.inputBorder}`,
                      borderRadius: "8px",
                      color: reservationModalColors.text,
                      fontSize: "0.84rem",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                    Mobile Number *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="+91 98765 43210"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.55rem 0.75rem",
                      background: reservationModalColors.input,
                      border: `1px solid ${reservationModalColors.inputBorder}`,
                      borderRadius: "8px",
                      color: reservationModalColors.text,
                      fontSize: "0.84rem",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem", marginBottom: "0.85rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                    Dining Table *
                  </label>
                  <select
                    required
                    value={form.tableId}
                    onChange={(e) => setForm({ ...form, tableId: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.55rem 0.75rem",
                      background: reservationModalColors.input,
                      border: `1px solid ${reservationModalColors.inputBorder}`,
                      borderRadius: "8px",
                      color: reservationModalColors.text,
                      fontSize: "0.84rem",
                      boxSizing: "border-box",
                      outline: "none",
                      cursor: "pointer",
                    }}
                  >
                    {tablesList.length === 0 ? (
                      <option value="">No tables available — add tables first</option>
                    ) : (
                      tablesList
                        .map(normalizeTableOption)
                        .filter(Boolean)
                        .map((tbl) => (
                          <option key={tbl.optionValue} value={tbl.optionValue}>
                            {tbl.displayName} ({tbl.displaySection} • {tbl.displayCapacity} Guests)
                          </option>
                        ))
                    )}
                  </select>
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                    Number of Guests
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={form.guestsCount}
                    onChange={(e) => setForm({ ...form, guestsCount: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.55rem 0.75rem",
                      background: reservationModalColors.input,
                      border: `1px solid ${reservationModalColors.inputBorder}`,
                      borderRadius: "8px",
                      color: reservationModalColors.text,
                      fontSize: "0.84rem",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.85rem", marginBottom: "0.85rem" }}>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                    Reservation Date
                  </label>
                  <input
                    type="date"
                    value={form.reservationDate}
                    onChange={(e) => setForm({ ...form, reservationDate: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.55rem 0.75rem",
                      background: reservationModalColors.input,
                      border: `1px solid ${reservationModalColors.inputBorder}`,
                      borderRadius: "8px",
                      color: reservationModalColors.text,
                      fontSize: "0.84rem",
                      boxSizing: "border-box",
                      outline: "none",
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                    Time Slot
                  </label>
                  <select
                    value={form.reservationTime}
                    onChange={(e) => setForm({ ...form, reservationTime: e.target.value })}
                    style={{
                      width: "100%",
                      padding: "0.55rem 0.75rem",
                      background: reservationModalColors.input,
                      border: `1px solid ${reservationModalColors.inputBorder}`,
                      borderRadius: "8px",
                      color: reservationModalColors.text,
                      fontSize: "0.84rem",
                      boxSizing: "border-box",
                      outline: "none",
                      cursor: "pointer",
                    }}
                  >
                    {[
                      "12:30 PM", "01:00 PM", "01:30 PM", "02:00 PM",
                      "07:00 PM", "07:30 PM", "08:00 PM", "08:30 PM", "09:00 PM", "09:30 PM"
                    ].map((time) => (
                      <option key={time} value={time}>{time}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div style={{ marginBottom: "0.85rem" }}>
                <label style={{ display: "block", fontSize: "0.76rem", fontWeight: 600, color: reservationModalColors.label, marginBottom: "0.3rem" }}>
                  Special Requests / Occasion (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="e.g. Birthday arrangement, quiet window corner, high chair required"
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  style={{
                    width: "100%",
                    padding: "0.55rem 0.75rem",
                    background: reservationModalColors.input,
                    border: `1px solid ${reservationModalColors.inputBorder}`,
                    borderRadius: "8px",
                    color: reservationModalColors.text,
                    fontSize: "0.84rem",
                    boxSizing: "border-box",
                    outline: "none",
                    resize: "vertical",
                  }}
                />
              </div>

              <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.75rem", marginTop: "1.25rem" }}>
                <button
                  type="button"
                  onClick={() => setIsNewBookingModalOpen(false)}
                  style={{
                    padding: "0.6rem 1.15rem",
                    background: reservationModalColors.cancelBackground,
                    border: `1px solid ${reservationModalColors.inputBorder}`,
                    borderRadius: "8px",
                    color: reservationModalColors.secondary,
                    cursor: "pointer",
                    fontSize: "0.84rem",
                    fontWeight: 500,
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  style={{
                    padding: "0.6rem 1.4rem",
                    background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
                    border: "none",
                    borderRadius: "8px",
                    color: "#ffffff",
                    fontWeight: 700,
                    cursor: "pointer",
                    fontSize: "0.84rem",
                    boxShadow: "0 2px 8px color-mix(in srgb, var(--accent-saffron) 35%, transparent)",
                  }}
                >
                  {saving ? "Confirming..." : "Confirm Reservation"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── 7. Modal: View Booking Information Breakdown ────── */}
      {viewingReservation && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: reservationModalColors.overlay,
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: "1rem",
          }}
        >
          <div
            style={{
              background: reservationModalColors.surface,
              border: `1px solid ${reservationModalColors.border}`,
              borderRadius: "16px",
              width: "100%",
              maxWidth: "500px",
              boxShadow: reservationModalColors.shadow,
              overflow: "hidden",
              color: "var(--text-main)",
            }}
          >
            <div
              style={{
                padding: "1.1rem 1.4rem",
                background: reservationModalColors.header,
                borderBottom: `1px solid ${reservationModalColors.border}`,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <Calendar size={20} color="var(--accent-saffron)" />
                <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 700, color: reservationModalColors.text }}>
                  Reservation {viewingReservation.reservationId || viewingReservation.id}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setViewingReservation(null)}
                style={{ background: "transparent", border: "none", color: reservationModalColors.muted, cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "1.4rem", display: "flex", flexDirection: "column", gap: "1rem" }}>
              {/* Guest & Table Strip */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "0.75rem",
                  background: reservationModalColors.inset,
                  padding: "0.4rem 0.45rem",
                  borderRadius: "10px",
                  border: `1px solid ${reservationModalColors.border}`,
                }}
              >
                <div>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Guest Name</small>
                  <div style={{ fontWeight: 700, color: reservationModalColors.text, fontSize: "0.95rem" }}>
                    {viewingReservation.customerName || "Guest"}
                  </div>
                </div>
                <div>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Contact Phone</small>
                  <div style={{ color: reservationModalColors.text, fontSize: "0.9rem" }}>
                    {viewingReservation.phone || viewingReservation.customerPhone || "—"}
                  </div>
                </div>
                <div>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Assigned Table</small>
                  <div style={{ fontWeight: 650, color: "var(--accent-saffron)", fontSize: "0.9rem" }}>
                    {viewingReservation.tableName || `Table ${viewingReservation.tableId}`}
                  </div>
                </div>
                <div>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Guest Count</small>
                  <div style={{ fontWeight: 650, color: reservationModalColors.text, fontSize: "0.9rem" }}>
                    {viewingReservation.guestsCount || 2} Persons
                  </div>
                </div>
              </div>

              {/* Timing & Advance Paid */}
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: "0.75rem",
                }}
              >
                <div>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Date & Time</small>
                  <div style={{ color: reservationModalColors.text, fontWeight: 600 }}>
                    {viewingReservation.reservationDate || viewingReservation.date} at {viewingReservation.reservationTime || viewingReservation.time}
                  </div>
                </div>
                <div>
                  <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Advance Paid</small>
                  <div style={{ color: "#10b981", fontWeight: 700 }}>
                    ₹ {Number(viewingReservation.advanceAmount || 0).toFixed(2)}
                  </div>
                </div>
              </div>

              {/* Special Requests */}
              <div>
                <small style={{ color: reservationModalColors.muted, fontSize: "0.72rem" }}>Special Requests & Notes</small>
                <div
                  style={{
                    background: reservationModalColors.inset,
                    padding: "0.6rem 0.85rem",
                    borderRadius: "8px",
                    border: `1px solid ${reservationModalColors.border}`,
                    color: reservationModalColors.notes,
                    fontSize: "0.82rem",
                    marginTop: "0.25rem",
                  }}
                >
                  {viewingReservation.notes || "No special requests mentioned."}
                </div>
              </div>

              {/* Action Buttons */}
              <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap", marginTop: "0.5rem" }}>
                <button
                  type="button"
                  onClick={() => {
                    const r = viewingReservation;
                    setViewingReservation(null);
                    setPrintReceiptReservation(r);
                  }}
                  style={{ flex: 1, padding: "0.55rem", borderRadius: "8px", border: "1px solid var(--accent-saffron)", background: "color-mix(in srgb, var(--accent-saffron) 15%, transparent)", color: "var(--accent-saffron)", fontWeight: 700, cursor: "pointer", fontSize: "0.8rem", display: "flex", alignItems: "center", justifyContent: "center", gap: "0.4rem" }}
                >
                  <ReceiptIcon size={14} />
                  <span>View / Print Bill</span>
                </button>
                {viewingReservation.status !== "confirmed" && (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(viewingReservation.reservationId || viewingReservation.id, "confirmed")}
                    style={{ flex: 1, padding: "0.55rem", borderRadius: "8px", border: "none", background: "rgba(16, 185, 129, 0.2)", color: "#10b981", fontWeight: 700, cursor: "pointer", fontSize: "0.8rem" }}
                  >
                    Confirm Booking
                  </button>
                )}
                {viewingReservation.status !== "seated" && (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(viewingReservation.reservationId || viewingReservation.id, "seated")}
                    style={{ flex: 1, padding: "0.55rem", borderRadius: "8px", border: "none", background: "rgba(59, 130, 246, 0.2)", color: "#3b82f6", fontWeight: 700, cursor: "pointer", fontSize: "0.8rem" }}
                  >
                    Seat Guests
                  </button>
                )}
                {viewingReservation.status !== "completed" && (
                  <button
                    type="button"
                    onClick={() => handleStatusUpdate(viewingReservation.reservationId || viewingReservation.id, "completed")}
                    style={{ flex: 1, padding: "0.55rem", borderRadius: "8px", border: "none", background: "rgba(5, 150, 105, 0.2)", color: "#059669", fontWeight: 700, cursor: "pointer", fontSize: "0.8rem" }}
                  >
                    Complete Visit
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── 8. MODAL 3: Tax Invoice & Bill Print (ReceiptModal - Matches Image 5) ── */}
      {receiptTableData && (
        <ReceiptModal
          table={receiptTableData}
          restaurantSettings={{
            restaurantName: restaurantName && !/bhanu|avsr/i.test(restaurantName) ? restaurantName : "The Rustic Spin",
            tagline: "Restaurant Management & Fine Dining",
            address: "Main Road, Near Tech Park, Hyderabad, India",
            phone: "+91 98450 12345",
            gstin: "36AABCA1234F1Z5",
            ...restaurantSettings,
          }}
          onClose={() => setPrintReceiptReservation(null)}
        />
      )}
    </div>
  );
}
