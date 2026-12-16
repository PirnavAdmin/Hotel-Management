import React, { useState, useEffect, useMemo, useCallback } from "react";
import {
  Smartphone,
  Search,
  Calendar,
  Eye,
  Printer,
  Download,
  IndianRupee,
  Clock,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  CreditCard,
  Banknote,
  QrCode,
  FileText,
  Filter,
  ShieldCheck,
  X,
  User,
  Phone,
  Bell,
} from "lucide-react";
import { formatCurrency } from "../utils/formatCurrency";
import { ReceiptModal } from "../user/ReceiptModal";
import { SelfServicePreviewModal } from "../user/SelfServicePreviewModal";
import {
  formatInvoiceNumber,
  isSelfServiceOrder,
  parseOrderToYMD,
} from "../utils/orderDedupe";
import { requestInvoiceManagementRecords } from "../utils/liveInvoiceData";
import {
  apiGetAdminSelfServiceOrders,
  apiConfirmSelfServicePayment,
  apiUpdateSelfServiceOrderStatus,
} from "../api/orderApi";
import { subscribeToRealtimeEvents } from "../realtime/realtimeService";
import { parseJwt } from "../utils/auth";

const localDateInputValue = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const FULFILLMENT_OPTIONS = [
  "New",
  "Accepted",
  "Preparing",
  "Ready",
  "Completed",
  "Cancelled",
];

function extractPaymentRef(specialInstructions) {
  const text = String(specialInstructions || "");
  const match = text.match(/Payment Ref:\s*([^|]+)/i);
  return match && match[1] ? match[1].trim() : "";
}

function normalizeAdminSelfServiceRecord(record) {
  if (!record) return null;
  const orderId = record.orderId ?? record.id;
  const orderNumber = record.orderNumber || (orderId ? `ORD-${orderId}` : "");
  const invoiceNumber = record.invoiceNumber || record.invoiceNo || "";
  const items = (Array.isArray(record.items) ? record.items : []).map((item) => ({
    ...item,
    name: item.name || item.dishName || "Item",
    quantity: Number(item.quantity ?? 1) || 1,
    price: Number(item.unitPrice ?? item.price ?? 0) || 0,
    unitPrice: Number(item.unitPrice ?? item.price ?? 0) || 0,
    lineSubtotal:
      item.lineSubtotal != null
        ? Number(item.lineSubtotal)
        : (Number(item.unitPrice ?? item.price ?? 0) || 0) * (Number(item.quantity ?? 1) || 1),
  }));

  const financials = record.financials || null;
  const grandTotal = Number(
    financials?.finalPayable ?? record.grandTotal ?? record.totalAmount ?? record.total ?? 0
  );
  const subtotal = Number(financials?.subtotal ?? record.subtotal ?? 0);
  const taxAmount = Number(financials?.taxAmount ?? record.taxAmount ?? 0);
  const discountAmount = Number(financials?.discountAmount ?? record.discountAmount ?? 0);
  const rawStatus = String(record.status || "").trim();
  const rawPayStatus = String(record.paymentStatus || "").trim();
  const normPay = rawPayStatus.toLowerCase();
  const normStat = rawStatus.toLowerCase();
  const isCancelled = normStat === "cancelled" || normStat === "canceled" || normStat === "void" || normStat === "voided";
  const isPaid = !isCancelled && (normPay === "paid" || normStat === "settled" || normStat === "completed");

  return {
    ...record,
    id: orderId ?? record.invoiceId,
    orderId,
    orderNumber,
    invoiceId: record.invoiceId ?? null,
    invoiceNumber,
    invoiceNo: invoiceNumber,
    tableName: "Self Service",
    name: "Self Service",
    section: "Self Service Kiosk",
    server: "Self Service Kiosk",
    orderType: record.orderType || "SelfService",
    isSelfService: true,
    items,
    financials,
    subtotal,
    taxAmount,
    discountAmount,
    grandTotal,
    totalAmount: grandTotal,
    paymentMethod: record.paymentMethod || record.paymentMode || "UPI",
    paymentStatus: isPaid ? "Paid" : isCancelled ? "Cancelled" : rawPayStatus || "Pending",
    status: rawStatus || (isPaid ? "Settled" : isCancelled ? "Cancelled" : "PendingPayment"),
    fulfillmentStatus: record.fulfillmentStatus || (isCancelled ? "Cancelled" : isPaid ? "Accepted" : "New"),
    isPaid,
    settled: isPaid,
    settledAt: isPaid ? (record.settledAt || record.updatedAt || record.createdAt || null) : null,
    isCancelled,
    date: record.createdAt || record.date || record.updatedAt || "",
    orderTime: record.createdAt || record.date || "",
    createdAt: record.createdAt || record.date || "",
  };
}

