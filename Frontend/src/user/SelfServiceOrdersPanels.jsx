import React, { useMemo, useState } from "react";
import { SkeletonCard } from "../common/Skeletons";
import {
  AlertCircle,
  CheckCircle2,
  ChefHat,
  Clock,
  CreditCard,
  Eye,
  FileText,
  History,
  Package,
  PackageCheck,
  Phone,
  Printer,
  Receipt,
  RefreshCw,
  ShoppingBag,
  User,
  UtensilsCrossed,
  X,
  XCircle,
} from "lucide-react";
import { formatCurrency } from "../utils/formatCurrency";

export function normalizeSelfServiceOrder(raw) {
  if (!raw || typeof raw !== "object") return null;

  const orderId = Number(raw.orderId ?? raw.id ?? 0);
  const orderNumber =
    raw.orderNumber || (orderId > 0 ? `ORD-${orderId}` : "ORD-DRAFT");
  const status = String(raw.status || "Confirmed");
  const statusLower = status.toLowerCase();
  const paymentStatusRaw = String(
    raw.paymentStatus ||
      (statusLower === "settled" || raw.invoiceNumber || raw.invoiceId
        ? "Paid"
        : "Pending")
  );
  const isPaid = paymentStatusRaw.toLowerCase() === "paid";
  const fulfillmentRaw = String(raw.fulfillmentStatus || "New");
  const fulfillmentLower = fulfillmentRaw.toLowerCase();
  const isCancelled =
    statusLower === "cancelled" ||
    statusLower === "canceled" ||
    fulfillmentLower === "cancelled" ||
    fulfillmentLower === "canceled";
  const isCompleted =
    fulfillmentLower === "completed" ||
    fulfillmentLower === "pickedup" ||
    fulfillmentLower === "handedover";

  const items = Array.isArray(raw.items)
    ? raw.items.map((item) => {
        const qty = Number(item.quantity ?? item.qty ?? 1) || 1;
        const unitPrice = Number(item.unitPrice ?? item.price ?? 0);
        const lineTotal = Number(
          item.lineTotal ?? item.lineSubtotal ?? item.total ?? unitPrice * qty
        );
        return {
          id: item.id ?? item.orderItemId ?? item.menuItemId ?? null,
          menuItemId: item.menuItemId ?? item.id ?? null,
          dishName: item.dishName || item.name || "Dish",
          quantity: qty,
          unitPrice,
          lineTotal,
          kotId: item.kotId ?? null,
          kotStatus: item.kotStatus || (isPaid ? "Queued" : "Pending"),
          notes: item.notes || "",
        };
      })
    : [];

  const totalDishes = items.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0);
  const fin = raw.financials || raw.Financials || {};
  const computedItemsSubtotal = items.reduce((sum, i) => sum + (Number(i.lineTotal) || 0), 0);
  const subtotal = Number(
    fin.subtotal ?? raw.subtotal ?? raw.subTotal ?? computedItemsSubtotal
  );
  const discountAmount = Number(fin.discountAmount ?? raw.discountAmount ?? 0);
  const taxAmount = Number(fin.taxAmount ?? raw.taxAmount ?? raw.gstAmount ?? 0);
  const cgstAmount = Number(fin.cgstAmount ?? raw.cgstAmount ?? taxAmount / 2);
  const sgstAmount = Number(fin.sgstAmount ?? raw.sgstAmount ?? taxAmount / 2);
  const serviceChargeAmount = Number(
    fin.serviceChargeAmount ?? raw.serviceChargeAmount ?? 0
  );
  const roundingAdjustment = Number(
    fin.roundingAdjustment ?? raw.roundingAdjustment ?? 0
  );
  const grandTotal = Number(
    fin.finalPayable ??
      raw.grandTotal ??
      raw.totalAmount ??
      raw.totalPayable ??
      subtotal - discountAmount + taxAmount + roundingAdjustment
  );

  const hasKotDispatched =
    items.some((i) => Number(i.kotId) > 0) ||
    Boolean(raw.kotId || raw.kotNumber || raw.kotDispatched) ||
    (isPaid &&
      ["accepted", "preparing", "cooking", "ready", "readytopick", "completed", "pickedup"].includes(
        fulfillmentLower
      ));

  const activeItems = items.filter(
    (i) =>
      !["cancelled", "canceled", "void", "deleted"].includes(
        String(i.kotStatus || "").trim().toLowerCase()
      )
  );
  const allItemsReady =
    activeItems.length > 0 &&
    activeItems.every((i) => {
      const s = String(i.kotStatus || "").trim().toLowerCase();
      return s === "ready" || s === "served" || s === "completed";
    });
  const anyItemCooking = activeItems.some((i) => {
    const s = String(i.kotStatus || "").trim().toLowerCase();
    return s === "cooking" || s === "preparing";
  });

  let stageKey = "queued";
  let stageLabel = "Kitchen Queue";
  if (isCancelled) {
    stageKey = "cancelled";
    stageLabel = "Cancelled";
  } else if (isCompleted) {
    stageKey = "completed";
    stageLabel = "Completed";
  } else if (!isPaid) {
    stageKey = "pending_payment";
    stageLabel = "Pending Payment";
  } else if (
    fulfillmentLower === "ready" ||
    fulfillmentLower === "readytopick" ||
    fulfillmentLower === "readyforpickup" ||
    allItemsReady
  ) {
    stageKey = "ready";
    stageLabel = "Ready to Pick";
  } else if (fulfillmentLower === "preparing" || anyItemCooking) {
    stageKey = "cooking";
    stageLabel = "Cooking";
  } else {
    stageKey = "queued";
    stageLabel = "Kitchen Queue";
  }

  return {
    ...raw,
    orderId,
    id: orderId || raw.id,
    orderNumber,
    branchId: raw.branchId ?? null,
    orderType: "SelfService",
    status,
    paymentStatus: isPaid ? "Paid" : "Pending",
    isPaid,
    paymentMethod:
      raw.paymentMethod ||
      raw.preferredPaymentMethod ||
      (isPaid ? "Paid" : "Pending"),
    fulfillmentStatus: fulfillmentRaw,
    isCancelled,
    isCompleted,
    stageKey,
    stageLabel,
    customerName: String(raw.customerName || raw.guestName || "").trim(),
    customerPhone: String(raw.customerPhone || raw.mobileNumber || raw.phone || "").trim(),
    specialInstructions: String(raw.specialInstructions || "").trim(),
    invoiceId: raw.invoiceId ?? null,
    invoiceNumber: raw.invoiceNumber || "",
    items,
    totalDishes,
    hasKotDispatched,
    subtotal,
    discountAmount,
    taxAmount,
    cgstAmount,
    sgstAmount,
    serviceChargeAmount,
    roundingAdjustment,
    grandTotal,
    createdAt: raw.createdAt || raw.orderTime || new Date().toISOString(),
    updatedAt: raw.updatedAt || raw.createdAt || new Date().toISOString(),
  };
}

