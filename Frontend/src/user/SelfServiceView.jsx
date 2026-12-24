import React, { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { SkeletonMenuCard } from "../common/Skeletons";
import {
  Smartphone,
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  CheckCircle2,
  X,
  CreditCard,
  Banknote,
  QrCode,
  ArrowRight,
  RotateCcw,
  Sparkles,
  UtensilsCrossed,
  FileText,
  AlertCircle,
  Clock,
  IndianRupee,
  Building2,
  ShieldCheck,
  Package,
  Printer,
  RefreshCw,
} from "lucide-react";
import { formatCurrency } from "../utils/formatCurrency";
import { calculateOrderFinancials } from "../utils/pricingCalculator";
import { getMenuItemImage, handleDishImageError } from "../utils/menuImageHelper";
import {
  apiCreateSelfServiceOrder,
  apiGetSelfServiceOrder,
  apiInitiateSelfServicePayment,
  apiConfirmSelfServicePayment,
} from "../api/orderApi";
import { subscribeToRealtimeEvents } from "../realtime/realtimeService";
import { parseJwt } from "../utils/auth";
import QRCode from "../utils/qrCode";
import { SelfServicePreviewModal } from "./SelfServicePreviewModal";
import { SelfServiceOrderTracking } from "./SelfServiceOrderTracking";
import { ReceiptModal } from "./ReceiptModal";
import "../common/MenuCatalogLayout.css";
import "./TakeawayView.css";
import "./SelfServiceView.css";
import {
  ClipboardList as SsClipboardList,
  ShoppingBag as SsShoppingBag,
  RefreshCw as SsRefreshCw,
  History as SsHistory,
  Receipt as SsReceipt,
  UserCheck as SsUserCheck,
} from "lucide-react";
import MenuItemCard from "../common/MenuItemCard";
import SearchableSelect from "../common/SearchableSelect";
import { findCustomerByPhone } from "../utils/customerStorage";
import {
  apiGetAdminSelfServiceOrders,
  apiUpdateSelfServiceOrderStatus,
} from "../api/orderApi";
import {
  normalizeSelfServiceOrder,
  SelfServiceActiveOrdersTab,
  SelfServiceOrderDetailsModal,
  SelfServicePaidOrdersModal,
  SelfServiceHistoryModal,
} from "./SelfServiceOrdersPanels";

export function SelfServiceView({
  currentSession = null,
  menuItems = [],
  menuLoading = false,
  menuError = null,
  onRetryMenu = null,
  restaurantSettings = {},
  onShowReceipt = null,
  onOrderPlaced = null,
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [dietaryFilter, setDietaryFilter] = useState("all"); // 'all' | 'veg' | 'non-veg' | 'special'

  // Tenant & branch isolation: resolve BOTH restaurant ID and branch ID from authenticated context
  const cartStorageKey = useMemo(() => {
    let tokenClaims = null;
    try {
      const token = localStorage.getItem("avsr_jwt_token") || localStorage.getItem("token");
      if (token) tokenClaims = parseJwt(token);
    } catch {}

    const firstNonEmpty = (...vals) => {
      for (const v of vals) {
        const s = v === undefined || v === null ? "" : String(v).trim();
        if (s) return s;
      }
      return "";
    };

    const rawRestId = firstNonEmpty(
      restaurantSettings?.restaurantId,
      restaurantSettings?.RestaurantId,
      currentSession?.restaurantId,
      currentSession?.restaurant_id,
      tokenClaims?.restaurantId,
      tokenClaims?.restaurant_id
    );

    const rawBranchId = firstNonEmpty(
      restaurantSettings?.branchId,
      restaurantSettings?.BranchId,
      currentSession?.branchId,
      currentSession?.branch_id,
      tokenClaims?.branchId,
      tokenClaims?.branch_id
    );

    const cleanRest = String(rawRestId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_");
    const cleanBranch = String(rawBranchId || "").trim().replace(/[^a-zA-Z0-9_-]/g, "_");

    if (cleanRest && cleanBranch) {
      return `gourmet_pos_self_service_cart_r_${cleanRest}_b_${cleanBranch}_v1`;
    }
    if (cleanBranch) {
      return `gourmet_pos_self_service_cart_b_${cleanBranch}_v1`;
    }
    if (cleanRest) {
      return `gourmet_pos_self_service_cart_r_${cleanRest}_v1`;
    }

    // When tenant context is completely missing/unauthenticated, scope to an isolated ephemeral guest key
    // so it never silently restores or leaks an authenticated restaurant or branch cart.
    return "gourmet_pos_self_service_cart_guest_unscoped_v1";
  }, [
    restaurantSettings?.restaurantId,
    restaurantSettings?.RestaurantId,
    restaurantSettings?.branchId,
    restaurantSettings?.BranchId,
    currentSession?.restaurantId,
    currentSession?.restaurant_id,
    currentSession?.branchId,
    currentSession?.branch_id,
  ]);

  const [cart, setCart] = useState(() => {
    try {
      const saved = sessionStorage.getItem(cartStorageKey);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isReviewOpen, setIsReviewOpen] = useState(false);

  // Customer contact details & idempotency key for Self Service order
  const [customerName, setCustomerName] = useState(() => {
    const isCustomer = String(currentSession?.role || currentSession?.rawRole || "").toLowerCase() === "customer";
    return isCustomer ? (currentSession?.fullName || currentSession?.name || "") : "";
  });
  const [customerPhone, setCustomerPhone] = useState(() => {
    const isCustomer = String(currentSession?.role || currentSession?.rawRole || "").toLowerCase() === "customer";
    return isCustomer ? (currentSession?.phone || currentSession?.mobile || "") : "";
  });
  const [phoneError, setPhoneError] = useState("");
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  // Order submission, error handling & confirmed order display states (Phase 2B.1)
  const [isSubmittingOrder, setIsSubmittingOrder] = useState(false);
  const [orderError, setOrderError] = useState("");
  const [confirmedOrder, setConfirmedOrder] = useState(null);

  // Phase 2B.2 Payment UI States
  const [isPaymentOpen, setIsPaymentOpen] = useState(false);
  const [paymentStep, setPaymentStep] = useState("select"); // 'select' | 'pending_verification' | 'confirmed'
  const [paymentOrder, setPaymentOrder] = useState(null);
  const [selectedPaymentMethod, setSelectedPaymentMethod] = useState("upi"); // 'upi' | 'cash' | 'card'
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [paymentSubmitting, setPaymentSubmitting] = useState(false);
  const [confirmingStaffPayment, setConfirmingStaffPayment] = useState(false);
  const [checkingPaymentStatus, setCheckingPaymentStatus] = useState(false);
  const [paymentMessage, setPaymentMessage] = useState("");
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [upiUtr, setUpiUtr] = useState("");
  const [localReceiptOrder, setLocalReceiptOrder] = useState(null);
  const [readyAlert, setReadyAlert] = useState(null);

  // Determine whether the active session has Staff/Admin/Cashier privileges to directly confirm payment
  const isStaffOperator = useMemo(() => {
    let tokenClaims = null;
    try {
      const token = localStorage.getItem("avsr_jwt_token") || localStorage.getItem("token");
      if (token) tokenClaims = parseJwt(token);
    } catch {}
    const roleRaw = String(
      currentSession?.rawRole ||
      currentSession?.role ||
      tokenClaims?.roleName ||
      tokenClaims?.role ||
      ""
    ).trim().toLowerCase();
    return [
      "admin",
      "superadmin",
      "super admin",
      "platformsuperadmin",
      "restaurantowner",
      "restaurantadmin",
      "manager",
      "branch manager",
      "branchmanager",
      "cashier",
      "pos cashier",
      "user pos",
    ].includes(roleRaw);
  }, [currentSession]);

  // Phase 2B.3 Invoice & Receipt Preview State
  const [previewOrder, setPreviewOrder] = useState(null);

  // Phase 2B.4 Order Tracking State (authoritative backend-confirmed order only)
  const [trackingOrder, setTrackingOrder] = useState(null);
  const [trackingLoading, setTrackingLoading] = useState(false);
  const [trackingError, setTrackingError] = useState("");

  // Resolved branch context for API scoping
  const explicitBranchId = useMemo(() => {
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

    return null;
  }, [
    restaurantSettings?.branchId,
    restaurantSettings?.BranchId,
    restaurantSettings?.restaurantId,
    restaurantSettings?.RestaurantId,
    currentSession,
  ]);

  const resolvedBranchId = useMemo(() => {
    if (explicitBranchId) return explicitBranchId;
    let hasClaims = Boolean(currentSession);
    if (!hasClaims) {
      try {
        const token = localStorage.getItem("avsr_jwt_token") || localStorage.getItem("token");
        if (token) hasClaims = Boolean(parseJwt(token));
      } catch {}
    }
    return hasClaims ? 1 : null;
  }, [explicitBranchId, currentSession]);

  // When branch or restaurant context switches, immediately load the active branch's cart
  useEffect(() => {
    if (!cartStorageKey) return;
    try {
      const saved = sessionStorage.getItem(cartStorageKey);
      setCart(saved ? JSON.parse(saved) : []);
    } catch {
      setCart([]);
    }
  }, [cartStorageKey]);

  // Synchronize cart with sessionStorage whenever cart changes for the active branch context
  useEffect(() => {
    if (!cartStorageKey) return;
    try {
      sessionStorage.setItem(cartStorageKey, JSON.stringify(cart));
    } catch (err) {
      console.warn("Failed to persist self service cart to sessionStorage:", err);
    }
  }, [cart, cartStorageKey]);

  // Cart Price & Product Integrity: Reconcile cart items against live backend menu
  // 1. Never trust old/tampered stored prices - always override with current menu price
  // 2. Safely remove products that were deleted or became unavailable
  useEffect(() => {
    if (!Array.isArray(menuItems) || menuItems.length === 0) return;

    setCart((prevCart) => {
      if (!Array.isArray(prevCart) || prevCart.length === 0) return prevCart;

      let hasModifications = false;
      const verifiedCart = [];

      for (const item of prevCart) {
        const liveDish = menuItems.find(
          (m) => String(m.id || m.menuItemId) === String(item.id || item.menuItemId)
        );

        // Safe drop if item no longer exists in menu or is marked unavailable
        const isStillAvailable =
          liveDish &&
          liveDish.isAvailable !== false &&
          liveDish.available !== false &&
          liveDish.status !== "inactive";

        if (!isStillAvailable) {
          hasModifications = true;
          continue;
        }

        const freshPrice = Number(liveDish.price || liveDish.unitPrice || 0);
        const freshName = liveDish.name || liveDish.dishName || item.name;

        if (item.price !== freshPrice || item.name !== freshName) {
          hasModifications = true;
          verifiedCart.push({
            ...item,
            name: freshName,
            price: freshPrice,
          });
        } else {
          verifiedCart.push(item);
        }
      }

      return hasModifications ? verifiedCart : prevCart;
    });
  }, [menuItems]);


  // Categories extraction
  const categories = useMemo(() => {
    const set = new Set();
    menuItems.forEach((item) => {
      const cat = item.category || item.categoryName || item.dishCategory;
      if (cat && typeof cat === "string" && cat.trim()) {
        set.add(cat.trim());
      }
    });
    return Array.from(set).sort();
  }, [menuItems]);

  // Filtered menu items
  const filteredMenuItems = useMemo(() => {
    return menuItems.filter((item) => {
      // 1. Category check
      if (selectedCategory !== "all") {
        const cat = item.category || item.categoryName || item.dishCategory || "";
        if (cat.trim().toLowerCase() !== selectedCategory.toLowerCase()) {
          return false;
        }
      }

      // 2. Dietary check
      if (dietaryFilter === "veg") {
        const d = String(item.dietary || item.dietaryType || "").toLowerCase();
        if (d !== "veg" && d !== "vegetarian") return false;
      } else if (dietaryFilter === "non-veg") {
        const d = String(item.dietary || item.dietaryType || "").toLowerCase();
        if (!d.includes("non")) return false;
      } else if (dietaryFilter === "special") {
        if (!item.isSpecial && !item.special) return false;
      }

      // 3. Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const name = String(item.name || item.dishName || "").toLowerCase();
        const desc = String(item.description || "").toLowerCase();
        const cat = String(item.category || item.categoryName || "").toLowerCase();
        if (!name.includes(q) && !desc.includes(q) && !cat.includes(q)) {
          return false;
        }
      }

      return true;
    });
  }, [menuItems, selectedCategory, dietaryFilter, searchQuery]);

  // Cart operations (modifying cart invalidates pending idempotency key to prevent key reuse on changed carts)
  const addToCart = (item) => {
    // Prevent adding unavailable items
    const isAvail = item.isAvailable !== false && item.available !== false && item.status !== "inactive";
    if (!isAvail) return;

    setIdempotencyKey("");
    setOrderError("");

    setCart((prev) => {
      const itemId = item.id || item.menuItemId || item.backendId;
      const existing = prev.find((i) => (i.id || i.menuItemId) === itemId);
      if (existing) {
        return prev.map((i) =>
          (i.id || i.menuItemId) === itemId ? { ...i, quantity: i.quantity + 1 } : i
        );
      }
      return [
        ...prev,
        {
          id: itemId,
          menuItemId: itemId,
          name: item.name || item.dishName || "Item",
          price: Number(item.price || item.unitPrice || 0),
          quantity: 1,
          category: item.category || "",
          image: item.image || item.imageUrl || "",
          dietary: item.dietary || item.dietaryType || "veg",
        },
      ];
    });
  };

  const updateCartQuantity = (itemId, delta) => {
    setIdempotencyKey("");
    setOrderError("");

    setCart((prev) =>
      prev
        .map((item) => {
          if ((item.id || item.menuItemId) === itemId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean)
    );
  };

  const removeFromCart = (itemId) => {
    setIdempotencyKey("");
    setOrderError("");
    setCart((prev) => prev.filter((item) => (item.id || item.menuItemId) !== itemId));
  };

  const clearCart = () => {
    setIdempotencyKey("");
    setOrderError("");
    setCart([]);
    if (cartStorageKey) {
      try {
        sessionStorage.removeItem(cartStorageKey);
      } catch {}
    }
  };

  // Financial calculation integrated with POS rules and active restaurant settings
  // Service charge is strictly excluded for Self Service orders.
  const financials = useMemo(() => {
    return calculateOrderFinancials(cart, {
      orderType: "SelfService",
      foodGstRate: restaurantSettings?.foodGstRate ?? restaurantSettings?.taxRate ?? 5,
      serviceChargeEnabled: false,
      serviceChargeRate: 0,
      roundingMode: restaurantSettings?.roundingMode ?? "nearest",
      discountPercent: 0,
      discountAmount: 0,
      tipAmount: 0,
    });
  }, [cart, restaurantSettings]);

  const {
    subtotal,
    taxableAmount,
    foodGstRate,
    cgstRate,
    sgstRate,
    cgstAmount,
    sgstAmount,
    taxAmount,
    serviceChargeEnabled,
    serviceChargeRate,
    serviceChargeAmount,
    discountAmount,
    discountPercent,
    unroundedTotal,
    roundingMode,
    roundingAdjustment,
    finalPayable,
    itemCount: totalItemCount,
  } = financials;
  const grandTotal = finalPayable;

  const validateCustomerPhone = (rawPhone) => {
    const trimmed = String(rawPhone || "").trim();
    if (!trimmed) {
      return "";
    }
    const digits = trimmed.replace(/\D/g, "");
    const localDigits = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
    if (localDigits.length < 10 || localDigits.length > 15) {
      return "Please enter a valid 10-digit mobile number (e.g. 9876543210), or leave it blank.";
    }
    return "";
  };

  // Proceed Button: Validate customer phone, then open order review with a newly generated idempotency key
  const handleProceedClick = () => {
    if (cart.length === 0) return;
    const err = validateCustomerPhone(customerPhone);
    if (err) {
      setPhoneError(err);
      return;
    }
    setPhoneError("");
    const newKey = `ss_order_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    setIdempotencyKey(newKey);
    setOrderError("");
    setIsReviewOpen(true);
  };

  // Submit Self Service Order to Phase 2B.1 Backend API
  const handleSubmitSelfServiceOrder = async () => {
    if (cart.length === 0 || isSubmittingOrder) return;

    const pErr = validateCustomerPhone(customerPhone);
    if (pErr) {
      setPhoneError(pErr);
      setOrderError(pErr);
      return;
    }
    setPhoneError("");

    setIsSubmittingOrder(true);
    setOrderError("");

    // Preserve existing idempotency key across retries, or initialize if empty
    const activeKey = idempotencyKey || `ss_order_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    if (!idempotencyKey) {
      setIdempotencyKey(activeKey);
    }

    try {
      const orderPayload = {
        items: cart.map((item) => {
          const rawId = item.menuItemId ?? item.id ?? item.backendId ?? 0;
          const cleanId = typeof rawId === "string" ? rawId.replace(/^m-/, "") : rawId;
          const numId = parseInt(cleanId, 10);
          return {
            menuItemId: !isNaN(numId) && numId > 0 ? numId : 0,
            name: item.name || item.dishName || undefined,
            quantity: Math.max(1, parseInt(item.quantity || 1, 10) || 1),
            notes: item.notes || "Self Service Order",
          };
        }),
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        specialInstructions: specialInstructions.trim() || undefined,
        idempotencyKey: activeKey,
      };

      const res = await apiCreateSelfServiceOrder(orderPayload, resolvedBranchId);

      if (res?.success && res.data) {
        const orderData = res.data.data ?? res.data;
        setIsReviewOpen(false);
        clearCart();
        setIdempotencyKey("");
        setCustomerName("");
        setCustomerPhone("");
        setSpecialInstructions("");
        setSelectedPaymentMethod("upi");
        setPaymentMessage("");
        setPaymentSuccess(false);
        setUpiUtr("");
        setPaymentStep("select");
        setConfirmedOrder(orderData);
        setPaymentOrder(orderData);
        setIsPaymentOpen(true);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("avsr-orders-updated"));
        }
        if (typeof onOrderPlaced === "function") {
          onOrderPlaced(orderData);
        }
      } else {
        // Cart is strictly preserved on error
        setOrderError(res?.error || "Failed to create order. Please verify your connection and try again.");
      }
    } catch (err) {
      // Cart is strictly preserved on network/server failure
      setOrderError(err?.message || "Cannot connect to the server. Please verify the backend is running and retry.");
    } finally {
      setIsSubmittingOrder(false);
    }
  };

  // Close order confirmation modal and switch to Active Orders with fresh server state
  const handleCloseConfirmedOrder = () => {
    setConfirmedOrder(null);
    setIsPaymentOpen(false);
    setPaymentOrder(null);
    setPreviewOrder(null);
    setTrackingOrder(null);
    setLocalReceiptOrder(null);
    setPaymentStep("select");
    setPaymentMessage("");
    setPaymentSuccess(false);
    setUpiUtr("");
    setActiveView("active");
    loadSelfServiceOrders({ silent: true });
  };

  // Close payment modal while preserving confirmedOrder summary underneath
  const handleClosePaymentModal = () => {
    setIsPaymentOpen(false);
    setPaymentOrder(null);
    setPaymentMessage("");
    setPaymentSuccess(false);
    setUpiUtr("");
    setPaymentStep("select");
    loadSelfServiceOrders({ silent: true });
  };

  const applyConfirmedOrderUpdate = (freshOrder) => {
    if (!freshOrder) return;
    setPaymentOrder((prev) => ({ ...(prev || {}), ...freshOrder }));
    setConfirmedOrder((prev) => ({ ...(prev || {}), ...freshOrder }));
    const isPaid =
      String(freshOrder.paymentStatus || "").toLowerCase() === "paid" ||
      String(freshOrder.status || "").toLowerCase() === "settled";
    if (isPaid) {
      setPaymentSuccess(true);
      setPaymentStep("confirmed");
      setPaymentMessage("Payment verified and official invoice issued.");
    }
  };

  const handleConfirmPaymentMethod = async () => {
    const orderId = paymentOrder?.orderId ?? paymentOrder?.id;
    if (!orderId || paymentSubmitting) return;
    setPaymentSubmitting(true);
    setPaymentMessage("");

    try {
      // For POS Staff / Admin / Cashier: verify & issue official invoice + KOT in one step (skip Pending Verification screen)
      if (isStaffOperator) {
        const confirmRes = await apiConfirmSelfServicePayment(
          orderId,
          {
            paymentMethod: selectedPaymentMethod.toUpperCase(),
            amount: activePayableAmount,
            transactionReference: selectedPaymentMethod === "upi" ? upiUtr.trim() || undefined : undefined,
          },
          resolvedBranchId
        );
        if (confirmRes?.success && confirmRes.data) {
          const updated = confirmRes.data?.data ?? confirmRes.data;
          applyConfirmedOrderUpdate(updated);
          if (typeof window !== "undefined") {
            window.dispatchEvent(new CustomEvent("avsr-orders-updated"));
            window.dispatchEvent(new CustomEvent("avsr-invoices-updated"));
          }
          if (typeof onOrderPlaced === "function") {
            onOrderPlaced(updated);
          }
        } else {
          setPaymentSuccess(false);
          setPaymentMessage(confirmRes?.error || "Could not confirm payment. Please try again.");
        }
        return;
      }

      // Customer portal session fallback: initiate payment request for cashier verification
      const res = await apiInitiateSelfServicePayment(
        orderId,
        selectedPaymentMethod.toUpperCase(),
        {
          transactionReference: selectedPaymentMethod === "upi" ? upiUtr.trim() : undefined,
          notes:
            selectedPaymentMethod === "cash"
              ? "Pay at cashier counter requested"
              : selectedPaymentMethod === "card"
                ? "Card machine payment requested at counter"
                : upiUtr.trim()
                  ? `UPI payment submitted (Ref: ${upiUtr.trim()})`
                  : "UPI payment submitted",
        },
        resolvedBranchId
      );
      if (res?.success && res.data) {
        const data = res.data?.data ?? res.data;
        const methodLabel =
          selectedPaymentMethod === "cash" ? "Cash" : selectedPaymentMethod === "card" ? "Card" : "UPI";
        setPaymentSuccess(true);
        setPaymentMessage(
          data.message ||
            `Payment choice registered (${methodLabel}) for ${activeOrderNumber}. Please complete payment at the counter; this screen updates automatically once confirmed.`
        );
        setPaymentOrder((prev) =>
          prev
            ? {
                ...prev,
                paymentMethod: methodLabel,
                qrPayload: data.qrPayload || prev.qrPayload,
                activeQrImage: data.activeQrImage || prev.activeQrImage,
                activeQrLabel: data.activeQrLabel || prev.activeQrLabel,
                gatewayConfigured: data.gatewayConfigured,
              }
            : prev
        );
        setConfirmedOrder((prev) => (prev ? { ...prev, paymentMethod: methodLabel } : prev));
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("avsr-orders-updated"));
        }
      } else {
        setPaymentSuccess(false);
        setPaymentMessage(res?.error || "Could not register payment. Please try again.");
      }
    } catch (err) {
      setPaymentSuccess(false);
      setPaymentMessage(err?.message || "Payment failed. Please try again.");
    } finally {
      setPaymentSubmitting(false);
    }
  };

  const handleCheckPaymentStatus = async ({ silent = false } = {}) => {
    const orderId = paymentOrder?.orderId ?? paymentOrder?.id;
    if (!orderId) return;
    if (!silent) setCheckingPaymentStatus(true);
    try {
      const res = await apiGetSelfServiceOrder(orderId, resolvedBranchId);
      if (res?.success && res.data) {
        const fresh = res.data?.data ?? res.data;
        applyConfirmedOrderUpdate(fresh);
      } else if (!silent) {
        setPaymentMessage(res?.error || "Could not fetch latest payment status.");
      }
    } catch (err) {
      if (!silent) {
        setPaymentMessage(err?.message || "Could not check payment status.");
      }
    } finally {
      if (!silent) setCheckingPaymentStatus(false);
    }
  };

  const handleStaffConfirmPayment = async () => {
    const orderId = paymentOrder?.orderId ?? paymentOrder?.id;
    if (!orderId || confirmingStaffPayment) return;
    setConfirmingStaffPayment(true);
    setPaymentMessage("");
    try {
      const res = await apiConfirmSelfServicePayment(
        orderId,
        {
          paymentMethod: selectedPaymentMethod.toUpperCase(),
          amount: activePayableAmount,
          transactionReference: upiUtr.trim() || undefined,
        },
        resolvedBranchId
      );
      if (res?.success && res.data) {
        const updated = res.data?.data ?? res.data;
        applyConfirmedOrderUpdate(updated);
        if (typeof window !== "undefined") {
          window.dispatchEvent(new CustomEvent("avsr-orders-updated"));
          window.dispatchEvent(new CustomEvent("avsr-invoices-updated"));
        }
        if (typeof onOrderPlaced === "function") {
          onOrderPlaced(updated);
        }
      } else {
        setPaymentMessage(res?.error || "Could not confirm payment. Please try again.");
      }
    } catch (err) {
      setPaymentMessage(err?.message || "Payment confirmation failed.");
    } finally {
      setConfirmingStaffPayment(false);
    }
  };

  const handleOpenOfficialReceipt = (targetOrder) => {
    const ord = targetOrder || paymentOrder || confirmedOrder;
    if (!ord) return;
    const normalizedItems = (Array.isArray(ord.items) ? ord.items : []).map((it) => ({
      name: it.name || it.dishName || "Item",
      quantity: Number(it.quantity ?? 1),
      price: Number(it.unitPrice ?? it.price ?? 0),
    }));
    const receiptPayload = {
      id: ord.orderId ?? ord.id,
      orderId: ord.orderId ?? ord.id,
      orderNumber: ord.orderNumber || `ORD-${ord.orderId ?? ord.id}`,
      invoiceNo: ord.invoiceNumber || ord.invoiceNo || ord.orderNumber,
      invoiceNumber: ord.invoiceNumber || ord.invoiceNo || "",
      invoiceId: ord.invoiceId,
      name: "Self Service",
      tableName: "Self Service",
      section: "Self Service Kiosk",
      server: "Self Service Kiosk",
      guests: 1,
      customerName: ord.customerName || "",
      customerPhone: ord.customerPhone || "",
      items: normalizedItems,
      subtotal: Number(ord.financials?.subtotal ?? ord.subtotal ?? 0),
      discountAmount: Number(ord.financials?.discountAmount ?? ord.discountAmount ?? 0),
      taxAmount: Number(ord.financials?.taxAmount ?? ord.taxAmount ?? 0),
      serviceCharge: 0,
      serviceChargeAmount: 0,
      grandTotal: Number(ord.financials?.finalPayable ?? ord.grandTotal ?? 0),
      paymentMethod: ord.paymentMethod || selectedPaymentMethod.toUpperCase(),
      paymentStatus: ord.paymentStatus || "Paid",
      status: ord.status || "Settled",
      isPaid: true,
      settled: true,
      date: ord.updatedAt || ord.createdAt || new Date().toISOString(),
      orderType: "SelfService",
      isSelfService: true,
    };
    if (typeof onShowReceipt === "function") {
      onShowReceipt(receiptPayload, receiptPayload.id);
    } else {
      setLocalReceiptOrder(receiptPayload);
    }
  };

  // Active payable amount & order number from backend-confirmed Phase 2B.1 order
  const activePayableAmount = useMemo(() => {
    if (paymentOrder?.financials?.finalPayable != null) {
      return Number(paymentOrder.financials.finalPayable);
    }
    if (paymentOrder?.grandTotal != null) {
      return Number(paymentOrder.grandTotal);
    }
    return Number(finalPayable || 0);
  }, [paymentOrder, finalPayable]);

  const activeOrderNumber = useMemo(() => {
    if (paymentOrder?.orderNumber) return paymentOrder.orderNumber;
    if (confirmedOrder?.orderNumber) return confirmedOrder.orderNumber;
    return paymentOrder?.orderId ? `ORD-${paymentOrder.orderId}` : "";
  }, [paymentOrder, confirmedOrder]);

  // Initiate payment with backend when payment modal opens or payment method changes during selection
  useEffect(() => {
    const orderId = paymentOrder?.orderId ?? paymentOrder?.id;
    if (!isPaymentOpen || !orderId || paymentStep !== "select") return;
    if (String(paymentOrder?.paymentStatus || "").toLowerCase() === "paid") {
      setPaymentStep("confirmed");
      setPaymentSuccess(true);
      return;
    }
    let cancelled = false;
    apiInitiateSelfServicePayment(orderId, selectedPaymentMethod.toUpperCase(), {}, resolvedBranchId)
      .then((res) => {
        if (cancelled || !res?.success || !res.data) return;
        const initData = res.data?.data ?? res.data;
        setPaymentOrder((prev) =>
          prev
            ? {
                ...prev,
                qrPayload: initData?.qrPayload || prev.qrPayload,
                activeQrImage: initData?.activeQrImage || prev.activeQrImage,
                activeQrLabel: initData?.activeQrLabel || prev.activeQrLabel,
                gatewayConfigured: initData?.gatewayConfigured ?? prev.gatewayConfigured,
              }
            : prev
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isPaymentOpen, paymentOrder?.orderId, selectedPaymentMethod, resolvedBranchId, paymentStep]);

  // Auto-poll and listen for realtime confirmation if customer registered counter/UPI request
  useEffect(() => {
    const orderId = paymentOrder?.orderId ?? paymentOrder?.id;
    if (!isPaymentOpen || !orderId || !paymentSuccess || paymentStep === "confirmed") return;

    const pollTimer = setInterval(() => {
      handleCheckPaymentStatus({ silent: true });
    }, 4000);

    const unsubscribe = subscribeToRealtimeEvents(({ name, payload }) => {
      const eventOrderId = payload?.orderId ?? payload?.OrderId ?? payload?.id ?? payload;
      if (
        name === "SelfServicePaymentConfirmed" ||
        name === "selfservice:paymentConfirmed" ||
        name === "ReceiveInvoiceUpdated" ||
        (name === "OrderUpdated" && String(eventOrderId) === String(orderId))
      ) {
        if (!eventOrderId || String(eventOrderId) === String(orderId) || name === "ReceiveInvoiceUpdated") {
          handleCheckPaymentStatus({ silent: true });
        }
      }
    });

    return () => {
      clearInterval(pollTimer);
      unsubscribe();
    };
  }, [isPaymentOpen, paymentOrder?.orderId, paymentStep, paymentSuccess, resolvedBranchId]);

  // Listen for SelfServiceOrderReady notifications from Kitchen KOT
  useEffect(() => {
    const activeId = confirmedOrder?.orderId ?? paymentOrder?.orderId ?? trackingOrder?.orderId ?? null;
    const unsubscribe = subscribeToRealtimeEvents(({ name, payload }) => {
      if (name === "SelfServiceOrderReady" || name === "selfservice:orderReady") {
        const evtOrderId = payload?.orderId ?? payload?.OrderId;
        if (!activeId || String(evtOrderId) === String(activeId)) {
          setReadyAlert(payload);
          if (confirmedOrder && String(confirmedOrder.orderId) === String(evtOrderId)) {
            setConfirmedOrder((prev) => (prev ? { ...prev, fulfillmentStatus: "Ready" } : prev));
          }
          if (paymentOrder && String(paymentOrder.orderId) === String(evtOrderId)) {
            setPaymentOrder((prev) => (prev ? { ...prev, fulfillmentStatus: "Ready" } : prev));
          }
          if (trackingOrder && String(trackingOrder.orderId) === String(evtOrderId)) {
            setTrackingOrder((prev) => (prev ? { ...prev, fulfillmentStatus: "Ready" } : prev));
          }
        }
      }
    });
    return () => unsubscribe();
  }, [confirmedOrder?.orderId, paymentOrder?.orderId, trackingOrder?.orderId]);

  const handleRefreshTracking = async () => {
    const orderId = trackingOrder?.orderId ?? trackingOrder?.id;
    if (!orderId) return;
    setTrackingLoading(true);
    setTrackingError("");
    try {
      const res = await apiGetSelfServiceOrder(orderId, resolvedBranchId);
      if (res?.success && res.data) {
        const fresh = res.data?.data ?? res.data;
        setTrackingOrder(fresh);
      } else {
        setTrackingError(res?.error || "Could not refresh order status from backend.");
      }
    } catch (err) {
      setTrackingError(err?.message || "Could not refresh order status from backend.");
    } finally {
      setTrackingLoading(false);
    }
  };

  // Prepared to render a genuine QR payload received from a future authenticated backend API.
  // Never generate production payment QR codes from locally configured merchant details.
  const backendQrPayload = paymentOrder?.qrPayload || paymentOrder?.upiQrPayload || "";

  useEffect(() => {
    if (!isPaymentOpen || selectedPaymentMethod !== "upi" || !backendQrPayload) {
      setQrDataUrl("");
      return;
    }
    let isMounted = true;
    QRCode.toDataURL(backendQrPayload, {
      width: 260,
      margin: 2,
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (isMounted) setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("Backend UPI QR rendering error:", err);
        if (isMounted) setQrDataUrl("");
      });
    return () => {
      isMounted = false;
    };
  }, [isPaymentOpen, selectedPaymentMethod, backendQrPayload]);

  // ---------------- Takeaway-Parity Tabs, Active Orders, History & Paid Modals ----------------
  const [activeView, setActiveView] = useState("active"); // "active" | "menu"
  const trackedIdsStorageKey = useMemo(
    () => `hms_ss_tracked_ids_v1_${resolvedBranchId ?? "default"}`,
    [resolvedBranchId]
  );

  // Always start with live backend data (never render stale cached order objects as active truth)
  const [ordersList, setOrdersList] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState("");
  const [selectedOrderDetails, setSelectedOrderDetails] = useState(null);
  const [paidOrdersOpen, setPaidOrdersOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState(null);
  const [hoveredDescription, setHoveredDescription] = useState(null);
  const [matchedCustomer, setMatchedCustomer] = useState(null);
  const autoFilledCustomerNameRef = useRef("");
  const ordersRefreshInFlightRef = useRef(false);

  const extractSelfServiceOrderRecords = useCallback((response) => {
    const queue = [response?.data, response];
    const visited = new Set();
    while (queue.length > 0) {
      const value = queue.shift();
      if (!value || typeof value !== "object" || visited.has(value)) continue;
      visited.add(value);
      if (Array.isArray(value)) return value;
      for (const key of ["data", "orders", "selfServiceOrders", "orderList", "records", "items", "result"]) {
        const nested = value[key];
        if (Array.isArray(nested)) return nested;
        if (nested && typeof nested === "object") queue.push(nested);
      }
    }
    return null;
  }, []);

  const recordTrackedOrderId = useCallback(
    (orderId) => {
      const numId = Number(orderId);
      if (!Number.isFinite(numId) || numId <= 0) return;
      try {
        const raw = sessionStorage.getItem(trackedIdsStorageKey);
        const existing = raw ? JSON.parse(raw) : [];
        const list = Array.isArray(existing) ? existing.map(Number).filter((n) => Number.isFinite(n) && n > 0) : [];
        const updated = [numId, ...list.filter((n) => n !== numId)].slice(0, 30);
        sessionStorage.setItem(trackedIdsStorageKey, JSON.stringify(updated));
      } catch {
        // Ignore storage error
      }
    },
    [trackedIdsStorageKey]
  );

  const upsertSelfServiceOrder = useCallback(
    (rawOrder) => {
      const normalized = normalizeSelfServiceOrder(rawOrder);
      if (!normalized || !normalized.orderId) return;
      recordTrackedOrderId(normalized.orderId);
      setOrdersList((prev) => {
        const idx = prev.findIndex((o) => Number(o.orderId) === Number(normalized.orderId));
        const next =
          idx >= 0
            ? prev.map((o, i) => (i === idx ? { ...o, ...normalized } : o))
            : [normalized, ...prev];
        return next.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      });
    },
    [recordTrackedOrderId]
  );

  const loadSelfServiceOrders = useCallback(
    async ({ silent = false } = {}) => {
      if (ordersRefreshInFlightRef.current) return;
      ordersRefreshInFlightRef.current = true;
      if (!silent) setOrdersLoading(true);

      try {
        const targetBranchParam = explicitBranchId ?? resolvedBranchId;
        let res = await apiGetAdminSelfServiceOrders({}, targetBranchParam);

        // If default fallback branchId=1 was used by a Global Admin whose session has no explicit branch,
        // retry unfiltered so Global Admin sees active self-service orders across branches.
        if (res?.success && !explicitBranchId) {
          const initialRecords = extractSelfServiceOrderRecords(res);
          if (Array.isArray(initialRecords) && initialRecords.length === 0 && targetBranchParam != null) {
            const unfilteredRes = await apiGetAdminSelfServiceOrders({}, null);
            if (unfilteredRes?.success) {
              res = unfilteredRes;
            }
          }
        }

        if (res?.success) {
          const rawRows = extractSelfServiceOrderRecords(res) || [];
          const normalizedRows = rawRows
            .map(normalizeSelfServiceOrder)
            .filter(Boolean)
            .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
          setOrdersList(normalizedRows);
          setOrdersError("");
          return;
        }

        const isAuthScopeRestricted = res?.status === 401 || res?.status === 403;
        if (isAuthScopeRestricted) {
          // Customer portal session fallback: query each session-placed order directly from backend by ID
          let trackedIds = [];
          try {
            const raw = sessionStorage.getItem(trackedIdsStorageKey);
            const parsed = raw ? JSON.parse(raw) : [];
            if (Array.isArray(parsed)) {
              trackedIds = parsed.map(Number).filter((id) => Number.isFinite(id) && id > 0).slice(0, 25);
            }
          } catch {
            trackedIds = [];
          }

          if (trackedIds.length > 0) {
            const results = await Promise.allSettled(
              trackedIds.map((id) => apiGetSelfServiceOrder(id, targetBranchParam))
            );
            const liveCustomerOrders = results
              .filter((r) => r.status === "fulfilled" && r.value?.success && (r.value?.data?.data || r.value?.data))
              .map((r) => normalizeSelfServiceOrder(r.value?.data?.data ?? r.value?.data))
              .filter(Boolean)
              .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

            setOrdersList(liveCustomerOrders);
          } else {
            setOrdersList([]);
          }
          setOrdersError("");
          return;
        }

        if (!silent) {
          setOrdersError(res?.error || "Could not load self-service orders from the server.");
        }
      } catch (err) {
        if (!silent) {
          setOrdersError(err?.message || "Failed to load self-service orders from the server.");
        }
      } finally {
        ordersRefreshInFlightRef.current = false;
        if (!silent) setOrdersLoading(false);
      }
    },
    [explicitBranchId, resolvedBranchId, extractSelfServiceOrderRecords, trackedIdsStorageKey]
  );

  // Initial load + 15s background polling
  useEffect(() => {
    loadSelfServiceOrders();
    const interval = setInterval(() => {
      loadSelfServiceOrders({ silent: true });
    }, 15000);
    return () => clearInterval(interval);
  }, [loadSelfServiceOrders]);

  // Realtime SignalR + DOM sync events for Self-Service orders, KOT updates, and Ready alerts
  useEffect(() => {
    let refreshTimer = null;
    const scheduleRefresh = () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        loadSelfServiceOrders({ silent: true });
      }, 150);
    };

    const selfServiceEvents = new Set([
      "selfservice:created",
      "selfservice:paymentRequested",
      "selfservice:paymentConfirmed",
      "selfservice:statusChanged",
      "selfservice:orderReady",
      "SelfServicePaymentRequested",
      "SelfServicePaymentConfirmed",
      "SelfServiceOrderReady",
      "kot:created",
      "kot:statusChanged",
      "kot:itemUpdated",
      "kot:completed",
      "ReceiveNewKOT",
      "KotOrderCreated",
      "KotOrderUpdated",
      "KotItemUpdated",
      "KitchenStatusAlert",
      "OrderUpdated",
      "invoice:created",
      "invoice:settled",
      "ReceiveInvoiceUpdated",
    ]);

    const unsubscribe = subscribeToRealtimeEvents(({ name, payload }) => {
      if (selfServiceEvents.has(name)) {
        // Optimistically mark matching order Ready to Pick when KOT sends ready notification
        if (
          name === "SelfServiceOrderReady" ||
          name === "selfservice:orderReady" ||
          (name === "kot:statusChanged" && String(payload?.status || "").toLowerCase() === "ready") ||
          (name === "KitchenStatusAlert" && payload?.type === "cooking_completed")
        ) {
          const evtOrderId = payload?.orderId ?? payload?.OrderId ?? payload?.recordId ?? payload?.id;
          if (evtOrderId) {
            setOrdersList((prev) =>
              prev.map((o) =>
                String(o.orderId) === String(evtOrderId)
                  ? {
                      ...o,
                      fulfillmentStatus: "Ready",
                      stageKey: "ready",
                      stageLabel: "Ready to Pick",
                    }
                  : o
              )
            );
          }
        }
        scheduleRefresh();
      }
    });

    const handleDomSync = () => scheduleRefresh();
    window.addEventListener("avsr-orders-updated", handleDomSync);
    window.addEventListener("avsr-kot-updated", handleDomSync);
    window.addEventListener("avsr-invoices-updated", handleDomSync);
    window.addEventListener("avsr:realtime-reconnected", handleDomSync);

    return () => {
      if (refreshTimer) window.clearTimeout(refreshTimer);
      unsubscribe();
      window.removeEventListener("avsr-orders-updated", handleDomSync);
      window.removeEventListener("avsr-kot-updated", handleDomSync);
      window.removeEventListener("avsr-invoices-updated", handleDomSync);
      window.removeEventListener("avsr:realtime-reconnected", handleDomSync);
    };
  }, [loadSelfServiceOrders]);

  // Sync newly placed or paid orders into Active Orders immediately
  useEffect(() => {
    if (confirmedOrder?.orderId) {
      upsertSelfServiceOrder(confirmedOrder);
      loadSelfServiceOrders({ silent: true });
    }
  }, [confirmedOrder, upsertSelfServiceOrder, loadSelfServiceOrders]);

  useEffect(() => {
    if (paymentOrder?.orderId) {
      upsertSelfServiceOrder(paymentOrder);
      if (paymentStep === "confirmed") {
        loadSelfServiceOrders({ silent: true });
      }
    }
  }, [paymentOrder, paymentStep, upsertSelfServiceOrder, loadSelfServiceOrders]);

  // Keep open Order Details modal in sync with live refreshes
  useEffect(() => {
    if (!selectedOrderDetails?.orderId) return;
    const updated = ordersList.find(
      (o) => Number(o.orderId) === Number(selectedOrderDetails.orderId)
    );
    if (updated) {
      setSelectedOrderDetails(updated);
    }
  }, [ordersList, selectedOrderDetails?.orderId]);

  // Match Takeaway Active Orders: only show Paid orders currently in kitchen/pickup queue (no historical unpaid dump rows)
  const activeSelfServiceOrders = useMemo(
    () => ordersList.filter((o) => o.isPaid && !o.isCompleted && !o.isCancelled),
    [ordersList]
  );

  const paidSelfServiceOrders = useMemo(
    () => ordersList.filter((o) => o.isPaid && !o.isCancelled),
    [ordersList]
  );

  const categorySelectOptions = useMemo(
    () => [
      { value: "all", label: `All Categories (${menuItems.length})` },
      ...categories.map((cat) => {
        const count = menuItems.filter(
          (i) => (i.category || i.categoryName || "").trim().toLowerCase() === cat.toLowerCase()
        ).length;
        return { value: cat, label: `${String(cat || "").toUpperCase()} (${count})` };
      }),
    ],
    [categories, menuItems]
  );

  const handlePhoneInputChange = (rawValue) => {
    setCustomerPhone(rawValue);
    if (phoneError) setPhoneError("");
    const digits = String(rawValue || "").replace(/\D/g, "");
    if (digits.length >= 10) {
      const found = findCustomerByPhone(rawValue);
      setMatchedCustomer(found || null);
      if (found?.name) {
        const currentTrim = String(customerName || "").trim();
        if (!currentTrim || currentTrim === autoFilledCustomerNameRef.current) {
          autoFilledCustomerNameRef.current = found.name;
          setCustomerName(found.name);
        }
      }
    } else {
      setMatchedCustomer(null);
    }
  };

  const handleShowDescriptionTooltip = (event, description) => {
    const text = String(description || "").trim();
    if (!text) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const above = rect.top > window.innerHeight * 0.55;
    setHoveredDescription({
      text,
      left: Math.min(Math.max(12, rect.left), window.innerWidth - 320),
      top: above ? rect.top - 8 : rect.bottom + 8,
      above,
    });
  };

  const handleHideDescriptionTooltip = () => setHoveredDescription(null);

  const handleOpenOrderPayment = async (order) => {
    if (!order) return;
    setSelectedOrderDetails(null);
    setPaidOrdersOpen(false);
    setSelectedPaymentMethod("upi");
    setPaymentStep(
      order.isPaid ? "confirmed" : "select"
    );
    setPaymentOrder(order);
    setIsPaymentOpen(true);
    try {
      const res = await apiGetSelfServiceOrder(order.orderId, order.branchId ?? resolvedBranchId);
      const fresh = res?.data || res;
      if (fresh?.orderId) {
        setPaymentOrder(fresh);
        upsertSelfServiceOrder(fresh);
      }
    } catch {
      // Keep current order object if refresh fails
    }
  };

  const handleViewReceiptSmart = (order) => {
    if (!order) return;
    if (order.isPaid) {
      handleOpenOfficialReceipt(order);
    } else {
      setPreviewOrder(order);
    }
  };

  const handleTrackOrderSmart = async (order) => {
    if (!order) return;
    setTrackingError("");
    setTrackingOrder(order);
    setTrackingLoading(true);
    try {
      const res = await apiGetSelfServiceOrder(order.orderId, order.branchId ?? resolvedBranchId);
      const fresh = res?.data || res;
      if (fresh?.orderId) {
        setTrackingOrder(fresh);
        upsertSelfServiceOrder(fresh);
      }
    } catch (err) {
      setTrackingError(err?.message || "Could not refresh tracking status.");
    } finally {
      setTrackingLoading(false);
    }
  };

  const handleRetryKitchenSend = async (order) => {
    if (!order?.orderId) return;
    setBusyOrderId(order.orderId);
    setOrdersError("");
    try {
      const res = await apiConfirmSelfServicePayment(
        order.orderId,
        {
          paymentMethod: order.paymentMethod || "UPI",
          amount: order.grandTotal,
        },
        order.branchId ?? resolvedBranchId
      );
      if (res?.data) {
        upsertSelfServiceOrder(res.data);
      }
      await loadSelfServiceOrders({ silent: true });
    } catch (err) {
      setOrdersError(err?.message || "Failed to re-send order to kitchen.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleHandoverOrder = async (order) => {
    if (!order?.orderId) return;
    setBusyOrderId(order.orderId);
    setOrdersError("");
    try {
      const res = await apiUpdateSelfServiceOrderStatus(
        order.orderId,
        "Completed",
        "",
        order.branchId ?? resolvedBranchId
      );
      if (res?.data) {
        upsertSelfServiceOrder(res.data);
      }
      await loadSelfServiceOrders({ silent: true });
      if (typeof onOrderPlaced === "function") {
        onOrderPlaced();
      }
    } catch (err) {
      setOrdersError(err?.message || "Failed to mark order as completed.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleCancelUnpaidOrder = async (order) => {
    if (!order?.orderId) return;
    setBusyOrderId(order.orderId);
    setOrdersError("");
    try {
      const res = await apiUpdateSelfServiceOrderStatus(
        order.orderId,
        "Cancelled",
        "Cancelled from Self Service POS",
        order.branchId ?? resolvedBranchId
      );
      if (res?.data) {
        upsertSelfServiceOrder(res.data);
      }
      setSelectedOrderDetails(null);
      await loadSelfServiceOrders({ silent: true });
    } catch (err) {
      setOrdersError(err?.message || "Failed to cancel unpaid order.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const getCartItemQuantity = (itemId) => {
    const found = cart.find((i) => (i.id || i.menuItemId) === itemId);
    return found ? found.quantity : 0;
  };

  const handleMenuItemQtyChange = (item, nextQty) => {
    const dishId = item?.id || item?.menuItemId || item?.backendId;
    if (!dishId) return;
    const currentQty = getCartItemQuantity(dishId);
    if (nextQty <= 0) {
      removeFromCart(dishId);
    } else {
      updateCartQuantity(dishId, nextQty - currentQty);
    }
  };

  return (
    <div className="takeaway-section self-service-section">
      {/* 1. Takeaway-Parity Segmented View Switcher */}
      <div className="takeaway-view-tabs" role="tablist" aria-label="Self Service Sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeView === "active"}
          className={`takeaway-view-tab ${activeView === "active" ? "is-active" : ""}`}
          onClick={() => {
            setActiveView("active");
            loadSelfServiceOrders();
          }}
        >
          <SsClipboardList size={16} />
          <span>Active Orders</span>
          <span className="takeaway-view-tab-count">{activeSelfServiceOrders.length}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeView === "menu"}
          className={`takeaway-view-tab ${activeView === "menu" ? "is-active" : ""}`}
          onClick={() => setActiveView("menu")}
        >
          <SsShoppingBag size={16} />
          <span>Menu &amp; Billing</span>
          <span className="takeaway-view-tab-count">{totalItemCount}</span>
        </button>
      </div>

      {/* 2. Page Header (matching Takeaway POS Header Actions) */}
      <div className="takeaway-page-header">
        <div>
          <h2 style={{ margin: 0, fontSize: "1.5rem" }}>
            {activeView === "active" ? "Active Self Service Orders" : "Self Service Menu"}
          </h2>
          <p style={{ margin: "0.3rem 0 0", color: "var(--text-muted)" }}>
            {activeView === "active"
              ? "Monitor kitchen progress and hand over ready orders."
              : "Choose items for a self service order."}
          </p>
        </div>

        <div className="takeaway-header-actions">
          <button
            type="button"
            className="takeaway-secondary-button"
            onClick={() => setHistoryOpen(true)}
          >
            <SsHistory size={15} />
            <span>Order History</span>
          </button>

          <button
            type="button"
            className="takeaway-secondary-button"
            onClick={() => setPaidOrdersOpen(true)}
          >
            <SsReceipt size={15} />
            <span>Paid Self Service Orders ({paidSelfServiceOrders.length})</span>
          </button>

          {activeView === "active" && (
            <button
              type="button"
              className="takeaway-secondary-button"
              onClick={() => loadSelfServiceOrders()}
              disabled={ordersLoading}
              title="Refresh active self-service orders"
            >
              <SsRefreshCw size={15} className={ordersLoading ? "takeaway-spinner" : ""} />
              <span>{ordersLoading ? "Refreshing..." : "Refresh"}</span>
            </button>
          )}
        </div>

        {activeView === "menu" && (
          <div className="takeaway-cart-summary">
            <SsShoppingBag size={15} color="var(--accent-amber-light)" />
            <span style={{ fontSize: "0.78rem", fontWeight: 700 }}>
              {totalItemCount} {totalItemCount === 1 ? "item" : "items"} · {formatCurrency(finalPayable)}
            </span>
          </div>
        )}
      </div>

      {/* Live Order Ready Alert Banner */}
      {readyAlert && (
        <div
          role="status"
          style={{
            padding: "0.85rem 1.1rem",
            marginBottom: "0.85rem",
            borderRadius: "10px",
            background: "linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(5, 150, 105, 0.06))",
            border: "1.5px solid rgba(16, 185, 129, 0.5)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "0.75rem",
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}>
            <CheckCircle2 size={22} color="#16a34a" style={{ flexShrink: 0 }} />
            <div>
              <div style={{ fontWeight: 850, fontSize: "0.95rem", color: "#15803d" }}>
                Order {readyAlert.orderNumber} is READY for Pickup!
                {readyAlert.customerPhone ? ` (For ${readyAlert.customerPhone})` : ""}
              </div>
              <div style={{ fontSize: "0.8rem", color: "var(--text-main)", marginTop: "2px" }}>
                {readyAlert.message}
              </div>
              {readyAlert.statusMessage && (
                <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                  {readyAlert.statusMessage}
                </div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setReadyAlert(null)}
            style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: "4px" }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* 3A. Active Orders View */}
      {activeView === "active" && (
        <SelfServiceActiveOrdersTab
          orders={activeSelfServiceOrders}
          loading={ordersLoading}
          error={ordersError}
          isStaffOperator={isStaffOperator}
          busyOrderId={busyOrderId}
          onGoToMenu={() => setActiveView("menu")}
          onViewOrder={(order) => setSelectedOrderDetails(order)}
          onOpenReceipt={handleViewReceiptSmart}
          onPayOrder={handleOpenOrderPayment}
          onRetryKot={handleRetryKitchenSend}
          onHandoverOrder={handleHandoverOrder}
          onTrackOrder={handleTrackOrderSmart}
        />
      )}

      {/* 3B. Menu & Billing View (matching Takeaway POS) */}
      {activeView === "menu" && (
        <>
          <div className="takeaway-menu-filters">
            <div className="takeaway-menu-search">
              <Search size={16} color="var(--text-muted)" />
              <input
                type="text"
                placeholder="Search dishes, beverages, combos..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  style={{ background: "none", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
                  aria-label="Clear search"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="takeaway-menu-category">
              <SearchableSelect
                options={categorySelectOptions}
                value={selectedCategory}
                onChange={(val) => setSelectedCategory(val || "all")}
                placeholder="All Categories"
                searchPlaceholder="Search categories..."
              />
            </div>
          </div>

          <div
            className="self-service-dietary-row"
            style={{ marginBottom: "0.75rem", flexWrap: "wrap", alignItems: "center" }}
          >
            {[
              { id: "all", label: "All Items" },
              { id: "veg", label: "🌱 Pure Veg" },
              { id: "non-veg", label: "🍗 Non-Veg" },
              { id: "special", label: "⭐ Chef Specials" },
            ].map((chip) => (
              <button
                key={chip.id}
                type="button"
                className={`self-service-filter-chip ${dietaryFilter === chip.id ? "is-active" : ""}`}
                onClick={() => setDietaryFilter(chip.id)}
              >
                {chip.label}
              </button>
            ))}

            {(searchQuery || selectedCategory !== "all" || dietaryFilter !== "all") && (
              <button
                type="button"
                className="takeaway-secondary-button"
                style={{ marginLeft: "auto", minHeight: "30px", padding: "0.25rem 0.65rem", fontSize: "0.74rem" }}
                onClick={() => {
                  setSearchQuery("");
                  setSelectedCategory("all");
                  setDietaryFilter("all");
                }}
              >
                <RotateCcw size={13} />
                <span>Reset Filters</span>
              </button>
            )}
          </div>

          <div className="takeaway-layout">
            {/* Left: Menu Grid */}
            <div style={{ minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" }}>
              {menuError ? (
                <div className="takeaway-orders-empty" style={{ borderColor: "var(--danger, #ef4444)" }}>
                  <AlertCircle size={36} color="var(--danger, #ef4444)" />
                  <strong>Failed to load menu items</strong>
                  <span>{menuError || "An error occurred while fetching the restaurant menu."}</span>
                  {typeof onRetryMenu === "function" && (
                    <button type="button" className="takeaway-secondary-button" onClick={onRetryMenu}>
                      <RotateCcw size={14} />
                      <span>Retry Loading</span>
                    </button>
                  )}
                </div>
              ) : menuLoading && menuItems.length === 0 ? (
                <div className="takeaway-menu-grid" role="status" aria-label="Loading Self Service Menu" style={{ minHeight: "200px" }}>
                  {Array.from({ length: 8 }, (_, index) => <SkeletonMenuCard key={index} />)}
                </div>
              ) : filteredMenuItems.length === 0 ? (
                <div className="takeaway-orders-empty">
                  <UtensilsCrossed size={34} />
                  <strong>No dishes found</strong>
                  <span>Try adjusting your search query or selecting a different category.</span>
                  {(searchQuery || selectedCategory !== "all" || dietaryFilter !== "all") && (
                    <button
                      type="button"
                      className="takeaway-secondary-button"
                      onClick={() => {
                        setSearchQuery("");
                        setSelectedCategory("all");
                        setDietaryFilter("all");
                      }}
                    >
                      <RotateCcw size={14} />
                      <span>Reset All Filters</span>
                    </button>
                  )}
                </div>
              ) : (
                <div className="takeaway-menu-grid">
                  {filteredMenuItems.map((dish) => {
                    const dishId = dish.id || dish.menuItemId || dish.backendId;
                    const qty = getCartItemQuantity(dishId);
                    const normalizedItem = {
                      ...dish,
                      id: dishId,
                      name: dish.name || dish.dishName,
                      price: Number(dish.price ?? dish.unitPrice ?? 0),
                      isAvailable:
                        dish.isAvailable !== false &&
                        dish.available !== false &&
                        dish.status !== "inactive",
                    };
                    const descText =
                      normalizedItem.description ||
                      `${normalizedItem.category || "Delicious food item"} prepared fresh.`;

                    return (
                      <MenuItemCard
                        key={dishId}
                        item={normalizedItem}
                        quantity={qty}
                        onAdd={() => addToCart(dish)}
                        onQuantityChange={handleMenuItemQtyChange}
                        descriptionProps={{
                          tabIndex: 0,
                          onMouseEnter: (e) => handleShowDescriptionTooltip(e, descText),
                          onMouseLeave: handleHideDescriptionTooltip,
                          onFocus: (e) => handleShowDescriptionTooltip(e, descText),
                          onBlur: handleHideDescriptionTooltip,
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Sticky Self Service Billing & Cart Panel (aligned with TakeawayView) */}
            <aside className="takeaway-order-panel">
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: "0.5rem",
                  marginBottom: "0.65rem",
                }}
              >
                <h3 style={{ margin: 0, display: "flex", alignItems: "center", gap: "0.45rem" }}>
                  <ShoppingCart size={17} color="var(--accent-amber)" />
                  <span>Self Service Order</span>
                </h3>
                {cart.length > 0 && (
                  <button
                    type="button"
                    onClick={clearCart}
                    className="takeaway-secondary-button"
                    style={{
                      minHeight: "26px",
                      padding: "0.18rem 0.55rem",
                      fontSize: "0.7rem",
                      borderRadius: "6px",
                    }}
                  >
                    Clear
                  </button>
                )}
              </div>

              {/* Compact Customer Info Card (matching Takeaway POS 2-col row) */}
              <div
                style={{
                  padding: "0.55rem 0.65rem",
                  background: "var(--bg-tertiary)",
                  border: phoneError
                    ? "1.5px solid var(--danger, #ef4444)"
                    : "1px solid var(--border-subtle)",
                  borderRadius: "8px",
                  marginBottom: "0.75rem",
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.4rem",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "0.4rem" }}>
                  <span
                    style={{
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      color: "var(--text-muted)",
                      display: "flex",
                      alignItems: "center",
                      gap: "4px",
                    }}
                  >
                    <SsUserCheck size={13} color="var(--accent-amber)" /> Customer Info (Optional)
                  </span>
                  {matchedCustomer && (
                    <span
                      style={{
                        fontSize: "0.62rem",
                        fontWeight: 800,
                        padding: "1px 6px",
                        borderRadius: "4px",
                        background:
                          matchedCustomer.loyaltyTier === "VIP"
                            ? "rgba(168, 85, 247, 0.2)"
                            : "rgba(34, 197, 94, 0.2)",
                        color: matchedCustomer.loyaltyTier === "VIP" ? "#c084fc" : "#4ade80",
                        border:
                          matchedCustomer.loyaltyTier === "VIP"
                            ? "1px solid rgba(168, 85, 247, 0.4)"
                            : "1px solid rgba(34, 197, 94, 0.4)",
                      }}
                    >
                      {matchedCustomer.loyaltyTier || "Returning"}
                    </span>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1.1fr", gap: "0.35rem" }}>
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="Phone No."
                    value={customerPhone}
                    onChange={(e) => handlePhoneInputChange(e.target.value)}
                    style={{
                      width: "100%",
                      padding: "6px 8px",
                      fontSize: "0.75rem",
                      background: "var(--bg-primary)",
                      border: phoneError ? "1px solid var(--danger, #ef4444)" : "1px solid var(--border-subtle)",
                      borderRadius: "6px",
                      color: "var(--text-main)",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                  <input
                    type="text"
                    placeholder="Customer Name"
                    value={customerName}
                    onChange={(e) => {
                      autoFilledCustomerNameRef.current = "";
                      setCustomerName(e.target.value);
                    }}
                    style={{
                      width: "100%",
                      padding: "6px 8px",
                      fontSize: "0.75rem",
                      background: "var(--bg-primary)",
                      border: "1px solid var(--border-subtle)",
                      borderRadius: "6px",
                      color: "var(--text-main)",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <input
                  type="text"
                  placeholder="Special instructions (optional)"
                  value={specialInstructions}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  style={{
                    width: "100%",
                    padding: "5px 8px",
                    fontSize: "0.73rem",
                    background: "var(--bg-primary)",
                    border: "1px solid var(--border-subtle)",
                    borderRadius: "6px",
                    color: "var(--text-main)",
                    outline: "none",
                    boxSizing: "border-box",
                  }}
                />

                {phoneError && (
                  <div style={{ fontSize: "0.68rem", color: "var(--danger, #ef4444)", fontWeight: 700 }}>
                    {phoneError}
                  </div>
                )}
              </div>

              {/* Cart Items (clean 2-column Takeaway grid alignment) */}
              {cart.length === 0 ? (
                <p style={{ color: "var(--text-muted)", fontSize: "0.82rem", margin: "0.4rem 0 0.8rem" }}>
                  Add menu items to start an order.
                </p>
              ) : (
                <div className="takeaway-cart-items" style={{ display: "grid", gap: ".65rem" }}>
                  {cart.map((item) => {
                    const itemId = item.id || item.menuItemId;
                    return (
                      <div key={itemId} className="takeaway-cart-line">
                        <div className="takeaway-cart-line-details" style={{ gridColumn: 1, gridRow: 1 }}>
                          <strong title={item.name}>{item.name}</strong>
                          <div style={{ color: "var(--text-muted)", fontSize: "0.76rem" }}>
                            {formatCurrency(item.price)} each
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => removeFromCart(itemId)}
                          style={{
                            gridColumn: 2,
                            gridRow: 1,
                            justifySelf: "end",
                            alignSelf: "start",
                            background: "none",
                            border: "none",
                            color: "var(--text-muted)",
                            cursor: "pointer",
                            padding: "2px",
                          }}
                          title="Remove item"
                          aria-label={`Remove ${item.name}`}
                        >
                          <Trash2 size={13} />
                        </button>

                        <div
                          className="takeaway-cart-line-controls"
                          style={{ gridColumn: 1, gridRow: 2 }}
                        >
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(itemId, -1)}
                            aria-label="Decrease quantity"
                          >
                            <Minus size={12} />
                          </button>
                          <span className="takeaway-cart-line-quantity">{item.quantity}</span>
                          <button
                            type="button"
                            onClick={() => updateCartQuantity(itemId, 1)}
                            aria-label="Increase quantity"
                          >
                            <Plus size={12} />
                          </button>
                        </div>

                        <strong
                          className="takeaway-cart-line-subtotal"
                          style={{ gridColumn: 2, gridRow: 2, justifySelf: "end" }}
                        >
                          {formatCurrency(item.price * item.quantity)}
                        </strong>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Financial Breakdown (aligned identically to Takeaway POS) */}
              <div
                className="takeaway-cart-summary-row"
                style={{
                  borderTop: "1px solid var(--border-subtle)",
                  marginTop: ".75rem",
                  paddingTop: ".65rem",
                }}
              >
                <span style={{ color: "var(--text-muted)", fontSize: "0.84rem" }}>
                  Subtotal ({totalItemCount} {totalItemCount === 1 ? "item" : "items"})
                </span>
                <strong>{formatCurrency(subtotal)}</strong>
              </div>

              {discountAmount > 0 && (
                <div className="takeaway-cart-tax-row" style={{ color: "#10b981" }}>
                  <span>Discount {discountPercent > 0 ? `(${discountPercent}%)` : ""}</span>
                  <span>- {formatCurrency(discountAmount)}</span>
                </div>
              )}

              <div className="takeaway-cart-tax-row" style={{ color: "var(--text-muted)" }}>
                <span>GST ({foodGstRate}%)</span>
                <span>{formatCurrency(taxAmount)}</span>
              </div>

              {cart.length > 0 && (
                <div
                  className="takeaway-cart-tax-row"
                  style={{ fontSize: "0.68rem", color: "var(--text-muted)" }}
                >
                  <span>CGST ({cgstRate}%): {formatCurrency(cgstAmount)}</span>
                  <span>SGST ({sgstRate}%): {formatCurrency(sgstAmount)}</span>
                </div>
              )}

              {serviceChargeEnabled && serviceChargeAmount > 0 && (
                <div className="takeaway-cart-tax-row" style={{ color: "var(--text-muted)" }}>
                  <span>Service Charge ({serviceChargeRate}%)</span>
                  <span>{formatCurrency(serviceChargeAmount)}</span>
                </div>
              )}

              {Math.abs(roundingAdjustment) > 0 && (
                <div className="takeaway-cart-tax-row" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                  <span>Rounding ({roundingMode})</span>
                  <span>
                    {roundingAdjustment > 0
                      ? `+${formatCurrency(roundingAdjustment)}`
                      : `-${formatCurrency(Math.abs(roundingAdjustment))}`}
                  </span>
                </div>
              )}

              <div className="takeaway-cart-grand-total" style={{ marginTop: ".55rem", fontSize: "1.06rem" }}>
                <strong>Total</strong>
                <strong style={{ color: "var(--accent-amber-light)" }}>
                  {formatCurrency(finalPayable)}
                </strong>
              </div>

              <button
                type="button"
                className="takeaway-checkout-button"
                disabled={cart.length === 0}
                onClick={handleProceedClick}
                style={{
                  width: "100%",
                  marginTop: ".85rem",
                  padding: ".72rem",
                  border: 0,
                  borderRadius: 9,
                  background: cart.length > 0 ? "var(--accent-amber)" : "var(--bg-tertiary)",
                  color: cart.length > 0 ? "#111111" : "var(--text-muted)",
                  fontWeight: 800,
                  cursor: cart.length > 0 ? "pointer" : "not-allowed",
                }}
              >
                <span>Proceed to Pay &amp; Place Order</span>
                <ArrowRight size={16} />
              </button>
            </aside>
          </div>
        </>
      )}

      {/* 4. Order Review Modal (Phase 1) */}
      {isReviewOpen && (
        <div className="self-service-modal-overlay">
          <div className="self-service-payment-modal" style={{ maxWidth: "520px" }}>
            <div className="self-service-payment-header">
              <h3>
                <ShoppingCart size={20} color="var(--accent-amber)" />
                <span>Self Service Order Review</span>
              </h3>
              <button
                type="button"
                onClick={() => setIsReviewOpen(false)}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="self-service-payment-body">
              {/* Items List */}
              <div style={{ maxHeight: "240px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                {financials.items.map((item) => (
                  <div
                    key={item.id || item.menuItemId}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      padding: "0.55rem 0.75rem",
                      background: "var(--bg-primary)",
                      borderRadius: "8px",
                      border: "1px solid var(--border-subtle)",
                      fontSize: "0.82rem",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: "var(--text-main)" }}>{item.name}</div>
                      <div style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                        Unit: {formatCurrency(item.unitPrice)} × Qty: {item.quantity}
                      </div>
                    </div>
                    <div style={{ fontWeight: 800, color: "var(--accent-amber)", textAlign: "right" }}>
                      <div style={{ fontSize: "0.86rem" }}>{formatCurrency(item.lineSubtotal)}</div>
                      <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", fontWeight: 500 }}>
                        Item Total
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Complete POS Financial Summary */}
              <div className="self-service-payment-order-summary" style={{ marginTop: "0.5rem" }}>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                  <span style={{ color: "var(--text-muted)" }}>Subtotal ({totalItemCount} {totalItemCount === 1 ? "item" : "items"}):</span>
                  <span style={{ fontWeight: 700 }}>{formatCurrency(subtotal)}</span>
                </div>

                {discountAmount > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--success)" }}>
                    <span>Discount {discountPercent > 0 ? `(${discountPercent}%)` : ""}:</span>
                    <span style={{ fontWeight: 700 }}>- {formatCurrency(discountAmount)}</span>
                  </div>
                )}

                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                  <span style={{ color: "var(--text-muted)" }}>GST / Food Tax ({foodGstRate}%):</span>
                  <span style={{ fontWeight: 700 }}>{formatCurrency(taxAmount)}</span>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "var(--text-muted)", paddingLeft: "0.75rem" }}>
                  <span>CGST ({cgstRate}%): {formatCurrency(cgstAmount)}</span>
                  <span>SGST ({sgstRate}%): {formatCurrency(sgstAmount)}</span>
                </div>

                {serviceChargeEnabled && serviceChargeAmount > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>Service Charge ({serviceChargeRate}%):</span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(serviceChargeAmount)}</span>
                  </div>
                )}

                {Math.abs(roundingAdjustment) > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                    <span>Rounding Adjustment ({roundingMode}):</span>
                    <span style={{ fontWeight: 700 }}>
                      {roundingAdjustment > 0
                        ? `+${formatCurrency(roundingAdjustment)}`
                        : `-${formatCurrency(Math.abs(roundingAdjustment))}`}
                    </span>
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    fontSize: "1.1rem",
                    fontWeight: 850,
                    marginTop: "0.35rem",
                    paddingTop: "0.4rem",
                    borderTop: "1px dashed var(--border-subtle)",
                  }}
                >
                  <span>Estimated Payable Amount:</span>
                  <span style={{ color: "var(--accent-amber-light)" }}>
                    {formatCurrency(finalPayable)}
                  </span>
                </div>
              </div>

              {/* Customer Pickup Contact (Optional) */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.5rem",
                  padding: "0.75rem",
                  background: "var(--bg-primary)",
                  borderRadius: "8px",
                  border: phoneError ? "1.5px solid var(--danger, #ef4444)" : "1px solid var(--border-subtle)",
                }}
              >
                <div style={{ fontSize: "0.76rem", fontWeight: 700, color: "var(--text-main)" }}>
                  Customer Pickup Contact <span style={{ fontWeight: 500, color: "var(--text-muted)" }}>(Optional)</span>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.5rem" }}>
                  <input
                    type="text"
                    placeholder="Your Name (optional)"
                    value={customerName}
                    disabled={isSubmittingOrder}
                    onChange={(e) => setCustomerName(e.target.value)}
                    style={{
                      padding: "0.45rem 0.65rem",
                      fontSize: "0.78rem",
                      borderRadius: "6px",
                      border: "1px solid var(--border-subtle)",
                      background: "var(--bg-surface)",
                      color: "var(--text-main)",
                    }}
                  />
                  <input
                    type="tel"
                    inputMode="tel"
                    placeholder="Mobile Number (optional)"
                    value={customerPhone}
                    disabled={isSubmittingOrder}
                    onChange={(e) => {
                      setCustomerPhone(e.target.value);
                      if (phoneError) setPhoneError("");
                    }}
                    style={{
                      padding: "0.45rem 0.65rem",
                      fontSize: "0.78rem",
                      borderRadius: "6px",
                      border: phoneError ? "1px solid var(--danger, #ef4444)" : "1px solid var(--border-subtle)",
                      background: "var(--bg-surface)",
                      color: "var(--text-main)",
                    }}
                  />
                </div>
                <input
                  type="text"
                  placeholder="Special instructions (e.g. less spicy, extra napkins)"
                  value={specialInstructions}
                  disabled={isSubmittingOrder}
                  onChange={(e) => setSpecialInstructions(e.target.value)}
                  style={{
                    padding: "0.45rem 0.65rem",
                    fontSize: "0.78rem",
                    borderRadius: "6px",
                    border: "1px solid var(--border-subtle)",
                    background: "var(--bg-surface)",
                    color: "var(--text-main)",
                  }}
                />
              </div>

              {/* Error Alert Box (Offline / Server Unavailable / Validation) */}
              {orderError && (
                <div
                  style={{
                    padding: "0.75rem 1rem",
                    borderRadius: "8px",
                    background: "rgba(239, 68, 68, 0.12)",
                    border: "1px solid var(--danger, #ef4444)",
                    color: "var(--danger, #ef4444)",
                    fontSize: "0.78rem",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: "0.6rem",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                    <AlertCircle size={18} style={{ flexShrink: 0 }} />
                    <span>{orderError}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleSubmitSelfServiceOrder}
                    disabled={isSubmittingOrder}
                    style={{
                      background: "var(--danger, #ef4444)",
                      color: "#fff",
                      border: "none",
                      padding: "4px 10px",
                      borderRadius: "4px",
                      cursor: "pointer",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      display: "flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      flexShrink: 0,
                    }}
                  >
                    <RotateCcw size={12} />
                    <span>Retry</span>
                  </button>
                </div>
              )}
            </div>

            <div className="self-service-payment-footer">
              <button
                type="button"
                className="self-service-btn-clear"
                disabled={isSubmittingOrder}
                onClick={() => setIsReviewOpen(false)}
              >
                Continue Browsing
              </button>
              <button
                type="button"
                className="self-service-btn-proceed"
                style={{ flex: "0 0 auto", minWidth: "170px" }}
                disabled={isSubmittingOrder || cart.length === 0}
                onClick={handleSubmitSelfServiceOrder}
              >
                {isSubmittingOrder ? (
                  <>
                    <Clock size={16} className="animate-spin" />
                    <span>Placing Order...</span>
                  </>
                ) : (
                  <>
                    <span>Confirm &amp; Place Order</span>
                    <ArrowRight size={16} />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Customer Order Confirmation Modal (Phase 2B.1 Backend API) */}
      {confirmedOrder && (
        <div className="self-service-modal-overlay">
          <div className="self-service-payment-modal" style={{ maxWidth: "540px" }}>
            <div className="self-service-payment-header">
              <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <CheckCircle2 size={22} color="var(--success, #10b981)" />
                <h3 style={{ margin: 0 }}>Self Service Order Confirmed</h3>
              </div>
              <button
                type="button"
                onClick={handleCloseConfirmedOrder}
                style={{
                  background: "none",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div className="self-service-payment-body">
              {/* Order Meta Card */}
              <div
                style={{
                  padding: "0.85rem 1rem",
                  background: "var(--bg-primary)",
                  borderRadius: "10px",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <div>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                    Order Number
                  </div>
                  <div style={{ fontSize: "1.15rem", fontWeight: 800, color: "var(--accent-amber-light)" }}>
                    {confirmedOrder.orderNumber || `ORD-${confirmedOrder.orderId}`}
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: "0.25rem" }}>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      fontSize: "0.72rem",
                      fontWeight: 700,
                      padding: "2px 8px",
                      borderRadius: "12px",
                      background: "rgba(245, 158, 11, 0.15)",
                      color: "var(--accent-amber, #f59e0b)",
                    }}
                  >
                    <Clock size={12} />
                    <span>{confirmedOrder.status || "PendingPayment"}</span>
                  </span>
                  <span
                    style={{
                      fontSize: "0.68rem",
                      fontWeight: 600,
                      color: "var(--text-muted)",
                    }}
                  >
                    Payment: {confirmedOrder.paymentStatus || "Pending"}
                  </span>
                </div>
              </div>

              {/* Status Notice (Awaiting Payment) */}
              <div
                style={{
                  padding: "0.75rem 1rem",
                  borderRadius: "8px",
                  background: "rgba(245, 158, 11, 0.1)",
                  border: "1px solid rgba(245, 158, 11, 0.3)",
                  fontSize: "0.76rem",
                  color: "var(--text-main)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.6rem",
                }}
              >
                <Clock size={18} color="var(--accent-amber, #f59e0b)" style={{ flexShrink: 0 }} />
                <div>
                  <strong>Order Status: Awaiting Payment.</strong> Your order has been registered in the kitchen queue. Payment processing and automated KOT printing will be integrated in Phase 2B.2.
                </div>
              </div>

              {/* Confirmed Ordered Items List */}
              <div>
                <div style={{ fontSize: "0.78rem", fontWeight: 700, color: "var(--text-muted)", marginBottom: "0.35rem" }}>
                  Ordered Items ({confirmedOrder.items?.length || 0})
                </div>
                <div style={{ maxHeight: "180px", overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.4rem" }}>
                  {(confirmedOrder.items || []).map((item, idx) => (
                    <div
                      key={item.orderItemId || item.menuItemId || idx}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "0.45rem 0.65rem",
                        background: "var(--bg-primary)",
                        borderRadius: "6px",
                        fontSize: "0.8rem",
                      }}
                    >
                      <div>
                        <span style={{ fontWeight: 600 }}>{item.name}</span>
                        <span style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginLeft: "0.5rem" }}>
                          {formatCurrency(item.unitPrice || item.price)} × {item.quantity}
                        </span>
                      </div>
                      <div style={{ fontWeight: 750 }}>
                        {formatCurrency(item.lineSubtotal || (item.unitPrice || item.price) * item.quantity)}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Backend-Confirmed Financial Breakdown */}
              {confirmedOrder.financials && (
                <div className="self-service-payment-order-summary" style={{ marginTop: "0.25rem" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>Backend-Confirmed Subtotal:</span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(confirmedOrder.financials.subtotal)}</span>
                  </div>

                  {confirmedOrder.financials.discountAmount > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--success)" }}>
                      <span>Discount ({confirmedOrder.financials.discountPercent}%):</span>
                      <span style={{ fontWeight: 700 }}>- {formatCurrency(confirmedOrder.financials.discountAmount)}</span>
                    </div>
                  )}

                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                    <span style={{ color: "var(--text-muted)" }}>GST Tax ({confirmedOrder.financials.foodGstRate}%):</span>
                    <span style={{ fontWeight: 700 }}>{formatCurrency(confirmedOrder.financials.taxAmount)}</span>
                  </div>

                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.72rem", color: "var(--text-muted)", paddingLeft: "0.75rem" }}>
                    <span>CGST ({confirmedOrder.financials.cgstRate}%): {formatCurrency(confirmedOrder.financials.cgstAmount)}</span>
                    <span>SGST ({confirmedOrder.financials.sgstRate}%): {formatCurrency(confirmedOrder.financials.sgstAmount)}</span>
                  </div>

                  {confirmedOrder.financials.serviceChargeEnabled && confirmedOrder.financials.serviceChargeAmount > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem" }}>
                      <span style={{ color: "var(--text-muted)" }}>Service Charge ({confirmedOrder.financials.serviceChargeRate}%):</span>
                      <span style={{ fontWeight: 700 }}>{formatCurrency(confirmedOrder.financials.serviceChargeAmount)}</span>
                    </div>
                  )}

                  {Math.abs(confirmedOrder.financials.roundingAdjustment || 0) > 0 && (
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.78rem", color: "var(--text-muted)" }}>
                      <span>Rounding Adjustment:</span>
                      <span style={{ fontWeight: 700 }}>
                        {confirmedOrder.financials.roundingAdjustment > 0
                          ? `+${formatCurrency(confirmedOrder.financials.roundingAdjustment)}`
                          : `-${formatCurrency(Math.abs(confirmedOrder.financials.roundingAdjustment))}`}
                      </span>
                    </div>
                  )}

                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      fontSize: "1.1rem",
                      fontWeight: 850,
                      marginTop: "0.35rem",
                      paddingTop: "0.4rem",
                      borderTop: "1px dashed var(--border-subtle)",
                    }}
                  >
                    <span>Final Payable:</span>
                    <span style={{ color: "var(--accent-amber-light)" }}>
                      {formatCurrency(confirmedOrder.financials.finalPayable)}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="self-service-payment-footer" style={{ flexWrap: "wrap" }}>
              <button
                type="button"
                className="self-service-btn-clear"
                onClick={handleCloseConfirmedOrder}
              >
                Close
              </button>
              <button
                type="button"
                className="self-service-btn-clear"
                onClick={() => setPreviewOrder(confirmedOrder)}
              >
                <FileText size={14} style={{ marginRight: "4px", verticalAlign: "-2px" }} />
                Preview Invoice &amp; Receipt
              </button>
              <button
                type="button"
                className="self-service-btn-clear"
                onClick={() => setTrackingOrder(confirmedOrder)}
              >
                <Package size={14} style={{ marginRight: "4px", verticalAlign: "-2px" }} />
                Track Order
              </button>
              {String(confirmedOrder.paymentStatus || "").toLowerCase() === "paid" ||
              String(confirmedOrder.status || "").toLowerCase() === "settled" ? (
                <button
                  type="button"
                  className="self-service-btn-proceed"
                  style={{ flex: 1, justifyContent: "center", background: "#16a34a", borderColor: "#16a34a" }}
                  onClick={() => handleOpenOfficialReceipt(confirmedOrder)}
                >
                  <Printer size={16} />
                  <span>View Official Invoice{confirmedOrder.invoiceNumber ? ` (${confirmedOrder.invoiceNumber})` : ""}</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="self-service-btn-proceed"
                  style={{ flex: 1, justifyContent: "center" }}
                  onClick={() => {
                    setPaymentOrder(confirmedOrder);
                    setPaymentStep("select");
                    setPaymentMessage("");
                    setPaymentSuccess(false);
                    setIsPaymentOpen(true);
                  }}
                >
                  <span>Proceed to Payment ({formatCurrency(confirmedOrder.financials?.finalPayable || confirmedOrder.grandTotal)})</span>
                  <ArrowRight size={16} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* 6. Self Service Payment & Confirmation Modal (Multi-Step: Select -> Pending Verification -> Confirmed Receipt) */}
      {isPaymentOpen && paymentOrder && (() => {
        const localSettingsQrs = Array.isArray(restaurantSettings?.paymentQrs) ? restaurantSettings.paymentQrs : [];
        const localActiveQr =
          localSettingsQrs.find((q) => q.image && (restaurantSettings?.selectedQrId ? q.id === restaurantSettings.selectedQrId : q.active)) ||
          localSettingsQrs.find((q) => q.image) ||
          null;
        const activeQrImage = paymentOrder?.activeQrImage || localActiveQr?.image || "";
        const activeQrLabel = paymentOrder?.activeQrLabel || localActiveQr?.label || "Restaurant UPI QR";
        const isOrderPaid =
          paymentStep === "confirmed" ||
          String(paymentOrder?.paymentStatus || "").toLowerCase() === "paid" ||
          String(paymentOrder?.status || "").toLowerCase() === "settled";
        const methodDisplayLabel =
          selectedPaymentMethod === "cash"
            ? "Pay at Counter (Cash)"
            : selectedPaymentMethod === "card"
              ? "Card / POS Terminal"
              : "UPI / QR Code";

        return (
          <div className="self-service-modal-overlay">
            <div className="self-service-payment-modal" style={{ maxWidth: "560px" }}>
              {/* Modal Header */}
              <div className="self-service-payment-header">
                <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                  <div
                    style={{
                      width: "32px",
                      height: "32px",
                      borderRadius: "8px",
                      background: isOrderPaid
                        ? "rgba(34, 197, 94, 0.16)"
                        : "rgba(245, 158, 11, 0.15)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: isOrderPaid ? "#16a34a" : "var(--accent-amber)",
                    }}
                  >
                    {isOrderPaid ? <CheckCircle2 size={18} /> : <CreditCard size={18} />}
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: "1.05rem", fontWeight: 800 }}>
                      {isOrderPaid ? "Payment Confirmed" : "Select Payment Method"}
                    </h3>
                    <div style={{ fontSize: "0.72rem", color: "var(--text-muted)", marginTop: "2px" }}>
                      Order: {activeOrderNumber}
                      {paymentOrder?.invoiceNumber ? ` • Invoice: ${paymentOrder.invoiceNumber}` : ""}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={isOrderPaid ? handleCloseConfirmedOrder : handleClosePaymentModal}
                  style={{
                    background: "none",
                    border: "none",
                    color: "var(--text-muted)",
                    cursor: "pointer",
                    padding: "4px",
                  }}
                  title="Close"
                >
                  <X size={20} />
                </button>
              </div>

              {/* Step 3: Confirmed & Official Invoice Issued */}
              {isOrderPaid ? (
                <>
                  <div className="self-service-payment-body">
                    <div
                      style={{
                        padding: "1.15rem",
                        borderRadius: "12px",
                        background: "linear-gradient(135deg, rgba(16, 185, 129, 0.14), rgba(5, 150, 105, 0.04))",
                        border: "1.5px solid rgba(16, 185, 129, 0.45)",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        textAlign: "center",
                        gap: "0.55rem",
                      }}
                    >
                      <div
                        style={{
                          width: "54px",
                          height: "54px",
                          borderRadius: "50%",
                          background: "#16a34a",
                          color: "#ffffff",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          boxShadow: "0 4px 14px rgba(22, 163, 74, 0.35)",
                        }}
                      >
                        <CheckCircle2 size={30} />
                      </div>
                      <h4 style={{ margin: 0, fontSize: "1.15rem", fontWeight: 850, color: "#15803d" }}>
                        Payment Verified &amp; Official Invoice Issued!
                      </h4>
                      <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)", maxWidth: "420px" }}>
                        Thank you! Your self-service order is settled and sent for fulfillment.
                      </p>
                    </div>

                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
                        gap: "0.7rem",
                        padding: "0.9rem",
                        background: "var(--bg-primary)",
                        borderRadius: "10px",
                        border: "1px solid var(--border-subtle)",
                        fontSize: "0.8rem",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>
                          Official Invoice No.
                        </div>
                        <div style={{ fontWeight: 850, color: "var(--text-main)", fontFamily: "monospace", marginTop: "2px" }}>
                          {paymentOrder?.invoiceNumber || "Issued"}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>
                          Order Number
                        </div>
                        <div style={{ fontWeight: 800, color: "var(--accent-amber-light)", marginTop: "2px" }}>
                          {activeOrderNumber}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>
                          Amount Paid
                        </div>
                        <div style={{ fontWeight: 900, color: "#16a34a", fontSize: "1.02rem", marginTop: "2px" }}>
                          {formatCurrency(activePayableAmount)}
                        </div>
                      </div>
                      <div>
                        <div style={{ fontSize: "0.68rem", color: "var(--text-muted)", textTransform: "uppercase", fontWeight: 700 }}>
                          Payment &amp; Status
                        </div>
                        <div style={{ fontWeight: 750, color: "var(--text-main)", marginTop: "2px" }}>
                          {(paymentOrder?.paymentMethod || selectedPaymentMethod).toUpperCase()} • {paymentOrder?.paymentStatus || "Paid"}
                        </div>
                      </div>
                    </div>

                    {paymentOrder?.customerPhone && (
                      <div
                        style={{
                          padding: "0.65rem 0.9rem",
                          borderRadius: "8px",
                          background: "rgba(56, 189, 248, 0.12)",
                          border: "1px solid rgba(56, 189, 248, 0.35)",
                          fontSize: "0.78rem",
                          color: "var(--text-main)",
                        }}
                      >
                        Pickup ready alert will be sent to <strong>{paymentOrder.customerPhone}</strong> as soon as the kitchen marks your order <strong>Ready</strong>. Please collect your order at the counter.
                      </div>
                    )}
                  </div>

                  <div className="self-service-payment-footer" style={{ flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="self-service-btn-clear"
                      onClick={() => setTrackingOrder(paymentOrder)}
                    >
                      <Package size={14} style={{ marginRight: "4px", verticalAlign: "-2px" }} />
                      Track Order
                    </button>
                    <button
                      type="button"
                      className="self-service-btn-clear"
                      onClick={() => handleOpenOfficialReceipt(paymentOrder)}
                    >
                      <Printer size={14} style={{ marginRight: "4px", verticalAlign: "-2px" }} />
                      Official Receipt &amp; Invoice
                    </button>
                    <button
                      type="button"
                      className="self-service-btn-proceed"
                      style={{ flex: 1, minWidth: "160px", justifyContent: "center", background: "#16a34a", borderColor: "#16a34a" }}
                      onClick={handleCloseConfirmedOrder}
                    >
                      <CheckCircle2 size={16} />
                      <span>Done / New Order</span>
                    </button>
                  </div>
                </>
              ) : (
                /* Step 1: Select Payment Method */
                <>
                  <div className="self-service-payment-body">
                    {paymentMessage && paymentSuccess && !isOrderPaid && (
                      <div
                        style={{
                          padding: "0.7rem 0.9rem",
                          borderRadius: "9px",
                          background: "rgba(16, 185, 129, 0.12)",
                          border: "1px solid rgba(16, 185, 129, 0.4)",
                          color: "#15803d",
                          fontSize: "0.8rem",
                          fontWeight: 650,
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
                        <span>{paymentMessage}</span>
                      </div>
                    )}
                    {/* Total Payable Banner */}
                    <div
                      style={{
                        padding: "0.85rem 1.15rem",
                        background: "linear-gradient(135deg, color-mix(in srgb, var(--accent-amber) 15%, transparent), var(--bg-primary))",
                        border: "1.5px solid var(--accent-amber)",
                        borderRadius: "10px",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                      }}
                    >
                      <div>
                        <div style={{ fontSize: "0.72rem", fontWeight: 700, textTransform: "uppercase", color: "var(--text-muted)", letterSpacing: "0.5px" }}>
                          Total Payable Amount
                        </div>
                        <div style={{ fontSize: "1.65rem", fontWeight: 900, color: "var(--accent-amber-light)", lineHeight: 1.2 }}>
                          {formatCurrency(activePayableAmount)}
                        </div>
                      </div>
                      <div style={{ textAlign: "right", fontSize: "0.72rem", color: "var(--text-muted)" }}>
                        <div>{paymentOrder?.items?.length || 0} item(s)</div>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: "0.25rem", color: "var(--accent-amber, #f59e0b)", fontWeight: 700, marginTop: "2px" }}>
                          <Clock size={13} />
                          <span>{paymentOrder?.paymentStatus || "Pending"}</span>
                        </div>
                      </div>
                    </div>

                    {/* Payment Method Selector Tabs */}
                    <div className="self-service-payment-methods-grid">
                      <button
                        type="button"
                        className={`self-service-payment-method-card ${selectedPaymentMethod === "upi" ? "is-selected" : ""}`}
                        onClick={() => {
                          setSelectedPaymentMethod("upi");
                          setPaymentMessage("");
                        }}
                      >
                        <QrCode size={22} />
                        <span style={{ fontSize: "0.76rem", fontWeight: 750 }}>UPI / QR Code</span>
                      </button>

                      <button
                        type="button"
                        className={`self-service-payment-method-card ${selectedPaymentMethod === "cash" ? "is-selected" : ""}`}
                        onClick={() => {
                          setSelectedPaymentMethod("cash");
                          setPaymentMessage("");
                        }}
                      >
                        <Banknote size={22} />
                        <span style={{ fontSize: "0.76rem", fontWeight: 750 }}>Pay at Counter</span>
                      </button>

                      <button
                        type="button"
                        className={`self-service-payment-method-card ${selectedPaymentMethod === "card" ? "is-selected" : ""}`}
                        onClick={() => {
                          setSelectedPaymentMethod("card");
                          setPaymentMessage("");
                        }}
                      >
                        <CreditCard size={22} />
                        <span style={{ fontSize: "0.76rem", fontWeight: 750 }}>Card Machine</span>
                      </button>
                    </div>

                    {/* Dynamic Content Per Method */}
                    {selectedPaymentMethod === "upi" && (
                      <div className="self-service-qr-wrapper">
                        {/* QR Display Area */}
                        <div className="self-service-qr-card" style={{ flexDirection: "column", gap: "0.45rem" }}>
                          {qrDataUrl ? (
                            <>
                              <img src={qrDataUrl} alt={`Backend UPI QR for ${formatCurrency(activePayableAmount)}`} />
                              <div style={{ fontSize: "0.72rem", fontWeight: 700, color: "#15803d", textAlign: "center" }}>
                                Scan with any UPI App • {formatCurrency(activePayableAmount)}
                              </div>
                            </>
                          ) : activeQrImage ? (
                            <>
                              <img
                                src={activeQrImage}
                                alt={activeQrLabel}
                                style={{ width: "200px", height: "200px", objectFit: "contain", borderRadius: "8px" }}
                              />
                              <div style={{ fontSize: "0.74rem", fontWeight: 800, color: "#0f172a", textAlign: "center" }}>
                                {activeQrLabel} • {formatCurrency(activePayableAmount)}
                              </div>
                            </>
                          ) : (
                            <div
                              style={{
                                padding: "1rem 0.85rem",
                                textAlign: "center",
                                color: "#334155",
                                display: "flex",
                                flexDirection: "column",
                                alignItems: "center",
                                gap: "0.45rem",
                              }}
                            >
                              <QrCode size={40} color="var(--accent-amber, #f59e0b)" />
                              <div style={{ fontSize: "0.84rem", fontWeight: 800, color: "#0f172a" }}>
                                Dynamic UPI QR Not Configured
                              </div>
                              <div style={{ fontSize: "0.74rem", color: "#475569", lineHeight: 1.45, maxWidth: "240px" }}>
                                Order: <strong>{activeOrderNumber}</strong> • Payable:{" "}
                                <strong>{formatCurrency(activePayableAmount)}</strong>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Notice when no dynamic UPI ID is configured */}
                        {!qrDataUrl && (
                          <div
                            style={{
                              width: "100%",
                              padding: "0.65rem 0.85rem",
                              borderRadius: "8px",
                              background: "rgba(245, 158, 11, 0.1)",
                              border: "1px solid rgba(245, 158, 11, 0.3)",
                              fontSize: "0.76rem",
                              color: "var(--text-main)",
                              display: "flex",
                              alignItems: "center",
                              gap: "0.5rem",
                              boxSizing: "border-box",
                            }}
                          >
                            <AlertCircle size={16} color="var(--accent-amber, #f59e0b)" style={{ flexShrink: 0 }} />
                            <span>
                              {activeQrImage ? (
                                <>
                                  Scan the restaurant QR above, optionally enter your UPI Ref/UTR below, and click <strong>Confirm UPI Payment</strong> to notify the cashier.
                                </>
                              ) : (
                                <>
                                  <strong>Merchant UPI ID / QR is not configured in Admin Settings → Payment QR yet.</strong> You can enter a UPI Ref/UTR below, use <strong>Pay at Counter</strong> / <strong>Card Machine</strong>, or click <strong>Confirm UPI Payment</strong> to send to counter verification.
                                </>
                              )}
                            </span>
                          </div>
                        )}

                        {/* Optional UPI Transaction Ref / UTR input */}
                        <div style={{ width: "100%", boxSizing: "border-box" }}>
                          <input
                            type="text"
                            placeholder="UPI Transaction Ref / UTR (optional, e.g. 412398765432)"
                            value={upiUtr}
                            onChange={(e) => setUpiUtr(e.target.value)}
                            style={{
                              width: "100%",
                              boxSizing: "border-box",
                              padding: "0.5rem 0.75rem",
                              borderRadius: "8px",
                              border: "1px solid var(--border-subtle)",
                              background: "var(--bg-surface)",
                              color: "var(--text-main)",
                              fontSize: "0.78rem",
                            }}
                          />
                        </div>

                        {/* UPI Apps Badges */}
                        <div className="self-service-qr-badges">
                          <span className="self-service-qr-badge">Google Pay</span>
                          <span className="self-service-qr-badge">PhonePe</span>
                          <span className="self-service-qr-badge">Paytm</span>
                          <span className="self-service-qr-badge">BHIM</span>
                          <span className="self-service-qr-badge">Cred</span>
                          <span className="self-service-qr-badge">Any UPI App</span>
                        </div>

                        {paymentMessage && !paymentSuccess && (
                          <div
                            style={{
                              padding: "0.65rem 0.95rem",
                              borderRadius: "8px",
                              background: "rgba(239, 68, 68, 0.12)",
                              border: "1px solid rgba(239, 68, 68, 0.35)",
                              color: "#dc2626",
                              fontSize: "0.82rem",
                              fontWeight: 650,
                              display: "flex",
                              alignItems: "center",
                              gap: "0.45rem",
                              width: "100%",
                              boxSizing: "border-box",
                            }}
                          >
                            <AlertCircle size={16} style={{ flexShrink: 0 }} />
                            <span>{paymentMessage}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedPaymentMethod === "cash" && (
                      <div className="self-service-info-panel">
                        <div
                          style={{
                            width: "52px",
                            height: "52px",
                            borderRadius: "50%",
                            background: "rgba(245, 158, 11, 0.15)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--accent-amber)",
                            flexShrink: 0,
                          }}
                        >
                          <Building2 size={26} />
                        </div>
                        <div style={{ maxWidth: "420px", width: "100%" }}>
                          <h4 style={{ margin: "0 0 0.4rem", fontSize: "1.02rem", fontWeight: 800, color: "var(--text-main)" }}>
                            Pay at Cashier Counter
                          </h4>
                          <p style={{ margin: 0, fontSize: "0.84rem", color: "var(--text-main)", fontWeight: 600, lineHeight: 1.45 }}>
                            Please pay at the cashier counter.
                          </p>
                          <p style={{ margin: "0.3rem 0 0", fontSize: "0.76rem", color: "var(--text-muted)", lineHeight: 1.4 }}>
                            Share the order reference below with the cashier so they can identify and verify your order.
                          </p>
                        </div>
                        <div className="self-service-counter-ref-box">
                          <div
                            style={{
                              fontSize: "0.7rem",
                              fontWeight: 700,
                              color: "var(--text-muted)",
                              textTransform: "uppercase",
                              letterSpacing: "0.06em",
                            }}
                          >
                            Order Reference
                          </div>
                          <div className="self-service-counter-ref-value">
                            {activeOrderNumber || "—"}
                          </div>
                          <div className="self-service-counter-meta">
                            <span>
                              Payable: <strong style={{ color: "var(--text-main)" }}>{formatCurrency(activePayableAmount)}</strong>
                            </span>
                            <span>
                              Status:{" "}
                              <strong style={{ color: "var(--accent-amber, #f59e0b)" }}>
                                {paymentOrder?.paymentStatus || "Pending"}
                              </strong>
                            </span>
                          </div>
                        </div>

                        {paymentMessage && !paymentSuccess && (
                          <div
                            style={{
                              padding: "0.65rem 0.95rem",
                              borderRadius: "8px",
                              background: "rgba(239, 68, 68, 0.12)",
                              border: "1px solid rgba(239, 68, 68, 0.35)",
                              color: "#dc2626",
                              fontSize: "0.82rem",
                              fontWeight: 650,
                              display: "flex",
                              alignItems: "center",
                              gap: "0.45rem",
                              textAlign: "left",
                              width: "100%",
                              boxSizing: "border-box",
                            }}
                          >
                            <AlertCircle size={16} style={{ flexShrink: 0 }} />
                            <span>{paymentMessage}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {selectedPaymentMethod === "card" && (
                      <div className="self-service-info-panel">
                        <div
                          style={{
                            width: "52px",
                            height: "52px",
                            borderRadius: "50%",
                            background: "rgba(59, 130, 246, 0.15)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "#3b82f6",
                          }}
                        >
                          <CreditCard size={26} />
                        </div>
                        <div>
                          <h4 style={{ margin: "0 0 0.35rem", fontSize: "0.98rem", fontWeight: 800 }}>Card / POS Terminal Payment</h4>
                          <p style={{ margin: 0, fontSize: "0.82rem", color: "var(--text-muted)", lineHeight: 1.5, maxWidth: "420px" }}>
                            Present your <strong>Order Reference</strong> at the counter to tap or swipe your Credit/Debit card on the POS machine.
                          </p>
                        </div>
                        <div
                          style={{
                            padding: "0.65rem 1.25rem",
                            borderRadius: "8px",
                            background: "var(--bg-tertiary)",
                            border: "1.5px dashed #3b82f6",
                            textAlign: "center",
                          }}
                        >
                          <div style={{ fontSize: "0.7rem", color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.5px" }}>Order Reference</div>
                          <div style={{ fontSize: "1.35rem", fontWeight: 850, color: "#3b82f6" }}>
                            {activeOrderNumber}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: "0.4rem", flexWrap: "wrap", justifyContent: "center" }}>
                          <span className="self-service-qr-badge">Visa</span>
                          <span className="self-service-qr-badge">Mastercard</span>
                          <span className="self-service-qr-badge">RuPay</span>
                          <span className="self-service-qr-badge">Amex</span>
                          <span className="self-service-qr-badge">Contactless Tap</span>
                        </div>
                        {paymentMessage && !paymentSuccess && (
                          <div
                            style={{
                              padding: "0.65rem 0.95rem",
                              borderRadius: "8px",
                              background: "rgba(239, 68, 68, 0.12)",
                              border: "1px solid rgba(239, 68, 68, 0.35)",
                              color: "#dc2626",
                              fontSize: "0.82rem",
                              fontWeight: 650,
                              display: "flex",
                              alignItems: "center",
                              gap: "0.45rem",
                              textAlign: "left",
                              width: "100%",
                              boxSizing: "border-box",
                            }}
                          >
                            <AlertCircle size={16} style={{ flexShrink: 0 }} />
                            <span>{paymentMessage}</span>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Modal Footer Actions */}
                  <div className="self-service-payment-footer" style={{ flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="self-service-btn-clear"
                      onClick={handleClosePaymentModal}
                    >
                      Back to Order Summary
                    </button>

                    <button
                      type="button"
                      className="self-service-btn-clear"
                      onClick={() => setPreviewOrder(paymentOrder)}
                    >
                      <FileText size={14} style={{ marginRight: "4px", verticalAlign: "-2px" }} />
                      Preview Invoice &amp; Receipt
                    </button>

                    <button
                      type="button"
                      className="self-service-btn-clear"
                      onClick={() => setTrackingOrder(paymentOrder)}
                    >
                      <Package size={14} style={{ marginRight: "4px", verticalAlign: "-2px" }} />
                      Track Order
                    </button>

                    <button
                      type="button"
                      className="self-service-btn-proceed"
                      style={{
                        flex: 1,
                        minWidth: "220px",
                        justifyContent: "center",
                        cursor: paymentSubmitting ? "wait" : "pointer",
                      }}
                      onClick={handleConfirmPaymentMethod}
                      disabled={paymentSubmitting}
                      title="Register payment choice and proceed to confirmation"
                    >
                      {paymentSubmitting ? (
                        <span>Registering...</span>
                      ) : selectedPaymentMethod === "cash" ? (
                        <>
                          <Banknote size={16} />
                          <span>Confirm Pay at Counter</span>
                        </>
                      ) : selectedPaymentMethod === "card" ? (
                        <>
                          <CreditCard size={16} />
                          <span>Request Card Terminal</span>
                        </>
                      ) : (
                        <>
                          <QrCode size={16} />
                          <span>Confirm UPI Payment</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        );
      })()}

      {/* 7. Self Service Invoice & Receipt Preview Modal (Phase 2B.3) */}
      {previewOrder && (
        <SelfServicePreviewModal
          order={previewOrder}
          restaurantSettings={restaurantSettings}
          onClose={() => setPreviewOrder(null)}
        />
      )}

      {/* 8. Self Service Order Tracking Modal (Phase 2B.4) */}
      {trackingOrder && (
        <SelfServiceOrderTracking
          order={trackingOrder}
          isLoading={trackingLoading}
          error={trackingError}
          hasTrackingApi={true}
          onRefresh={handleRefreshTracking}
          onClose={() => {
            setTrackingOrder(null);
            setTrackingError("");
          }}
        />
      )}

      {/* 9. Official Receipt Fallback Modal when onShowReceipt prop is omitted */}
      {localReceiptOrder && (
        <ReceiptModal
          table={localReceiptOrder}
          restaurantSettings={restaurantSettings}
          onClose={() => setLocalReceiptOrder(null)}
        />
      )}

      {/* 10. Takeaway-Parity Order Details Modal */}
      <SelfServiceOrderDetailsModal
        order={selectedOrderDetails}
        isStaffOperator={isStaffOperator}
        busyOrderId={busyOrderId}
        onClose={() => setSelectedOrderDetails(null)}
        onOpenReceipt={handleViewReceiptSmart}
        onPayOrder={handleOpenOrderPayment}
        onTrackOrder={handleTrackOrderSmart}
        onHandoverOrder={handleHandoverOrder}
        onCancelOrder={handleCancelUnpaidOrder}
      />

      {/* 11. Takeaway-Parity Paid Self Service Orders Modal */}
      <SelfServicePaidOrdersModal
        isOpen={paidOrdersOpen}
        orders={ordersList}
        isStaffOperator={isStaffOperator}
        busyOrderId={busyOrderId}
        onClose={() => setPaidOrdersOpen(false)}
        onViewOrder={(order) => {
          setPaidOrdersOpen(false);
          setSelectedOrderDetails(order);
        }}
        onOpenReceipt={handleViewReceiptSmart}
        onTrackOrder={(order) => {
          setPaidOrdersOpen(false);
          handleTrackOrderSmart(order);
        }}
        onRetryKot={handleRetryKitchenSend}
        onHandoverOrder={handleHandoverOrder}
      />

      {/* 12. Takeaway-Parity Order History Modal */}
      <SelfServiceHistoryModal
        isOpen={historyOpen}
        orders={ordersList}
        onClose={() => setHistoryOpen(false)}
        onViewOrder={(order) => {
          setHistoryOpen(false);
          setSelectedOrderDetails(order);
        }}
        onOpenReceipt={handleViewReceiptSmart}
      />

      {/* 13. Hovered Dish Description Tooltip Portal */}
      {hoveredDescription &&
        createPortal(
          <div
            className={`takeaway-description-tooltip ${hoveredDescription.above ? "above" : ""}`}
            style={{
              left: `${hoveredDescription.left}px`,
              top: `${hoveredDescription.top}px`,
            }}
            role="tooltip"
          >
            {hoveredDescription.text}
          </div>,
          document.body
        )}
    </div>
  );
}