export function AdminSelfService({
  restaurantName = "The Rustic Spin",
  restaurantSettings = {},
  restaurantLogo = "",
  currentSession = null,
}) {
  const [orders, setOrders] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [dateFilter, setDateFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all"); // 'all' | 'pending' | 'paid' | 'cancelled'
  const [selectedReceipt, setSelectedReceipt] = useState(null);
  const [previewOrder, setPreviewOrder] = useState(null);
  const [detailOrder, setDetailOrder] = useState(null);
  const [confirmModalOrder, setConfirmModalOrder] = useState(null);
  const [confirmMethod, setConfirmMethod] = useState("UPI");
  const [confirmAmount, setConfirmAmount] = useState("");
  const [confirmRef, setConfirmRef] = useState("");
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState("");
  const [actionFeedback, setActionFeedback] = useState(null);
  const [updatingStatusOrderId, setUpdatingStatusOrderId] = useState(null);
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 10;

  const resolvedBranchId = useMemo(() => {
    let tokenClaims = null;
    try {
      const token = localStorage.getItem("avsr_jwt_token") || localStorage.getItem("token");
      if (token) tokenClaims = parseJwt(token);
    } catch {}
    const candidates = [
      restaurantSettings?.branchId,
      restaurantSettings?.BranchId,
      currentSession?.branchId,
      currentSession?.branch_id,
      tokenClaims?.branchId,
      tokenClaims?.branch_id,
    ];
    for (const c of candidates) {
      if (c == null) continue;
      const num = Number(String(c).replace(/restaurant_/gi, "").trim());
      if (Number.isFinite(num) && num > 0) return num;
    }
    return null;
  }, [restaurantSettings?.branchId, restaurantSettings?.BranchId, currentSession]);

  const fetchOrders = useCallback(async () => {
    setIsRefreshing(true);
    setLoadError("");
    try {
      const [ssRes, invRes] = await Promise.all([
        apiGetAdminSelfServiceOrders({}, resolvedBranchId).catch((err) => ({
          success: false,
          error: err?.message,
        })),
        requestInvoiceManagementRecords().catch(() => ({ records: [], error: "" })),
      ]);

      const ssRaw = ssRes?.success
        ? Array.isArray(ssRes.data?.data)
          ? ssRes.data.data
          : Array.isArray(ssRes.data)
            ? ssRes.data
            : []
        : [];
      const invRaw = (Array.isArray(invRes?.records) ? invRes.records : []).filter(isSelfServiceOrder);

      const byOrderKey = new Map();
      for (const raw of ssRaw) {
        const norm = normalizeAdminSelfServiceRecord(raw);
        if (!norm) continue;
        const key = norm.orderId != null ? `id:${norm.orderId}` : `num:${norm.orderNumber}`;
        byOrderKey.set(key, norm);
      }

      for (const inv of invRaw) {
        const normInv = normalizeAdminSelfServiceRecord(inv);
        if (!normInv) continue;
        const key = normInv.orderId != null ? `id:${normInv.orderId}` : `num:${normInv.orderNumber}`;
        const existing = byOrderKey.get(key);
        if (!existing) {
          byOrderKey.set(key, normInv);
        } else {
          byOrderKey.set(key, {
            ...existing,
            invoiceId: existing.invoiceId || normInv.invoiceId,
            invoiceNumber: existing.invoiceNumber || normInv.invoiceNumber,
            invoiceNo: existing.invoiceNo || normInv.invoiceNo,
            paymentMethod: existing.paymentMethod || normInv.paymentMethod,
          });
        }
      }

      const merged = Array.from(byOrderKey.values()).sort((a, b) => {
        const ta = new Date(a.createdAt || a.date || 0).getTime() || 0;
        const tb = new Date(b.createdAt || b.date || 0).getTime() || 0;
        return tb - ta;
      });

      if (!ssRes?.success && merged.length === 0) {
        setLoadError(ssRes?.error || "Could not load self service orders from server.");
      }
      setOrders(merged);
    } catch (err) {
      console.warn("Could not load self service records:", err);
      setLoadError(err?.message || "Could not load self service orders.");
      setOrders([]);
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [resolvedBranchId]);

  useEffect(() => {
    fetchOrders();

    const handleUpdate = () => {
      fetchOrders();
    };

    window.addEventListener("avsr-orders-updated", handleUpdate);
    window.addEventListener("avsr-invoices-updated", handleUpdate);
    const unsubscribe = subscribeToRealtimeEvents(({ name }) => {
      if (
        name.includes("Order") ||
        name.includes("Invoice") ||
        name.includes("SelfService") ||
        name.startsWith("selfservice:") ||
        name.startsWith("order:") ||
        name.startsWith("invoice:")
      ) {
        fetchOrders();
      }
    });

    return () => {
      window.removeEventListener("avsr-orders-updated", handleUpdate);
      window.removeEventListener("avsr-invoices-updated", handleUpdate);
      unsubscribe();
    };
  }, [fetchOrders]);

  const openConfirmPaymentModal = (order) => {
    const methodUpper = String(order?.paymentMethod || "UPI").trim().toUpperCase();
    const mappedMethod = methodUpper.includes("CASH")
      ? "CASH"
      : methodUpper.includes("CARD")
        ? "CARD"
        : "UPI";
    setConfirmModalOrder(order);
    setConfirmMethod(mappedMethod);
    setConfirmAmount(String(Number(order?.grandTotal ?? order?.totalAmount ?? 0).toFixed(2)));
    setConfirmRef(extractPaymentRef(order?.specialInstructions));
    setConfirmError("");
  };

  const handleConfirmPaymentSubmit = async (e) => {
    e?.preventDefault();
    if (!confirmModalOrder || confirmSubmitting) return;
    const orderId = confirmModalOrder.orderId ?? confirmModalOrder.id;
    const numericAmount = Number(confirmAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setConfirmError("Enter a valid payment amount.");
      return;
    }

    setConfirmSubmitting(true);
    setConfirmError("");
    try {
      const res = await apiConfirmSelfServicePayment(
        orderId,
        {
          paymentMethod: confirmMethod,
          amount: numericAmount,
          transactionReference: confirmRef.trim() || undefined,
        },
        confirmModalOrder.branchId || resolvedBranchId
      );

      if (res?.success) {
        const updated = res.data?.data ?? res.data;
        const normUpdated = normalizeAdminSelfServiceRecord(updated);
        setActionFeedback({
          type: "success",
          text: `Payment confirmed for #${confirmModalOrder.orderNumber}${normUpdated?.invoiceNumber ? ` — Official Invoice ${normUpdated.invoiceNumber} issued.` : "."}`,
        });
        setConfirmModalOrder(null);
        await fetchOrders();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("avsr-orders-updated"));
          window.dispatchEvent(new CustomEvent("avsr-invoices-updated"));
        }
      } else {
        setConfirmError(res?.error || "Failed to confirm payment.");
      }
    } catch (err) {
      setConfirmError(err?.message || "Failed to confirm payment.");
    } finally {
      setConfirmSubmitting(false);
    }
  };

  const handleStatusChange = async (order, nextStatus) => {
    const orderId = order?.orderId ?? order?.id;
    if (!orderId || !nextStatus) return;
    setUpdatingStatusOrderId(orderId);
    try {
      const res = await apiUpdateSelfServiceOrderStatus(
        orderId,
        nextStatus,
        "",
        order.branchId || resolvedBranchId
      );
      if (res?.success) {
        setActionFeedback({
          type: "success",
          text: `Order #${order.orderNumber} updated to ${nextStatus}.`,
        });
        await fetchOrders();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("avsr-orders-updated"));
        }
      } else {
        setActionFeedback({
          type: "error",
          text: res?.error || "Could not update order status.",
        });
      }
    } catch (err) {
      setActionFeedback({
        type: "error",
        text: err?.message || "Could not update order status.",
      });
    } finally {
      setUpdatingStatusOrderId(null);
    }
  };

  const todayStr = localDateInputValue();

  // Filtered orders
  const filteredOrders = useMemo(() => {
    return orders.filter((order) => {
      if (dateFilter === "today") {
        const orderYmd = parseOrderToYMD(order);
        if (orderYmd !== todayStr) return false;
      }

      if (statusFilter !== "all") {
        if (statusFilter === "paid" && !order.isPaid) return false;
        if (statusFilter === "pending" && (order.isPaid || order.isCancelled)) return false;
        if (statusFilter === "cancelled" && !order.isCancelled) return false;
      }

      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase().trim();
        const invNo = String(order.invoiceNumber || order.invoiceNo || "").toLowerCase();
        const ordNo = String(order.orderNumber || order.orderId || order.id || "").toLowerCase();
        const cust = String(order.customerName || "").toLowerCase();
        const phone = String(order.customerPhone || "").toLowerCase();
        const itemsStr = (order.items || []).map((i) => i.name).join(" ").toLowerCase();
        if (!invNo.includes(q) && !ordNo.includes(q) && !cust.includes(q) && !phone.includes(q) && !itemsStr.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [orders, dateFilter, statusFilter, searchTerm, todayStr]);

  // Metrics
  const nonCancelledOrders = orders.filter((o) => !o.isCancelled);
  const paidOrders = nonCancelledOrders.filter((o) => o.isPaid);
  const pendingOrders = nonCancelledOrders.filter((o) => !o.isPaid);
  const totalOrders = orders.length;
  const totalRevenue = paidOrders.reduce((sum, o) => sum + Number(o.grandTotal || o.totalAmount || 0), 0);
  const pendingValue = pendingOrders.reduce((sum, o) => sum + Number(o.grandTotal || o.totalAmount || 0), 0);
  const todayRevenue = paidOrders
    .filter((o) => parseOrderToYMD(o) === todayStr)
    .reduce((sum, o) => sum + Number(o.grandTotal || o.totalAmount || 0), 0);
  const paidOrdersCount = paidOrders.length;
  const pendingOrdersCount = pendingOrders.length;
  const avgOrderValue = paidOrdersCount > 0 ? totalRevenue / paidOrdersCount : 0;

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredOrders.length / itemsPerPage));
  const safePage = Math.min(currentPage, totalPages);
  const paginatedOrders = filteredOrders.slice((safePage - 1) * itemsPerPage, safePage * itemsPerPage);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "1.15rem", padding: "1.25rem", color: "var(--text-main)" }}>
      {/* 1. Header Banner */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-card)",
          borderRadius: "16px",
          padding: "1.25rem 1.5rem",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: "1rem",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: "0.85rem" }}>
          <div
            style={{
              width: "44px",
              height: "44px",
              borderRadius: "12px",
              background: "linear-gradient(135deg, var(--info, #38bdf8), #0284c7)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "#ffffff",
              boxShadow: "0 4px 14px rgba(56, 189, 248, 0.35)",
            }}
          >
            <Smartphone size={22} />
          </div>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
              <h2 style={{ fontSize: "1.25rem", fontWeight: 850, margin: 0, color: "var(--text-main)" }}>
                Self Service Orders
              </h2>
              <span
                style={{
                  fontSize: "0.72rem",
                  fontWeight: 800,
                  background: "rgba(56, 189, 248, 0.15)",
                  color: "var(--info, #38bdf8)",
                  padding: "2px 8px",
                  borderRadius: "12px",
                  border: "1px solid rgba(56, 189, 248, 0.35)",
                }}
              >
                {filteredOrders.length} orders
              </span>
              {pendingOrdersCount > 0 && (
                <span
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    background: "rgba(245, 158, 11, 0.16)",
                    color: "#f59e0b",
                    padding: "2px 8px",
                    borderRadius: "12px",
                    border: "1px solid rgba(245, 158, 11, 0.4)",
                  }}
                >
                  {pendingOrdersCount} awaiting verification
                </span>
              )}
            </div>
            <p style={{ fontSize: "0.76rem", color: "var(--text-muted)", margin: "2px 0 0" }}>
              Monitor live kiosk orders, verify UPI/Counter/Card payments, issue official invoices, and update fulfillment
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={fetchOrders}
          disabled={isLoading || isRefreshing}
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: "0.45rem",
            padding: "0.5rem 0.95rem",
            borderRadius: "9px",
            border: "1px solid var(--border-card)",
            background: "var(--bg-tertiary)",
            color: "var(--text-main)",
            fontSize: "0.78rem",
            fontWeight: 700,
            cursor: "pointer",
          }}
        >
          <RefreshCw size={14} style={{ animation: isRefreshing ? "spin 1s linear infinite" : "none" }} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Pending Verification Alert Banner */}
      {pendingOrdersCount > 0 && (
        <div
          style={{
            padding: "0.85rem 1.15rem",
            borderRadius: "12px",
            background: "linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(245, 158, 11, 0.04))",
            border: "1.5px solid rgba(245, 158, 11, 0.45)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "0.75rem",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            <Bell size={18} color="#f59e0b" />
            <div style={{ fontSize: "0.82rem" }}>
              <strong>{pendingOrdersCount} Self-Service {pendingOrdersCount === 1 ? "order" : "orders"} awaiting payment confirmation</strong>{" "}
              <span style={{ color: "var(--text-muted)" }}>
                ({formatCurrency(pendingValue)} pending). Click <strong>Confirm Payment</strong> on any row to verify and issue the official invoice.
              </span>
            </div>
          </div>
          {statusFilter !== "pending" && (
            <button
              type="button"
              onClick={() => {
                setStatusFilter("pending");
                setCurrentPage(1);
              }}
              style={{
                padding: "0.4rem 0.85rem",
                borderRadius: "8px",
                border: "1px solid #f59e0b",
                background: "#f59e0b",
                color: "#111827",
                fontSize: "0.75rem",
                fontWeight: 800,
                cursor: "pointer",
              }}
            >
              Show Pending ({pendingOrdersCount})
            </button>
          )}
        </div>
      )}

      {/* Feedback Banner */}
      {actionFeedback && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "10px",
            background: actionFeedback.type === "error" ? "rgba(239, 68, 68, 0.12)" : "rgba(16, 185, 129, 0.12)",
            border: actionFeedback.type === "error" ? "1px solid rgba(239, 68, 68, 0.35)" : "1px solid rgba(16, 185, 129, 0.35)",
            color: actionFeedback.type === "error" ? "#dc2626" : "#16a34a",
            fontSize: "0.8rem",
            fontWeight: 700,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <span>{actionFeedback.text}</span>
          <button
            type="button"
            onClick={() => setActionFeedback(null)}
            style={{ background: "none", border: "none", color: "inherit", cursor: "pointer" }}
          >
            <X size={15} />
          </button>
        </div>
      )}

      {loadError && (
        <div
          style={{
            padding: "0.75rem 1rem",
            borderRadius: "10px",
            background: "rgba(239, 68, 68, 0.1)",
            border: "1px solid rgba(239, 68, 68, 0.35)",
            color: "#dc2626",
            fontSize: "0.8rem",
            fontWeight: 650,
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <AlertCircle size={16} />
          <span>{loadError}</span>
        </div>
      )}

      {/* 2. Operational KPI Cards */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: "0.85rem",
        }}
      >
        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "12px",
            padding: "1rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: "0.7rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
              Total Self Service Orders
            </div>
            <div style={{ fontSize: "1.4rem", fontWeight: 850, color: "var(--text-main)", marginTop: "2px" }}>
              {totalOrders}
            </div>
            <div style={{ fontSize: "0.68rem", color: "var(--text-dim)", marginTop: "2px" }}>
              {pendingOrdersCount} awaiting payment
            </div>
          </div>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "rgba(56, 189, 248, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--info, #38bdf8)",
            }}
          >
            <Smartphone size={20} />
          </div>
        </div>

        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "12px",
            padding: "1rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: "0.7rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
              Settled Revenue
            </div>
            <div style={{ fontSize: "1.4rem", fontWeight: 850, color: "var(--accent-amber-light)", marginTop: "2px" }}>
              {formatCurrency(totalRevenue)}
            </div>
            <div style={{ fontSize: "0.68rem", color: "var(--text-dim)", marginTop: "2px" }}>
              Today: {formatCurrency(todayRevenue)}
            </div>
          </div>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--accent-amber)",
            }}
          >
            <IndianRupee size={20} />
          </div>
        </div>

        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "12px",
            padding: "1rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: "0.7rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
              Paid / Pending
            </div>
            <div style={{ fontSize: "1.4rem", fontWeight: 850, color: "var(--success)", marginTop: "2px" }}>
              {paidOrdersCount} <span style={{ fontSize: "0.95rem", color: "#f59e0b" }}>/ {pendingOrdersCount}</span>
            </div>
            <div style={{ fontSize: "0.68rem", color: "var(--text-dim)", marginTop: "2px" }}>
              Pending value: {formatCurrency(pendingValue)}
            </div>
          </div>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "rgba(16, 185, 129, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--success)",
            }}
          >
            <CheckCircle2 size={20} />
          </div>
        </div>

        <div
          style={{
            background: "var(--bg-card)",
            border: "1px solid var(--border-card)",
            borderRadius: "12px",
            padding: "1rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: "0.7rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase" }}>
              Avg. Paid Order Value
            </div>
            <div style={{ fontSize: "1.4rem", fontWeight: 850, color: "var(--text-main)", marginTop: "2px" }}>
              {formatCurrency(avgOrderValue)}
            </div>
            <div style={{ fontSize: "0.68rem", color: "var(--text-dim)", marginTop: "2px" }}>
              Per settled transaction
            </div>
          </div>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "rgba(99, 102, 241, 0.15)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              color: "var(--accent-indigo)",
            }}
          >
            <FileText size={20} />
          </div>
        </div>
      </div>

      {/* 3. Filter Bar & Search */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: "0.85rem",
          flexWrap: "wrap",
          padding: "0.85rem",
          background: "var(--bg-secondary)",
          border: "1px solid var(--border-subtle)",
          borderRadius: "12px",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.45rem",
            padding: "0 0.75rem",
            height: "38px",
            background: "var(--bg-tertiary)",
            border: "1px solid var(--border-card)",
            borderRadius: "8px",
            flex: "1 1 240px",
            maxWidth: "380px",
          }}
        >
          <Search size={15} color="var(--text-muted)" />
          <input
            type="text"
            placeholder="Search order #, invoice #, customer, dish..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              width: "100%",
              border: "none",
              background: "transparent",
              outline: "none",
              color: "var(--text-main)",
              fontSize: "0.8rem",
            }}
          />
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          <Calendar size={15} color="var(--accent-amber)" />
          <select
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              height: "38px",
              padding: "0 0.75rem",
              borderRadius: "8px",
              border: "1px solid var(--border-card)",
              background: "var(--bg-tertiary)",
              color: "var(--text-main)",
              fontSize: "0.78rem",
              fontWeight: 700,
            }}
          >
            <option value="all">All Dates</option>
            <option value="today">Today Only</option>
          </select>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
          <Filter size={15} color="var(--accent-amber)" />
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setCurrentPage(1);
            }}
            style={{
              height: "38px",
              padding: "0 0.75rem",
              borderRadius: "8px",
              border: "1px solid var(--border-card)",
              background: "var(--bg-tertiary)",
              color: "var(--text-main)",
              fontSize: "0.78rem",
              fontWeight: 700,
            }}
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending Verification</option>
            <option value="paid">Paid &amp; Settled</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
      </div>

      {/* 4. Self Service Orders Table */}
      <div
        style={{
          background: "var(--bg-card)",
          border: "1px solid var(--border-card)",
          borderRadius: "14px",
          overflow: "hidden",
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: "0.78rem" }}>
            <thead>
              <tr style={{ background: "var(--bg-tertiary)", borderBottom: "1px solid var(--border-subtle)", color: "var(--text-muted)", fontSize: "0.72rem", fontWeight: 800 }}>
                <th style={{ padding: "0.75rem 1rem" }}>Invoice / Order #</th>
                <th style={{ padding: "0.75rem 1rem" }}>Customer</th>
                <th style={{ padding: "0.75rem 1rem" }}>Date &amp; Time</th>
                <th style={{ padding: "0.75rem 1rem" }}>Items</th>
                <th style={{ padding: "0.75rem 1rem" }}>Amount</th>
                <th style={{ padding: "0.75rem 1rem" }}>Method</th>
                <th style={{ padding: "0.75rem 1rem" }}>Payment</th>
                <th style={{ padding: "0.75rem 1rem" }}>Fulfillment</th>
                <th style={{ padding: "0.75rem 1rem", textAlign: "center" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {paginatedOrders.map((order, idx) => {
                const invoiceNo = order.invoiceNumber || order.invoiceNo || (order.isPaid ? formatInvoiceNumber(order) : "");
                const orderNo = order.orderNumber || order.orderId || order.id || `SS-${idx + 1}`;
                const itemsCount = (order.items || []).reduce((sum, i) => sum + Number(i.quantity || 1), 0);
                const rawMethod = String(order.paymentMethod || order.paymentMode || "UPI").toUpperCase();
                const totalAmt = Number(order.grandTotal ?? order.totalAmount ?? order.total ?? 0);
                const dateStr = order.date || order.createdAt ? new Date(order.date || order.createdAt).toLocaleString("en-IN") : "—";
                const orderId = order.orderId ?? order.id;

                return (
                  <tr
                    key={orderId || invoiceNo || idx}
                    style={{ borderBottom: "1px solid var(--border-subtle)", transition: "background 0.15s ease" }}
                    onMouseEnter={(e) => (e.currentTarget.style.background = "var(--bg-tertiary)")}
                    onMouseLeave={(e) => (e.currentTarget.style.background = "transparent")}
                  >
                    <td style={{ padding: "0.75rem 1rem" }}>
                      <div style={{ fontWeight: 800, color: "var(--accent-amber-light)" }}>#{orderNo}</div>
                      <div style={{ fontSize: "0.69rem", fontFamily: "monospace", color: invoiceNo ? "var(--success)" : "var(--text-muted)", marginTop: "2px" }}>
                        {invoiceNo || "Pending Invoice"}
                      </div>
                    </td>

                    <td style={{ padding: "0.75rem 1rem" }}>
                      <div style={{ fontWeight: 700, color: "var(--text-main)" }}>
                        {order.customerName || "Kiosk Guest"}
                      </div>
                      {order.customerPhone && (
                        <div style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}>{order.customerPhone}</div>
                      )}
                    </td>

                    <td style={{ padding: "0.75rem 1rem", color: "var(--text-muted)", whiteSpace: "nowrap" }}>
                      {dateStr}
                    </td>

                    <td style={{ padding: "0.75rem 1rem" }}>
                      <span style={{ fontWeight: 750, color: "var(--text-main)" }}>
                        {itemsCount} {itemsCount === 1 ? "item" : "items"}
                      </span>
                      <div
                        style={{
                          fontSize: "0.68rem",
                          color: "var(--text-muted)",
                          maxWidth: "170px",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                        title={(order.items || []).map((i) => `${i.name} (x${i.quantity})`).join(", ")}
                      >
                        {(order.items || []).map((i) => i.name).filter(Boolean).join(", ") || "—"}
                      </div>
                    </td>

                    <td style={{ padding: "0.75rem 1rem", fontWeight: 850, color: "var(--accent-amber-light)", fontSize: "0.85rem" }}>
                      {formatCurrency(totalAmt)}
                    </td>

                    <td style={{ padding: "0.75rem 1rem" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "2px 8px",
                          borderRadius: "20px",
                          fontSize: "0.68rem",
                          fontWeight: 800,
                          background: rawMethod.includes("UPI")
                            ? "rgba(56, 189, 248, 0.15)"
                            : rawMethod.includes("CARD")
                              ? "rgba(99, 102, 241, 0.15)"
                              : "rgba(16, 185, 129, 0.15)",
                          color: rawMethod.includes("UPI")
                            ? "var(--info, #38bdf8)"
                            : rawMethod.includes("CARD")
                              ? "var(--accent-indigo)"
                              : "var(--success)",
                          border: `1px solid ${
                            rawMethod.includes("UPI")
                              ? "rgba(56, 189, 248, 0.3)"
                              : rawMethod.includes("CARD")
                                ? "rgba(99, 102, 241, 0.3)"
                                : "rgba(16, 185, 129, 0.3)"
                          }`,
                        }}
                      >
                        {rawMethod.includes("CARD") ? (
                          <CreditCard size={10} />
                        ) : rawMethod.includes("CASH") ? (
                          <Banknote size={10} />
                        ) : (
                          <QrCode size={10} />
                        )}
                        <span>{rawMethod}</span>
                      </span>
                    </td>

                    <td style={{ padding: "0.75rem 1rem" }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: "4px",
                          padding: "2px 8px",
                          borderRadius: "20px",
                          fontSize: "0.68rem",
                          fontWeight: 800,
                          background: order.isPaid
                            ? "rgba(16, 185, 129, 0.15)"
                            : order.isCancelled
                              ? "rgba(239, 68, 68, 0.15)"
                              : "rgba(245, 158, 11, 0.15)",
                          color: order.isPaid ? "var(--success)" : order.isCancelled ? "var(--danger)" : "#f59e0b",
                          border: order.isPaid
                            ? "1px solid rgba(16, 185, 129, 0.35)"
                            : order.isCancelled
                              ? "1px solid rgba(239, 68, 68, 0.35)"
                              : "1px solid rgba(245, 158, 11, 0.4)",
                          textTransform: "uppercase",
                        }}
                      >
                        {order.isPaid ? <CheckCircle2 size={10} /> : order.isCancelled ? <AlertCircle size={10} /> : <Clock size={10} />}
                        <span>{order.isPaid ? "Paid" : order.isCancelled ? "Cancelled" : "Pending"}</span>
                      </span>
                    </td>

                    <td style={{ padding: "0.75rem 1rem" }}>
                      <select
                        value={order.fulfillmentStatus || "New"}
                        disabled={updatingStatusOrderId === orderId || order.isCancelled}
                        onChange={(e) => handleStatusChange(order, e.target.value)}
                        style={{
                          padding: "4px 8px",
                          borderRadius: "6px",
                          border: "1px solid var(--border-card)",
                          background: "var(--bg-tertiary)",
                          color: "var(--text-main)",
                          fontSize: "0.72rem",
                          fontWeight: 700,
                          cursor: order.isCancelled ? "not-allowed" : "pointer",
                        }}
                      >
                        {FULFILLMENT_OPTIONS.map((opt) => (
                          <option
                            key={opt}
                            value={opt}
                            disabled={opt === "Cancelled" && order.isPaid}
                          >
                            {opt}
                          </option>
                        ))}
                      </select>
                    </td>

                    <td style={{ padding: "0.75rem 1rem", textAlign: "center" }}>
                      <div style={{ display: "inline-flex", gap: "0.35rem", justifyContent: "center", flexWrap: "wrap" }}>
                        {!order.isPaid && !order.isCancelled && (
                          <button
                            type="button"
                            onClick={() => openConfirmPaymentModal(order)}
                            title="Verify payment & issue official invoice"
                            style={{
                              background: "rgba(16, 185, 129, 0.16)",
                              border: "1px solid var(--success)",
                              color: "var(--success)",
                              borderRadius: "6px",
                              padding: "4px 9px",
                              fontSize: "0.72rem",
                              fontWeight: 800,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "4px",
                            }}
                          >
                            <ShieldCheck size={12} />
                            <span>Confirm Payment</span>
                          </button>
                        )}

                        {order.isPaid &&
                          String(order.fulfillmentStatus || "").toLowerCase() === "ready" && (
                            <button
                              type="button"
                              onClick={() => handleStatusChange(order, "Completed")}
                              disabled={updatingStatusOrderId === orderId}
                              title="Customer collected order at counter"
                              style={{
                                background: "rgba(56, 189, 248, 0.16)",
                                border: "1px solid #0284c7",
                                color: "#0284c7",
                                borderRadius: "6px",
                                padding: "4px 9px",
                                fontSize: "0.72rem",
                                fontWeight: 800,
                                cursor: "pointer",
                                display: "inline-flex",
                                alignItems: "center",
                                gap: "4px",
                              }}
                            >
                              <CheckCircle2 size={12} />
                              <span>Mark Collected</span>
                            </button>
                          )}

                        <button
                          type="button"
                          onClick={() => setDetailOrder(order)}
                          title="View Order Details"
                          style={{
                            background: "color-mix(in srgb, var(--accent-amber) 10%, transparent)",
                            border: "1px solid var(--accent-amber)",
                            color: "var(--accent-amber-light)",
                            borderRadius: "6px",
                            padding: "4px 8px",
                            fontSize: "0.72rem",
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "3px",
                          }}
                        >
                          <Eye size={12} />
                          <span>Details</span>
                        </button>

                        {order.isPaid ? (
                          <button
                            type="button"
                            onClick={() => setSelectedReceipt(order)}
                            title="View / Print / PDF Official Invoice"
                            style={{
                              background: "rgba(99, 102, 241, 0.12)",
                              border: "1px solid var(--accent-indigo)",
                              color: "var(--accent-indigo)",
                              borderRadius: "6px",
                              padding: "4px 8px",
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                            }}
                          >
                            <Printer size={12} />
                            <span>Invoice / PDF</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setPreviewOrder(order)}
                            title="Preview Proforma Order"
                            style={{
                              background: "var(--bg-tertiary)",
                              border: "1px solid var(--border-card)",
                              color: "var(--text-muted)",
                              borderRadius: "6px",
                              padding: "4px 8px",
                              fontSize: "0.72rem",
                              fontWeight: 700,
                              cursor: "pointer",
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "3px",
                            }}
                          >
                            <Download size={12} />
                            <span>Preview</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {paginatedOrders.length === 0 && (
                <tr>
                  <td colSpan={9} style={{ textAlign: "center", padding: "3rem 1rem", color: "var(--text-muted)" }}>
                    <Smartphone size={36} style={{ margin: "0 auto 0.5rem", opacity: 0.4 }} />
                    <div style={{ fontWeight: 700, color: "var(--text-main)", fontSize: "0.9rem" }}>
                      {isLoading ? "Loading Self Service orders..." : "No Self Service orders found"}
                    </div>
                    <div style={{ fontSize: "0.74rem", marginTop: "3px" }}>
                      Orders placed at the Self Service Kiosk (both pending &amp; paid) will appear here in real time.
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div
            style={{
              padding: "0.75rem 1rem",
              borderTop: "1px solid var(--border-subtle)",
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
            }}
          >
            <span style={{ fontSize: "0.74rem", color: "var(--text-muted)" }}>
              Page {safePage} of {totalPages} ({filteredOrders.length} total orders)
            </span>
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safePage === 1}
                style={{
                  padding: "4px 10px",
                  borderRadius: "6px",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-tertiary)",
                  color: "var(--text-main)",
                  cursor: safePage === 1 ? "not-allowed" : "pointer",
                  fontSize: "0.74rem",
                }}
              >
                Previous
              </button>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={safePage === totalPages}
                style={{
                  padding: "4px 10px",
                  borderRadius: "6px",
                  border: "1px solid var(--border-subtle)",
                  background: "var(--bg-tertiary)",
                  color: "var(--text-main)",
                  cursor: safePage === totalPages ? "not-allowed" : "pointer",
                  fontSize: "0.74rem",
                }}
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 5. Confirm Payment & Issue Official Invoice Popup Modal */}
      {confirmModalOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2500,
            padding: "1rem",
          }}
        >
          <form
            onSubmit={handleConfirmPaymentSubmit}
            style={{
              width: "100%",
              maxWidth: "480px",
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              borderRadius: "16px",
              overflow: "hidden",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div
              style={{
                padding: "1rem 1.25rem",
                borderBottom: "1px solid var(--border-subtle)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <ShieldCheck size={20} color="#16a34a" />
                <div>
                  <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>Confirm Self-Service Payment</h3>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                    Order #{confirmModalOrder.orderNumber}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmModalOrder(null)}
                style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "1.1rem 1.25rem", display: "flex", flexDirection: "column", gap: "0.9rem" }}>
              <div
                style={{
                  padding: "0.75rem 1rem",
                  borderRadius: "10px",
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: "0.78rem", color: "var(--text-muted)", fontWeight: 650 }}>Total Payable</span>
                <span style={{ fontSize: "1.35rem", fontWeight: 900, color: "var(--accent-amber-light)" }}>
                  {formatCurrency(confirmModalOrder.grandTotal)}
                </span>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, marginBottom: "0.35rem", color: "var(--text-muted)" }}>
                  Payment Method
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "0.5rem" }}>
                  {[
                    { id: "UPI", label: "UPI / QR" },
                    { id: "CASH", label: "Cash" },
                    { id: "CARD", label: "Card POS" },
                  ].map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setConfirmMethod(m.id)}
                      style={{
                        padding: "0.55rem",
                        borderRadius: "8px",
                        border: confirmMethod === m.id ? "1.5px solid var(--accent-amber)" : "1px solid var(--border-card)",
                        background: confirmMethod === m.id ? "color-mix(in srgb, var(--accent-amber) 14%, transparent)" : "var(--bg-tertiary)",
                        color: "var(--text-main)",
                        fontSize: "0.78rem",
                        fontWeight: 750,
                        cursor: "pointer",
                      }}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, marginBottom: "0.35rem", color: "var(--text-muted)" }}>
                  Confirmed Amount (₹)
                </label>
                <input
                  type="number"
                  step="0.01"
                  value={confirmAmount}
                  onChange={(e) => setConfirmAmount(e.target.value)}
                  required
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "0.55rem 0.75rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border-card)",
                    background: "var(--bg-tertiary)",
                    color: "var(--text-main)",
                    fontSize: "0.85rem",
                    fontWeight: 700,
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: "0.74rem", fontWeight: 700, marginBottom: "0.35rem", color: "var(--text-muted)" }}>
                  Transaction Reference / UTR (optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. UPI Ref / Card Auth Code"
                  value={confirmRef}
                  onChange={(e) => setConfirmRef(e.target.value)}
                  style={{
                    width: "100%",
                    boxSizing: "border-box",
                    padding: "0.55rem 0.75rem",
                    borderRadius: "8px",
                    border: "1px solid var(--border-card)",
                    background: "var(--bg-tertiary)",
                    color: "var(--text-main)",
                    fontSize: "0.82rem",
                  }}
                />
              </div>

              {confirmError && (
                <div
                  style={{
                    padding: "0.6rem 0.8rem",
                    borderRadius: "8px",
                    background: "rgba(239, 68, 68, 0.12)",
                    border: "1px solid rgba(239, 68, 68, 0.35)",
                    color: "#dc2626",
                    fontSize: "0.78rem",
                    fontWeight: 650,
                  }}
                >
                  {confirmError}
                </div>
              )}
            </div>

            <div
              style={{
                padding: "0.9rem 1.25rem",
                borderTop: "1px solid var(--border-subtle)",
                display: "flex",
                justifyContent: "flex-end",
                gap: "0.6rem",
              }}
            >
              <button
                type="button"
                onClick={() => setConfirmModalOrder(null)}
                disabled={confirmSubmitting}
                style={{
                  padding: "0.55rem 1rem",
                  borderRadius: "8px",
                  border: "1px solid var(--border-card)",
                  background: "var(--bg-tertiary)",
                  color: "var(--text-main)",
                  fontSize: "0.8rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={confirmSubmitting}
                style={{
                  padding: "0.55rem 1.15rem",
                  borderRadius: "8px",
                  border: "1px solid #16a34a",
                  background: "#16a34a",
                  color: "#ffffff",
                  fontSize: "0.8rem",
                  fontWeight: 800,
                  cursor: confirmSubmitting ? "wait" : "pointer",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.4rem",
                }}
              >
                <CheckCircle2 size={15} />
                <span>{confirmSubmitting ? "Confirming..." : "Confirm & Issue Official Invoice"}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 6. Order Details Popup Modal */}
      {detailOrder && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.65)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 2450,
            padding: "1rem",
          }}
        >
          <div
            style={{
              width: "100%",
              maxWidth: "520px",
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              borderRadius: "16px",
              overflow: "hidden",
              boxShadow: "var(--shadow-lg)",
            }}
          >
            <div
              style={{
                padding: "1rem 1.25rem",
                borderBottom: "1px solid var(--border-subtle)",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <div>
                <h3 style={{ margin: 0, fontSize: "1rem", fontWeight: 800 }}>
                  Self Service Order #{detailOrder.orderNumber}
                </h3>
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                  {detailOrder.invoiceNumber ? `Invoice: ${detailOrder.invoiceNumber}` : "Awaiting Official Invoice"}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "1.1rem 1.25rem", display: "flex", flexDirection: "column", gap: "0.85rem", maxHeight: "70vh", overflowY: "auto" }}>
              <div style={{ display: "flex", gap: "1rem", flexWrap: "wrap", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <User size={13} /> {detailOrder.customerName || "Kiosk Guest"}
                </span>
                {detailOrder.customerPhone && (
                  <span style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                    <Phone size={13} /> {detailOrder.customerPhone}
                  </span>
                )}
              </div>

              {detailOrder.specialInstructions && (
                <div style={{ padding: "0.6rem 0.8rem", borderRadius: "8px", background: "var(--bg-tertiary)", fontSize: "0.76rem" }}>
                  <strong>Notes / Ref:</strong> {detailOrder.specialInstructions}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                {(detailOrder.items || []).map((it, i) => (
                  <div
                    key={it.orderItemId || i}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      padding: "0.45rem 0.65rem",
                      borderRadius: "8px",
                      background: "var(--bg-tertiary)",
                      fontSize: "0.8rem",
                    }}
                  >
                    <span>
                      <strong>{it.name}</strong> × {it.quantity}
                    </span>
                    <span style={{ fontWeight: 750 }}>{formatCurrency(it.lineSubtotal)}</span>
                  </div>
                ))}
              </div>

              <div style={{ borderTop: "1px dashed var(--border-subtle)", paddingTop: "0.6rem", display: "flex", flexDirection: "column", gap: "0.3rem", fontSize: "0.8rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-muted)" }}>
                  <span>Subtotal</span>
                  <span>{formatCurrency(detailOrder.subtotal)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", color: "var(--text-muted)" }}>
                  <span>GST Tax</span>
                  <span>{formatCurrency(detailOrder.taxAmount)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 900, fontSize: "1rem", color: "var(--accent-amber-light)" }}>
                  <span>Total Payable</span>
                  <span>{formatCurrency(detailOrder.grandTotal)}</span>
                </div>
              </div>
            </div>

            <div style={{ padding: "0.85rem 1.25rem", borderTop: "1px solid var(--border-subtle)", display: "flex", justifyContent: "flex-end", gap: "0.5rem" }}>
              {!detailOrder.isPaid && !detailOrder.isCancelled && (
                <button
                  type="button"
                  onClick={() => {
                    const ord = detailOrder;
                    setDetailOrder(null);
                    openConfirmPaymentModal(ord);
                  }}
                  style={{
                    padding: "0.5rem 0.95rem",
                    borderRadius: "8px",
                    border: "1px solid #16a34a",
                    background: "#16a34a",
                    color: "#ffffff",
                    fontSize: "0.78rem",
                    fontWeight: 800,
                    cursor: "pointer",
                  }}
                >
                  Confirm Payment
                </button>
              )}
              <button
                type="button"
                onClick={() => setDetailOrder(null)}
                style={{
                  padding: "0.5rem 0.95rem",
                  borderRadius: "8px",
                  border: "1px solid var(--border-card)",
                  background: "var(--bg-tertiary)",
                  color: "var(--text-main)",
                  fontSize: "0.78rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 7. Proforma Preview Modal for Unpaid Orders */}
      {previewOrder && (
        <SelfServicePreviewModal
          order={previewOrder}
          restaurantSettings={restaurantSettings}
          onClose={() => setPreviewOrder(null)}
        />
      )}

      {/* 8. Official Receipt Modal for Paid Orders */}
      {selectedReceipt && (
        <ReceiptModal
          table={selectedReceipt}
          restaurantSettings={
            restaurantSettings?.restaurantName
              ? restaurantSettings
              : { ...restaurantSettings, restaurantName }
          }
          onClose={() => setSelectedReceipt(null)}
        />
      )}
    </div>
  );
}