export function getSelfServiceStageStyle(stageKey) {
  switch (stageKey) {
    case "ready":
      return {
        color: "#10b981",
        background: "rgba(16, 185, 129, 0.14)",
        borderColor: "rgba(16, 185, 129, 0.42)",
        Icon: CheckCircle2,
      };
    case "cooking":
      return {
        color: "#f59e0b",
        background: "rgba(245, 158, 11, 0.14)",
        borderColor: "rgba(245, 158, 11, 0.42)",
        Icon: ChefHat,
      };
    case "pending_payment":
      return {
        color: "#f59e0b",
        background: "rgba(245, 158, 11, 0.14)",
        borderColor: "rgba(245, 158, 11, 0.45)",
        Icon: Clock,
      };
    case "completed":
      return {
        color: "#059669",
        background: "rgba(16, 185, 129, 0.14)",
        borderColor: "rgba(16, 185, 129, 0.35)",
        Icon: PackageCheck,
      };
    case "cancelled":
      return {
        color: "#ef4444",
        background: "rgba(239, 68, 68, 0.12)",
        borderColor: "rgba(239, 68, 68, 0.35)",
        Icon: XCircle,
      };
    case "queued":
    default:
      return {
        color: "#3b82f6",
        background: "rgba(59, 130, 246, 0.14)",
        borderColor: "rgba(59, 130, 246, 0.38)",
        Icon: Clock,
      };
  }
}

