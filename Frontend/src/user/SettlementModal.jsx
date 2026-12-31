import React, { useState, useEffect, useRef } from 'react';
import { 
  X, 
  Banknote, 
QrCode, 
  CheckCircle2, 
  Receipt,
  Calendar,
  Clock,
  Users,
  User,
  Building2,
Zap,
  ShieldCheck,
  ArrowLeft
} from 'lucide-react';
import { announcePaymentReceived } from '../utils/audio';
import { logFormSubmission, logUserAction } from '../utils/logger';
import { formatCurrency, roundCurrency } from '../utils/formatCurrency';
import { getBusinessDayKey, getBusinessDayStart, getTodayDateString } from '../utils/invoiceCounter';
import { useDialogAccessibility } from '../utils/useDialogAccessibility';
import { formatDateIST, formatTimeIST } from '../utils/dateTime';

export function SettlementModal({ table, menuItems = [], onClose, onConfirmPayment, confirmLabel }) {
  // 'upi' | 'cash'
  const [paymentMethod, setPaymentMethod] = useState('upi');
  const [cashTendered, setCashTendered] = useState("0.00");
  const [isDecimalMode, setIsDecimalMode] = useState(false);
  const [decimalDigits, setDecimalDigits] = useState("");
  const isAllSelectedRef = useRef(false);
  const cashInputRef = useRef(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingError, setProcessingError] = useState("");
  const dialogRef = useRef(null);
  const paymentAnnouncementRef = useRef(false);
  useDialogAccessibility({ isOpen: Boolean(table), onClose, dialogRef, closeOnEscape: !isProcessing });

  const [currentTheme, setCurrentTheme] = useState(() => {
    return (
      document.documentElement.getAttribute("data-theme") ||
      localStorage.getItem("gourmet_pos_theme_v2") ||
      "light-bistro"
    );
  });

  useEffect(() => {
    const handleThemeChange = () => {
      const activeTheme =
        document.documentElement.getAttribute("data-theme") ||
        localStorage.getItem("gourmet_pos_theme_v2") ||
        "light-bistro";
      setCurrentTheme(activeTheme);
    };

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (
          mutation.type === "attributes" &&
          mutation.attributeName === "data-theme"
        ) {
          handleThemeChange();
        }
      }
    });

    observer.observe(document.documentElement, { attributes: true });
    window.addEventListener("storage", handleThemeChange);

    return () => {
      observer.disconnect();
      window.removeEventListener("storage", handleThemeChange);
    };
  }, []);

  const isLight = currentTheme === "light-bistro";

  const getQrConfig = () => {
    try {
      const saved = localStorage.getItem("gourmet_pos_settings_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.paymentQrs)) {
          const valid = parsed.paymentQrs.filter((q) => q && q.image);
          if (valid.length > 0) {
            let activeIdx = -1;
            if (parsed.selectedQrId) {
              activeIdx = valid.findIndex((q) => q.id === parsed.selectedQrId);
            }
            if (activeIdx === -1) {
              activeIdx = valid.findIndex((q) => q.active);
            }
            if (activeIdx === -1) {
              activeIdx = 0;
            }
            return { configuredQrs: valid, initialIndex: activeIdx };
          }
        }
      }
    } catch {}
    return { configuredQrs: [], initialIndex: 0 };
  };

  const [qrConfig, setQrConfig] = useState(() => getQrConfig());
  const [selectedQrIndex, setSelectedQrIndex] = useState(qrConfig.initialIndex);

  useEffect(() => {
    const syncQrConfig = (e) => {
      const freshDetail = e?.detail;
      if (freshDetail && Array.isArray(freshDetail.paymentQrs)) {
        const valid = freshDetail.paymentQrs.filter((q) => q && q.image);
        if (valid.length > 0) {
          let activeIdx = -1;
          if (freshDetail.selectedQrId) {
            activeIdx = valid.findIndex((q) => q.id === freshDetail.selectedQrId);
          }
          if (activeIdx === -1) {
            activeIdx = valid.findIndex((q) => q.active);
          }
          if (activeIdx === -1) activeIdx = 0;
          setQrConfig({ configuredQrs: valid, initialIndex: activeIdx });
          setSelectedQrIndex(activeIdx);
          return;
        }
      }
      const latest = getQrConfig();
      setQrConfig(latest);
      setSelectedQrIndex(latest.initialIndex);
    };
    window.addEventListener("storage", syncQrConfig);
    window.addEventListener("focus", syncQrConfig);
    window.addEventListener("restaurant-settings-updated", syncQrConfig);
    window.addEventListener("avsr-settings-updated", syncQrConfig);
    return () => {
      window.removeEventListener("storage", syncQrConfig);
      window.removeEventListener("focus", syncQrConfig);
      window.removeEventListener("restaurant-settings-updated", syncQrConfig);
      window.removeEventListener("avsr-settings-updated", syncQrConfig);
    };
  }, []);

  const configuredQrs = qrConfig.configuredQrs;
  const activeQr = configuredQrs[selectedQrIndex] || configuredQrs[0];
  const upiUnavailable = paymentMethod === "upi" && !activeQr?.image;

  const handleSelectQr = (idx) => {
    setSelectedQrIndex(idx);
    const chosenQr = configuredQrs[idx];
    if (chosenQr) {
      try {
        const saved = localStorage.getItem("gourmet_pos_settings_v1");
        if (saved) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed.paymentQrs)) {
            parsed.paymentQrs = parsed.paymentQrs.map((q) => ({
              ...q,
              active:
                q.id === chosenQr.id ||
                (chosenQr.id !== "default" && q.image === chosenQr.image),
            }));
          }
          parsed.selectedQrId = chosenQr.id;
          localStorage.setItem("gourmet_pos_settings_v1", JSON.stringify(parsed));
          window.dispatchEvent(new Event("storage"));
          window.dispatchEvent(new Event("restaurant-settings-updated"));
          window.dispatchEvent(new CustomEvent("avsr-settings-updated", { detail: parsed }));
        }
      } catch (err) {
        console.error("Failed to update active QR in settings", err);
      }
    }
  };

  if (!table) return null;

  const safeItems = Array.isArray(table?.items) ? table.items : [];
  const normalizedItems = safeItems.map((item) => ({
    ...item,
    name: String(item?.name || item?.dishName || menuItems.find((menuItem) =>
      String(menuItem.id) === String(item?.menuItemId ?? item?.id),
    )?.name || "").trim(),
    quantity: Number(item?.quantity ?? item?.qty) || 0,
    price: Number(item?.price ?? item?.unitPrice),
  }));
  const validItems = normalizedItems.filter((item) =>
    item.name && item.quantity > 0 && Number.isFinite(item.price) && item.price >= 0,
  );
  const hasInvalidItems = safeItems.length === 0 || validItems.length !== safeItems.length;
  const subtotal = roundCurrency(validItems.reduce((sum, item) => sum + item.price * item.quantity, 0));
  const discountPercent = Number(table?.discountPercent || 0);
  const discountAmount = discountPercent > 0
    ? roundCurrency((subtotal * discountPercent) / 100)
    : table?.discountAmount !== undefined && Number(table?.discountAmount) > 0
      ? Math.min(subtotal, roundCurrency(Number(table.discountAmount)))
      : 0;
  const taxableAmount = roundCurrency(Math.max(0, subtotal - discountAmount));
  const taxRate = 0.05;
  const taxAmount = roundCurrency(taxableAmount * taxRate);
  const serviceChargeAmount = table?.serviceCharge
    ? roundCurrency(taxableAmount * (table.serviceCharge / 100))
    : 0;
  const grandTotal = roundCurrency(taxableAmount + taxAmount + serviceChargeAmount);

  const effectiveCash = (parseFloat(cashTendered) > 0) ? parseFloat(cashTendered) : grandTotal;
  const changeDue = Math.max(0, (parseFloat(effectiveCash) || 0) - grandTotal);

  const handleSettle = () => {
    if (hasInvalidItems) return;
    setProcessingError("");
    setIsProcessing(true);
    setTimeout(async () => {
      try {
        const result = await onConfirmPayment({
        tableId: table.id,
        tableName: table.name,
        section: table.section,
        server: table.server || "",
        customerName: table?.customerName || table?.customer || "",
        customerPhone: table?.customerPhone || table?.phone || "",
        customerTier: table?.customerTier || "",
        guests:
          (Number(table.guests) > 0 ? Number(table.guests) : null) ??
          (Number(table.occupiedChairs) > 0 ? Number(table.occupiedChairs) : null) ??
          (Number(table.capacity) > 0 ? Number(table.capacity) : null) ??
          2,
        capacity: Number(table.capacity) || 4,
        orderTime: table.orderTime || new Date().toISOString(),
        items: validItems.map((item) => ({
          ...item,
          name: item.name,
          quantity: item.quantity,
          price: item.price,
        })),
        subtotal,
        discountPercent: Number(table?.discountPercent) || 0,
        discountAmount,
        taxAmount,
        serviceCharge: Number(table?.serviceCharge) || 5,
        serviceChargeAmount,
        tipAmount: 0,
        grandTotal,
        paymentMethod: paymentMethod || 'upi',
        paymentMode: paymentMethod || 'upi',
        PaymentMethod: paymentMethod || 'upi',
        status: 'Settled',
        cashTendered: paymentMethod === 'cash' ? ((parseFloat(cashTendered) > 0) ? parseFloat(cashTendered) : grandTotal) : grandTotal,
        changeDue: paymentMethod === 'cash' ? changeDue : 0,
        settledAt: new Date().toISOString(),
        date: getTodayDateString(),
        settledDate: getBusinessDayKey(new Date()),
        idempotencyKey: `pos_settle_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        });
        if (result === false) {
          setProcessingError("Payment was not completed. Please correct the order and try again.");
          setIsProcessing(false);
        } else if (typeof result === "string") {
          setProcessingError(result);
          setIsProcessing(false);
        } else if ((result === true || result?.success === true) && !paymentAnnouncementRef.current) {
          paymentAnnouncementRef.current = true;
          announcePaymentReceived(
            result?.dailyOrderNumber ??
            table?.dailyOrderNumber ??
            table?.DailyOrderNumber,
          );
        }
      } catch (error) {
        console.error("Payment confirmation failed", error);
        setProcessingError(error?.message || "Could not reach the server. Check the connection and try again.");
        setIsProcessing(false);
      }
    }, 450);
  };

  const handleQuickCash = (quickVal) => {
    isAllSelectedRef.current = false;
    setIsDecimalMode(false);
    setDecimalDigits("");
    setCashTendered(Number(quickVal || 0).toFixed(2));
    if (cashInputRef.current) {
      cashInputRef.current.focus();
      cashInputRef.current.select();
    }
  };

  const handleCashFocus = (e) => {
    isAllSelectedRef.current = true;
    e.target.select();
  };

  const handleCashKeyDown = (e) => {
    const key = e.key;
    if (['Tab', 'Enter', 'Escape', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(key)) {
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      if (key === 'a' || key === 'A') {
        isAllSelectedRef.current = true;
      }
      return;
    }
    if (/^[0-9]$/.test(key)) {
      e.preventDefault();
      if (isAllSelectedRef.current) {
        isAllSelectedRef.current = false;
        setIsDecimalMode(false);
        setDecimalDigits("");
        setCashTendered(`${key}.00`);
      } else if (isDecimalMode) {
        if (decimalDigits.length < 2) {
          const nextDec = decimalDigits + key;
          setDecimalDigits(nextDec);
          const [intPart] = String(cashTendered).split('.');
          setCashTendered(`${intPart || '0'}.${nextDec.padEnd(2, '0')}`);
        }
      } else {
        const [intPart] = String(cashTendered).split('.');
        const cleanInt = (intPart === '0' || !intPart) ? '' : intPart;
        if (cleanInt.length < 7) {
          const nextInt = cleanInt + key;
          setCashTendered(`${nextInt}.00`);
        }
      }
      return;
    }
    if (key === '.' || key === 'Decimal') {
      e.preventDefault();
      isAllSelectedRef.current = false;
      setIsDecimalMode(true);
      setDecimalDigits("");
      return;
    }
    if (key === 'Backspace') {
      e.preventDefault();
      if (isAllSelectedRef.current) {
        isAllSelectedRef.current = false;
        setIsDecimalMode(false);
        setDecimalDigits("");
        setCashTendered("0.00");
      } else if (isDecimalMode && decimalDigits.length > 0) {
        const nextDec = decimalDigits.slice(0, -1);
        setDecimalDigits(nextDec);
        const [intPart] = String(cashTendered).split('.');
        setCashTendered(`${intPart || '0'}.${nextDec.padEnd(2, '0')}`);
        if (nextDec.length === 0) {
          setIsDecimalMode(false);
        }
      } else {
        setIsDecimalMode(false);
        setDecimalDigits("");
        const [intPart] = String(cashTendered).split('.');
        const nextInt = intPart ? intPart.slice(0, -1) : "";
        setCashTendered(nextInt && nextInt.length > 0 ? `${nextInt}.00` : "0.00");
      }
      return;
    }
    if (key === 'Delete') {
      e.preventDefault();
      isAllSelectedRef.current = false;
      setIsDecimalMode(false);
      setDecimalDigits("");
      setCashTendered("0.00");
      return;
    }
  };

  const handleCashChange = (e) => {
    const raw = e.target.value.replace(/[^0-9.]/g, '');
    isAllSelectedRef.current = false;
    if (!raw) {
      setCashTendered("0.00");
      setIsDecimalMode(false);
      setDecimalDigits("");
      return;
    }
    const parts = raw.split('.');
    const intPart = parts[0] || '0';
    if (parts.length > 1) {
      const dec = parts[1].slice(0, 2);
      setDecimalDigits(dec);
      setIsDecimalMode(true);
      setCashTendered(`${parseInt(intPart, 10) || 0}.${dec.padEnd(2, '0')}`);
    } else {
      setIsDecimalMode(false);
      setDecimalDigits("");
      setCashTendered(`${parseInt(intPart, 10) || 0}.00`);
    }
  };  return (
    <div className="settlement-modal-overlay" role="presentation" style={{
      position: 'fixed',
      inset: 0,
      background: isLight ? 'rgba(15, 23, 42, 0.45)' : 'rgba(5, 9, 18, 0.82)',
      backdropFilter: 'blur(10px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1000,
      padding: '1rem'
    }}>
      <style>{`
        .payment-tab-btn {
          position: relative;
          background: ${isLight ? 'var(--bg-tertiary, #f8fafc)' : 'rgba(15, 23, 42, 0.65)'};
          border: 1px solid ${isLight ? 'var(--border-subtle, #e2e8f0)' : 'rgba(255, 255, 255, 0.08)'};
          border-radius: 12px;
          padding: 0.9rem 0.5rem;
          color: ${isLight ? 'var(--text-dim, #64748b)' : '#94a3b8'};
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 0.45rem;
          cursor: pointer;
          font-weight: 700;
          font-size: 0.82rem;
          transition: all 0.2s ease;
        }
        .payment-tab-btn:hover {
          border-color: var(--accent-amber, var(--accent-amber));
          color: var(--text-main, #ffffff);
          transform: translateY(-1px);
        }
        .payment-tab-btn.active {
          border: 1.5px solid var(--accent-amber, var(--accent-amber)) !important;
          color: var(--accent-amber, var(--accent-amber)) !important;
          background: ${isLight ? 'color-mix(in srgb, var(--accent-amber) 12%, transparent)' : 'color-mix(in srgb, var(--accent-amber) 15%, transparent)'} !important;
          box-shadow: 0 0 20px color-mix(in srgb, var(--accent-amber) 20%, transparent);
        }
      `}</style>
      <div ref={dialogRef} tabIndex={-1} className="settlement-modal" role="dialog" aria-modal="true" aria-label={`Settle order for ${table.name}`} style={{
        background: isLight ? 'var(--bg-secondary, #ffffff)' : 'linear-gradient(180deg, #0f172a 0%, #0b1120 100%)',
        border: isLight ? '1.5px solid var(--border-subtle, #e2e8f0)' : '1px solid rgba(255, 255, 255, 0.1)',
        width: '100%',
        maxWidth: '660px',
        borderRadius: '18px',
        boxShadow: isLight
          ? '0 25px 60px -10px rgba(0, 0, 0, 0.16), 0 0 1px rgba(0,0,0,0.1)'
          : '0 25px 60px -10px rgba(0, 0, 0, 0.85), 0 0 40px color-mix(in srgb, var(--accent-amber) 8%, transparent)',
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
        padding: '1.5rem 1.6rem',
        gap: '1.15rem'
      }}>
        {/* Top Header */}
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            {/* Golden Receipt Icon Squircle */}
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-amber) 100%)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 4px 14px color-mix(in srgb, var(--accent-amber) 35%, transparent)',
              flexShrink: 0
            }}>
              <Receipt size={22} strokeWidth={2.4} />
            </div>

            <div>
              <h2 style={{
                fontSize: '1.25rem',
                fontWeight: 800,
                color: 'var(--text-main, #ffffff)',
                margin: 0,
                letterSpacing: '-0.01em'
              }}>
                Settle Bill — {table.name}
              </h2>
              <div style={{
                fontSize: '0.74rem',
                color: 'var(--text-dim, #94a3b8)',
                marginTop: '4px',
                display: 'flex',
                alignItems: 'center',
                gap: '0.55rem',
                flexWrap: 'wrap'
              }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Building2 size={12} color="var(--text-dim, #64748b)" />
                  {table.section || 'Main Hall'}
                </span>
                <span style={{ color: isLight ? '#cbd5e1' : '#475569' }}>•</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                  <Users size={12} color="var(--text-dim, #64748b)" />
                  {(Number(table.guests) > 0 ? Number(table.guests) : (validItems.length > 0 ? 1 : 0))} Guests
                </span>
                <span style={{ color: isLight ? '#cbd5e1' : '#475569' }}>•</span>
                <span>Server: {table.server || '-'}</span>
                <span style={{ color: isLight ? '#cbd5e1' : '#475569' }}>•</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--accent-amber, var(--accent-amber))', fontWeight: 600 }}>
                  <Calendar size={12} color="var(--accent-amber, var(--accent-amber))" />
                  {formatDateIST(new Date())}
                </span>
                <span style={{ color: isLight ? '#cbd5e1' : '#475569' }}>•</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--accent-amber, var(--accent-amber))', fontWeight: 600 }}>
                  <Clock size={12} color="var(--accent-amber, var(--accent-amber))" />
                  {formatTimeIST(table.orderTime || table.createdAt || new Date())}
                </span>
                {(table.customerName || table.customer) && (
                  <>
                    <span style={{ color: isLight ? '#cbd5e1' : '#475569' }}>•</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', color: 'var(--accent-amber-light, var(--accent-amber-light))', fontWeight: 700 }}>
                      <User size={12} color="var(--accent-amber, var(--accent-amber))" />
                      {table.customerName || table.customer}
                      {(table.customerPhone || table.phone) ? ` (${table.customerPhone || table.phone})` : ''}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              width: '36px',
              height: '36px',
              borderRadius: '10px',
              border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.1)',
              background: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.05)',
              color: 'var(--text-dim, #94a3b8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={e => {
              e.currentTarget.style.background = isLight ? '#e2e8f0' : 'rgba(255,255,255,0.1)';
              e.currentTarget.style.color = 'var(--text-main, #ffffff)';
            }}
            onMouseLeave={e => {
              e.currentTarget.style.background = isLight ? '#f1f5f9' : 'rgba(255,255,255,0.05)';
              e.currentTarget.style.color = 'var(--text-dim, #94a3b8)';
            }}
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Total Amount Due Banner */}
        <div style={{
          background: isLight ? 'var(--bg-tertiary, #f8fafc)' : 'rgba(15, 23, 42, 0.65)',
          border: isLight ? '1px solid var(--border-subtle, #e2e8f0)' : '1px solid rgba(255, 255, 255, 0.08)',
          borderRadius: '14px',
          padding: '1rem 1.35rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: isLight ? 'color-mix(in srgb, var(--accent-amber) 12%, transparent)' : 'color-mix(in srgb, var(--accent-amber) 15%, transparent)',
              border: isLight ? '1px solid color-mix(in srgb, var(--accent-amber) 30%, transparent)' : '1px solid color-mix(in srgb, var(--accent-amber) 30%, transparent)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-amber, var(--accent-amber))',
              flexShrink: 0
            }}>
              <Receipt size={22} strokeWidth={2.2} />
            </div>

            <div>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-dim, #94a3b8)', fontWeight: 600, display: 'block' }}>
                Total Amount Due
              </span>
              <span className="font-mono" style={{
                fontSize: '1.95rem',
                fontWeight: 900,
                color: isLight ? '#16a34a' : '#4ade80',
                lineHeight: 1.1,
                display: 'block',
                textShadow: isLight ? 'none' : '0 0 16px rgba(74, 222, 128, 0.28)'
              }}>
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>

          {/* Subtotal & GST breakdown (Highlighted in cyan as 2nd image) */}
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.3rem',
            textAlign: 'right',
            fontSize: '0.82rem'
          }}>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.8rem', color: 'var(--text-dim, #94a3b8)' }}>
              <span>Subtotal</span>
              <span className="font-mono" style={{ color: isLight ? '#0891b2' : '#22d3ee', fontWeight: 800 }}>
                {formatCurrency(subtotal)}
              </span>
            </div>
            {discountAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.8rem', color: 'var(--text-dim, #94a3b8)' }}>
                <span>Discount</span>
                <span className="font-mono" style={{ color: '#f87171', fontWeight: 800 }}>
                  -{formatCurrency(discountAmount)}
                </span>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.8rem', color: 'var(--text-dim, #94a3b8)' }}>
              <span>GST (5%)</span>
              <span className="font-mono" style={{ color: isLight ? '#0891b2' : '#22d3ee', fontWeight: 800 }}>
                {formatCurrency(taxAmount)}
              </span>
            </div>
            {serviceChargeAmount > 0 && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.8rem', color: 'var(--text-dim, #94a3b8)' }}>
                <span>Service (5%)</span>
                <span className="font-mono" style={{ color: isLight ? '#0891b2' : '#22d3ee', fontWeight: 800 }}>
                  {formatCurrency(serviceChargeAmount)}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Select Payment Mode 2-Tab Bar */}
        <div>
          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.45rem',
            marginBottom: '0.6rem',
            fontSize: '0.82rem',
            fontWeight: 700,
            color: 'var(--text-main, #cbd5e1)'
          }}>
            <Banknote size={15} color="var(--text-dim, #94a3b8)" />
            <span>Select Payment Mode</span>
          </div>

          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '0.65rem'
          }}>
            {[
              { id: 'upi', label: 'UPI / Dynamic QR', icon: QrCode },
              { id: 'cash', label: 'Cash Tender', icon: Banknote }
            ].map(tab => {
              const Icon = tab.icon;
              const isActive = paymentMethod === tab.id;

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setPaymentMethod(tab.id)}
                  className={`payment-tab-btn ${isActive ? 'active' : ''}`}
                >
                  <Icon size={20} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Payment Mode Dynamic Content Box */}
        {paymentMethod === 'upi' && (
          <div style={{
            background: isLight ? 'var(--bg-tertiary, #f8fafc)' : 'rgba(15, 23, 42, 0.65)',
            border: isLight ? '1px solid var(--border-subtle, #e2e8f0)' : '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '14px',
            padding: '1.25rem 1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '1.6rem'
          }}>
            {/* Stylized QR Code with Amber Corner Brackets */}
            <div style={{
              position: 'relative',
              padding: '8px',
              flexShrink: 0
            }}>
              {/* Corner Brackets */}
              <div style={{ position: 'absolute', top: 0, left: 0, width: '15px', height: '15px', borderTop: '2.5px solid var(--accent-amber, var(--accent-amber))', borderLeft: '2.5px solid var(--accent-amber, var(--accent-amber))', borderRadius: '4px 0 0 0' }} />
              <div style={{ position: 'absolute', top: 0, right: 0, width: '15px', height: '15px', borderTop: '2.5px solid var(--accent-amber, var(--accent-amber))', borderRight: '2.5px solid var(--accent-amber, var(--accent-amber))', borderRadius: '0 4px 0 0' }} />
              <div style={{ position: 'absolute', bottom: 0, left: 0, width: '15px', height: '15px', borderBottom: '2.5px solid var(--accent-amber, var(--accent-amber))', borderLeft: '2.5px solid var(--accent-amber, var(--accent-amber))', borderRadius: '0 0 0 4px' }} />
              <div style={{ position: 'absolute', bottom: 0, right: 0, width: '15px', height: '15px', borderBottom: '2.5px solid var(--accent-amber, var(--accent-amber))', borderRight: '2.5px solid var(--accent-amber, var(--accent-amber))', borderRadius: '0 0 4px 0' }} />

              {activeQr?.image ? <div style={{
                background: 'var(--bg-card)',
                padding: '6px',
                borderRadius: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: isLight ? '0 4px 15px rgba(0,0,0,0.12)' : '0 4px 20px rgba(0,0,0,0.5)'
              }}>
                <img
                  src={activeQr.image}
                  alt={activeQr?.label || "Scan to Pay"}
                  style={{
                    width: '115px',
                    height: '115px',
                    objectFit: 'contain',
                    borderRadius: '4px',
                    display: 'block'
                  }}
                />
              </div> : <div role="status" style={{ width: 115, height: 115, display: 'grid', placeItems: 'center', padding: '8px', boxSizing: 'border-box', border: '1px dashed var(--border-card)', borderRadius: '10px', color: 'var(--text-dim)', textAlign: 'center', fontSize: '0.75rem', fontWeight: 700 }}>No UPI QR configured</div>}
            </div>

            {/* Scan & Pay Instructions & Brand Badges */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.45rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                  <Zap size={16} color="var(--accent-amber, var(--accent-amber))" fill="var(--accent-amber, var(--accent-amber))" />
                  <span style={{ fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-main, #ffffff)' }}>
                    {activeQr?.image ? 'Scan & Pay' : 'UPI payment unavailable'}
                  </span>
                </div>
                <span className="font-mono" style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--accent-amber, var(--accent-amber))' }}>
                  {formatCurrency(grandTotal)}
                </span>
              </div>

              {/* Configured QR Label */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-dim, #cbd5e1)', fontWeight: 600 }}>
                  {activeQr?.label || "Add a real UPI QR in Settings to accept UPI payments."}
                </span>
              </div>

              {/* Counter / Channel Selector if multiple QRs configured */}
              {configuredQrs.length > 1 && (
                <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', margin: '2px 0' }}>
                  {configuredQrs.map((q, idx) => (
                    <button
                      key={q.id || idx}
                      type="button"
                      onClick={() => handleSelectQr(idx)}
                      style={{
                        background: selectedQrIndex === idx
                          ? 'var(--accent-amber, var(--accent-amber))'
                          : isLight
                          ? '#f1f5f9'
                          : 'rgba(255, 255, 255, 0.08)',
                        color: selectedQrIndex === idx ? '#ffffff' : 'var(--text-main, #cbd5e1)',
                        border: selectedQrIndex === idx
                          ? '1px solid var(--accent-amber, var(--accent-amber))'
                          : isLight
                          ? '1px solid #cbd5e1'
                          : '1px solid rgba(255, 255, 255, 0.12)',
                        borderRadius: '6px',
                        padding: '2px 8px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      {q.label || `QR #${idx + 1}`}
                    </button>
                  ))}
                </div>
              )}

              {/* UPI Brand Badges: GPay, PhonePe, Paytm, BHIM */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                flexWrap: 'wrap',
                marginTop: '0.15rem'
              }}>
                {/* GPay Badge */}

                <div style={{
                  background: '#ffffff',
                  color: '#1f2937',
                  padding: '4px 10px',
                  borderRadius: '16px',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '5px',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.25)',
                  border: '1.5px solid #e2e8f0',
                  lineHeight: 1
                }}>
                  <span style={{ color: '#4285F4', fontWeight: 900, fontSize: '0.85rem' }}>G</span>
                  <span style={{ color: '#1f2937', fontWeight: 800 }}>Pay</span>
                </div>

                {/* PhonePe Badge */}
                <div style={{
                  background: '#5f259f',
                  color: '#ffffff',
                  padding: '3px 9px',
                  borderRadius: '16px',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.12)'
                }}>
                  <span style={{ background: 'var(--bg-card)', color: '#5f259f', width: '12px', height: '12px', borderRadius: '50%', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.55rem', fontWeight: 900 }}>पे</span>
                  <span>PhonePe</span>
                </div>

                {/* Paytm Badge */}
                <div style={{
                  background: '#002e6e',
                  color: '#ffffff',
                  padding: '3px 9px',
                  borderRadius: '16px',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '2px',
                  boxShadow: '0 2px 6px rgba(0,0,0,0.12)'
                }}>
                  <span>Pay</span>
                  <span style={{ color: '#00b9f1' }}>tm</span>
                </div>

                {/* BHIM Badge */}
                <div style={{
                  background: 'var(--bg-card)',
                  border: '1px solid var(--neutral-border)',
                  color: 'var(--text-main)',
                  padding: '3px 9px',
                  borderRadius: '16px',
                  fontSize: '0.68rem',
                  fontWeight: 800,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '3px'
                }}>
                  <span style={{ color: '#10b981' }}>▶</span>
                  <span>BHIM</span>
                </div>
              </div>

              {/* Secure & Encrypted footer tag */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
                fontSize: '0.72rem',
                color: 'var(--text-dim, #64748b)',
                marginTop: '0.2rem'
              }}>
                <ShieldCheck size={13} color="#10b981" />
                <span>Secure & Encrypted</span>
              </div>
            </div>
          </div>
        )}

        {paymentMethod === 'cash' && (
          <div style={{
            background: isLight ? 'var(--bg-tertiary, #f8fafc)' : 'rgba(15, 23, 42, 0.65)',
            border: isLight ? '1px solid var(--border-subtle, #e2e8f0)' : '1px solid rgba(255, 255, 255, 0.08)',
            borderRadius: '14px',
            padding: '1.25rem 1.5rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem'
          }}>
            <label style={{ fontSize: '0.78rem', color: 'var(--text-dim, #94a3b8)', fontWeight: 600 }}>
              Cash Tendered (₹):
            </label>
            <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 140px', minWidth: '130px' }}>
                <input
                  ref={cashInputRef}
                  type="text"
                  inputMode="decimal"
                  value={cashTendered}
                  onFocus={handleCashFocus}
                  onKeyDown={handleCashKeyDown}
                  onChange={handleCashChange}
                  placeholder="0.00"
                  style={{
                    width: '100%',
                    boxSizing: 'border-box',
                    background: isLight ? '#ffffff' : 'rgba(2, 6, 23, 0.8)',
                    border: '1.5px solid var(--accent-amber, var(--accent-amber))',
                    borderRadius: '8px',
                    padding: '0.55rem 0.8rem',
                    color: 'var(--text-main, #ffffff)',
                    fontSize: '1.15rem',
                    fontFamily: 'var(--font-mono, monospace)',
                    fontWeight: 800,
                    outline: 'none',
                    textAlign: 'right',
                    MozAppearance: 'textfield',
                    WebkitAppearance: 'none',
                    appearance: 'none',
                  }}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.35rem', flex: '2 1 300px', flexWrap: 'wrap', alignItems: 'center' }}>
                {[grandTotal, 500, 1000, 2000, 5000].map((quickVal, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => handleQuickCash(quickVal)}
                    style={{
                      flex: '1 1 0px',
                      minWidth: '52px',
                      background: Number(cashTendered) === Number(quickVal)
                        ? 'var(--accent-amber, var(--accent-amber))'
                        : isLight
                        ? '#f1f5f9'
                        : 'rgba(255, 255, 255, 0.06)',
                      color: Number(cashTendered) === Number(quickVal)
                        ? '#ffffff'
                        : 'var(--text-main, #f8fafc)',
                      border: Number(cashTendered) === Number(quickVal)
                        ? '1px solid var(--accent-amber, var(--accent-amber))'
                        : isLight
                        ? '1px solid #cbd5e1'
                        : '1px solid rgba(255, 255, 255, 0.1)',
                      padding: '0.55rem 0.45rem',
                      borderRadius: '8px',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      textAlign: 'center',
                      whiteSpace: 'nowrap',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    {i === 0 ? 'Exact' : `₹${quickVal}`}
                  </button>
                ))}
              </div>
            </div>

            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              paddingTop: '0.55rem',
              borderTop: isLight ? '1px solid #e2e8f0' : '1px solid rgba(255, 255, 255, 0.08)',
              fontSize: '0.86rem'
            }}>
              <span style={{ color: 'var(--text-dim, #94a3b8)', fontWeight: 600 }}>Change to Return:</span>
              <span className="font-mono" style={{
                fontSize: '1.35rem',
                fontWeight: 900,
                color: changeDue >= 0 ? '#10b981' : '#ef4444'
              }}>
                {formatCurrency(changeDue)}
              </span>
            </div>
          </div>
        )}

        {/* Footer Action Buttons */}
        <div style={{
          display: 'flex',
          gap: '0.85rem',
          alignItems: 'center',
          marginTop: '0.2rem'
        }}>
          {/* Cancel Button */}
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            style={{
              flex: 1,
              height: '46px',
              borderRadius: '10px',
              border: isLight ? '1px solid #cbd5e1' : '1px solid rgba(255, 255, 255, 0.12)',
              background: isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.06)',
              color: 'var(--text-main, #e2e8f0)',
              fontWeight: 700,
              fontSize: '0.88rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.45rem',
              cursor: 'pointer',
              transition: 'all 0.15s ease'
            }}
            onMouseEnter={e => e.currentTarget.style.background = isLight ? '#e2e8f0' : 'rgba(255, 255, 255, 0.1)'}
            onMouseLeave={e => e.currentTarget.style.background = isLight ? '#f1f5f9' : 'rgba(255, 255, 255, 0.06)'}
          >
            <ArrowLeft size={16} />
            <span>Cancel</span>
          </button>

          {processingError && (
            <div role="alert" style={{ margin: "0 0 12px", padding: "10px 12px", borderRadius: 8, border: "1px solid rgba(248, 113, 113, .45)", background: "rgba(127, 29, 29, .25)", color: "#fecaca", fontSize: 13, lineHeight: 1.45 }}>
              {processingError}
            </div>
          )}

          {/* Confirm & Vacate Table Button (Vibrant Orange-Amber Gradient) */}
          <button
            type="button"
            onClick={handleSettle}
            disabled={hasInvalidItems || isProcessing || upiUnavailable}
            title={hasInvalidItems ? "Remove or correct unnamed/invalid items before settling" : upiUnavailable ? "Configure a real UPI QR or select Cash" : "Settle bill"}
            style={{
              flex: 2,
              height: '46px',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)',
              color: '#ffffff',
              fontWeight: 800,
              fontSize: '0.92rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              cursor: isProcessing || hasInvalidItems || upiUnavailable ? 'not-allowed' : 'pointer',
              opacity: hasInvalidItems || upiUnavailable ? 0.55 : 1,
              boxShadow: '0 6px 20px color-mix(in srgb, var(--accent-saffron) 40%, transparent)',
              transition: 'all 0.18s ease'
            }}
            onMouseEnter={e => {
              if (!isProcessing) {
                e.currentTarget.style.filter = 'brightness(1.08)';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }
            }}
            onMouseLeave={e => {
              e.currentTarget.style.filter = 'none';
              e.currentTarget.style.transform = 'translateY(0)';
            }}
          >
            <CheckCircle2 size={19} strokeWidth={2.2} />
            <span>{isProcessing ? 'Processing Settlement...' : (confirmLabel || `Confirm & Vacate ${table.name}`)}</span>
          </button>
        </div>
      </div>
    </div>

  );
}
