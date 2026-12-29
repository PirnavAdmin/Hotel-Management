import React, { useMemo, useState } from "react";
import { Printer, X } from "lucide-react";

export function TodaySaleReportModal({
  isOpen,
  onClose,
  orders = [],
  restaurantSettings = {},
}) {
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [keywordInput, setKeywordInput] = useState("biryani");

  const report = useMemo(() => {
    const dayOrders = (Array.isArray(orders) ? orders : []).filter((o) => {
      const raw = o.settledAt || o.paidAt || o.completedAt || o.createdAt || o.orderTime || o.date || "";
      return String(raw).slice(0, 10) === selectedDate;
    });

    let settledCount = 0;
    let grossSales = 0;
    let taxTotal = 0;
    let discountTotal = 0;
    const payments = { CASH: 0, UPI: 0, CARD: 0, OTHER: 0 };
    const itemMap = new Map();

    for (const o of dayOrders) {
      const status = String(o.status || o.paymentStatus || "").toLowerCase();
      const isSettled = ["paid", "completed", "settled"].includes(status) || Boolean(o.settledAt);
      if (isSettled) settledCount += 1;

      const total = Number(o.grandTotal ?? o.totalAmount ?? o.total ?? 0) || 0;
      const tax = Number(o.taxAmount ?? o.tax ?? 0) || 0;
      const disc = Number(o.discountAmount ?? o.discount ?? 0) || 0;

      grossSales += total;
      taxTotal += tax;
      discountTotal += disc;

      const mode = String(o.paymentMethod || o.paymentMode || "OTHER").toUpperCase();
      if (mode.includes("CASH")) payments.CASH += total;
      else if (mode.includes("UPI")) payments.UPI += total;
      else if (mode.includes("CARD")) payments.CARD += total;
      else payments.OTHER += total;

      for (const it of Array.isArray(o.items) ? o.items : []) {
        const name = String(it.name || it.itemName || "Item").trim();
        const qty = Number(it.qty ?? it.quantity ?? 1) || 1;
        const price = Number(it.price ?? it.unitPrice ?? 0) || 0;
        const prev = itemMap.get(name) || { name, qty: 0, revenue: 0 };
        prev.qty += qty;
        prev.revenue += qty * price;
        itemMap.set(name, prev);
      }
    }

    const items = Array.from(itemMap.values()).sort((a, b) => b.qty - a.qty || b.revenue - a.revenue);
    const keywords = keywordInput
      .split(",")
      .map((k) => k.trim().toLowerCase())
      .filter(Boolean);

    const keywordRollup = keywords.map((kw) => {
      let qty = 0;
      let revenue = 0;
      for (const it of items) {
        if (it.name.toLowerCase().includes(kw)) {
          qty += it.qty;
          revenue += it.revenue;
        }
      }
      return { keyword: kw, qty, revenue };
    });

    const netSales = Math.max(0, grossSales - taxTotal);
    const totalPayments = payments.CASH + payments.UPI + payments.CARD + payments.OTHER;

    return {
      totalOrders: dayOrders.length,
      settledCount,
      grossSales,
      netSales,
      taxTotal,
      discountTotal,
      payments,
      totalPayments,
      items,
      keywordRollup,
    };
  }, [orders, selectedDate, keywordInput]);

  if (!isOpen) return null;

  return (
    <div
      className="today-sale-report-overlay"
      onClick={onClose}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(0,0,0,0.6)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          .today-sale-report-printable, .today-sale-report-printable * { visibility: visible !important; }
          .today-sale-report-printable { position: fixed !important; inset: 0 !important; background: #fff !important; color: #000 !important; border: none !important; max-width: 100% !important; max-height: none !important; overflow: visible !important; }
          .today-sale-report-no-print { display: none !important; }
        }
      `}</style>
      <div
        className="today-sale-report-printable"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: "var(--bg-card, #111827)",
          color: "var(--text-main, #f9fafb)",
          borderRadius: 14,
          width: "100%",
          maxWidth: 760,
          maxHeight: "90vh",
          overflowY: "auto",
          padding: 20,
          border: "1px solid var(--border-color, #374151)",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
              {restaurantSettings?.restaurantName || "Restaurant POS"} — Today Sale Report
            </h2>
            <div style={{ fontSize: 12, opacity: 0.75 }}>
              {[restaurantSettings?.address, restaurantSettings?.phone, restaurantSettings?.email].filter(Boolean).join(" • ")}
            </div>
          </div>
          <div className="today-sale-report-no-print" style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              onClick={() => window.print()}
              style={{ padding: "6px 12px", borderRadius: 8, border: "none", background: "var(--primary, #0a97f5)", color: "var(--primary-foreground, #fff)", fontWeight: 700, cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <Printer size={14} /> Print Report
            </button>
            <button type="button" onClick={onClose} style={{ background: "transparent", border: "none", color: "inherit", cursor: "pointer" }} aria-label="Close">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="today-sale-report-no-print" style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            style={{ padding: "6px 10px", borderRadius: 8, border: "1px solid var(--border-color, #374151)", background: "transparent", color: "inherit" }}
          />
          <input
            type="text"
            value={keywordInput}
            onChange={(e) => setKeywordInput(e.target.value)}
            placeholder="Keywords (comma-separated, e.g. biryani)"
            style={{ flex: 1, minWidth: 200, padding: "6px 10px", borderRadius: 8, border: "1px solid var(--border-color, #374151)", background: "transparent", color: "inherit" }}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))", gap: 10, marginBottom: 14 }}>
          <div><div style={{ fontSize: 11, opacity: 0.7 }}>Total Orders</div><strong>{report.totalOrders}</strong></div>
          <div><div style={{ fontSize: 11, opacity: 0.7 }}>Settled Sales</div><strong>{report.settledCount}</strong></div>
          <div><div style={{ fontSize: 11, opacity: 0.7 }}>Gross Sales</div><strong>₹{report.grossSales.toFixed(2)}</strong></div>
          <div><div style={{ fontSize: 11, opacity: 0.7 }}>Net Sales</div><strong>₹{report.netSales.toFixed(2)}</strong></div>
          <div><div style={{ fontSize: 11, opacity: 0.7 }}>Tax</div><strong>₹{report.taxTotal.toFixed(2)}</strong></div>
          <div><div style={{ fontSize: 11, opacity: 0.7 }}>Discounts</div><strong>₹{report.discountTotal.toFixed(2)}</strong></div>
        </div>

        <h4 style={{ margin: "12px 0 6px" }}>Payment Collection</h4>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(120px, 1fr))", gap: 8, marginBottom: 14, fontSize: 13 }}>
          <div>Cash: <strong>₹{report.payments.CASH.toFixed(2)}</strong></div>
          <div>UPI: <strong>₹{report.payments.UPI.toFixed(2)}</strong></div>
          <div>Card: <strong>₹{report.payments.CARD.toFixed(2)}</strong></div>
          <div>Other: <strong>₹{report.payments.OTHER.toFixed(2)}</strong></div>
          <div>Total Received: <strong>₹{report.totalPayments.toFixed(2)}</strong></div>
        </div>

        <h4 style={{ margin: "12px 0 6px" }}>Keyword / Base Item Count</h4>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginBottom: 14 }}>
          <thead><tr><th align="left">Keyword</th><th align="right">Combined Qty</th><th align="right">Revenue</th></tr></thead>
          <tbody>
            {report.keywordRollup.map((k) => (
              <tr key={k.keyword} style={{ borderTop: "1px solid var(--border-color, #374151)" }}>
                <td style={{ padding: "6px 0", textTransform: "capitalize" }}>{k.keyword}</td>
                <td align="right">{k.qty}</td>
                <td align="right">₹{k.revenue.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h4 style={{ margin: "12px 0 6px" }}>Item Sales ({report.items.length})</h4>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><th align="left">Item</th><th align="right">Qty</th><th align="right">Revenue</th></tr></thead>
          <tbody>
            {report.items.map((it) => (
              <tr key={it.name} style={{ borderTop: "1px solid var(--border-color, #374151)" }}>
                <td style={{ padding: "6px 0" }}>{it.name}</td>
                <td align="right">{it.qty}</td>
                <td align="right">₹{it.revenue.toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