function getKotItemColor(kotStatus) {
  const s = String(kotStatus || "").toLowerCase();
  if (s === "ready" || s === "served") return "#10b981";
  if (s === "cooking" || s === "preparing") return "#f59e0b";
  if (s === "cancelled") return "#ef4444";
  return "#60a5fa";
}

function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function matchesDatePreset(isoValue, preset, customStart, customEnd) {
  if (!preset || preset === "all") return true;
  const d = new Date(isoValue);
  if (Number.isNaN(d.getTime())) return true;
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (preset === "today") {
    return d >= startOfToday;
  }
  if (preset === "yesterday") {
    const startYesterday = new Date(startOfToday);
    startYesterday.setDate(startYesterday.getDate() - 1);
    return d >= startYesterday && d < startOfToday;
  }
  if (preset === "7d") {
    const start7 = new Date(startOfToday);
    start7.setDate(start7.getDate() - 6);
    return d >= start7;
  }
  if (preset === "30d") {
    const start30 = new Date(startOfToday);
    start30.setDate(start30.getDate() - 29);
    return d >= start30;
  }
  if (preset === "custom") {
    if (customStart) {
      const s = new Date(`${customStart}T00:00:00`);
      if (!Number.isNaN(s.getTime()) && d < s) return false;
    }
    if (customEnd) {
      const e = new Date(`${customEnd}T23:59:59.999`);
      if (!Number.isNaN(e.getTime()) && d > e) return false;
    }
    return true;
  }
  return true;
}

function matchesSearchQuery(order, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return true;
  if ((order.orderNumber || "").toLowerCase().includes(q)) return true;
  if ((order.invoiceNumber || "").toLowerCase().includes(q)) return true;
  if ((order.customerName || "").toLowerCase().includes(q)) return true;
  if ((order.customerPhone || "").toLowerCase().includes(q)) return true;
  if (
    order.items?.some((it) =>
      (it.dishName || "").toLowerCase().includes(q)
    )
  ) {
    return true;
  }
  return false;
}

/**
 * Active Orders Tab matching TakeawayView active orders grid & card actions.
 */
export function SelfServiceActiveOrdersTab({
  orders,
  loading,
  error,
  isStaffOperator,
  busyOrderId,
  onGoToMenu,
  onViewOrder,
  onOpenReceipt,
  onPayOrder,
  onRetryKot,
  onHandoverOrder,
  onTrackOrder,
}) {
  return (
    <div className="takeaway-active-orders">
      {error && (
        <div
          className="takeaway-order-notice"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            color: "#ef4444",
            border: "1px solid rgba(239, 68, 68, 0.35)",
          }}
        >
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {loading && orders.length === 0 ? (
        <div role="status" aria-label="Loading Self Service Orders" className="takeaway-active-orders-grid" style={{ minHeight: "200px" }}>
          {Array.from({ length: 4 }, (_, index) => <SkeletonCard key={index} lines={3} />)}
        </div>
      ) : orders.length === 0 ? (
        <div className="takeaway-orders-empty">
          <UtensilsCrossed size={34} />
          <strong>No Active Self Service Orders</strong>
          <span>
            New paid orders sent to the kitchen or awaiting pickup will appear
            here automatically.
          </span>
          <button
            type="button"
            className="btn-amber"
            onClick={onGoToMenu}
            style={{
              marginTop: "0.4rem",
              display: "inline-flex",
              alignItems: "center",
              gap: "0.4rem",
              padding: "0.5rem 0.9rem",
              borderRadius: "8px",
            }}
          >
            <ShoppingBag size={15} />
            <span>Open Menu &amp; Billing</span>
          </button>
        </div>
      ) : (
        <div className="takeaway-active-orders-grid">
          {orders.map((order) => {
            const stage = getSelfServiceStageStyle(order.stageKey);
            const StageIcon = stage.Icon;
            const isBusy = busyOrderId === order.orderId;
            const isReady = order.stageKey === "ready";
            const canHandover = order.isPaid && isReady && !order.isCompleted;

            return (
              <article key={order.orderId} className="takeaway-active-order-card">
                <div className="takeaway-order-card-heading">
                  <strong>Order #{order.orderNumber}</strong>
                  <span
                    className="takeaway-order-status"
                    style={{
                      color: stage.color,
                      background: stage.background,
                      borderColor: stage.borderColor,
                    }}
                  >
                    <StageIcon size={12} />
                    <span>{order.stageLabel}</span>
                  </span>
                </div>

                <div className="takeaway-order-card-summary">
                  <span>
                    <small>Dishes</small>
                    <strong>{order.totalDishes}</strong>
                  </span>
                  <span>
                    <small>Total</small>
                    <strong>{formatCurrency(order.grandTotal)}</strong>
                  </span>
                </div>

                <div className="takeaway-order-primary-actions">
                  <button
                    type="button"
                    className="takeaway-view-order-button"
                    onClick={() => onViewOrder(order)}
                    disabled={isBusy}
                  >
                    <Eye size={15} />
                    <span>{isBusy ? "Loading…" : "View"}</span>
                  </button>
                  <button
                    type="button"
                    className="takeaway-secondary-button takeaway-receipt-button"
                    onClick={() => onOpenReceipt(order)}
                    disabled={isBusy}
                  >
                    {order.isPaid ? <Receipt size={14} /> : <FileText size={14} />}
                    <span>{order.isPaid ? "Receipt" : "Bill"}</span>
                  </button>
                </div>

                <div className="takeaway-order-lifecycle-actions">
                  {!order.isPaid ? (
                    <button
                      type="button"
                      className="takeaway-order-handover btn-amber"
                      onClick={() => onPayOrder(order)}
                      disabled={isBusy}
                    >
                      <CreditCard size={14} />
                      <span>Confirm Payment</span>
                    </button>
                  ) : isStaffOperator ? (
                    <>
                      {!order.hasKotDispatched && (
                        <button
                          type="button"
                          className="takeaway-secondary-button takeaway-order-secondary-action"
                          onClick={() => onRetryKot(order)}
                          disabled={isBusy}
                        >
                          <RefreshCw
                            size={13}
                            className={isBusy ? "takeaway-spinner" : ""}
                          />
                          <span>Retry kitchen send</span>
                        </button>
                      )}
                      <button
                        type="button"
                        className="takeaway-order-handover"
                        onClick={() => onHandoverOrder(order)}
                        disabled={!canHandover || isBusy}
                        style={{
                          background: canHandover
                            ? "linear-gradient(135deg, #10b981 0%, #059669 100%)"
                            : "var(--bg-secondary)",
                          color: canHandover ? "#ffffff" : "var(--text-muted)",
                          cursor: canHandover && !isBusy ? "pointer" : "not-allowed",
                          boxShadow: canHandover
                            ? "0 2px 8px rgba(16, 185, 129, .35)"
                            : "none",
                        }}
                      >
                        {isBusy ? "Processing…" : "Handover"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="takeaway-order-handover takeaway-secondary-button"
                      onClick={() => onTrackOrder(order)}
                    >
                      <Package size={14} />
                      <span>{isReady ? "Ready to Pick · Track" : "Track Order"}</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/**
 * Order Details Modal matching TakeawayView details dialog.
 */
export function SelfServiceOrderDetailsModal({
  order,
  isStaffOperator,
  busyOrderId,
  onClose,
  onOpenReceipt,
  onPayOrder,
  onTrackOrder,
  onHandoverOrder,
  onCancelOrder,
}) {
  if (!order) return null;
  const stage = getSelfServiceStageStyle(order.stageKey);
  const StageIcon = stage.Icon;
  const isBusy = busyOrderId === order.orderId;

  return (
    <div
      className="takeaway-details-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ss-order-details-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="takeaway-details-dialog">
        <div className="takeaway-details-header">
          <div>
            <div className="takeaway-details-eyebrow">
              Self Service Order Details
            </div>
            <h3 id="ss-order-details-title">#{order.orderNumber}</h3>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <span
              className="takeaway-order-status"
              style={{
                color: stage.color,
                background: stage.background,
                borderColor: stage.borderColor,
              }}
            >
              <StageIcon size={12} />
              <span>{order.stageLabel}</span>
            </span>
            <button
              type="button"
              className="takeaway-details-close"
              onClick={onClose}
              aria-label="Close order details"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="takeaway-details-content">
          <div className="takeaway-details-meta">
            <div>
              <small>Order Time</small>
              <strong>{formatDateTime(order.createdAt)}</strong>
            </div>
            <div>
              <small>Customer</small>
              <strong>
                <User size={12} style={{ verticalAlign: "-1px", marginRight: "4px" }} />
                {order.customerName || "Self Service Guest"}
              </strong>
            </div>
            <div>
              <small>Mobile Number</small>
              <strong>
                <Phone size={12} style={{ verticalAlign: "-1px", marginRight: "4px" }} />
                {order.customerPhone || "—"}
              </strong>
            </div>
            <div>
              <small>Payment &amp; Invoice</small>
              <strong style={{ color: order.isPaid ? "#10b981" : "#f59e0b" }}>
                {order.isPaid
                  ? `Paid (${order.paymentMethod})`
                  : "Pending Payment"}
                {order.invoiceNumber ? ` · ${order.invoiceNumber}` : ""}
              </strong>
            </div>
          </div>

          {order.specialInstructions && (
            <div className="takeaway-details-section">
              <div className="takeaway-details-section-heading">
                <h4>Special Instructions</h4>
              </div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-main)" }}>
                {order.specialInstructions}
              </div>
            </div>
          )}

          <div className="takeaway-details-section">
            <div className="takeaway-details-section-heading">
              <h4>Ordered Items</h4>
              <span>
                {order.totalDishes} item{order.totalDishes === 1 ? "" : "s"}
              </span>
            </div>

            {order.items.length === 0 ? (
              <p className="takeaway-details-empty">No order items recorded.</p>
            ) : (
              <div className="takeaway-details-table-wrap">
                <table className="takeaway-details-table">
                  <thead>
                    <tr>
                      <th>Dish</th>
                      <th>Qty</th>
                      <th>Rate</th>
                      <th>Prep Status</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {order.items.map((it, idx) => (
                      <tr key={`${order.orderId}-detail-${idx}`}>
                        <td title={it.dishName}>{it.dishName}</td>
                        <td>{it.quantity}</td>
                        <td>{formatCurrency(it.unitPrice)}</td>
                        <td
                          style={{
                            color: getKotItemColor(it.kotStatus),
                            fontWeight: 700,
                          }}
                        >
                          {it.kotStatus}
                          {it.kotId ? ` (KOT #${it.kotId})` : ""}
                        </td>
                        <td>
                          <strong>{formatCurrency(it.lineTotal)}</strong>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="takeaway-details-section takeaway-payment-section">
            <div className="takeaway-details-section-heading">
              <h4>Billing Breakdown</h4>
              <span>Zero Service Charge</span>
            </div>
            <div className="takeaway-details-total-row">
              <span>Subtotal</span>
              <strong>{formatCurrency(order.subtotal)}</strong>
            </div>
            {order.discountAmount > 0 && (
              <div className="takeaway-details-total-row">
                <span>Discount</span>
                <strong style={{ color: "#10b981" }}>
                  - {formatCurrency(order.discountAmount)}
                </strong>
              </div>
            )}
            <div className="takeaway-details-total-row">
              <span>
                GST (CGST {formatCurrency(order.cgstAmount)} + SGST{" "}
                {formatCurrency(order.sgstAmount)})
              </span>
              <strong>{formatCurrency(order.taxAmount)}</strong>
            </div>
            {Math.abs(order.roundingAdjustment) > 0 && (
              <div className="takeaway-details-total-row">
                <span>Rounding Adjustment</span>
                <strong>
                  {order.roundingAdjustment > 0 ? "+" : ""}
                  {formatCurrency(order.roundingAdjustment)}
                </strong>
              </div>
            )}
            <div className="takeaway-details-total-row is-grand-total">
              <span>Grand Total</span>
              <strong>{formatCurrency(order.grandTotal)}</strong>
            </div>
          </div>
        </div>

        <div className="takeaway-details-footer" style={{ flexWrap: "wrap" }}>
          <button
            type="button"
            className="takeaway-secondary-button"
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="takeaway-secondary-button"
            onClick={() => onTrackOrder(order)}
          >
            <Package size={14} />
            <span>Track</span>
          </button>
          {!order.isPaid && !order.isCancelled && isStaffOperator && (
            <button
              type="button"
              className="takeaway-secondary-button"
              style={{ color: "#ef4444", borderColor: "rgba(239,68,68,0.4)" }}
              onClick={() => onCancelOrder(order)}
              disabled={isBusy}
            >
              <XCircle size={14} />
              <span>Cancel Unpaid</span>
            </button>
          )}
          {!order.isPaid && !order.isCancelled && (
            <button
              type="button"
              className="btn-amber"
              onClick={() => onPayOrder(order)}
              disabled={isBusy}
              style={{ borderRadius: "8px", padding: "0.45rem 0.85rem" }}
            >
              <CreditCard size={14} />
              <span>Pay / Confirm Payment</span>
            </button>
          )}
          {order.isPaid && !order.isCompleted && isStaffOperator && (
            <button
              type="button"
              className="takeaway-secondary-button"
              style={{
                background: "#10b981",
                color: "#fff",
                borderColor: "#10b981",
              }}
              onClick={() => onHandoverOrder(order)}
              disabled={isBusy}
            >
              <PackageCheck size={14} />
              <span>Mark Completed</span>
            </button>
          )}
          <button
            type="button"
            className="takeaway-view-order-button"
            onClick={() => onOpenReceipt(order)}
            style={{ borderRadius: "8px", padding: "0.45rem 0.9rem" }}
          >
            <Printer size={14} />
            <span>{order.isPaid ? "Official Receipt" : "Preview Bill"}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Paid Self Service Orders Modal matching TakeawayView Paid Takeaway Orders dialog.
 */
export function SelfServicePaidOrdersModal({
  isOpen,
  orders,
  isStaffOperator,
  busyOrderId,
  onClose,
  onViewOrder,
  onOpenReceipt,
  onTrackOrder,
  onRetryKot,
  onHandoverOrder,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dateFilter, setDateFilter] = useState("all");

  const paidOrders = useMemo(
    () => orders.filter((o) => o.isPaid && !o.isCancelled),
    [orders]
  );

  const filtered = useMemo(() => {
    return paidOrders.filter((o) => {
      if (!matchesSearchQuery(o, search)) return false;
      if (statusFilter !== "all" && o.stageKey !== statusFilter) return false;
      if (!matchesDatePreset(o.createdAt, dateFilter)) return false;
      return true;
    });
  }, [paidOrders, search, statusFilter, dateFilter]);

  if (!isOpen) return null;

  return (
    <div
      className="takeaway-history-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ss-paid-orders-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="takeaway-history-dialog takeaway-paid-orders-dialog">
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
          }}
        >
          <div>
            <h3 id="ss-paid-orders-title" style={{ margin: 0 }}>
              Paid Self Service Orders ({paidOrders.length})
            </h3>
            <p style={{ margin: "2px 0 0" }}>
              Review paid bills, print receipts, dispatch missing KOTs, or
              complete customer handover.
            </p>
          </div>
          <button
            type="button"
            className="takeaway-secondary-button"
            onClick={onClose}
            aria-label="Close paid orders"
          >
            <X size={16} />
          </button>
        </header>

        <div className="takeaway-paid-orders-content">
          <div className="takeaway-filter-controls takeaway-paid-orders-filters">
            <input
              type="text"
              placeholder="Search order #, invoice, phone, dish..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="queued">Kitchen Queue</option>
              <option value="cooking">Cooking</option>
              <option value="ready">Ready</option>
              <option value="completed">Completed</option>
            </select>
            <select
              value={dateFilter}
              onChange={(e) => setDateFilter(e.target.value)}
            >
              <option value="all">All Dates</option>
              <option value="today">Today</option>
              <option value="yesterday">Yesterday</option>
              <option value="7d">Last 7 Days</option>
            </select>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: "0.75rem",
              }}
            >
              <span>
                Showing {filtered.length} of {paidOrders.length} paid orders
              </span>
              {(search || statusFilter !== "all" || dateFilter !== "all") && (
                <button
                  type="button"
                  className="takeaway-secondary-button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("all");
                    setDateFilter("all");
                  }}
                >
                  Clear Filters
                </button>
              )}
            </div>
          </div>

          <div className="takeaway-paid-orders-list">
            {filtered.length === 0 ? (
              <p className="takeaway-paid-orders-empty">
                No paid self-service orders match the selected filters.
              </p>
            ) : (
              filtered.map((order) => {
                const isBusy = busyOrderId === order.orderId;
                return (
                  <div key={order.orderId} className="takeaway-paid-order-card">
                    <div className="takeaway-paid-order-header">
                      <div>
                        <span className="takeaway-paid-order-number">
                          #{order.orderNumber}
                        </span>
                        <div style={{ fontSize: "0.73rem", color: "#64748b" }}>
                          {formatDateTime(order.createdAt)} ·{" "}
                          {order.customerName || "Self Service Guest"}
                          {order.customerPhone ? ` (${order.customerPhone})` : ""}
                        </div>
                      </div>
                      <span
                        className="takeaway-paid-order-status"
                        data-status={order.stageKey}
                      >
                        {order.stageLabel}
                      </span>
                    </div>

                    <div className="takeaway-paid-order-items">
                      {order.items.map((it, idx) => (
                        <div
                          key={`${order.orderId}-paid-${idx}`}
                          className="takeaway-paid-order-item"
                        >
                          <span>
                            {it.quantity}× {it.dishName}{" "}
                            <em style={{ color: "#64748b", fontSize: "0.7rem" }}>
                              ({it.kotStatus})
                            </em>
                          </span>
                          <strong>{formatCurrency(it.lineTotal)}</strong>
                        </div>
                      ))}
                    </div>

                    <div className="takeaway-paid-order-total">
                      <span>
                        {order.paymentMethod}
                        {order.invoiceNumber ? ` · ${order.invoiceNumber}` : ""}
                      </span>
                      <strong>Total: {formatCurrency(order.grandTotal)}</strong>
                    </div>

                    <div className="takeaway-paid-order-actions">
                      <button
                        type="button"
                        className="takeaway-paid-order-action is-secondary"
                        onClick={() => onViewOrder(order)}
                      >
                        Details / Bill
                      </button>
                      <button
                        type="button"
                        className="takeaway-paid-order-action is-primary"
                        onClick={() => onOpenReceipt(order)}
                      >
                        Receipt
                      </button>
                      <button
                        type="button"
                        className="takeaway-paid-order-action is-secondary"
                        onClick={() => onTrackOrder(order)}
                      >
                        Track
                      </button>
                    </div>

                    {!order.hasKotDispatched && isStaffOperator && (
                      <button
                        type="button"
                        className="takeaway-paid-order-retry"
                        onClick={() => onRetryKot(order)}
                        disabled={isBusy}
                      >
                        {isBusy ? "Sending to kitchen..." : "Retry kitchen send"}
                      </button>
                    )}

                    {!order.isCompleted && isStaffOperator && (
                      <button
                        type="button"
                        className="takeaway-paid-order-dispatch"
                        onClick={() => onHandoverOrder(order)}
                        disabled={isBusy}
                      >
                        {isBusy
                          ? "Updating..."
                          : order.stageKey === "ready"
                          ? "Complete Counter Handover"
                          : "Mark Order Completed"}
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Self Service Order History Modal matching TakeawayView Order History dialog.
 */
export function SelfServiceHistoryModal({
  isOpen,
  orders,
  onClose,
  onViewOrder,
  onOpenReceipt,
}) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [datePreset, setDatePreset] = useState("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  const filtered = useMemo(() => {
    return orders.filter((o) => {
      if (!matchesSearchQuery(o, search)) return false;
      if (statusFilter !== "all" && o.stageKey !== statusFilter) return false;
      if (!matchesDatePreset(o.createdAt, datePreset, customStart, customEnd))
        return false;
      return true;
    });
  }, [orders, search, statusFilter, datePreset, customStart, customEnd]);

  if (!isOpen) return null;

  return (
    <div
      className="takeaway-history-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ss-history-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="takeaway-history-dialog">
        <div className="takeaway-details-header">
          <div>
            <div className="takeaway-details-eyebrow">Self Service Archive</div>
            <h3 id="ss-history-title" style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
              <History size={18} color="var(--accent-amber)" />
              <span>Self Service Order History ({filtered.length})</span>
            </h3>
          </div>
          <button
            type="button"
            className="takeaway-details-close"
            onClick={onClose}
            aria-label="Close order history"
          >
            <X size={16} />
          </button>
        </div>

        <div className="takeaway-filter-controls">
          <input
            type="text"
            placeholder="Search order #, customer, phone, dish..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Statuses</option>
            <option value="pending_payment">Pending Payment</option>
            <option value="queued">Kitchen Queue</option>
            <option value="cooking">Cooking</option>
            <option value="ready">Ready</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <select
            value={datePreset}
            onChange={(e) => setDatePreset(e.target.value)}
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="yesterday">Yesterday</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            <option value="custom">Custom Range</option>
          </select>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end" }}>
            {(search || statusFilter !== "all" || datePreset !== "all") && (
              <button
                type="button"
                className="takeaway-secondary-button"
                onClick={() => {
                  setSearch("");
                  setStatusFilter("all");
                  setDatePreset("all");
                  setCustomStart("");
                  setCustomEnd("");
                }}
                style={{ width: "100%" }}
              >
                Clear Filters
              </button>
            )}
          </div>
          {datePreset === "custom" && (
            <>
              <input
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
                aria-label="Start date"
              />
              <input
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
                aria-label="End date"
              />
            </>
          )}
        </div>

        <div className="takeaway-history-content">
          {filtered.length === 0 ? (
            <div className="takeaway-orders-empty" style={{ minHeight: "160px" }}>
              <History size={28} />
              <strong>No matching orders found</strong>
              <span>Try broadening your search or date filter.</span>
            </div>
          ) : (
            filtered.map((order) => {
              const stage = getSelfServiceStageStyle(order.stageKey);
              const StageIcon = stage.Icon;
              return (
                <div key={order.orderId} className="takeaway-history-row">
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", flexWrap: "wrap" }}>
                      <strong>#{order.orderNumber}</strong>
                      <span
                        className="takeaway-order-status"
                        style={{
                          color: stage.color,
                          background: stage.background,
                          borderColor: stage.borderColor,
                        }}
                      >
                        <StageIcon size={11} />
                        <span>{order.stageLabel}</span>
                      </span>
                      {order.invoiceNumber && (
                        <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                          {order.invoiceNumber}
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: "0.75rem", color: "var(--text-muted)", marginTop: "4px" }}>
                      {formatDateTime(order.createdAt)} · {order.customerName || "Self Service Guest"}
                      {order.customerPhone ? ` · ${order.customerPhone}` : ""} ·{" "}
                      {order.totalDishes} dish{order.totalDishes === 1 ? "" : "es"}
                    </div>
                    <div style={{ fontSize: "0.8rem", fontWeight: 700, marginTop: "4px", color: "var(--accent-amber-light)" }}>
                      {formatCurrency(order.grandTotal)}{" "}
                      <span style={{ fontWeight: 500, fontSize: "0.72rem", color: order.isPaid ? "#10b981" : "#f59e0b" }}>
                        ({order.isPaid ? `Paid · ${order.paymentMethod}` : "Unpaid"})
                      </span>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="takeaway-secondary-button"
                      onClick={() => onViewOrder(order)}
                    >
                      <Eye size={13} />
                      <span>Details</span>
                    </button>
                    <button
                      type="button"
                      className="takeaway-view-order-button"
                      style={{ borderRadius: "7px", padding: "0.38rem 0.65rem" }}
                      onClick={() => onOpenReceipt(order)}
                    >
                      <Receipt size={13} />
                      <span>{order.isPaid ? "Receipt" : "Bill"}</span>
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
