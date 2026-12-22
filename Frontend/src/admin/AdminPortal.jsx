import { SearchableSelect } from "../common/SearchableSelect";
import React, { useState, useEffect, useRef, useCallback, useMemo, Suspense, lazy } from "react";
import { logRouteChange, logUserAction } from "../utils/logger";
import { applyTheme } from "../utils/theme";
import {
  X,
  Plus,
  Trash2,
  Edit3,
  SquarePen,
  Star,
  Utensils,
  Users,
  LayoutGrid,
  ShieldCheck,
  Flame,
  Clock,
  Calendar,
  Check,
  CheckCircle2,
  ChefHat,
  Wine,
  Search,
  AlertCircle,
  Armchair,
  Save,
  RotateCcw,
  ExternalLink,
  Filter,
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Eye,
  Package,
  FileText,
  BarChart3,
  Banknote,
  Settings,
  Sparkles,
  Boxes,
  QrCode,
  Printer,
  Copy,
  Download,
} from "lucide-react";
import QRCode from "../utils/qrCode";
import { formatCurrency } from "../utils/formatCurrency";
import { getTableSortNumber, compareTablesNaturally } from "../utils/tableSortHelper";
import { formatDisplayTime } from "../utils/timer";
const LoginManagement = lazy(() => import("./LoginManagement").then((m) => ({ default: m.LoginManagement })));
import { ProfileDropdown } from "../common/ProfileDropdown";
import { CustomCreatableDropdown } from "../common/CustomCreatableDropdown";
import {
  ConfirmDeleteModal,
  useConfirmDelete,
} from "../common/ConfirmDeleteModal";
import { SelectSeatsModal } from "../common/SelectSeatsModal";
import { AdminSidebar } from "./AdminSidebar";
import { AdminHeader } from "./AdminHeader";
import { isDrinkItem, isBeverageCategory } from "../kot/orderRouting";
import { isBarCategory, isDrinkCategory } from "../utils/drinkCategoryHelper";
import { MENU_CATEGORIES } from "../data/menuData";
const AdminOverview = lazy(() => import("./AdminOverview").then((m) => ({ default: m.AdminOverview })));
const AdminTakeaway = lazy(() => import("./AdminTakeaway").then((m) => ({ default: m.AdminTakeaway })));
const AdminSelfService = lazy(() => import("./AdminSelfService").then((m) => ({ default: m.AdminSelfService })));
import { AdminInventory, isBarInventoryItem, INITIAL_KITCHEN_INVENTORY } from "./AdminInventory";
const AdminInvoices = lazy(() => import("./AdminInvoices").then((m) => ({ default: m.AdminInvoices })));
const AdminReports = lazy(() => import("./AdminReports").then((m) => ({ default: m.AdminReports })));
const AdminSettings = lazy(() => import("./AdminSettings").then((m) => ({ default: m.AdminSettings })));
const CustomersManagement = lazy(() => import("./modules/CustomersManagement").then((m) => ({ default: m.CustomersManagement })));
const ReservationsManagement = lazy(() => import("./modules/ReservationsManagement").then((m) => ({ default: m.ReservationsManagement })));
const DeliveryManagement = lazy(() => import("./modules/DeliveryManagement").then((m) => ({ default: m.DeliveryManagement })));
const AttendanceManagement = lazy(() => import("./modules/AttendanceManagement").then((m) => ({ default: m.AttendanceManagement })));
const PromotionsManagement = lazy(() => import("./modules/PromotionsManagement").then((m) => ({ default: m.PromotionsManagement })));
const SuppliersManagement = lazy(() => import("./modules/SuppliersManagement").then((m) => ({ default: m.SuppliersManagement })));
const RolesManagement = lazy(() => import("./modules/RolesManagement").then((m) => ({ default: m.RolesManagement })));
const MultiAdminManagement = lazy(() => import("./modules/MultiAdminManagement").then((m) => ({ default: m.MultiAdminManagement })));
import { apiGetRestaurantSettings, apiSaveRestaurantSettings, apiUpdateRestaurantSettings } from "../api/settingsApi";
const BarWorkspace = lazy(() => import("../bar/BarWorkspace").then((m) => ({ default: m.BarWorkspace })));
const BarBOTView = lazy(() => import("../bar/BarBOTView").then((m) => ({ default: m.BarBOTView })));
import { apiGetInventory, apiCreateIngredient } from "../api/inventoryApi";
import { apiVacateTable, apiUpdateTableStatus } from "../api/tableApi";
import { apiGetOrder, apiGetAdminSelfServiceOrders } from "../api/orderApi";
import { API_SYNC_BASE } from "../api/apiConfig";
import { subscribeToSseMessages, subscribeToRealtimeEvents } from "../realtime/realtimeService";
import {
  apiCreateMenuCategory,
  apiGetMenuCategories,
  apiUploadMenuImage,
} from "../api/menuApi";
import {
  getMenuItemImage,
  handleDishImageError,
  getRelevantLocalFallback,
} from "../utils/menuImageHelper";
import { SkeletonTable } from "../common/Skeletons";
import MenuItemVisual from "../common/MenuItemVisual";

const RESTAURANT_SETTINGS_KEY = "gourmet_pos_settings_v1";

const MENU_RECIPE_UNITS = ["KG", "g", "L", "ml", "Pcs", "Cans", "Packets"];


export function isDisallowedItemName(raw) {
  if (!raw || typeof raw !== "string") return false;
  const s = raw.toLowerCase().trim();

  const standardAllowed = [
    "all", "starters", "starters & appetizers", "appetizers", "appetizer",
    "biryani", "biryanis", "biryanis & rice special", "rice special",
    "mains", "main course", "main course & curries", "curries", "curry",
    "tandoor", "tandoori", "tandoori & kebabs", "tandoor-kebabs", "kebabs",
    "fast-food", "fast food", "burgers, pizza & fast food", "pizza & fast food", "burgers",
    "breads", "naan & roti", "roti & naan", "roti",
    "desserts", "desserts & sweets", "sweets & desserts", "sweets",
    "chinese", "soups", "salads", "soups & salads", "south indian", "north indian", "snacks"
  ];
  if (standardAllowed.includes(s)) return false;

  // Reject dishes with "with", "w/", "(", ")", numbers
  if (/\b(with|w\/)\b/i.test(s) || /[()\d]/.test(s)) return true;

  // Specific food and drink items that must never appear in category dropdowns
  const dishKeywords = [
    "brownie", "shake", "milkshake", "jamun", "rabdi", "gulab", "kulfi",
    "mojito", "margarita", "martini", "daiquiri", "cosmopolitan", "pinacolada",
    "chicken", "mutton", "prawn", "fish", "paneer", "egg", "beef", "pork",
    "shawarma", "bagara", "lassi", "lemonade", "buttermilk", "chaas",
    "corn salt", "salt & pepper", "fried rice", "noodles", "chilli", "manchurian",
    "dum biryani", "veg biryani", "biryani", "masala", "tikka", "kebab", "kabab", "fry", "dry",
    "thali", "veg thali", "watermelon", "juice", "beverage", "coffee", "tea"
  ];
  return dishKeywords.some((kw) => s.includes(kw));
}

/**
 * Strict validator for Dine menu categories.
 * Filters out bar categories, all beverages/drinks, and dish names.
 */
export function isDisallowedDineCategory(raw) {
  if (!raw || typeof raw !== "string") return false;
  const s = raw.trim().toLowerCase();
  if (!s) return false;

  // Explicitly allow legitimate restaurant categories
  if (/^(cold beverages|hot beverages|mini pizza combos|half and half pizza|lunch menu|veg pizzas|non-veg pizzas|sandwiches|appetisers|signature pastas|desserts)$/i.test(s)) {
    return false;
  }

  // 1. Bar and alcohol categories
  if (isBarCategory(s)) return true;

  // 2. Bar alcohol keywords
  if (/\b(mocktail|cocktail|beer|wine|vodka|gin|rum|brandy|whiskey|whisky|bourbon|scotch|tequila|liqueur)\b/i.test(s)) return true;

  // 3. Other dish keywords
  if (isDisallowedItemName(s)) return true;

  return false;
}

export const STANDARD_MENU_CATEGORIES = [
  {
    value: "Non-Veg Pizzas",
    slug: "non-veg-pizzas",
    label: "Non-Veg Pizzas",
    order: 10,
    aliases: [
      "non-veg pizzas",
      "non veg pizzas",
      "non veg pizza",
      "non-veg pizza",
      "non-veg-pizzas",
      "pizza non-veg",
      "nonveg pizza",
      "nonveg pizzas",
    ],
  },
  {
    value: "Veg Pizzas",
    slug: "veg-pizzas",
    label: "Veg Pizzas",
    order: 20,
    aliases: [
      "veg pizzas",
      "veg pizza",
      "veg-pizzas",
      "pizza veg",
      "vegetarian pizza",
    ],
  },
  {
    value: "Sandwiches",
    slug: "sandwiches",
    label: "Sandwiches",
    order: 30,
    aliases: ["sandwiches", "sandwich"],
  },
  {
    value: "Appetisers",
    slug: "appetisers",
    label: "Appetisers",
    order: 40,
    aliases: [
      "appetisers",
      "appetiser",
      "appetizers",
      "appetizer",
      "starters",
      "starter",
    ],
  },
  {
    value: "Mini Pizza Combos",
    slug: "mini-pizza-combos",
    label: "Mini Pizza Combos",
    order: 50,
    aliases: [
      "mini pizza combos",
      "mini pizza combo",
      "mini-pizza-combos",
      "pizza combos",
      "combos",
    ],
  },
  {
    value: "Cold Beverages",
    slug: "cold-beverages",
    label: "Cold Beverages",
    order: 60,
    aliases: [
      "cold beverages",
      "cold beverage",
      "cold-beverages",
      "cold drinks",
    ],
  },
  {
    value: "Hot Beverages",
    slug: "hot-beverages",
    label: "Hot Beverages",
    order: 70,
    aliases: [
      "hot beverages",
      "hot beverage",
      "hot-beverages",
      "hot drinks",
      "coffee & tea",
    ],
  },
  {
    value: "Half and Half Pizza",
    slug: "half-and-half-pizza",
    label: "Half and Half Pizza",
    order: 80,
    aliases: [
      "half and half pizza",
      "half & half pizza",
      "half-and-half-pizza",
      "half and half",
    ],
  },
  {
    value: "Signature Pastas",
    slug: "signature-pastas",
    label: "Signature Pastas",
    order: 90,
    aliases: [
      "signature pastas",
      "signature pasta",
      "pastas",
      "pasta",
      "signature-pastas",
    ],
  },
  {
    value: "Desserts",
    slug: "desserts",
    label: "Desserts",
    order: 100,
    aliases: ["desserts", "dessert", "sweets"],
  },
  {
    value: "Lunch Menu",
    slug: "lunch-menu",
    label: "Lunch Menu",
    order: 110,
    aliases: [
      "lunch menu",
      "lunch",
      "meals",
      "thali",
      "rice items",
      "lunch-menu",
      "south indian",
    ],
  },
];

export function findStandardCategory(rawStr) {
  if (!rawStr) return null;
  const lower = String(rawStr).trim().toLowerCase();
  const alpha = lower.replace(/[^a-z0-9]/g, "");
  return (
    STANDARD_MENU_CATEGORIES.find(
      (c) =>
        c.value.toLowerCase() === lower ||
        c.slug.toLowerCase() === lower ||
        c.label.toLowerCase() === lower ||
        c.value.replace(/[^a-z0-9]/g, "") === alpha ||
        c.slug.replace(/[^a-z0-9]/g, "") === alpha ||
        c.aliases.some(
          (a) =>
            a.toLowerCase() === lower ||
            a.replace(/[^a-z0-9]/g, "") === alpha,
        ),
    ) || null
  );
}

export function isItemVeg(item) {
  if (!item) return false;
  const rawFlag = item.isVeg ?? item.is_veg;
  if (rawFlag === true || rawFlag === 1) return true;
  if (rawFlag === false || rawFlag === 0) return false;
  if (typeof rawFlag === "string") {
    const s = rawFlag.trim().toLowerCase();
    if (s === "true" || s === "1" || s === "veg" || s === "yes") return true;
    if (s === "false" || s === "0" || s === "non-veg" || s === "nonveg" || s === "no") return false;
  }
  const dt = String(item.dietaryType || item.dietary_type || item.dietary || "").toUpperCase();
  if (dt.includes("NON")) return false;
  if (dt.includes("VEG")) return true;
  return false;
}

export function isCategoryMatch(itemCategory, selectedCategoryFilter) {
  if (
    !selectedCategoryFilter ||
    selectedCategoryFilter === "all" ||
    selectedCategoryFilter === ""
  ) {
    return true;
  }
  const selRaw = String(selectedCategoryFilter).trim().toLowerCase();
  const itemRaw = String(itemCategory ?? "").trim().toLowerCase();
  if (!itemRaw) return false;

  // Direct exact string equality
  if (itemRaw === selRaw) return true;

  // Stripped alphanumeric match (e.g. "veg-pizzas" === "Veg Pizzas")
  const selAlpha = selRaw.replace(/[^a-z0-9]/g, "");
  const itemAlpha = itemRaw.replace(/[^a-z0-9]/g, "");
  if (selAlpha && itemAlpha && selAlpha === itemAlpha) return true;

  // CRITICAL: Strict Veg vs Non-Veg distinction!
  // A filter for veg MUST NEVER match non-veg and vice-versa
  const selIsNonVeg = selRaw.includes("non");
  const itemIsNonVeg = itemRaw.includes("non");
  if (selIsNonVeg !== itemIsNonVeg && (selRaw.includes("veg") || itemRaw.includes("veg"))) {
    return false;
  }

  // Match via standard categories
  const selStd = findStandardCategory(selRaw);
  const itemStd = findStandardCategory(itemRaw);
  if (selStd && itemStd) {
    return selStd.slug === itemStd.slug;
  }

  return false;
}

export function inferIngredientCategory(rawName = "") {
  const name = String(rawName || "").toLowerCase().trim();
  if (/chicken|mutton|fish|prawn|lamb|meat|egg|beef|pork|bacon|sausage/i.test(name)) return "Meat & Seafood";
  if (/rice|basmati|wheat|flour|maida|atta|rava|suji|noodle|pasta|corn|grain|dal|lentil/i.test(name)) return "Grains & Rice";
  if (/paneer|milk|cheese|butter|curd|yogurt|cream|ghee|dahi/i.test(name)) return "Dairy & Eggs";
  if (/onion|tomato|potato|garlic|ginger|coriander|chilli|capsicum|carrot|lemon|mint|veg|cabbage|spinach|mushroom/i.test(name)) return "Produce & Veggies";
  if (/oil|vinegar|sauce|ketchup|mayo|mustard|condiment/i.test(name)) return "Oils & Condiments";
  if (/salt|pepper|turmeric|cumin|jeera|masala|cardamom|clove|cinnamon|spice|powder|herb/i.test(name)) return "Spices & Seasoning";
  if (/coffee|tea|sugar|syrup|soda|juice|beverage|drink|beer|wine|whiskey|vodka|rum/i.test(name)) return "Beverages & Bar";
  if (/bun|bread|toast|pav|tortilla|pita|roti|naan|bakery/i.test(name)) return "Bakery & Bread";
  if (/box|foil|cup|straw|bag|napkin|container|wrap/i.test(name)) return "Packaging & Disposables";
  return "General Supplies";
}

export function getStandardDishSuggestions(dishName = "", category = "") {
  const name = String(dishName || "").toLowerCase().trim();
  const cat = String(category || "").toLowerCase().trim();

  if (name.includes("biryani") || name.includes("pulao")) {
    const isVeg = name.includes("veg") || name.includes("paneer") || cat.includes("veg");
    return [
      { name: "Basmati Rice", quantity: "0.20", unit: "KG", category: "Grains & Rice" },
      { name: isVeg ? "Fresh Paneer" : "Raw Chicken", quantity: "0.25", unit: "KG", category: isVeg ? "Dairy & Eggs" : "Meat & Seafood" },
      { name: "Cooking Oil", quantity: "0.04", unit: "L", category: "Oils & Condiments" },
      { name: "Onions & Mint", quantity: "0.08", unit: "KG", category: "Produce & Veggies" },
      { name: "Biryani Spices & Masala", quantity: "0.02", unit: "KG", category: "Spices & Seasoning" },
    ];
  }

  if (name.includes("fried rice") || name.includes("schezwan rice")) {
    const isVeg = name.includes("veg") || cat.includes("veg");
    return [
      { name: "Cooked Rice", quantity: "0.25", unit: "KG", category: "Grains & Rice" },
      { name: isVeg ? "Chopped Veggies" : "Chicken & Egg", quantity: "0.15", unit: "KG", category: isVeg ? "Produce & Veggies" : "Meat & Seafood" },
      { name: "Refined Oil", quantity: "0.03", unit: "L", category: "Oils & Condiments" },
      { name: "Soy & Chilli Sauce", quantity: "0.03", unit: "L", category: "Oils & Condiments" },
    ];
  }

  if (name.includes("noodle") || name.includes("chowmein") || name.includes("hakka")) {
    const isVeg = name.includes("veg") || cat.includes("veg");
    return [
      { name: "Raw Noodles", quantity: "0.20", unit: "KG", category: "Grains & Rice" },
      { name: isVeg ? "Bell Peppers & Cabbage" : "Chicken Shreds", quantity: "0.10", unit: "KG", category: isVeg ? "Produce & Veggies" : "Meat & Seafood" },
      { name: "Stir Fry Oil", quantity: "0.03", unit: "L", category: "Oils & Condiments" },
      { name: "Soy & Garlic Sauce", quantity: "0.03", unit: "L", category: "Oils & Condiments" },
    ];
  }

  if (name.includes("paneer") || name.includes("butter masala") || name.includes("tikka masala")) {
    return [
      { name: "Fresh Paneer", quantity: "0.20", unit: "KG", category: "Dairy & Eggs" },
      { name: "Cooking Butter & Cream", quantity: "0.05", unit: "KG", category: "Dairy & Eggs" },
      { name: "Tomato & Onion Gravy", quantity: "0.15", unit: "KG", category: "Produce & Veggies" },
      { name: "Garam Masala Spices", quantity: "0.02", unit: "KG", category: "Spices & Seasoning" },
    ];
  }

  if (name.includes("chicken") || name.includes("curry") || name.includes("masala")) {
    return [
      { name: "Raw Chicken", quantity: "0.30", unit: "KG", category: "Meat & Seafood" },
      { name: "Curry Gravies & Onions", quantity: "0.15", unit: "KG", category: "Produce & Veggies" },
      { name: "Cooking Oil", quantity: "0.04", unit: "L", category: "Oils & Condiments" },
      { name: "Curry Spices", quantity: "0.02", unit: "KG", category: "Spices & Seasoning" },
    ];
  }

  if (name.includes("burger")) {
    return [
      { name: "Burger Buns", quantity: "1", unit: "Pcs", category: "Bakery & Bread" },
      { name: "Burger Patty", quantity: "1", unit: "Pcs", category: "Meat & Seafood" },
      { name: "Cheese Slice", quantity: "1", unit: "Pcs", category: "Dairy & Eggs" },
      { name: "Lettuce & Burger Sauce", quantity: "0.04", unit: "KG", category: "Oils & Condiments" },
    ];
  }

  if (name.includes("pizza")) {
    return [
      { name: "Pizza Base", quantity: "1", unit: "Pcs", category: "Bakery & Bread" },
      { name: "Mozzarella Cheese", quantity: "0.10", unit: "KG", category: "Dairy & Eggs" },
      { name: "Pizza Marinara Sauce", quantity: "0.05", unit: "KG", category: "Oils & Condiments" },
      { name: "Toppings (Veggies/Meat)", quantity: "0.08", unit: "KG", category: "Produce & Veggies" },
    ];
  }

  if (name.includes("coffee")) {
    return [
      { name: "Coffee Powder / Beans", quantity: "0.02", unit: "KG", category: "Beverages & Bar" },
      { name: "Fresh Milk", quantity: "0.18", unit: "L", category: "Dairy & Eggs" },
      { name: "Sugar", quantity: "0.015", unit: "KG", category: "Grains & Rice" },
    ];
  }

  if (name.includes("tea") || name.includes("chai")) {
    return [
      { name: "Tea Leaves", quantity: "0.015", unit: "KG", category: "Beverages & Bar" },
      { name: "Fresh Milk", quantity: "0.12", unit: "L", category: "Dairy & Eggs" },
      { name: "Sugar", quantity: "0.015", unit: "KG", category: "Grains & Rice" },
    ];
  }

  if (name.includes("shake") || name.includes("smoothie") || name.includes("juice")) {
    return [
      { name: "Fresh Milk / Juice Base", quantity: "0.25", unit: "L", category: "Beverages & Bar" },
      { name: "Flavor Syrup / Fruit", quantity: "0.05", unit: "KG", category: "Produce & Veggies" },
      { name: "Sugar", quantity: "0.02", unit: "KG", category: "Grains & Rice" },
    ];
  }

  // Default generic recipe
  return [
    { name: `${dishName.trim()} Main Ingredient`, quantity: "0.20", unit: "KG", category: inferIngredientCategory(dishName) },
    { name: "Cooking Oil / Butter", quantity: "0.03", unit: "L", category: "Oils & Condiments" },
    { name: "Seasoning & Spices", quantity: "0.01", unit: "KG", category: "Spices & Seasoning" },
  ];
}

export function getApproximateIngredientMrp(rawName = "", unit = "KG") {
  const name = String(rawName || "").toLowerCase();
  const normalizedUnit = String(unit || "KG");

  const approximateRates = {
    chicken: 280,
    mutton: 700,
    paneer: 360,
    egg: 8,
    prawn: 650,
    fish: 420,
    rice: 120,
    flour: 55,
    noodles: 140,
    pasta: 180,
    milk: 65,
    cheese: 420,
    butter: 550,
    cream: 280,
    ghee: 650,
    curd: 90,
    onion: 40,
    tomato: 50,
    potato: 35,
    garlic: 180,
    ginger: 160,
    coriander: 25,
    mint: 30,
    chilli: 120,
    capsicum: 90,
    carrot: 60,
    lemon: 120,
    vegetable: 70,
    oil: 180,
    sauce: 220,
    sugar: 50,
    spice: 250,
    masala: 280,
    salt: 25,
    coffee: 900,
    tea: 700,
    syrup: 300,
    juice: 120,
    bread: 180,
    bun: 120,
    pizza: 180,
  };

  const matchingRate = Object.entries(approximateRates).find(([keyword]) =>
    name.includes(keyword),
  );
  let rate = matchingRate?.[1] ?? 100;

  if (normalizedUnit === "Pcs") {
    rate = name.includes("egg") ? 8 : name.includes("bread") || name.includes("bun") ? 10 : 50;
  } else if (normalizedUnit === "ml") {
    rate = rate / 1000;
  } else if (normalizedUnit === "g") {
    rate = rate / 1000;
  } else if (normalizedUnit === "L") {
    // Already in per-litre rate
  }

  return Number(rate.toFixed(2));
}

const RECIPE_INVENTORY_STORAGE_KEY = "gourmet_pos_inventory_v1";
let recipeInventoryRequest = null;
const recipeIngredientRequests = new Map();

const getRecipeInventoryRows = async () => {
  if (!recipeInventoryRequest) {
    recipeInventoryRequest = apiGetInventory(undefined, undefined, { remoteOnly: true }).then((result) => {
      if (!result?.success) {
        throw new Error(result?.error || "Could not load inventory from the API.");
      }
      const payload = result.data;
      const rows = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.data)
          ? payload.data
          : Array.isArray(payload?.ingredients)
            ? payload.ingredients
            : null;
      if (!rows) throw new Error("Inventory API returned an invalid ingredient list.");
      return rows;
    }).catch((error) => {
      recipeInventoryRequest = null;
      throw error;
    });
  }
  return recipeInventoryRequest;
};

const cacheRecipeInventoryItem = (apiItem) => {
  const id = apiItem.ingredientId ?? apiItem.id;
  if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
    throw new Error("Inventory API created an ingredient but returned no valid ingredient ID.");
  }

  const normalized = {
    ...apiItem,
    id: String(id),
    ingredientId: Number(id),
    name: apiItem.name || apiItem.ingredientName || "",
    category: apiItem.category || "General",
    unit: apiItem.unit || "KG",
    stock: Number(apiItem.currentStock ?? apiItem.stock ?? 0),
    minThreshold: Number(apiItem.minimumThreshold ?? apiItem.minThreshold ?? 5),
    unitCost: Number(apiItem.unitCost ?? apiItem.costPerUnit ?? 0),
  };

  let localItems = [];
  try {
    const parsed = JSON.parse(localStorage.getItem(RECIPE_INVENTORY_STORAGE_KEY) || "[]");
    if (Array.isArray(parsed)) localItems = parsed;
  } catch {}
  const existingIndex = localItems.findIndex((item) =>
    String(item.ingredientId ?? item.id) === String(id) ||
    ((item.name || "").trim().toLowerCase() === normalized.name.trim().toLowerCase() &&
      (item.category || "General").trim().toLowerCase() === normalized.category.trim().toLowerCase()),
  );
  if (existingIndex >= 0) {
    localItems[existingIndex] = { ...localItems[existingIndex], ...normalized };
  } else {
    localItems.unshift(normalized);
  }
  try {
    localStorage.setItem(RECIPE_INVENTORY_STORAGE_KEY, JSON.stringify(localItems));
    window.dispatchEvent(new CustomEvent("avsr-inventory-updated", { detail: localItems }));
  } catch (error) {
    console.warn("[Inventory] The API item was saved, but the local cache could not be updated:", error);
  }
  return normalized;
};

const ensureRecipeIngredient = async (ingredient) => {
  const name = String(ingredient?.name || "").trim();
  if (!name) return null;
  const category = String(ingredient.category || inferIngredientCategory(name)).trim() || "General";
  const unit = ingredient.unit === "Litres" ? "L" : String(ingredient.unit || "KG").trim();
  const requestKey = `${name.toLocaleLowerCase()}|${category.toLocaleLowerCase()}`;
  if (recipeIngredientRequests.has(requestKey)) return recipeIngredientRequests.get(requestKey);

  const request = (async () => {
    const inventoryRows = await getRecipeInventoryRows();
    const existing = inventoryRows.find((item) =>
      String(item.name || item.ingredientName || "").trim().toLocaleLowerCase() === name.toLocaleLowerCase() &&
      String(item.category || "General").trim().toLocaleLowerCase() === category.toLocaleLowerCase(),
    );
    if (existing) return existing;

    const result = await apiCreateIngredient({
      name,
      category,
      subcategory: String(ingredient.subcategory || "").trim(),
      unit,
      stock: 0,
      minThreshold: 0,
      unitCost: Number(ingredient.unitCost) || 0,
      mrp: ingredient.mrp == null || ingredient.mrp === "" ? null : Number(ingredient.mrp),
      ...(ingredient.supplier ? { supplier: String(ingredient.supplier).trim() } : {}),
    });
    const response = result?.data;
    if (!result?.success || response?.success === false) {
      const details = response?.message || response?.error || result?.error;
      throw new Error(details || `Inventory API rejected ingredient "${name}".`);
    }

    const created = response?.data ?? response?.items?.[0] ?? response?.item ?? response;
    const id = created?.ingredientId ?? created?.IngredientId ?? created?.id ?? created?.Id;
    if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
      throw new Error(response?.message || `Inventory API did not return an ID for ingredient "${name}".`);
    }
    const saved = { ...created, id: Number(id), ingredientId: Number(id) };
    inventoryRows.push(saved);
    cacheRecipeInventoryItem(saved);
    return saved;
  })().finally(() => recipeIngredientRequests.delete(requestKey));

  recipeIngredientRequests.set(requestKey, request);
  return request;
};

export async function autoGenerateInventoryFromRecipe(recipe = []) {
  if (!Array.isArray(recipe) || recipe.length === 0) return [];
  const ingredientsByKey = new Map();

  for (const ingredient of recipe) {
    const name = String(ingredient?.name || "").trim();
    if (!name) continue;
    const category = String(ingredient.category || inferIngredientCategory(name)).trim() || "General";
    const key = `${name.toLocaleLowerCase()}|${category.toLocaleLowerCase()}`;
    const quantity = Number(ingredient.quantity) || 0;
    const prior = ingredientsByKey.get(key);
    ingredientsByKey.set(key, prior
      ? { ...prior, quantity: prior.quantity + quantity }
      : { ...ingredient, name, category, quantity });
  }

  const mappedRecipe = [];
  for (const ingredient of ingredientsByKey.values()) {
    const saved = await ensureRecipeIngredient(ingredient);
    if (!saved) continue;
    const id = saved.ingredientId ?? saved.id;
    mappedRecipe.push({
      inventoryId: Number(id),
      name: saved.name || saved.ingredientName || name,
      quantity: Number(ingredient.quantity) || 0,
      unit: saved.unit || ingredient.unit || "KG",
      category: saved.category || category,
    });
  }
  return mappedRecipe;
}

const STORAGE_KEY_CUSTOM_CATEGORIES = "pos_custom_menu_categories";
const STORAGE_KEY_CUSTOM_SECTIONS = "pos_custom_table_sections";
const STORAGE_KEY_CUSTOM_ROLES = "pos_custom_staff_roles";
const STORAGE_KEY_CUSTOM_SHIFTS = "pos_custom_staff_shifts";

export function AdminPortal({
  onClose,
  menuItems,
  onAddMenuItem,
  onUpdateMenuItem,
  onDeleteMenuItem,
  onSetMenuAvailability,
  onSetMenuSpecial,
  tables: propTables,
  takeawayOrders = [],
  onAddTable,
  onUpdateTable,
  onDeleteTable,
  onBarOrderUpdated,
  onBarOrderItemStatusUpdated,
  staffList,
  salaryPayments = [],
  inventoryPurchases = [],
  sharedRecordLoad,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
  onRecordSalaryPayment,
  onRecordInventoryPurchase,
  onOpenKOTView,
  onUpdateItemKotStatus,
  onCompleteTableKot,
  isFullPage = false,
  currentSession = null,
  onLogout = null,
  currentTheme = "royal-saffron",
  onChangeTheme = null,
  pastOrders = [],
  onUpdateInvoiceDiscount = null,
  inventory: propInventory = [],
  parentRestaurantSettings = null,
  onUpdateRestaurantSettings = null,
  showToast: propShowToast = null,
}) {
  const [tables, setTables] = useState(() => (Array.isArray(propTables) ? propTables : []));
  useEffect(() => {
    if (Array.isArray(propTables)) {
      setTables(propTables);
    }
  }, [propTables]);

  useEffect(() => {
    const handleTablesUpdated = (e) => {
      if (Array.isArray(e.detail) && e.detail.length > 0) {
        setTables(e.detail);
      }
    };
    window.addEventListener("avsr-tables-updated", handleTablesUpdated);
    return () => window.removeEventListener("avsr-tables-updated", handleTablesUpdated);
  }, []);

  const [activeTab, setActiveTab] = useState("overview");
  const [selfServiceCount, setSelfServiceCount] = useState(0);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const isLight = currentTheme === "light-bistro";

  useEffect(() => {
    if (!isMobileSidebarOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setIsMobileSidebarOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [isMobileSidebarOpen]);

  const [internalToast, setInternalToast] = useState(null);
  const showToast = useCallback((msg) => {
    if (typeof propShowToast === "function") {
      propShowToast(msg);
    }
    const text = typeof msg === "string" ? msg : String(msg?.message || msg || "");
    setInternalToast(text);
    const timer = setTimeout(() => {
      setInternalToast(null);
    }, 3500);
    return () => clearTimeout(timer);
  }, [propShowToast]);

  useEffect(() => {
    let mounted = true;
    const branchCandidate = currentSession?.branchId ?? currentSession?.branch_id ?? null;
    const refreshSelfServiceBadge = async () => {
      try {
        const res = await apiGetAdminSelfServiceOrders({}, branchCandidate);
        if (!mounted || !res?.success) return;
        const list = Array.isArray(res.data?.data)
          ? res.data.data
          : Array.isArray(res.data)
            ? res.data
            : [];
        const activePending = list.filter((o) => {
          const ps = String(o?.paymentStatus || "").toLowerCase();
          const st = String(o?.status || "").toLowerCase();
          return ps !== "paid" && st !== "settled" && st !== "cancelled";
        }).length;
        setSelfServiceCount(activePending > 0 ? activePending : list.length);
      } catch {}
    };

    refreshSelfServiceBadge();
    window.addEventListener("avsr-orders-updated", refreshSelfServiceBadge);
    window.addEventListener("avsr-invoices-updated", refreshSelfServiceBadge);
    const unsubSs = subscribeToRealtimeEvents(({ name, payload }) => {
      if (
        name === "SelfServicePaymentRequested" ||
        name === "selfservice:paymentRequested" ||
        name === "selfservice:created"
      ) {
        refreshSelfServiceBadge();
        const ordNo = payload?.orderNumber || payload?.OrderNumber || "";
        showToast(
          ordNo
            ? `New Self-Service request: ${ordNo}`
            : "New Self-Service order/payment request received!"
        );
      } else if (
        name === "SelfServicePaymentConfirmed" ||
        name === "selfservice:paymentConfirmed" ||
        name === "selfservice:statusChanged" ||
        name === "OrderUpdated"
      ) {
        refreshSelfServiceBadge();
      }
    });

    return () => {
      mounted = false;
      window.removeEventListener("avsr-orders-updated", refreshSelfServiceBadge);
      window.removeEventListener("avsr-invoices-updated", refreshSelfServiceBadge);
      unsubSs();
    };
  }, [currentSession, showToast]);

  // Track Admin Portal Tab Navigation
  const prevTabRef = useRef(activeTab);
  useEffect(() => {
    if (prevTabRef.current !== activeTab) {
      logRouteChange(`Admin Tab: ${prevTabRef.current}`, `Admin Tab: ${activeTab}`);
      prevTabRef.current = activeTab;
    }
  }, [activeTab]);

  const [inventory, setInventory] = useState(() => {
    if (Array.isArray(propInventory) && propInventory.length > 0) {
      const filtered = propInventory.filter((item) => !isBarInventoryItem(item));
      return filtered.length > 0 ? filtered : INITIAL_KITCHEN_INVENTORY;
    }
    try {
      const saved = localStorage.getItem("gourmet_pos_inventory_v1");
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          const filtered = parsed.filter((item) => !isBarInventoryItem(item));
          return filtered.length >= 5 ? filtered : [...filtered, ...INITIAL_KITCHEN_INVENTORY];
        }
      }
    } catch {}
    return INITIAL_KITCHEN_INVENTORY;
  });
  const [inventoryApiError, setInventoryApiError] = useState("");

  useEffect(() => {
    if (Array.isArray(propInventory) && propInventory.length > 0) {
      const filtered = propInventory.filter((item) => !isBarInventoryItem(item));
      setInventory(filtered.length > 0 ? filtered : INITIAL_KITCHEN_INVENTORY);
    }
  }, [propInventory]);

  useEffect(() => {
    let cancelled = false;
    const loadInventory = async () => {
      try {
        const response = await apiGetInventory();
        const payload = response?.data;
        const rows = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.data)
            ? payload.data
            : Array.isArray(payload?.ingredients)
              ? payload.ingredients
              : null;
        if (!response?.success || !rows) {
          throw new Error(response?.error || "Inventory API returned an invalid response.");
        }
        if (cancelled) return;
        const kitchenRows = rows.filter((r) => !isBarInventoryItem(r));
        setInventory((prev) => {
          const prevList = Array.isArray(prev) ? prev.filter((i) => !isBarInventoryItem(i)) : [];
          const combined = [...kitchenRows, ...prevList, ...INITIAL_KITCHEN_INVENTORY];
          const seen = new Set();
          const clean = [];
          for (const item of combined) {
            const k = (item.name || item.ingredientName || "").toLowerCase().trim();
            if (!k || seen.has(k)) continue;
            seen.add(k);
            clean.push(item);
          }
          try {
            localStorage.setItem("gourmet_pos_inventory_v1", JSON.stringify(clean));
          } catch {}
          return clean;
        });
        setInventoryApiError("");
      } catch (error) {
        if (cancelled) return;
        console.error("[Admin Inventory] Failed to load inventory from the API:", error);
        setInventoryApiError(error?.message || "Inventory API request failed.");
      }
    };
    loadInventory();
    const handleInvUpdated = (e) => {
      if (Array.isArray(e.detail)) {
        setInventory(e.detail.filter((item) => !isBarInventoryItem(item)));
      }
    };
    const handleStorage = (e) => {
      if (e.key === "gourmet_pos_inventory_v1" && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setInventory(parsed.filter((item) => !isBarInventoryItem(item)));
          }
        } catch {}
      }
    };
    window.addEventListener("avsr-inventory-updated", handleInvUpdated);
    window.addEventListener("storage", handleStorage);
    return () => {
      cancelled = true;
      window.removeEventListener("avsr-inventory-updated", handleInvUpdated);
      window.removeEventListener("storage", handleStorage);
    };
  }, []);
  const { confirmState, requestDelete, cancelDelete } = useConfirmDelete();

  // Toggle between Dine (Restaurant) and Bar mode
  const [portalMode, setPortalMode] = useState(() => {
    try {
      return localStorage.getItem("avsr_portal_mode") === "bar" ? "bar" : "dine";
    } catch {
      return "dine";
    }
  });

  const [activeBarTab, setActiveBarTab] = useState(() => {
    try {
      const saved = localStorage.getItem("avsr_active_bar_tab");
      return ["bar-overview", "bar-drinks", "bar-tables", "bar-staff", "bar-kot", "bar-inventory", "bar-invoices", "bar-orders", "bar-reports", "bar-access", "bar-settings"].includes(saved) ? saved : "bar-overview";
    } catch {
      return "bar-overview";
    }
  });

  const handleBarTabChange = (tab) => {
    if (!["bar-overview", "bar-drinks", "bar-tables", "bar-staff", "bar-kot", "bar-inventory", "bar-invoices", "bar-orders", "bar-reports", "bar-access", "bar-settings"].includes(tab)) return;
    setActiveBarTab(tab);
    try { localStorage.setItem("avsr_active_bar_tab", tab); } catch {}
  };

  const handlePortalModeChange = (mode) => {
    setPortalMode(mode);
    // The work area is shared with other admin sections; start Bar at its
    // dashboard rather than preserving a previous section's scroll position.
    if (mode === "bar") {
      const workArea = document.getElementById("admin-work-area");
      if (workArea) workArea.scrollTop = 0;
      if (!activeBarTab?.startsWith("bar-")) handleBarTabChange("bar-overview");
    }
    try {
      localStorage.setItem("avsr_portal_mode", mode);
    } catch {}
  };

  const [showBarHeaderToggle, setShowBarHeaderToggle] = useState(() => {
    try {
      const saved = localStorage.getItem("avsr_show_bar_header_toggle");
      if (saved !== null) return JSON.parse(saved);
      const posSettings = JSON.parse(
        localStorage.getItem(RESTAURANT_SETTINGS_KEY) || "{}",
      );
      if (posSettings?.showBarHeaderToggle !== undefined) {
        return Boolean(posSettings.showBarHeaderToggle);
      }
      return true;
    } catch {
      return true;
    }
  });

  const handleToggleShowBarHeader = (enabled) => {
    setShowBarHeaderToggle(enabled);
    try {
      localStorage.setItem(
        "avsr_show_bar_header_toggle",
        JSON.stringify(enabled),
      );
    } catch {}
    if (!enabled && portalMode === "bar") {
      handlePortalModeChange("dine");
    }
  };

  const [searchFilter, setSearchFilter] = useState("");
  const emptyMenuFilters = {
    category: "",
    dietary: "",
    availability: "",
    special: "",
  };
  const [menuFilters, setMenuFilters] = useState(emptyMenuFilters);
  const updateMenuFilter = (key, value) => {
    setMenuFilters((previous) => ({ ...previous, [key]: value }));
    setMenuPage(1);
  };
  const clearMenuFilters = () => {
    setSearchFilter("");
    setMenuFilters(emptyMenuFilters);
    setMenuPage(1);
  };
  const [adminKotTableFilter, setAdminKotTableFilter] = useState("all");
  const [adminKotStation, setAdminKotStation] = useState("kitchen");
  const [isKotTableDropdownOpen, setIsKotTableDropdownOpen] = useState(false);
  const [kotTableStatusFilter, setKotTableStatusFilter] = useState("all");
  const [selectedKotModalTable, setSelectedKotModalTable] = useState(null);
  const [localTakeawayOrders, setLocalTakeawayOrders] = useState(() => {
    try {
      const raw = typeof localStorage !== "undefined" ? localStorage.getItem("gourmet_pos_takeaway_orders") : null;
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    const handleTakeawayChange = () => {
      try {
        const raw = typeof localStorage !== "undefined" ? localStorage.getItem("gourmet_pos_takeaway_orders") : null;
        setLocalTakeawayOrders(raw ? JSON.parse(raw) : []);
      } catch {}
    };
    window.addEventListener("avsr-takeaway-updated", handleTakeawayChange);
    window.addEventListener("avsr-kot-updated", handleTakeawayChange);
    window.addEventListener("storage", handleTakeawayChange);
    return () => {
      window.removeEventListener("avsr-takeaway-updated", handleTakeawayChange);
      window.removeEventListener("avsr-kot-updated", handleTakeawayChange);
      window.removeEventListener("storage", handleTakeawayChange);
    };
  }, []);

  const allTakeawayKOTList = useMemo(() => {
    const combined = [
      ...(Array.isArray(takeawayOrders) ? takeawayOrders : []),
      ...localTakeawayOrders,
    ];
    const seen = new Set();
    const result = [];
    for (const ord of combined) {
      if (!ord) continue;
      const key = String(ord.invoiceNo || ord.orderNumber || ord.id || ord.orderId || "");
      if (!key || seen.has(key)) continue;
      seen.add(key);
      const items = Array.isArray(ord.items) ? ord.items : [];
      const foodItems = items.filter((i) => i && i.status !== "cancelled" && i.kotStatus !== "cancelled" && !isDrinkItem(i));
      if (foodItems.length === 0) continue;
      const fulfillment = String(ord.fulfillmentStatus || "").toLowerCase();
      const status = String(ord.status || "").toLowerCase();
      const isFinished =
        ["pickedup", "picked_up", "dispatched", "handedover", "completed", "settled", "closed", "delivered"].includes(fulfillment) ||
        ["completed", "settled", "closed", "delivered"].includes(status) ||
        Boolean(ord.isCompleted || ord.isPickedUp);
      if (isFinished) continue;

      // If it's already settled/paid without active uncooked items, do not count as active KOT
      const paymentStatus = String(ord.paymentStatus || "").toLowerCase();
      if ((paymentStatus === "paid" || ord.isPaid) && (status === "settled" || status === "completed" || !status)) {
        const hasUncooked = foodItems.some((i) => {
          const k = String(i.kotStatus || "").toLowerCase();
          return ["received", "queued", "new", "pending", "cooking"].includes(k);
        });
        if (!hasUncooked) continue;
      }

      const orderNumber = ord.invoiceNo || ord.orderNumber || ord.orderId || ord.id;
      result.push({
        id: `takeaway-${orderNumber}`,
        orderId: ord.id || ord.orderId,
        orderNumber,
        isTakeaway: true,
        orderType: "Takeaway",
        tableName: `Takeaway #${orderNumber}`,
        name: `Takeaway #${orderNumber}`,
        section: "Takeaway",
        server: ord.server || ord.serverName || "Takeaway Counter",
        customer: ord.customerName || ord.customer || "Walk-in Customer",
        phone: ord.customerPhone || ord.phone || "",
        orderTime: ord.orderTime || ord.settledAt || ord.date || "Just now",
        items: foodItems,
        totalQuantity: foodItems.reduce((sum, i) => sum + (Number(i.quantity) || 1), 0),
        totalAmount: Number(ord.grandTotal ?? ord.totalAmount ?? 0),
        status: ord.status || "Settled",
        fulfillmentStatus: ord.fulfillmentStatus || "New",
      });
    }
    return result;
  }, [takeawayOrders, localTakeawayOrders, pastOrders]);
  const [orderDetailsTarget, setOrderDetailsTarget] = useState(null);
  const [orderDetails, setOrderDetails] = useState(null);
  const [orderDetailsLoading, setOrderDetailsLoading] = useState(false);
  const [orderDetailsError, setOrderDetailsError] = useState("");
  const orderDetailsRequestRef = useRef(0);
  const handleViewOrderDetails = async (table) => {
    const requestId = ++orderDetailsRequestRef.current;
    const orderId = table?.activeOrderId ?? table?.backendOrderId ?? table?.items?.find((item) => item?.orderId)?.orderId;
    setOrderDetailsTarget({ table, orderId });
    setOrderDetails(null);
    setOrderDetailsError("");
    if (orderId == null || orderId === "") {
      setOrderDetailsError("This order does not have an API order ID.");
      return;
    }
    setOrderDetailsLoading(true);
    try {
      const response = await apiGetOrder(orderId);
      const payload = response?.data?.data ?? response?.data?.order ?? response?.data;
      if (!response?.success || !payload || response?.data?.success === false) {
        throw new Error(response?.error || response?.data?.message || "Could not load order details.");
      }
      if (orderDetailsRequestRef.current === requestId) setOrderDetails(payload);
    } catch (error) {
      if (orderDetailsRequestRef.current === requestId) setOrderDetailsError(error?.message || "Could not load order details.");
    } finally {
      if (orderDetailsRequestRef.current === requestId) setOrderDetailsLoading(false);
    }
  };
  const isTableOccupied = (tbl) => {
    if (!tbl) return false;
    const rawStatus = String(tbl?.status || "").trim().toLowerCase();
    const hasOccupiedSeats =
      (Array.isArray(tbl?.selectedSeats) && tbl.selectedSeats.length > 0) ||
      Number(tbl?.occupiedChairs) > 0 ||
      Number(tbl?.guests) > 0;
    if (rawStatus === "occupied" || rawStatus === "dining" || rawStatus === "billed" || hasOccupiedSeats) {
      return true;
    }
    if (rawStatus === "vacant" || rawStatus === "available" || rawStatus === "free") {
      return hasOccupiedSeats;
    }
    const hasActiveItems = Array.isArray(tbl?.items) && tbl.items.some(
      (i) => i && i.status !== "cancelled" && i.kotStatus !== "cancelled",
    );
    return Boolean(hasActiveItems);
  };

  const emptyTableFilters = {
    search: "",
    status: "all",
  };
  const [tableFilters, setTableFilters] = useState(emptyTableFilters);
  const updateTableFilter = (key, value) =>
    setTableFilters((previous) => ({ ...previous, [key]: value }));
  const clearTableFilters = () => setTableFilters(emptyTableFilters);
  const hasActiveTableFilters = Boolean(
    tableFilters.search ||
    (tableFilters.status && tableFilters.status !== "all")
  );

  const normalizeTableFilterText = (value) =>
    String(value ?? "")
      .trim()
      .toLowerCase();

  const vacantTablesCount = tables.filter((t) => !isTableOccupied(t)).length;
  const occupiedTablesCount = tables.filter((t) => isTableOccupied(t)).length;

  const filteredTables = tables.filter((table) => {
    const query = normalizeTableFilterText(tableFilters.search);
    const isOccupied = isTableOccupied(table);
    const tableStatus = isOccupied ? "occupied" : "vacant";

    const matchesSearch =
      !query ||
      [
        table.name,
        table.tableNumber,
        table.number,
        table.id,
        `table ${table.id}`,
        `t${table.id}`,
        table.section,
        table.server,
      ].some((value) => normalizeTableFilterText(value).includes(query));

    const matchesStatus =
      !tableFilters.status ||
      tableFilters.status === "all" ||
      tableStatus === normalizeTableFilterText(tableFilters.status);

    return matchesSearch && matchesStatus;
  }).sort(compareTablesNaturally);

  const [tableSortField, setTableSortField] = useState("id");
  const [tableSortDirection, setTableSortDirection] = useState("asc");


  const handleTableSort = (field) => {
    if (tableSortField === field) {
      setTableSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setTableSortField(field);
      setTableSortDirection("asc");
    }
  };

  const sortedTables = React.useMemo(() => {
    return [...filteredTables].sort((a, b) => {
      let aVal = a[tableSortField];
      let bVal = b[tableSortField];
      if (tableSortField === "id" || tableSortField === "name") {
        const aNum = getTableSortNumber(a);
        const bNum = getTableSortNumber(b);
        if (aNum !== bNum) {
          return tableSortDirection === "asc" ? aNum - bNum : bNum - aNum;
        }
        aVal = String(a.name || a.tableName || `Table ${a.id || ""}`).toLowerCase();
        bVal = String(b.name || b.tableName || `Table ${b.id || ""}`).toLowerCase();
      } else if (tableSortField === "capacity") {
        aVal = Number(a.capacity || 0);
        bVal = Number(b.capacity || 0);
      } else if (tableSortField === "area") {
        aVal = String(a.section || "").toLowerCase();
        bVal = String(b.section || "").toLowerCase();
      } else if (tableSortField === "server") {
        aVal = String(a.server || "").toLowerCase();
        bVal = String(b.server || "").toLowerCase();
      } else if (tableSortField === "status") {
        aVal = isTableOccupied(a) ? "occupied" : "vacant";
        bVal = isTableOccupied(b) ? "occupied" : "vacant";
      } else {
        aVal = String(aVal || "").toLowerCase();
        bVal = String(bVal || "").toLowerCase();
      }
      if (aVal < bVal) return tableSortDirection === "asc" ? -1 : 1;
      if (aVal > bVal) return tableSortDirection === "asc" ? 1 : -1;
      return 0;
    });
  }, [filteredTables, tableSortField, tableSortDirection]);

  const emptyStaffFilters = {
    search: "",
    role: "",
    shift: "",
    assigned: "",
  };
  const [staffFilters, setStaffFilters] = useState(emptyStaffFilters);
  const updateStaffFilter = (key, value) =>
    setStaffFilters((previous) => ({ ...previous, [key]: value }));
  const clearStaffFilters = () => setStaffFilters(emptyStaffFilters);
  const hasActiveStaffFilters = Boolean(
    staffFilters.search ||
    staffFilters.role ||
    staffFilters.shift ||
    staffFilters.assigned
  );

  const staffRoleOptions = React.useMemo(() => {
    return [
      ...new Set(
        staffList
          .map((s) => String(s?.role || s?.roleTitle || "").trim())
          .filter(Boolean),
      ),
    ].sort();
  }, [staffList]);

  const staffShiftOptions = React.useMemo(() => {
    return [
      ...new Set(
        staffList
          .map((s) => String(s?.shift || "").trim())
          .filter(Boolean),
      ),
    ].sort();
  }, [staffList]);

  const filteredStaffList = React.useMemo(() => {
    return staffList.filter((person) => {
      const personName = String(
        person?.name ||
        person?.fullName ||
        person?.FullName ||
        person?.username ||
        "Unnamed staff",
      );
      const personRole = String(person?.role || person?.roleTitle || "Staff");
      const personPhone = String(person?.phone || "");
      const personShift = String(person?.shift || "");
      const assignedCount = tables.filter(
        (t) => (t.server || "").trim().toLowerCase() === personName.trim().toLowerCase(),
      ).length;

      if (staffFilters.search) {
        const q = staffFilters.search.toLowerCase().trim();
        const matches =
          personName.toLowerCase().includes(q) ||
          personPhone.toLowerCase().includes(q);
        if (!matches) return false;
      }
      if (staffFilters.role && personRole !== staffFilters.role) {
        return false;
      }
      if (staffFilters.shift && personShift !== staffFilters.shift) {
        return false;
      }
      if (staffFilters.assigned) {
        if (staffFilters.assigned === "assigned" && assignedCount === 0) return false;
        if (staffFilters.assigned === "unassigned" && assignedCount > 0) return false;
      }
      return true;
    });
  }, [staffList, tables, staffFilters]);

  const [currentTime, setCurrentTime] = useState(new Date());
  const [restaurantSettings, setRestaurantSettings] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem(RESTAURANT_SETTINGS_KEY) || "null",
      );
    } catch {
      return null;
    }
  });
  const restaurantLogo = restaurantSettings?.logo || "";
  const restaurantName =
    restaurantSettings?.restaurantName?.trim() || "Restaurant POS";
  const restaurantTagline = restaurantSettings?.tagline?.trim() || "Restaurant Management";

  useEffect(() => {
    const handleSettingsUpdated = (e) => {
      try {
        const fresh = e?.detail || JSON.parse(localStorage.getItem(RESTAURANT_SETTINGS_KEY) || "{}");
        if (fresh && typeof fresh === "object" && Object.keys(fresh).length > 0) {
          setRestaurantSettings((prev) => ({ ...(prev || {}), ...fresh }));
        }
      } catch {}
    };
    window.addEventListener("storage", handleSettingsUpdated);
    window.addEventListener("restaurant-settings-updated", handleSettingsUpdated);
    window.addEventListener("avsr-settings-updated", handleSettingsUpdated);
    return () => {
      window.removeEventListener("storage", handleSettingsUpdated);
      window.removeEventListener("restaurant-settings-updated", handleSettingsUpdated);
      window.removeEventListener("avsr-settings-updated", handleSettingsUpdated);
    };
  }, []);

  useEffect(() => {
    let active = true;
    const applySettings = (settings) => {
      if (!settings || typeof settings !== "object") return;
      let localSettings = {};
      try {
        localSettings = JSON.parse(
          localStorage.getItem(RESTAURANT_SETTINGS_KEY) || "{}",
        );
      } catch {}

      // Strip empty or null properties from server so they never wipe user data
      const cleanServer = {};
      Object.entries(settings).forEach(([key, val]) => {
        if (val !== null && val !== undefined && val !== "") {
          cleanServer[key] = val;
        }
      });

      // Server data is authoritative for restaurant branding and payment settings
      const mergedSettings = {
        ...localSettings,
        ...cleanServer,
        restaurantName: cleanServer.restaurantName
          ? cleanServer.restaurantName
          : (localSettings.restaurantName || "Restaurant POS"),
        tagline: cleanServer.tagline !== undefined && cleanServer.tagline !== ""
          ? cleanServer.tagline
          : (localSettings.tagline !== undefined ? localSettings.tagline : "Restaurant Management"),
        logo: cleanServer.logo || cleanServer.restaurantLogo || "",
        restaurantLogo: cleanServer.restaurantLogo || cleanServer.logo || "",
        paymentQrs: cleanServer.paymentQrs || localSettings.paymentQrs || [],
        selectedQrId: cleanServer.selectedQrId || localSettings.selectedQrId || "qr-1",
      };

      try {
        localStorage.setItem(
          RESTAURANT_SETTINGS_KEY,
          JSON.stringify(mergedSettings),
        );
      } catch {}
      if (active) setRestaurantSettings(mergedSettings);
    };

    // Also fetch directly from dedicated restaurant-settings API
    apiGetRestaurantSettings()
      .then((res) => {
        const liveSettings = res?.data || res?.settings;
        if (liveSettings) applySettings(liveSettings);
      })
      .catch(() => {});

    const unsubscribeSse = subscribeToSseMessages((event) => {
      try {
        const message = JSON.parse(event.data);
        const settings =
          message?.payload?.[RESTAURANT_SETTINGS_KEY] ||
          message?.payload?.data?.[RESTAURANT_SETTINGS_KEY] ||
          message?.payload?.restaurantSettings ||
          (message?.type === "restaurantSetting:updated" ? (message?.payload?.data || message?.payload) : null);
        if (settings) applySettings(settings);
      } catch {}
    });

    const unsubscribeRealtime = subscribeToRealtimeEvents(({ name, payload }) => {
      if (name === "restaurantSetting:updated" || name === "ReceiveRestaurantSettingUpdated" || name === "module:settings") {
        const settingsData = payload?.data ?? payload?.Data ?? payload;
        if (settingsData && typeof settingsData === "object") {
          applySettings(settingsData);
        }
      }
    });

    return () => {
      active = false;
      unsubscribeSse();
      unsubscribeRealtime();
    };
  }, []);

  // Shared settings are loaded by App and passed down so the portal does not
  // repeat the parent's /api/state request when it mounts.
  useEffect(() => {
    if (!parentRestaurantSettings || typeof parentRestaurantSettings !== "object") return;
    setRestaurantSettings((previous) => ({ ...(previous || {}), ...parentRestaurantSettings }));
  }, [parentRestaurantSettings]);

  const handleSaveRestaurantSettings = async (settings) => {
    const resolvedLogo = settings.logo !== undefined ? settings.logo : (settings.restaurantLogo || "");
    const stampedSettings = {
      ...settings,
      restaurantName: settings.restaurantName || "The Rustic Spin",
      tagline: settings.tagline !== undefined ? settings.tagline : "Restaurant Management and Fine Dining",
      phone: settings.phone || settings.contactNumber || "",
      contactNumber: settings.contactNumber || settings.phone || "",
      foodGstRate: Number(settings.taxRate ?? settings.foodGstRate ?? 5),
      taxRate: Number(settings.taxRate ?? settings.foodGstRate ?? 5),
      logo: resolvedLogo,
      restaurantLogo: resolvedLogo,
      accentColor: settings.accentColor || undefined,
      updatedAt: new Date().toISOString(),
      isUserConfigured: true,
    };

    let saveSuccess = true;
    let saveError = null;

    // 1. Save directly to dedicated REST endpoint
    try {
      const result = await apiUpdateRestaurantSettings(stampedSettings);
      if (!result?.success) {
        console.warn("Direct restaurant-settings API update warning:", result?.error);
        saveSuccess = false;
        saveError = result?.error;
      }
    } catch (restErr) {
      console.warn("Direct restaurant-settings API update warning:", restErr);
      saveSuccess = false;
      saveError = restErr?.message || "Failed to reach server";
    }

    // 2. Broadcast via /api/sync
    try {
      const syncToken = localStorage.getItem("avsr_jwt_token") || localStorage.getItem("token");
      await fetch(`${API_SYNC_BASE}/api/sync`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(syncToken ? { Authorization: `Bearer ${syncToken}` } : {}),
        },
        body: JSON.stringify({ [RESTAURANT_SETTINGS_KEY]: stampedSettings }),
      });
    } catch (syncErr) {
      console.warn("Settings sync broadcast warning:", syncErr);
    }

    try {
      localStorage.setItem(RESTAURANT_SETTINGS_KEY, JSON.stringify(stampedSettings));
    } catch {
      try {
        localStorage.removeItem("gourmet_pos_inventory_deductions_v1");
        const lean = { ...stampedSettings, restaurantLogo: undefined };
        localStorage.setItem(RESTAURANT_SETTINGS_KEY, JSON.stringify(lean));
      } catch {}
    }
    window.dispatchEvent(new Event("restaurant-settings-updated"));
    window.dispatchEvent(new Event("storage"));
    window.dispatchEvent(new CustomEvent("avsr-settings-updated", { detail: stampedSettings }));
    setRestaurantSettings(stampedSettings);
    if (typeof onUpdateRestaurantSettings === "function") {
      onUpdateRestaurantSettings(stampedSettings);
    }
    return { success: saveSuccess, error: saveError, settings: stampedSettings };
  };

  const handleThemeChange = (newTheme) => {
    if (onChangeTheme) {
      onChangeTheme(newTheme);
    } else {
      applyTheme(newTheme);
    }
  };

  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // --- CUSTOM DROPDOWN OPTIONS PERSISTENT STATE ---
  const [customCategories, setCustomCategories] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM_CATEGORIES);
      if (!saved) return [];
      const parsed = JSON.parse(saved);
      if (!Array.isArray(parsed)) return [];
      const cleaned = parsed.filter((cat) => {
        const str = String(typeof cat === "string" ? cat : cat?.name || cat?.label || cat?.value || "").trim();
        return str && !isDisallowedDineCategory(str);
      });
      localStorage.setItem(STORAGE_KEY_CUSTOM_CATEGORIES, JSON.stringify(cleaned));
      return cleaned;
    } catch {
      return [];
    }
  });

  const [customSections, setCustomSections] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM_SECTIONS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [customRoles, setCustomRoles] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM_ROLES);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const [customShifts, setCustomShifts] = useState(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY_CUSTOM_SHIFTS);
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Persistent save helpers
  const saveCustomCategory = async (newCat) => {
    if (!newCat || !newCat.trim() || isDisallowedDineCategory(newCat)) return;
    const trimmed = newCat.trim();
    const knownNames = [
      ...customCategories.map((category) =>
        typeof category === "string"
          ? category
          : category.name || category.label || category.value,
      ),
    ];
    if (
      !knownNames.some((name) => name?.toLowerCase() === trimmed.toLowerCase())
    ) {
      const result = await apiCreateMenuCategory(trimmed, knownNames.length);
      if (!result?.success || result.data?.success === false) {
        requestDelete({
          title: "Category Not Saved",
          message: `Category was not saved: ${result?.error || result?.data?.message || "API error"}`,
          confirmLabel: "Understood",
          cancelLabel: "Close",
          icon: <AlertCircle size={22} color="var(--accent-amber)" />,
          onConfirm: () => {},
        });
        return;
      }
    }
    setCustomCategories((prev) => {
      if (prev.some((c) => c.toLowerCase() === trimmed.toLowerCase()))
        return prev;
      const updated = [...prev, trimmed];
      try {
        localStorage.setItem(
          STORAGE_KEY_CUSTOM_CATEGORIES,
          JSON.stringify(updated),
        );
      } catch {}
      return updated;
    });
  };

  const saveCustomSection = (newSec) => {
    if (!newSec || !newSec.trim()) return;
    const trimmed = newSec.trim();
    setCustomSections((prev) => {
      if (prev.some((s) => s.toLowerCase() === trimmed.toLowerCase()))
        return prev;
      const updated = [...prev, trimmed];
      try {
        localStorage.setItem(
          STORAGE_KEY_CUSTOM_SECTIONS,
          JSON.stringify(updated),
        );
      } catch {}
      return updated;
    });
  };

  const saveCustomRole = (newRole) => {
    if (!newRole || !newRole.trim()) return;
    const trimmed = newRole.trim();
    setCustomRoles((prev) => {
      if (prev.some((r) => r.toLowerCase() === trimmed.toLowerCase()))
        return prev;
      const updated = [...prev, trimmed];
      try {
        localStorage.setItem(STORAGE_KEY_CUSTOM_ROLES, JSON.stringify(updated));
      } catch {}
      return updated;
    });
  };

  const saveCustomShift = (newShift) => {
    if (!newShift || !newShift.trim()) return;
    const trimmed = newShift.trim();
    setCustomShifts((prev) => {
      if (prev.some((sh) => sh.toLowerCase() === trimmed.toLowerCase()))
        return prev;
      const updated = [...prev, trimmed];
      try {
        localStorage.setItem(
          STORAGE_KEY_CUSTOM_SHIFTS,
          JSON.stringify(updated),
        );
      } catch {}
      return updated;
    });
  };

  // Dynamic option lists for combobox dropdowns
  useEffect(() => {
    let active = true;
    apiGetMenuCategories().then((result) => {
      if (!active || !result?.success || result.data?.success === false) return;
      const raw =
        result.data?.categories ||
        result.data?.data ||
        result.data?.items ||
        result.data;
      if (!Array.isArray(raw)) return;

      const dishNames = new Set(
        (menuItems || [])
          .map((i) => String(i.name || i.dishName || "").toLowerCase().trim())
          .filter(Boolean),
      );

      const names = raw
        .map((item) =>
          typeof item === "string" ? item : item?.categoryName || item?.category
        )
        .filter(Boolean)
        .filter((name) => {
          const s = String(name).toLowerCase().trim();
          return !dishNames.has(s) && !isDisallowedDineCategory(s);
        });

      setCustomCategories((previous) => {
        const merged = previous.filter(
          (p) => {
            const s = String(typeof p === "string" ? p : p?.name || "").toLowerCase().trim();
            return !dishNames.has(s) && !isDisallowedDineCategory(s);
          }
        );
        names.forEach((name) => {
          if (
            !merged.some(
              (value) =>
                String(
                  typeof value === "string"
                    ? value
                    : value.name || value.label || value.value,
                ).toLowerCase() === name.toLowerCase(),
            )
          )
            merged.push(name);
        });
        try {
          localStorage.setItem(
            STORAGE_KEY_CUSTOM_CATEGORIES,
            JSON.stringify(merged),
          );
        } catch {}
        return merged;
      });
    });
    return () => {
      active = false;
    };
  }, [menuItems]);

  const allCategoryOptions = React.useMemo(() => {
    const map = new Map();
    const dishNames = new Set(
      (menuItems || [])
        .map((i) => String(i.name || i.dishName || "").toLowerCase().trim())
        .filter(Boolean),
    );

    // Standard restaurant menu categories
    STANDARD_MENU_CATEGORIES.forEach((cat) => {
      map.set(cat.slug, {
        value: cat.value,
        label: cat.label,
        order: cat.order,
      });
    });

    const getCleanCategoryLabel = (catVal) => {
      const s = String(catVal || "").trim();
      const std = findStandardCategory(s);
      if (std) return std.label;
      const str = s.replace(/[-_]/g, " ");
      return str.charAt(0).toUpperCase() + str.slice(1);
    };

    // Add valid custom food categories (strictly excluding bar/drinks and dish items)
    (customCategories || []).forEach((cat) => {
      const name =
        typeof cat === "string"
          ? cat
          : cat.categoryName || cat.category || cat.name || cat.label || cat.value;
      if (!name || typeof name !== "string") return;
      const trimmed = name.trim();
      if (!trimmed || isDisallowedDineCategory(trimmed) || dishNames.has(trimmed.toLowerCase())) {
        return;
      }

      // If matches any standard category, skip to avoid duplicates
      if (findStandardCategory(trimmed)) return;

      const canonicalKey = trimmed.toLowerCase().replace(/[-_]/g, " ");
      if (!map.has(canonicalKey)) {
        map.set(canonicalKey, { value: trimmed, label: getCleanCategoryLabel(trimmed), order: 80 });
      }
    });

    // Add any genuine custom categories from menuItems (strictly excluding bar/drinks and dish items)
    (menuItems || []).forEach((item) => {
      if (isDrinkItem(item)) return;
      const cat = item.category || item.categoryName;
      if (!cat || typeof cat !== "string") return;
      const trimmed = cat.trim();
      if (!trimmed || isDisallowedDineCategory(trimmed)) return;

      const lower = trimmed.toLowerCase();
      if (dishNames.has(lower)) return;

      if (findStandardCategory(trimmed)) return;

      const canonicalKey = lower.replace(/[-_]/g, " ");
      if (!map.has(canonicalKey)) {
        map.set(canonicalKey, { value: trimmed, label: getCleanCategoryLabel(trimmed), order: 80 });
      }
    });

    // Sort strictly in dining meal course order: from Soups to Desserts
    return Array.from(map.values())
      .sort((a, b) => {
        const orderDiff = (a.order ?? 80) - (b.order ?? 80);
        if (orderDiff !== 0) return orderDiff;
        return a.label.localeCompare(b.label);
      })
      .map(({ value, label }) => ({ value, label }));
  }, [customCategories, menuItems]);

  const menuFilterCategoryOptions = React.useMemo(() => {
    const foodItems = (menuItems || []).filter((item) => !isDrinkItem(item));
    return allCategoryOptions.filter((opt) =>
      foodItems.some((item) => isCategoryMatch(item.category || item.categoryName, opt.value)),
    );
  }, [allCategoryOptions, menuItems]);

  const allSectionOptions = React.useMemo(() => {
    const map = new Map();
    customSections.forEach((s) => {
      if (s && !map.has(s.toLowerCase())) {
        map.set(s.toLowerCase(), { value: s, label: s });
      }
    });
    (tables || []).forEach((tbl) => {
      if (tbl.section && !map.has(tbl.section.toLowerCase())) {
        map.set(tbl.section.toLowerCase(), {
          value: tbl.section,
          label: tbl.section,
        });
      }
    });
    return Array.from(map.values());
  }, [customSections, tables]);

  const allRoleOptions = React.useMemo(() => {
    const map = new Map();
    customRoles.forEach((r) => {
      if (r && !map.has(r.toLowerCase())) {
        map.set(r.toLowerCase(), { value: r, label: r });
      }
    });
    (staffList || []).forEach((st) => {
      if (st.role && !map.has(st.role.toLowerCase())) {
        map.set(st.role.toLowerCase(), { value: st.role, label: st.role });
      }
    });
    return Array.from(map.values());
  }, [customRoles, staffList]);

  const allShiftOptions = React.useMemo(() => {
    const map = new Map();
    customShifts.forEach((sh) => {
      if (sh && !map.has(sh.toLowerCase())) {
        map.set(sh.toLowerCase(), { value: sh, label: sh });
      }
    });
    (staffList || []).forEach((st) => {
      if (st.shift && !map.has(st.shift.toLowerCase())) {
        map.set(st.shift.toLowerCase(), { value: st.shift, label: st.shift });
      }
    });
    return Array.from(map.values());
  }, [customShifts, staffList]);

  // Available ingredients for recipe autocomplete
  const [availableIngredients, setAvailableIngredients] = useState(() => {
    try {
      const raw = localStorage.getItem("gourmet_pos_inventory_v1");
      if (raw) return JSON.parse(raw);
    } catch {}
    return [];
  });

  useEffect(() => {
    const handleInvSync = (e) => {
      if (Array.isArray(e.detail)) {
        setAvailableIngredients(e.detail);
      }
    };
    window.addEventListener("avsr-inventory-updated", handleInvSync);
    return () => window.removeEventListener("avsr-inventory-updated", handleInvSync);
  }, []);

  // --- ITEM MODAL STATE ---
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [itemForm, setItemForm] = useState({
    name: "",
    category: "",
    price: "",
    isVeg: false,
    isChefSpecial: false,
    spiceLevel: "",
    prepTime: "",
    description: "",
    image: "",
  });

  // --- TABLE MODAL STATE ---
  const [isTableModalOpen, setIsTableModalOpen] = useState(false);
  const [editingTable, setEditingTable] = useState(null);
  const [seatingStructureTable, setSeatingStructureTable] = useState(null);

  useEffect(() => {
    if (seatingStructureTable) {
      const isSame = (a, b) => {
        if (!a || !b) return false;
        if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
        if (a.backendTableId != null && b.backendTableId != null && String(a.backendTableId) === String(b.backendTableId)) return true;
        if (a.backendTableId != null && b.id != null && String(a.backendTableId) === String(b.id)) return true;
        if (a.id != null && b.backendTableId != null && String(a.id) === String(b.backendTableId)) return true;
        if (a.tableId != null && b.tableId != null && String(a.tableId) === String(b.tableId)) return true;
        const nameA = String(a.name || a.tableName || a.tableNumber || '').trim().toLowerCase();
        const nameB = String(b.name || b.tableName || b.tableNumber || '').trim().toLowerCase();
        if (nameA && nameB && nameA === nameB) return true;
        return false;
      };
      const match = (tables || []).find((t) => isSame(t, seatingStructureTable));
      if (match && (
        match.capacity !== seatingStructureTable.capacity ||
        match.guests !== seatingStructureTable.guests ||
        match.occupiedChairs !== seatingStructureTable.occupiedChairs ||
        JSON.stringify(match.selectedSeats || []) !== JSON.stringify(seatingStructureTable.selectedSeats || [])
      )) {
        setSeatingStructureTable(match);
      }
    }
  }, [tables, seatingStructureTable]);

  // --- SINGLE UNIVERSAL RESTAURANT MENU QR MODAL STATE ---
  const [isMenuQrModalOpen, setIsMenuQrModalOpen] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);
  const [selectedQrTableId, setSelectedQrTableId] = useState("GLOBAL");
  const [customQrHost, setCustomQrHost] = useState(() => {
    try {
      const saved = localStorage.getItem("rustic_spin_custom_qr_host") || "";
      if (saved.includes(":5000")) {
        const corrected = saved.replace(/:5000(\/.*)?$/, ":3000$1");
        localStorage.setItem("rustic_spin_custom_qr_host", corrected);
        return corrected;
      }
      return saved;
    } catch {
      return "";
    }
  });

  const getEffectiveOrigin = () => {
    let host = (customQrHost && customQrHost.trim()) ? customQrHost.trim() : "";
    if (host) {
      // Port 5000 is the ASP.NET Core backend API; the Frontend is served on port 3000
      host = host.replace(/:5000(\/.*)?$/, ":3000$1");
      return host.replace(/\/+$/, "");
    }
    if (typeof window !== "undefined") {
      const loc = window.location;
      if (loc.hostname === "65.0.8.48") {
        return "http://65.0.8.48:3000";
      }
      return loc.origin;
    }
    return "http://65.0.8.48:3000";
  };

  // The modal's open state is shared by all menu QR entry points.
  const qrModalTable = isMenuQrModalOpen;
  const setQrModalTable = setIsMenuQrModalOpen;

  const menuPublicUrl = useMemo(() => {
    const origin = getEffectiveOrigin();
    const currentTable = selectedQrTableId === "GLOBAL"
      ? null
      : (tables || []).find((table) => String(table.id) === String(selectedQrTableId));
    return !currentTable
      ? `${origin}/menu`
      : `${origin}/menu?table=${encodeURIComponent(currentTable.name || currentTable.tableName || `Table-${currentTable.id}`)}`;
  }, [customQrHost, selectedQrTableId, tables]);

  useEffect(() => {
    if (!isMenuQrModalOpen) {
      setQrDataUrl("");
      return;
    }
    QRCode.toDataURL(menuPublicUrl, { width: 320, margin: 2, errorCorrectionLevel: "M" })
      .then((url) => {
        setQrDataUrl(url);
      })
      .catch((err) => {
        console.error("QR Code generation error:", err);
      });
  }, [isMenuQrModalOpen, menuPublicUrl]);
  const [isNewServerMode, setIsNewServerMode] = useState(false);
  const [newServerName, setNewServerName] = useState("");
  const [newServerRole, setNewServerRole] = useState("");
  const [tableForm, setTableForm] = useState({
    name: "",
    section: "",
    capacity: "",
    server: staffList[0]?.name || "",
  });

  // --- STAFF (PERSONS) MODAL STATE ---
  const [isStaffModalOpen, setIsStaffModalOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState(null);
  const [staffForm, setStaffForm] = useState({
    name: "",
    role: "",
    phone: "",
    shift: "",
    monthlySalary: "0",
  });
  const [salaryPaymentStaff, setSalaryPaymentStaff] = useState(null);
  const [salaryPaymentSaving, setSalaryPaymentSaving] = useState(false);
  const [salaryPaymentForm, setSalaryPaymentForm] = useState({
    amount: "",
    paidOn: "",
    salaryPeriod: "",
    paymentMethod: "Bank Transfer",
    notes: "",
  });
  const currentSalaryPeriod = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, "0")}`;
  const getStaffSalaryPaidThisMonth = (person) => {
    const personName = String(person?.name || person?.fullName || person?.FullName || "").trim().toLowerCase();
    const personId = person?.id ?? person?.staffId;
    return salaryPayments.reduce((total, payment) => {
      const paymentStaffId = payment.staffId ?? payment.staffID;
      const belongsToStaff = (
        personId != null &&
        paymentStaffId != null &&
        String(paymentStaffId) === String(personId)
      ) || String(payment.staffName || "").trim().toLowerCase() === personName;
      return total + (
        belongsToStaff && String(payment.salaryPeriod || payment.payPeriod || "").slice(0, 7) === currentSalaryPeriod
          ? Number(payment.amount) || 0
          : 0
      );
    }, 0);
  };

  // Open item modal for Add or Edit
  const handleOpenItemModal = (item = null) => {
    const fileInput = document.getElementById("dish-image-file-input");
    if (fileInput) fileInput.value = "";

    if (item) {
      setEditingItem(item);
      setItemForm({
        name: item.name,
        category: item.category || "",
        price: item.price,
        isVeg: item.isVeg,
        isChefSpecial: Boolean(
          item.isChefSpecial ?? item.isChefsSpecial ?? item.isSpecial,
        ),
        spiceLevel: item.spiceLevel || 0,
        prepTime: item.prepTime || "12 min",
        description: item.description || "",
        image: item.image || "",
        recipe: Array.isArray(item.recipe) ? item.recipe.map((r) => ({ ...r })) : [],
      });
    } else {
      setEditingItem(null);
      setItemForm({
        name: "",
        category: "",
        price: "",
        isVeg: false,
        isChefSpecial: false,
        spiceLevel: "",
        prepTime: "",
        description: "",
        image: "",
        recipe: [],
      });
    }
    setIsItemModalOpen(true);
  };

  // Recipe / Ingredients Builder Handlers
  const handleAddRecipeRow = () => {
    setItemForm((curr) => ({
      ...curr,
      recipe: [
        ...(curr.recipe || []),
        { name: "", quantity: "0.25", unit: "KG", category: "General Supplies" },
      ],
    }));
  };

  const handleUpdateRecipeRow = (idx, patch) => {
    setItemForm((curr) => ({
      ...curr,
      recipe: (curr.recipe || []).map((row, i) => {
        if (i !== idx) return row;
        const updated = { ...row, ...patch };
        if (patch.name && !patch.category) {
          const match = availableIngredients.find(
            (ai) => String(ai.name || "").trim().toLowerCase() === String(patch.name).trim().toLowerCase()
          );
          if (match) {
            updated.category = match.category;
            updated.unit = match.unit;
            updated.inventoryId = match.id;
          } else {
            updated.category = inferIngredientCategory(patch.name);
          }
        }
        return updated;
      }),
    }));
  };

  const handleRemoveRecipeRow = (idx) => {
    setItemForm((curr) => ({
      ...curr,
      recipe: (curr.recipe || []).filter((_, i) => i !== idx),
    }));
  };

  const handleAutoSuggestIngredients = () => {
    if (!itemForm.name.trim()) return;
    const suggestions = getStandardDishSuggestions(itemForm.name, itemForm.category);
    setItemForm((curr) => ({
      ...curr,
      recipe: suggestions,
    }));
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (isImageUploading || !itemForm.name.trim()) return;

    let itemImage = (itemForm.image || "").trim();
    if (itemImage.includes("photo-1563379091339-03b21ab4a4f8")) {
      itemImage = getRelevantLocalFallback(itemForm);
    }

    // Auto-generate recipe ingredients directly into Inventory database
    let mappedRecipe = itemForm.recipe || [];
    if (Array.isArray(itemForm.recipe) && itemForm.recipe.length > 0) {
      try {
        mappedRecipe = await autoGenerateInventoryFromRecipe(itemForm.recipe);
      } catch (error) {
        showToast(`Could not save recipe ingredients to inventory: ${error?.message || "API request failed."}`);
        return;
      }
    }

    const isSpecialValue = Boolean(itemForm.isChefSpecial);
    const payload = {
      ...itemForm,
      recipe: mappedRecipe,
      image: itemImage,
      price: Number(itemForm.price) || 0,
      isChefSpecial: isSpecialValue,
      isChefsSpecial: isSpecialValue,
      isSpecial: isSpecialValue,
    };

    let saved;
    if (editingItem) {
      saved = await onUpdateMenuItem({
        ...editingItem,
        ...payload,
      });
    } else {
      saved = await onAddMenuItem({
        id: `custom-${Date.now()}`,
        ...payload,
      });
    }
    if (saved === false) return;
    setIsItemModalOpen(false);
  };

  // Open table modal for Add or Edit
  const handleOpenTableModal = (tbl = null) => {
    setIsNewServerMode(false);
    setNewServerName("");
    setNewServerRole("");

    if (tbl) {
      setEditingTable(tbl);
      setTableForm({
        name: tbl.name || tbl.tableName || "",
        section: tbl.section || tbl.sectionArea || "",
        capacity: tbl.capacity || tbl.capacityChairs || "",
        server: tbl.server || tbl.assignedServerName || "",
      });
    } else {
      setEditingTable(null);
      // Auto suggest next table number
      const maxId = tables.reduce((m, t) => Math.max(m, Number(t.id) || 0), 0);
      setTableForm({
        name: "",
        section: "",
        capacity: "",
        server: staffList[0]?.name || "",
      });
    }
    setIsTableModalOpen(true);
  };

  const handleSaveTable = (e) => {
    e.preventDefault();
    const rawName = String(tableForm.name || "").trim();
    if (!rawName) return;

    if (tableForm.section) {
      saveCustomSection(tableForm.section);
    }

    let assignedServer = tableForm.server;
    if (isNewServerMode && newServerName.trim()) {
      assignedServer = newServerName.trim();
      onAddStaff({
        name: assignedServer,
        role: newServerRole.trim(),
        phone: "",
        shift: "",
      });
    }

    const matchedStaff = (staffList || []).find((s) => {
      const sName = String(s?.name || s?.fullName || s?.FullName || s?.username || "").trim().toLowerCase();
      return sName && sName === String(assignedServer || "").trim().toLowerCase();
    });
    const assignedServerId = matchedStaff?.id ?? matchedStaff?.staffId ?? (assignedServer ? editingTable?.assignedServerId : null) ?? null;
    const assignedServerName = assignedServer ? (matchedStaff?.name || matchedStaff?.fullName || assignedServer) : "";

    const formattedName = rawName || (editingTable ? (editingTable.name || `Table-${editingTable.id}`) : `Table-${chosenId}`);

    if (editingTable) {
      onUpdateTable({
        ...editingTable,
        id: editingTable.id,
        name: rawName || editingTable.name || `Table-${editingTable.id}`,
        tableName: rawName || editingTable.tableName || `Table-${editingTable.id}`,
        tableNumber: rawName || editingTable.tableNumber || String(editingTable.id),
        section: tableForm.section,
        capacity: Number(tableForm.capacity) || 2,
        server: assignedServerName,
        assignedServerName: assignedServerName,
        assignedServerId: assignedServerId,
      });
    } else {
      const maxId = tables.reduce((m, t) => Math.max(m, Number(t.id) || 0), 0);
      const chosenId = maxId + 1;
      const newName = rawName || `Table-${chosenId}`;
      onAddTable({
        id: chosenId,
        name: newName,
        tableName: newName,
        tableNumber: newName,
        section: tableForm.section,
        capacity: Number(tableForm.capacity) || 4,
        status: "vacant",
        guests: Number(tableForm.capacity) || 4,
        items: [],
        discountPercent: 0,
        serviceCharge: 5,
        orderTime: null,
        server: assignedServerName,
        assignedServerName: assignedServerName,
        assignedServerId: assignedServerId,
      });
    }
    setIsTableModalOpen(false);
    setIsNewServerMode(false);
    setNewServerName("");
  };

  // Open staff modal for Add or Edit
  const handleOpenStaffModal = (person = null) => {
    if (person) {
      const personName = String(
        person?.name ||
          person?.fullName ||
          person?.FullName ||
          person?.username ||
          "",
      );
      const personRole = String(person?.role || person?.roleTitle || "");
      const monthlySalary = Number(person.monthlySalary) || 0;
      const salaryForForm = monthlySalary > 0
        ? monthlySalary
        : getStaffSalaryPaidThisMonth(person);
      setEditingStaff(person);
      setStaffForm({
        name: personName,
        role: personRole,
        phone: person.phone || "",
        shift: person.shift || "",
        monthlySalary: String(salaryForForm),
      });
    } else {
      setEditingStaff(null);
      setStaffForm({
        name: "",
        role: "",
        phone: "",
        shift: "",
        monthlySalary: "0",
      });
    }
    setIsStaffModalOpen(true);
  };

  // Save Staff Person (Add or Edit)
  const handleSaveStaff = async (e) => {
    e.preventDefault();
    if (!staffForm.name.trim()) return;

    if (staffForm.role) {
      saveCustomRole(staffForm.role);
    }
    if (staffForm.shift) {
      saveCustomShift(staffForm.shift);
    }

    let saved;
    if (editingStaff) {
      if (onUpdateStaff) {
        saved = await onUpdateStaff({
          ...editingStaff,
          name: staffForm.name.trim(),
          role: staffForm.role,
          phone: staffForm.phone,
          shift: staffForm.shift,
          monthlySalary: Number(staffForm.monthlySalary) || 0,
        });
      }
    } else {
      saved = await onAddStaff({
        name: staffForm.name.trim(),
        role: staffForm.role,
        phone: staffForm.phone,
        shift: staffForm.shift,
        monthlySalary: Number(staffForm.monthlySalary) || 0,
      });
    }
    if (saved === false) return;

    setEditingStaff(null);
    setStaffForm({
      name: "",
      role: "",
      phone: "",
      shift: "",
      monthlySalary: "0",
    });
    setIsStaffModalOpen(false);
  };

  const handleOpenSalaryPaymentModal = (person) => {
    const now = new Date();
    const paidOn = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    setSalaryPaymentStaff(person);
    setSalaryPaymentForm({
      amount: String(Number(person.monthlySalary) || 0),
      paidOn,
      salaryPeriod: paidOn.slice(0, 7),
      paymentMethod: "Bank Transfer",
      notes: "",
    });
  };

  const handleSaveSalaryPayment = async (event) => {
    event.preventDefault();
    if (!salaryPaymentStaff || !onRecordSalaryPayment || salaryPaymentSaving) return;
    setSalaryPaymentSaving(true);
    try {
      const saved = await onRecordSalaryPayment({
        staffId: salaryPaymentStaff.id ?? salaryPaymentStaff.staffId,
        staffName: salaryPaymentStaff.name || salaryPaymentStaff.fullName || "Staff",
        ...salaryPaymentForm,
        amount: Number(salaryPaymentForm.amount),
      });
      if (saved !== false) setSalaryPaymentStaff(null);
    } finally {
      setSalaryPaymentSaving(false);
    }
  };

  const handleSyncPosUsers = async () => {
    try {
      let users = [];
      const saved = localStorage.getItem("avsr_auth_users_v1");
      if (saved) {
        users = JSON.parse(saved);
      }
      const posUsers = (Array.isArray(users) ? users : []).filter(
        (u) => String(u.role || "").toLowerCase() === "pos",
      );
      let addedCount = 0;
      for (const u of posUsers) {
        const uName = String(u.name || u.fullName || u.username || "").trim();
        if (!uName) continue;
        const exists = (staffList || []).some(
          (s) =>
            String(s.name || s.fullName || "").trim().toLowerCase() ===
            uName.toLowerCase(),
        );
        if (!exists && onAddStaff) {
          const added = await onAddStaff({
            name: uName,
            role: "Floor Staff / POS",
            phone: u.mobile || u.phone || "",
            shift: "Morning Shift (10 AM - 4 PM)",
          });
          if (added !== false) addedCount += 1;
        }
      }
      showToast(addedCount > 0
        ? `Synced ${addedCount} POS user${addedCount === 1 ? "" : "s"} to staff.`
        : posUsers.length > 0
          ? "All POS users are already in the staff list."
          : "No POS user accounts found to sync.");
    } catch (error) {
      console.error("[Staff] Failed to sync POS users:", error);
      showToast("Could not sync POS users. Check the user list and try again.");
    }
  };

  // Filtered menu items (strictly exclude bar drinks from Dine menu)
  const filteredItems = menuItems.filter((item) => {
    if (isDrinkItem(item)) return false;

    const query = searchFilter.trim().toLowerCase();
    const matchesSearch =
      !query ||
      [item.name, item.description, item.category].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(query),
      );

    const matchesCategory = isCategoryMatch(item.category, menuFilters.category);

    const matchesDietary =
      !menuFilters.dietary ||
      (menuFilters.dietary === "veg" ? isItemVeg(item) : !isItemVeg(item));

    const matchesAvailability =
      !menuFilters.availability ||
      (item.isAvailable !== false) ===
        (menuFilters.availability === "available");

    const matchesSpecial =
      !menuFilters.special ||
      Boolean(item.isChefSpecial ?? item.isChefsSpecial ?? item.isSpecial) ===
        (menuFilters.special === "special");

    return (
      matchesSearch &&
      matchesCategory &&
      matchesDietary &&
      matchesAvailability &&
      matchesSpecial
    );
  });

  // Small Pagination for Menu Items
  const [menuPage, setMenuPage] = useState(1);
  const [menuPageSize, setMenuPageSize] = useState(6);

  const totalMenuPages = Math.ceil(filteredItems.length / menuPageSize) || 1;
  const safeMenuPage = Math.min(Math.max(menuPage, 1), totalMenuPages);
  const startIdx = (safeMenuPage - 1) * menuPageSize;
  const paginatedItems = filteredItems.slice(startIdx, startIdx + menuPageSize);

  // Total capacity calculations
  const totalChairs = tables.reduce(
    (sum, t) => sum + (Number(t.capacity) || 0),
    0,
  );
  const occupiedChairs = tables.reduce((sum, t) => {
    const occ = Number(
      (Array.isArray(t.selectedSeats) && t.selectedSeats.length > 0 ? t.selectedSeats.length : null) ??
      (t.occupiedChairs !== undefined && t.occupiedChairs !== null && Number(t.occupiedChairs) >= 0 ? Number(t.occupiedChairs) : null) ??
      (t.guests !== undefined && t.guests !== null ? Number(t.guests) : null) ??
      0
    );
    return sum + occ;
  }, 0);
  const tablesWithOrders = tables.filter((t) => t.items && t.items.length > 0);
  const activeTakeawayKOTCount = allTakeawayKOTList.filter(
    (t) => !t.items.every((i) => i.kotStatus === "served" || i.kotStatus === "ready"),
  ).length;
  const dineInKOTCount = tablesWithOrders.filter(
    (t) =>
      !t.items.every(
        (i) => i.kotStatus === "served" || i.kotStatus === "ready",
      ),
  ).length;
  const activeKOTCount = dineInKOTCount;

  return (
    <div
      className={`admin-portal-root${isMobileSidebarOpen ? " mobile-sidebar-open" : ""}`}
      style={
        isFullPage
          ? {
              display: "flex",
              height: "100vh",
              width: "100%",
              background: "var(--bg-primary)",
              overflow: "hidden",
            }
          : {
              position: "fixed",
              inset: 0,
              background: "var(--modal-overlay)",
              backdropFilter: "blur(10px)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              zIndex: 120,
              padding: "1.25rem",
            }
      }
    >
      <div
        className="admin-portal-inner"
        style={
          isFullPage
            ? {
                width: "100%",
                height: "100%",
                display: "flex",
                flexDirection: "row",
                overflow: "hidden",
              }
            : {
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-card)",
                width: "100%",
                maxWidth: "1400px",
                height: "92vh",
                borderRadius: "16px",
                boxShadow: "var(--shadow-lg)",
                display: "flex",
                flexDirection: "row",
                overflow: "hidden",
              }
        }
      >
        {/* Left Sidebar */}
        <AdminSidebar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          currentSession={currentSession}
          onClose={onClose}
          onLogout={onLogout}
          menuCount={menuItems.length}
          tablesCount={tables.length}
          staffCount={staffList.length}
          activeKOTCount={activeKOTCount}
          takeawayCount={activeTakeawayKOTCount}
          selfServiceCount={selfServiceCount}
          restaurantLogo={restaurantLogo}
          restaurantName={restaurantName}
          restaurantTagline={restaurantTagline}
          portalMode={portalMode}
          activeBarTab={activeBarTab}
          setActiveBarTab={handleBarTabChange}
          onNavigate={() => setIsMobileSidebarOpen(false)}
        />

        {isMobileSidebarOpen && (
          <button
            type="button"
            className="admin-mobile-sidebar-backdrop"
            aria-label="Close navigation menu"
            onClick={() => setIsMobileSidebarOpen(false)}
          />
        )}

        {/* Right Main Content Pane */}
        <div
          className="admin-portal-main-pane"
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            height: "100%",
            minHeight: 0,
            overflow: "hidden",
            background: "var(--bg-primary)",
            minWidth: 0,
          }}
        >
          {/* Top Bar Header */}
          <AdminHeader
            currentSession={currentSession}
            onLogout={onLogout}
            onClose={onClose}
            currentTheme={currentTheme}
            onChangeTheme={handleThemeChange}
            activeMode={portalMode}
            onModeChange={handlePortalModeChange}
            showModeToggle={showBarHeaderToggle}
            onToggleSidebar={() => setIsMobileSidebarOpen((open) => !open)}
            isSidebarOpen={isMobileSidebarOpen}
          />

          {/* Scrollable Work Area */}
          <div
            id="admin-work-area"
            className="admin-work-area"
            style={{
              flex: 1,
              overflowY: "auto",
              overflowX: "hidden",
              overscrollBehaviorY: "contain",
              padding:
                portalMode === "bar" || activeTab === "logins"
                  ? "1rem"
                  : "1.5rem 2rem",
              minHeight: 0,
            }}
          >
            <Suspense fallback={<div style={{ padding: "1.5rem" }}><SkeletonTable rows={6} columns={5} /></div>}>
            {portalMode === "bar" ? (
              <BarWorkspace
                activeTab={activeBarTab}
                onNavigate={handleBarTabChange}
                menuItems={menuItems}
                onAddMenuItem={onAddMenuItem}
                onUpdateMenuItem={onUpdateMenuItem}
                onDeleteMenuItem={onDeleteMenuItem}
                onSetMenuAvailability={onSetMenuAvailability}
                inventory={inventory}
                pastOrders={pastOrders}
                restaurantName={restaurantName}
                restaurantSettings={restaurantSettings}
                onUpdateInvoiceDiscount={onUpdateInvoiceDiscount}
                tables={tables}
                staffList={staffList}
                salaryPayments={salaryPayments}
                inventoryPurchases={inventoryPurchases}
                sharedRecordLoad={sharedRecordLoad}
                onAddTable={onAddTable}
                onUpdateTable={onUpdateTable}
                onDeleteTable={onDeleteTable}
                onOrderUpdated={onBarOrderUpdated}
                onBarOrderItemStatusUpdated={onBarOrderItemStatusUpdated}
                onAddStaff={onAddStaff}
                onUpdateStaff={onUpdateStaff}
                onDeleteStaff={onDeleteStaff}
                onOpenSalaryPayment={handleOpenSalaryPaymentModal}
                onSyncPosUsers={handleSyncPosUsers}
                onRecordInventoryPurchase={onRecordInventoryPurchase}
                onUpdateItemKotStatus={onUpdateItemKotStatus}
                onCompleteTableKot={onCompleteTableKot}
              />
            ) : (
              <>
                {/* OVERVIEW TAB */}
                {activeTab === "overview" && (
                  <AdminOverview
                    menuItems={menuItems}
                    tables={tables}
                    staffList={staffList}
                    pastOrders={pastOrders}
                    activeTakeawayKOTCount={activeTakeawayKOTCount}
                    sharedRecordLoad={sharedRecordLoad}
                    onNavigateTab={setActiveTab}
                    onOpenKOTView={onOpenKOTView}
                    onOpenItemModal={handleOpenItemModal}
                    currentSession={currentSession}
                  />
                )}

                {/* TAB 1: MENU ITEMS */}
                {activeTab === "menu" && (
                  <div
                    style={{
                      background: "var(--bg-card)",
                      border: "1px solid var(--border-card)",
                      borderRadius: "12px",
                      padding: "0.75rem 0.85rem",
                    }}
                  >
                    {/* Header inside Card */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        flexWrap: "wrap",
                        gap: "0.65rem",
                        marginBottom: "0.75rem",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.65rem",
                        }}
                      >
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
                          <Utensils
                            size={18}
                            color="#ffffff"
                            strokeWidth={2.3}
                          />
                        </div>
                        <div>
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "0.5rem",
                            }}
                          >
                            <h2
                              style={{
                                fontSize: "1.2rem",
                                fontWeight: 800,
                                color: "var(--text-main)",
                                margin: 0,
                              }}
                            >
                              Menu Items
                            </h2>
                            <span
                              style={{
                                background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                                border: "1px solid color-mix(in srgb, var(--accent-amber) 30%, transparent)",
                                color: "var(--accent-amber-light)",
                                fontSize: "0.74rem",
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: "16px",
                              }}
                            >
                              {filteredItems.length} items
                            </span>
                          </div>
                          <p
                            style={{
                              fontSize: "0.78rem",
                              color: "var(--text-dim)",
                              margin: "2px 0 0 0",
                            }}
                          >
                            Manage your restaurant menu items, categories and
                            pricing
                          </p>
                        </div>
                      </div>

                      {/* Right: Search & Add button */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.65rem",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setIsMenuQrModalOpen(true)}
                          style={{
                            height: "36px",
                            background: "rgba(59, 130, 246, 0.12)",
                            color: "#60a5fa",
                            border: "1px solid rgba(59, 130, 246, 0.4)",
                            borderRadius: "8px",
                            padding: "0 1rem",
                            fontWeight: 700,
                            fontSize: "0.82rem",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.45rem",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "rgba(59, 130, 246, 0.22)";
                            e.currentTarget.style.borderColor = "#60a5fa";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "rgba(59, 130, 246, 0.12)";
                            e.currentTarget.style.borderColor = "rgba(59, 130, 246, 0.4)";
                          }}
                          title="Generate and Print Single Restaurant Menu QR Code for all tables"
                        >
                          <QrCode size={15} strokeWidth={2.2} />
                          <span>Menu QR Code</span>
                        </button>

                        <button
                          onClick={() => handleOpenItemModal()}
                          style={{
                            height: "36px",
                            background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: "8px",
                            padding: "0 1.1rem",
                            fontWeight: 700,
                            fontSize: "0.82rem",
                            display: "flex",
                            alignItems: "center",
                            gap: "0.45rem",
                            cursor: "pointer",
                            boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-amber) 35%, transparent)",
                          }}
                        >
                          <Plus size={16} strokeWidth={2.5} />
                          <span>Add New Dish / Biryani</span>
                        </button>
                      </div>
                    </div>

                    <div
                      className="menu-filter-toolbar menu-items-filter-toolbar"
                      role="search"
                      aria-label="Menu item filters"
                    >
                      <label className="menu-filter-field menu-filter-search">
                        <span>Search</span>
                        <div
                          style={{
                            position: "relative",
                            width: "100%",
                            height: "36px",
                            display: "flex",
                            alignItems: "center",
                          }}
                        >
                          <Search
                            size={15}
                            color="var(--text-dim)"
                            style={{
                              position: "absolute",
                              left: "12px",
                              pointerEvents: "none",
                            }}
                          />
                          <input
                            type="text"
                            placeholder="Search dishes to edit, delete..."
                            value={searchFilter}
                            onChange={(e) => {
                              setSearchFilter(e.target.value);
                              setMenuPage(1);
                            }}
                            aria-label="Search dishes"
                            style={{
                              width: "100%",
                              height: "100%",
                              background: "var(--bg-tertiary)",
                              border: "1px solid var(--border-card)",
                              borderRadius: "8px",
                              padding: "0 10px 0 34px",
                              color: "var(--text-main)",
                              fontSize: "0.82rem",
                              outline: "none",
                            }}
                          />
                        </div>
                      </label>
                      {[
                        {
                          key: "category",
                          label: "Category",
                          options: menuFilterCategoryOptions,
                        },
                        {
                          key: "dietary",
                          label: "Dietary Type",
                          options: [
                            { value: "veg", label: "Veg" },
                            { value: "non-veg", label: "Non-Veg" },
                          ],
                        },
                        {
                          key: "availability",
                          label: "Availability",
                          options: [
                            { value: "available", label: "Available" },
                            { value: "unavailable", label: "Unavailable" },
                          ],
                        },
                        {
                          key: "special",
                          label: "Special Dish",
                          options: [
                            { value: "special", label: "Special" },
                            { value: "regular", label: "Regular" },
                          ],
                        },
                      ].map(({ key, label, options }) => (
                        <label className="menu-filter-field" key={key}>
                          <span>{label}</span>
                          <SearchableSelect
                            value={menuFilters[key]}
                            onChange={(event) =>
                              updateMenuFilter(key, event.target.value)
                            }
                          >
                            <option value="">All</option>
                            {options.map((option) => (
                              <option key={option.value} value={option.value}>
                                {option.label}
                              </option>
                            ))}
                          </SearchableSelect>
                        </label>
                      ))}
                      <button
                        type="button"
                        className="menu-filter-clear"
                        onClick={clearMenuFilters}
                      >
                        Clear Filters
                      </button>
                    </div>

                    {/* Items Table List */}
                    <div
                      className="menu-items-list"
                      style={{
                        borderRadius: "10px",
                        border: "1px solid var(--border-card)",
                        overflowX: "auto",
                      }}
                    >
                      <table
                        className="menu-items-table"
                        style={{
                          width: "100%",
                          borderCollapse: "collapse",
                          textAlign: "left",
                          fontSize: "0.84rem",
                        }}
                      >
                        <thead>
                          <tr
                            style={{
                              background: "var(--table-header-bg, var(--bg-tertiary))",
                              borderBottom: "2px solid var(--border-subtle)",
                              color: "var(--text-main)",
                              fontSize: "0.76rem",
                              fontWeight: 800,
                              textTransform: "uppercase",
                              letterSpacing: "0.04em",
                            }}
                          >
                            <th
                              style={{
                                padding: "0.6rem 0.85rem",
                                width: "36%",
                              }}
                            >
                              Dish Name
                            </th>
                            <th
                              style={{
                                padding: "0.6rem 0.85rem",
                                width: "14%",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Category
                            </th>
                            <th
                              style={{
                                padding: "0.6rem 0.85rem",
                                width: "10%",
                                textAlign: "center",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Dietary
                            </th>
                            <th
                              style={{
                                padding: "0.6rem 0.85rem",
                                width: "12%",
                                textAlign: "right",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Price (₹)
                            </th>
                            <th
                              style={{
                                padding: "0.6rem 0.85rem",
                                width: "13%",
                                textAlign: "center",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Availability
                            </th>
                            <th
                              style={{
                                padding: "0.6rem 0.85rem",
                                width: "15%",
                                textAlign: "center",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Actions
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {sharedRecordLoad?.menu === "loading" && menuItems.length === 0 ? (
                            <tr><td colSpan={6}><SkeletonTable rows={6} columns={6} /></td></tr>
                          ) : paginatedItems.length === 0 ? (
                            <tr>
                              <td
                                colSpan={6}
                                style={{
                                  padding: "2rem",
                                  textAlign: "center",
                                  color: "var(--text-muted)",
                                  fontSize: "0.85rem",
                                }}
                              >
                                {sharedRecordLoad?.menu === "error" ? sharedRecordLoad.menuError || "Menu items could not be loaded." : "No menu items match the selected filters."}
                              </td>
                            </tr>
                          ) : (
                            paginatedItems.map((item) => {
                              const isAvail = item.isAvailable !== false && item.isAvailable !== 0 && item.isAvailable !== "false";
                              return (
                                <tr
                                  key={item.id}
                                  className="menu-admin-item-row"
                                  style={{
                                    borderBottom: "1px solid var(--border-subtle)",
                                    transition:
                                      "background 0.15s ease, opacity 0.2s ease",
                                    opacity: isAvail ? 1 : 0.6,
                                    background: isAvail
                                      ? "transparent"
                                      : "rgba(239, 68, 68, 0.03)",
                                  }}
                                  onMouseEnter={(e) =>
                                    (e.currentTarget.style.background = isAvail
                                      ? "var(--bg-tertiary)"
                                      : "rgba(239, 68, 68, 0.07)")
                                  }
                                  onMouseLeave={(e) =>
                                    (e.currentTarget.style.background = isAvail
                                      ? "transparent"
                                      : "rgba(239, 68, 68, 0.03)")
                                  }
                                >
                                  <td style={{ padding: "0.6rem 0.85rem" }}>
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        gap: "0.75rem",
                                      }}
                                    >
                                      {isDrinkItem(item) || isBeverageCategory(item.category) ? (
                                        <MenuItemVisual
                                          item={item}
                                          style={{
                                          width: "52px",
                                          height: "52px",
                                          borderRadius: "10px",
                                          border: isAvail
                                            ? "1px solid var(--border-card)"
                                            : "1px solid rgba(239, 68, 68, 0.35)",
                                          flexShrink: 0,
                                          filter: isAvail
                                            ? "none"
                                            : "grayscale(60%)",
                                          }}
                                        />
                                      ) : (
                                        <img
                                          src={getMenuItemImage(item)}
                                          alt={item.name}
                                          style={{
                                            width: "52px",
                                            height: "52px",
                                            borderRadius: "10px",
                                            objectFit: "cover",
                                            border: isAvail
                                              ? "1px solid var(--border-card)"
                                              : "1px solid rgba(239, 68, 68, 0.35)",
                                            flexShrink: 0,
                                            filter: isAvail
                                              ? "none"
                                              : "grayscale(60%)",
                                          }}
                                          onError={(e) => handleDishImageError(e, item)}
                                        />
                                      )}
                                      <div style={{ minWidth: 0, flex: 1 }}>
                                        <div
                                          style={{
                                            fontWeight: 800,
                                            color: isAvail
                                              ? "var(--text-main)"
                                              : "var(--text-dim)",
                                            fontSize: "0.92rem",
                                            lineHeight: 1.3,
                                          }}
                                        >
                                          {(() => {
                                            const isSpecial = Boolean(
                                              item.isChefSpecial ||
                                              item.isChefsSpecial ||
                                              item.isSpecial
                                            );
                                            if (!isSpecial) {
                                              return <span>{item.name}</span>;
                                            }
                                            const words = String(item.name || "").trim().split(/\s+/);
                                            if (words.length <= 1) {
                                              return (
                                                <span
                                                  style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: "6px",
                                                    whiteSpace: "nowrap",
                                                  }}
                                                >
                                                  <span>{item.name}</span>
                                                  <Star
                                                    size={14}
                                                    fill="var(--accent-amber)"
                                                    color="var(--accent-amber)"
                                                    title="Chef's Special"
                                                    style={{
                                                      flexShrink: 0,
                                                      filter:
                                                        "drop-shadow(0 0 3px color-mix(in srgb, var(--accent-amber) 45%, transparent))",
                                                    }}
                                                  />
                                                </span>
                                              );
                                            }
                                            const lastWord = words.pop();
                                            const leadingText = words.join(" ");
                                            return (
                                              <span>
                                                {leadingText}{" "}
                                                <span
                                                  style={{
                                                    display: "inline-flex",
                                                    alignItems: "center",
                                                    gap: "6px",
                                                    whiteSpace: "nowrap",
                                                    verticalAlign: "middle",
                                                  }}
                                                >
                                                  <span>{lastWord}</span>
                                                  <Star
                                                    size={14}
                                                    fill="var(--accent-amber)"
                                                    color="var(--accent-amber)"
                                                    title="Chef's Special"
                                                    style={{
                                                      flexShrink: 0,
                                                      filter:
                                                        "drop-shadow(0 0 3px color-mix(in srgb, var(--accent-amber) 45%, transparent))",
                                                    }}
                                                  />
                                                </span>
                                              </span>
                                            );
                                          })()}
                                        </div>
                                        <div
                                          style={{
                                            fontSize: "0.72rem",
                                            color: "var(--text-muted)",
                                            lineHeight: 1.35,
                                            marginTop: "2px",
                                            display: "-webkit-box",
                                            WebkitLineClamp: 2,
                                            WebkitBoxOrient: "vertical",
                                            overflow: "hidden",
                                          }}
                                        >
                                          {item.prepTime || ""} •{" "}
                                          {item.description}
                                        </div>
                                      </div>
                                    </div>
                                  </td>
                                  <td
                                    data-label="Category"
                                    style={{
                                      padding: "0.6rem 0.85rem",
                                      textTransform: "capitalize",
                                      color: "var(--text-main)",
                                      fontSize: "0.84rem",
                                      fontWeight: 600,
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    {findStandardCategory(item.category)?.label ||
                                      allCategoryOptions.find(
                                        (option) =>
                                          option.value.toLowerCase() ===
                                          String(item.category || "").toLowerCase(),
                                      )?.label || String(item.category || "").replace(/[-_]/g, " ")}
                                  </td>
                                  <td data-label="Dietary" style={{ padding: "0.6rem 0.85rem" }}>
                                    {isItemVeg(item) ? (
                                      <span
                                        style={{
                                          background: "rgba(16, 185, 129, 0.12)",
                                          border: "1px solid rgba(16, 185, 129, 0.28)",
                                          color: "var(--success)",
                                          borderRadius: "14px",
                                          padding: "3px 10px",
                                          fontSize: "0.68rem",
                                          fontWeight: 700,
                                          display: "inline-flex",
                                          alignItems: "center",
                                          whiteSpace: "nowrap",
                                        }}
                                      >
                                        VEG
                                      </span>
                                    ) : (
                                      <span
                                        style={{
                                          background: "rgba(239, 68, 68, 0.12)",
                                          border: "1px solid rgba(239, 68, 68, 0.28)",
                                          color: "var(--danger)",
                                          borderRadius: "14px",
                                          padding: "3px 10px",
                                          fontSize: "0.68rem",
                                          fontWeight: 700,
                                          display: "inline-flex",
                                          alignItems: "center",
                                          whiteSpace: "nowrap",
                                        }}
                                      >
                                        NON-VEG
                                      </span>
                                    )}
                                  </td>
                                  <td
                                    data-label="Price"
                                    style={{
                                      padding: "0.6rem 0.85rem",
                                      fontWeight: 800,
                                      color: "var(--accent-amber-light)",
                                      fontSize: "0.92rem",
                                      whiteSpace: "nowrap",
                                      textAlign: "right",
                                    }}
                                  >
                                    ₹{Number(item.price).toFixed(2)}
                                  </td>
                                  <td
                                    data-label="Availability"
                                    style={{
                                      padding: "0.6rem 0.85rem",
                                      textAlign: "center",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    <button
                                      onClick={() =>
                                        onSetMenuAvailability?.(
                                          item.id ?? item.menuItemId,
                                          !isAvail,
                                        )
                                      }
                                      title={
                                        isAvail
                                          ? "Mark unavailable"
                                          : "Make available"
                                      }
                                      style={{
                                        border:
                                          !isAvail
                                            ? "1px solid rgba(239, 68, 68, 0.45)"
                                            : "1px solid rgba(16, 185, 129, 0.45)",
                                        background:
                                          !isAvail
                                            ? "rgba(239, 68, 68, 0.12)"
                                            : "rgba(16, 185, 129, 0.12)",
                                        color:
                                          !isAvail
                                            ? "#ef4444"
                                            : "#10b981",
                                        borderRadius: "6px",
                                        padding: "4px 9px",
                                        fontSize: "0.74rem",
                                        fontWeight: 700,
                                        cursor: "pointer",
                                        transition: "all 0.15s ease",
                                      }}
                                      onMouseEnter={(e) => {
                                        e.currentTarget.style.background =
                                          !isAvail
                                            ? "rgba(239, 68, 68, 0.22)"
                                            : "rgba(16, 185, 129, 0.22)";
                                        e.currentTarget.style.borderColor =
                                          !isAvail
                                            ? "rgba(239, 68, 68, 0.7)"
                                            : "rgba(16, 185, 129, 0.7)";
                                      }}
                                      onMouseLeave={(e) => {
                                        e.currentTarget.style.background =
                                          !isAvail
                                            ? "rgba(239, 68, 68, 0.12)"
                                            : "rgba(16, 185, 129, 0.12)";
                                        e.currentTarget.style.borderColor =
                                          !isAvail
                                            ? "rgba(239, 68, 68, 0.45)"
                                            : "rgba(16, 185, 129, 0.45)";
                                      }}
                                    >
                                      {!isAvail
                                        ? "Unavailable"
                                        : "Available"}
                                    </button>
                                  </td>
                                  <td
                                    data-label="Actions"
                                    style={{
                                      padding: "0.6rem 0.85rem",
                                      textAlign: "center",
                                      whiteSpace: "nowrap",
                                    }}
                                  >
                                    <div
                                      style={{
                                        display: "inline-flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: "0.45rem",
                                      }}
                                    >
                                      <button
                                        onClick={() =>
                                          handleOpenItemModal(item)
                                        }
                                        style={{
                                          border: "1px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)",
                                          background: "color-mix(in srgb, var(--accent-amber) 6%, transparent)",
                                          color: "var(--accent-amber-light)",
                                          borderRadius: "6px",
                                          padding: "4px 12px",
                                          fontSize: "0.78rem",
                                          fontWeight: 700,
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "4px",
                                          cursor: "pointer",
                                          transition: "all 0.15s ease",
                                        }}
                                        title="Edit item"
                                      >
                                        <SquarePen size={13} />
                                        <span>Edit</span>
                                      </button>

                                      <button
                                        onClick={() => {
                                          requestDelete({
                                            title: "Delete Menu Item?",
                                            message: `Are you sure you want to delete "${item.name}" from the restaurant menu? This action cannot be undone.`,
                                            confirmLabel: "Yes, Delete",
                                            onConfirm: () =>
                                              onDeleteMenuItem(item.id),
                                          });
                                        }}
                                        style={{
                                          border: "1px solid rgba(239, 68, 68, 0.45)",
                                          background: "rgba(239, 68, 68, 0.06)",
                                          color: "var(--danger)",
                                          borderRadius: "6px",
                                          padding: "4px 12px",
                                          fontSize: "0.78rem",
                                          fontWeight: 700,
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "4px",
                                          cursor: "pointer",
                                          transition: "all 0.15s ease",
                                        }}
                                        title="Delete item"
                                      >
                                        <Trash2 size={13} />
                                        <span>Delete</span>
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>

                      {/* Small Compact Pagination at Bottom */}
                      {filteredItems.length > 0 && (
                        <div
                          style={{
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            padding: "0.5rem 0.85rem",
                            borderTop: "1px solid var(--border-subtle)",
                            background: "var(--bg-tertiary)",
                            fontSize: "0.74rem",
                            color: "var(--text-muted)",
                            flexWrap: "wrap",
                            gap: "0.5rem",
                          }}
                        >
                          {/* Left: Range text */}
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "0.4rem",
                            }}
                          >
                            <span>
                              Showing{" "}
                              <strong
                                style={{
                                  color: "var(--text-main)",
                                  fontWeight: 700,
                                }}
                              >
                                {startIdx + 1}
                              </strong>
                              –
                              <strong
                                style={{
                                  color: "var(--text-main)",
                                  fontWeight: 700,
                                }}
                              >
                                {Math.min(
                                  startIdx + menuPageSize,
                                  filteredItems.length,
                                )}
                              </strong>{" "}
                              of{" "}
                              <strong
                                style={{
                                  color: "var(--text-main)",
                                  fontWeight: 700,
                                }}
                              >
                                {filteredItems.length}
                              </strong>{" "}
                              items
                            </span>
                          </div>

                          {/* Right: Small Controls */}
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: "0.5rem",
                            }}
                          >
                            {/* Per-page selector (small) */}
                            <div
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: "0.3rem",
                              }}
                            >
                              <span
                                style={{
                                  fontSize: "0.7rem",
                                  color: "var(--text-muted)",
                                }}
                              >
                                Per page:
                              </span>
                              <select
                                value={menuPageSize}
                                onChange={(e) => {
                                  setMenuPageSize(Number(e.target.value));
                                  setMenuPage(1);
                                }}
                                style={{
                                  background: "var(--bg-tertiary)",
                                  color: "var(--text-main)",
                                  border: "1px solid var(--border-card)",
                                  borderRadius: "5px",
                                  padding: "2px 6px",
                                  fontSize: "0.72rem",
                                  outline: "none",
                                  cursor: "pointer",
                                  height: "24px",
                                }}
                              >
                                <option value={5}>5</option>
                                <option value={6}>6</option>
                                <option value={8}>8</option>
                                <option value={10}>10</option>
                                <option value={20}>20</option>
                              </select>
                            </div>

                            {/* Page Buttons: « First  < Prev  1  2  3  4  Next >  Last » */}
                            {(() => {
                              const maxVisiblePages = 4;
                              let startPage = Math.max(1, safeMenuPage - Math.floor(maxVisiblePages / 2));
                              let endPage = startPage + maxVisiblePages - 1;
                              if (endPage > totalMenuPages) {
                                endPage = totalMenuPages;
                                startPage = Math.max(1, endPage - maxVisiblePages + 1);
                              }
                              const visiblePages = [];
                              for (let p = startPage; p <= endPage; p++) {
                                visiblePages.push(p);
                              }

                              const navBtnStyle = (disabled) => ({
                                height: "28px",
                                padding: "0 10px",
                                borderRadius: "7px",
                                background: disabled
                                  ? "rgba(255, 255, 255, 0.03)"
                                  : "var(--bg-tertiary, rgba(255, 255, 255, 0.06))",
                                border: "1px solid var(--border-card, rgba(255, 255, 255, 0.1))",
                                color: disabled ? "#475569" : "var(--text-main, #e2e8f0)",
                                cursor: disabled ? "not-allowed" : "pointer",
                                opacity: disabled ? 0.45 : 1,
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: "3px",
                                fontSize: "0.75rem",
                                fontWeight: 600,
                                transition: "all 0.15s ease",
                              });

                              return (
                                <div
                                  style={{
                                    display: "flex",
                                    alignItems: "center",
                                    gap: "0.35rem",
                                  }}
                                >
                                  {/* « First */}
                                  <button
                                    type="button"
                                    onClick={() => setMenuPage(1)}
                                    disabled={safeMenuPage === 1}
                                    style={navBtnStyle(safeMenuPage === 1)}
                                    title="Go to first page"
                                  >
                                    « First
                                  </button>

                                  {/* < Prev */}
                                  <button
                                    type="button"
                                    onClick={() => setMenuPage((p) => Math.max(1, p - 1))}
                                    disabled={safeMenuPage === 1}
                                    style={navBtnStyle(safeMenuPage === 1)}
                                    title="Go to previous page"
                                  >
                                    &lt; Prev
                                  </button>

                                  {/* Visible Page Numbers */}
                                  {visiblePages.map((page) => {
                                    const isActive = page === safeMenuPage;
                                    return (
                                      <button
                                        key={page}
                                        type="button"
                                        onClick={() => setMenuPage(page)}
                                        style={{
                                          height: "28px",
                                          minWidth: "28px",
                                          padding: "0 8px",
                                          borderRadius: "7px",
                                          background: isActive
                                            ? "#0d5c56"
                                            : "var(--bg-tertiary, rgba(255, 255, 255, 0.06))",
                                          border: isActive
                                            ? "1px solid #14b8a6"
                                            : "1px solid var(--border-card, rgba(255, 255, 255, 0.1))",
                                          color: isActive ? "#ffffff" : "var(--text-main, #e2e8f0)",
                                          cursor: "pointer",
                                          fontSize: "0.78rem",
                                          fontWeight: isActive ? 800 : 600,
                                          boxShadow: isActive
                                            ? "0 2px 8px rgba(13, 92, 86, 0.45)"
                                            : "none",
                                          transition: "all 0.15s ease",
                                        }}
                                      >
                                        {page}
                                      </button>
                                    );
                                  })}

                                  {/* Next > */}
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setMenuPage((p) => Math.min(totalMenuPages, p + 1))
                                    }
                                    disabled={safeMenuPage === totalMenuPages}
                                    style={navBtnStyle(safeMenuPage === totalMenuPages)}
                                    title="Go to next page"
                                  >
                                    Next &gt;
                                  </button>

                                  {/* Last » */}
                                  <button
                                    type="button"
                                    onClick={() => setMenuPage(totalMenuPages)}
                                    disabled={safeMenuPage === totalMenuPages}
                                    style={navBtnStyle(safeMenuPage === totalMenuPages)}
                                    title="Go to last page"
                                  >
                                    Last »
                                  </button>
                                </div>
                              );
                            })()}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* ================= TAB: TAKEAWAY ORDERS ================= */}
                {activeTab === "takeaway" && (
                  <AdminTakeaway
                    isLight={isLight}
                    menuItems={menuItems}
                    restaurantName={restaurantName}
                    restaurantSettings={restaurantSettings}
                    restaurantLogo={restaurantLogo}
                    currentSession={currentSession}
                  />
                )}

                {/* ================= TAB: SELF SERVICE ORDERS ================= */}
                {activeTab === "self_service" && (
                  <AdminSelfService
                    restaurantName={restaurantName}
                    restaurantSettings={restaurantSettings}
                    restaurantLogo={restaurantLogo}
                    currentSession={currentSession}
                  />
                )}

                {/* ================= TAB 2: TABLES & CHAIRS (PERSONS CAPACITY) ================= */}
                {activeTab === "tables" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    {/* Header: Title + Add New Table Button */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "0.2rem 0",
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
                            width: "36px",
                            height: "36px",
                            borderRadius: "8px",
                            background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                            border: "1.5px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--accent-amber-light)",
                          }}
                        >
                          <Armchair size={22} color="var(--accent-amber)" />
                        </div>
                        <h2
                          style={{
                            fontSize: "1.25rem",
                            fontWeight: 800,
                            color: "var(--text-main)",
                            letterSpacing: "-0.01em",
                            margin: 0,
                          }}
                        >
                          Floor Tables & Chair Configuration
                        </h2>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", gap: "0.6rem", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={() => setIsMenuQrModalOpen(true)}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.45rem",
                            padding: "0.55rem 1.15rem",
                            background: "rgba(59, 130, 246, 0.12)",
                            color: "var(--info)",
                            borderRadius: "8px",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            border: "1px solid rgba(59, 130, 246, 0.4)",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = "rgba(59, 130, 246, 0.22)";
                            e.currentTarget.style.borderColor = "var(--info)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = "rgba(59, 130, 246, 0.12)";
                            e.currentTarget.style.borderColor = "rgba(59, 130, 246, 0.4)";
                          }}
                          title="Generate and print single Restaurant Menu QR code for all tables"
                        >
                          <QrCode size={16} strokeWidth={2.2} />
                          <span>Menu QR Code</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenTableModal()}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.45rem",
                            padding: "0.55rem 1.3rem",
                            background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
                            color: "#ffffff",
                            borderRadius: "8px",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            boxShadow: "0 4px 14px color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                            border: "none",
                            cursor: "pointer",
                            transition: "transform 0.15s ease, box-shadow 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.transform = "translateY(-1px)";
                            e.currentTarget.style.boxShadow = "0 6px 18px color-mix(in srgb, var(--accent-amber) 50%, transparent)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.transform = "translateY(0)";
                            e.currentTarget.style.boxShadow = "0 4px 14px color-mix(in srgb, var(--accent-amber) 40%, transparent)";
                          }}
                        >
                          <Plus size={16} strokeWidth={2.5} />
                          <span>Add New Table</span>
                        </button>
                      </div>
                    </div>

                    {/* Table Rows Container */}
                    <div
                      style={{
                        background: "var(--bg-tertiary)",
                        borderRadius: "10px",
                        border: "1px solid var(--neutral-border)",
                        overflow: "hidden",
                      }}
                    >
                      <div className="floor-table-scroll" style={{ overflowX: "auto" }}>
                        <div className="floor-table-layout">
                          {/* Filter Toolbar: Vacant / Occupied Only + Search */}
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              flexWrap: "wrap",
                              gap: "0.75rem",
                              padding: "0.55rem 0.85rem",
                              background: "var(--bg-secondary)",
                              borderRadius: "8px",
                              marginBottom: "0.5rem",
                              border: "1px solid rgba(var(--surface-rgb),0.05)",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", flexWrap: "wrap" }}>
                              {/* Table # Search Filter */}
                              <div style={{ position: "relative", minWidth: "170px" }}>
                                <Search
                                  size={13}
                                  color="var(--text-dim)"
                                  style={{
                                    position: "absolute",
                                    left: "9px",
                                    top: "50%",
                                    transform: "translateY(-50%)",
                                    pointerEvents: "none",
                                  }}
                                />
                                <input
                                  type="text"
                                  placeholder="Search Table..."
                                  value={tableFilters.search}
                                  onChange={(e) => updateTableFilter("search", e.target.value)}
                                  style={{
                                    width: "100%",
                                    padding: "0.42rem 0.5rem 0.42rem 1.6rem",
                                    background: "var(--input-bg)",
                                    border: tableFilters.search
                                      ? "1px solid var(--accent-amber)"
                                      : "1px solid rgba(var(--surface-rgb),0.12)",
                                    borderRadius: "6px",
                                    color: "var(--text-main)",
                                    fontSize: "0.78rem",
                                    outline: "none",
                                    boxSizing: "border-box",
                                  }}
                                />
                              </div>

                              {/* Vacant & Occupied Status Filter Pills */}
                              <div
                                style={{
                                  display: "inline-flex",
                                  gap: "0.3rem",
                                  background: "var(--input-bg)",
                                  padding: "3px",
                                  borderRadius: "7px",
                                  border: "1px solid rgba(var(--surface-rgb),0.08)",
                                }}
                              >
                                {/* All Tables */}
                                <button
                                  type="button"
                                  onClick={() => updateTableFilter("status", "all")}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.35rem",
                                    padding: "0.3rem 0.7rem",
                                    borderRadius: "5px",
                                    border: "none",
                                    cursor: "pointer",
                                    fontSize: "0.74rem",
                                    fontWeight: (!tableFilters.status || tableFilters.status === "all") ? 700 : 500,
                                    background: (!tableFilters.status || tableFilters.status === "all")
                                      ? "color-mix(in srgb, var(--accent-amber) 20%, transparent)"
                                      : "transparent",
                                    color: (!tableFilters.status || tableFilters.status === "all")
                                      ? "var(--accent-amber)"
                                      : "var(--text-dim)",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  <span>All Tables</span>
                                  <span
                                    style={{
                                      padding: "1px 5px",
                                      borderRadius: "8px",
                                      background: (!tableFilters.status || tableFilters.status === "all")
                                        ? "var(--accent-amber)"
                                        : "rgba(var(--surface-rgb),0.08)",
                                      color: (!tableFilters.status || tableFilters.status === "all")
                                        ? "#081628"
                                        : "var(--text-dim)",
                                      fontSize: "0.68rem",
                                      fontWeight: 800,
                                    }}
                                  >
                                    {tables.length}
                                  </span>
                                </button>

                                {/* Vacant Filter */}
                                <button
                                  type="button"
                                  onClick={() => updateTableFilter("status", "vacant")}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.35rem",
                                    padding: "0.3rem 0.7rem",
                                    borderRadius: "5px",
                                    border: "none",
                                    cursor: "pointer",
                                    fontSize: "0.74rem",
                                    fontWeight: tableFilters.status === "vacant" ? 700 : 500,
                                    background: tableFilters.status === "vacant"
                                      ? "rgba(16, 185, 129, 0.2)"
                                      : "transparent",
                                    color: tableFilters.status === "vacant" ? "var(--success)" : "var(--text-dim)",
                                    boxShadow: tableFilters.status === "vacant"
                                      ? "0 0 10px rgba(16, 185, 129, 0.15)"
                                      : "none",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  <span
                                    style={{
                                      width: "6px",
                                      height: "6px",
                                      borderRadius: "50%",
                                      backgroundColor: "var(--success)",
                                      boxShadow: "0 0 6px #10b981",
                                    }}
                                  />
                                  <span>Vacant</span>
                                  <span
                                    style={{
                                      padding: "1px 5px",
                                      borderRadius: "8px",
                                      background: tableFilters.status === "vacant"
                                        ? "#10b981"
                                        : "rgba(var(--surface-rgb),0.08)",
                                      color: tableFilters.status === "vacant" ? "#081628" : "var(--text-dim)",
                                      fontSize: "0.68rem",
                                      fontWeight: 800,
                                    }}
                                  >
                                    {vacantTablesCount}
                                  </span>
                                </button>

                                {/* Occupied Filter */}
                                <button
                                  type="button"
                                  onClick={() => updateTableFilter("status", "occupied")}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.35rem",
                                    padding: "0.3rem 0.7rem",
                                    borderRadius: "5px",
                                    border: "none",
                                    cursor: "pointer",
                                    fontSize: "0.74rem",
                                    fontWeight: tableFilters.status === "occupied" ? 700 : 500,
                                    background: tableFilters.status === "occupied"
                                      ? "color-mix(in srgb, var(--accent-amber) 20%, transparent)"
                                      : "transparent",
                                    color: tableFilters.status === "occupied" ? "var(--accent-amber-light)" : "var(--text-dim)",
                                    boxShadow: tableFilters.status === "occupied"
                                      ? "0 0 10px color-mix(in srgb, var(--accent-amber) 15%, transparent)"
                                      : "none",
                                    transition: "all 0.15s ease",
                                  }}
                                >
                                  <span
                                    style={{
                                      width: "6px",
                                      height: "6px",
                                      borderRadius: "50%",
                                      backgroundColor: "var(--accent-amber)",
                                      boxShadow: "0 0 6px var(--accent-amber)",
                                    }}
                                  />
                                  <span>Occupied</span>
                                  <span
                                    style={{
                                      padding: "1px 5px",
                                      borderRadius: "8px",
                                      background: tableFilters.status === "occupied"
                                        ? "var(--accent-amber)"
                                        : "rgba(var(--surface-rgb),0.08)",
                                      color: tableFilters.status === "occupied" ? "#081628" : "var(--text-dim)",
                                      fontSize: "0.68rem",
                                      fontWeight: 800,
                                    }}
                                  >
                                    {occupiedTablesCount}
                                  </span>
                                </button>
                              </div>
                            </div>

                            {/* Right: Reset or Count Info */}
                            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                              {hasActiveTableFilters ? (
                                <button
                                  type="button"
                                  onClick={clearTableFilters}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.35rem",
                                    background: "rgba(239, 68, 68, 0.15)",
                                    border: "1px solid rgba(239, 68, 68, 0.4)",
                                    color: "var(--danger)",
                                    padding: "0.38rem 0.75rem",
                                    borderRadius: "6px",
                                    fontSize: "0.75rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    transition: "all 0.15s ease",
                                  }}
                                  title="Clear all active table filters"
                                >
                                  <RotateCcw size={12} />
                                  <span>Reset Filters</span>
                                </button>
                              ) : (
                                <span style={{ fontSize: "0.76rem", color: "var(--text-dim)", fontWeight: 500 }}>
                                  Showing all {tables.length} tables
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Column Headers */}
                          <div
                            className="floor-table-grid floor-table-heading"
                            style={{
                              display: "grid",
                              alignItems: "center",
                              paddingBlock: "0.55rem",
                              background: "var(--bg-secondary)",
                              borderRadius: "8px",
                              marginBottom: "0.5rem",
                              color: "var(--text-dim)",
                              fontSize: "0.74rem",
                              fontWeight: 700,
                              letterSpacing: "0.04em",
                              textTransform: "uppercase",
                            }}
                          >
                            <div
                              onClick={() => handleTableSort("name")}
                              style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                            >
                              <span>Table</span>
                              {tableSortField === "name" && (tableSortDirection === "asc" ? " ▲" : " ▼")}
                            </div>
                            <div
                              onClick={() => handleTableSort("area")}
                              style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                            >
                              <span>Area</span>
                              {tableSortField === "area" && (tableSortDirection === "asc" ? " ▲" : " ▼")}
                            </div>
                            <div
                              onClick={() => handleTableSort("capacity")}
                              style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                            >
                              <span>Chairs / Persons (ex: 6/2)</span>
                              {tableSortField === "capacity" && (tableSortDirection === "asc" ? " ▲" : " ▼")}
                            </div>
                            <div
                              onClick={() => handleTableSort("server")}
                              style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                            >
                              <span>Assigned Server</span>
                              {tableSortField === "server" && (tableSortDirection === "asc" ? " ▲" : " ▼")}
                            </div>
                            <div
                              onClick={() => handleTableSort("status")}
                              style={{ cursor: "pointer", display: "inline-flex", alignItems: "center", gap: "0.3rem" }}
                            >
                              <span>Status</span>
                              {tableSortField === "status" && (tableSortDirection === "asc" ? " ▲" : " ▼")}
                            </div>
                            <div className="floor-table-actions-heading" style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>
                              Actions
                            </div>
                          </div>

                          {/* Empty State */}
                          {sortedTables.length === 0 && (
                            <div
                              style={{
                                padding: "3rem 1.5rem",
                                textAlign: "center",
                                color: "var(--text-muted)",
                              }}
                            >
                              <p style={{ margin: 0, fontSize: "0.95rem" }}>
                                {hasActiveTableFilters
                                  ? "No tables match the selected filters."
                                  : "No tables configured yet. Click \"+ Add New Table\" to create one."}
                              </p>
                              {hasActiveTableFilters && (
                                <button
                                  type="button"
                                  onClick={clearTableFilters}
                                  style={{
                                    marginTop: "0.75rem",
                                    background: "transparent",
                                    border: "1px solid var(--accent-amber)",
                                    color: "var(--accent-amber-light)",
                                    padding: "0.35rem 0.9rem",
                                    borderRadius: "6px",
                                    fontSize: "0.8rem",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  Clear Filters
                                </button>
                              )}
                            </div>
                          )}

                          {/* Rows List */}
                          {sortedTables.map((tbl) => {
                            const isOccupied = isTableOccupied(tbl);
                            const dotColor = isOccupied ? "var(--accent-amber)" : "#10b981";
                            const textColor = isOccupied ? "var(--status-occupied)" : "var(--status-vacant)";
                            const bgColor = isOccupied ? "color-mix(in srgb, var(--accent-amber) 12%, transparent)" : "rgba(16, 185, 129, 0.12)";
                            const borderColor = isOccupied ? "color-mix(in srgb, var(--accent-amber) 30%, transparent)" : "rgba(16, 185, 129, 0.3)";
                            const label = isOccupied ? "OCCUPIED" : "VACANT";

                            return (
                              <div
                                key={tbl.id}
                                className="floor-table-grid floor-table-row"
                                style={{
                                  display: "grid",
                                  alignItems: "center",
                                  paddingBlock: "0.58rem",
                                  background: "var(--bg-secondary)",
                                  border: "1px solid var(--neutral-border)",
                                  borderRadius: "8px",
                                  marginBottom: "0.45rem",
                                  transition: "background 0.15s ease, border-color 0.15s ease",
                                }}
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = "var(--bg-tertiary)";
                                  e.currentTarget.style.borderColor = "color-mix(in srgb, var(--accent-amber) 30%, transparent)";
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = "var(--bg-secondary)";
                                  e.currentTarget.style.borderColor = "var(--neutral-border)";
                                }}
                              >
                                {/* Col 1: Table # */}
                                <div className="floor-table-name" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                                  <span
                                    style={{
                                      fontWeight: 700,
                                      color: "var(--text-main)",
                                      fontSize: "0.92rem",
                                      whiteSpace: "normal",
                                    }}
                                  >
                                    {tbl.name || tbl.tableName || tbl.tableNumber || `Table ${tbl.id}`}
                                  </span>
                                </div>

                                {/* Col 2: Area */}
                                <div
                                  style={{
                                    color: "var(--text-muted)",
                                    fontSize: "0.84rem",
                                    fontWeight: 500,
                                  }}
                                >
                                  {tbl.section || "Main Hall"}
                                </div>

                                {/* Col 3: Chairs / Capacity */}
                                <div
                                  style={{
                                    color: "var(--text-muted)",
                                    fontSize: "0.84rem",
                                    fontWeight: 500,
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSeatingStructureTable(tbl)}
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      padding: 0,
                                      color: "inherit",
                                      cursor: "pointer",
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "0.35rem",
                                      fontSize: "inherit",
                                      fontWeight: "inherit",
                                    }}
                                    title="Click to view & configure seating structure"
                                  >
                                    <Armchair size={13} color="var(--accent-amber)" />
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
                                          <strong style={{ color: occupied > 0 ? "var(--accent-amber)" : "var(--text-main)" }}>
                                            {cap}/{occupied}
                                          </strong>{" "}
                                          ({cap} Chairs / {occupied > 0 ? `${occupied} Seated` : "0 Seated"})
                                        </span>
                                      );
                                    })()}
                                  </button>
                                </div>

                                {/* Col 4: Assigned Server */}
                                <div
                                  style={{
                                    color: "var(--text-muted)",
                                    fontSize: "0.84rem",
                                    fontWeight: 500,
                                  }}
                                >
                                  {tbl.server || "Unassigned"}
                                </div>

                                {/* Col 5: Status Pill */}
                                <div>
                                  <div
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "0.4rem",
                                      padding: "0.26rem 0.75rem",
                                      borderRadius: "20px",
                                      background: bgColor,
                                      border: `1px solid ${borderColor}`,
                                      color: textColor,
                                      fontSize: "0.7rem",
                                      fontWeight: 800,
                                      letterSpacing: "0.04em",
                                      width: "fit-content",
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: "6px",
                                        height: "6px",
                                        borderRadius: "50%",
                                        backgroundColor: dotColor,
                                        boxShadow: `0 0 6px ${dotColor}`,
                                      }}
                                    />
                                    <span>{label}</span>
                                  </div>
                                </div>

                                {/* Col 6: Actions */}
                                <div className="floor-table-actions" style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.45rem" }}>
                                  {/* View / Print Restaurant Menu QR Code */}
                                  <button
                                    type="button"
                                    onClick={() => setIsMenuQrModalOpen(true)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "0.32rem 0.5rem",
                                      background: "rgba(59, 130, 246, 0.08)",
                                      color: "#3b82f6",
                                      border: "1px solid rgba(59, 130, 246, 0.45)",
                                      borderRadius: "6px",
                                      fontSize: "0.74rem",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                      flexShrink: 0,
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "rgba(59, 130, 246, 0.2)";
                                      e.currentTarget.style.borderColor = "#3b82f6";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "rgba(59, 130, 246, 0.08)";
                                      e.currentTarget.style.borderColor = "rgba(59, 130, 246, 0.45)";
                                    }}
                                    title="View & Print Restaurant Menu QR Code"
                                    aria-label="View & Print Restaurant Menu QR Code"
                                  >
                                    <QrCode size={13} color="#3b82f6" />
                                  </button>

                                  {/* Set / View Seating Structure Modal Button */}
                                  <button
                                    type="button"
                                    onClick={() => setSeatingStructureTable(tbl)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "0.32rem 0.5rem",
                                      background: "rgba(16, 185, 129, 0.08)",
                                      color: "#10b981",
                                      border: "1px solid rgba(16, 185, 129, 0.45)",
                                      borderRadius: "6px",
                                      fontSize: "0.74rem",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                      flexShrink: 0,
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "rgba(16, 185, 129, 0.2)";
                                      e.currentTarget.style.borderColor = "#10b981";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "rgba(16, 185, 129, 0.08)";
                                      e.currentTarget.style.borderColor = "rgba(16, 185, 129, 0.45)";
                                    }}
                                    title="Set Seating Structure & View Layout"
                                    aria-label="Set Seating Structure & View Layout"
                                  >
                                    <Armchair size={13} color="#10b981" />
                                  </button>
                                  {/* Edit Chairs / Area */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenTableModal(tbl)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "0.32rem 0.5rem",
                                      background: "color-mix(in srgb, var(--accent-amber) 8%, transparent)",
                                      color: "var(--accent-amber)",
                                      border: "1px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)",
                                      borderRadius: "6px",
                                      fontSize: "0.74rem",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                      flexShrink: 0,
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "color-mix(in srgb, var(--accent-amber) 20%, transparent)";
                                      e.currentTarget.style.borderColor = "var(--accent-amber)";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "color-mix(in srgb, var(--accent-amber) 8%, transparent)";
                                      e.currentTarget.style.borderColor = "color-mix(in srgb, var(--accent-amber) 45%, transparent)";
                                    }}
                                    title="Edit Chairs / Area"
                                    aria-label="Edit Chairs / Area"
                                  >
                                    <SquarePen size={13} color="var(--accent-amber)" />
                                  </button>

                                  {/* Delete Table */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isTableOccupied(tbl)) {
                                        requestDelete({
                                          title: "Cannot Delete Table",
                                          message: `Cannot delete ${tbl.name || `Table ${tbl.id}`} because it is currently occupied with diners. Clear or settle bill first.`,
                                          confirmLabel: "Understood",
                                          cancelLabel: "Close",
                                          icon: (
                                            <AlertCircle size={22} color="var(--accent-amber)" />
                                          ),
                                          onConfirm: () => {},
                                        });
                                        return;
                                      }
                                      requestDelete({
                                        title: "Delete Table?",
                                        message: `Are you sure you want to delete ${tbl.name || `Table ${tbl.id}`} permanently? This action cannot be undone.`,
                                        confirmLabel: "Yes, Delete",
                                        onConfirm: () => onDeleteTable(tbl.id),
                                      });
                                    }}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "0.32rem 0.5rem",
                                      background: "rgba(239, 68, 68, 0.08)",
                                      color: "var(--danger)",
                                      border: "1px solid rgba(239, 68, 68, 0.35)",
                                      borderRadius: "6px",
                                      fontSize: "0.74rem",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                      flexShrink: 0,
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "rgba(239, 68, 68, 0.22)";
                                      e.currentTarget.style.borderColor = "var(--danger)";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "rgba(239, 68, 68, 0.08)";
                                      e.currentTarget.style.borderColor = "rgba(239, 68, 68, 0.35)";
                                    }}
                                    title="Delete table"
                                  >
                                    <Trash2 size={13} color="var(--danger)" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 3: STAFF & PERSONS ================= */}
                {activeTab === "staff" && (
                  <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
                    <style>{`
                      .staff-filter-toolbar {
                        display: grid;
                        grid-template-columns: minmax(180px, 1.8fr) minmax(130px, 1.2fr) minmax(160px, 1.5fr) minmax(120px, 1fr) minmax(110px, 130px);
                        align-items: end;
                        gap: 0.5rem;
                        padding: 0.65rem 0.85rem;
                        margin-bottom: 0.5rem;
                        background: var(--bg-secondary);
                        border-radius: 8px;
                      }
                      .staff-filter-toolbar .menu-filter-field { min-width: 0; }
                      .staff-filter-toolbar .staff-filter-search { flex: initial; }
                      .staff-filter-toolbar .staff-filter-count {
                        min-width: 0;
                        padding: 0 0 0.45rem;
                        color: var(--text-dim);
                        font-size: 0.74rem;
                        font-weight: 600;
                        white-space: nowrap;
                        display: flex;
                        align-items: center;
                        justify-content: center;
                      }
                      @media (max-width: 1100px) {
                        .staff-filter-toolbar { grid-template-columns: repeat(3, minmax(0, 1fr)); }
                        .staff-filter-toolbar .staff-filter-search { grid-column: span 2; }
                        .staff-filter-toolbar .staff-filter-count { grid-column: 1 / -1; padding: 0; }
                      }
                      @media (max-width: 600px) {
                        .staff-filter-toolbar { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                        .staff-filter-toolbar .staff-filter-search { grid-column: 1 / -1; }
                        .staff-filter-toolbar .staff-filter-count { grid-column: 1 / -1; }
                      }
                      .staff-table-grid {
                        display: grid;
                        grid-template-columns: minmax(150px, 1.6fr) minmax(115px, 1.15fr) minmax(125px, 1.3fr) minmax(135px, 1.1fr) minmax(105px, 1fr) minmax(140px, 1.2fr);
                        gap: 0.5rem;
                      }
                      .staff-table-grid > * { min-width: 0; }
                      .staff-table-grid .staff-shift-cell {
                        overflow: hidden;
                        text-overflow: ellipsis;
                        white-space: nowrap;
                      }
                      .staff-table-grid .staff-salary-cell {
                        font-variant-numeric: tabular-nums;
                        white-space: normal;
                      }
                      @media (max-width: 900px) {
                        .staff-table-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
                      }
                      @media (max-width: 600px) {
                        .staff-table-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
                      }
                      @media (max-width: 380px) {
                        .staff-table-grid { grid-template-columns: minmax(0, 1fr); }
                      }
                    `}</style>
                    {/* Header: Title + Add New Person Button */}
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "0.2rem 0",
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
                            width: "36px",
                            height: "36px",
                            borderRadius: "8px",
                            background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                            border: "1.5px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: "var(--accent-amber-light)",
                          }}
                        >
                          <Users size={22} color="var(--accent-amber)" />
                        </div>
                        <div>
                          <h2
                            style={{
                              fontSize: "1.25rem",
                              fontWeight: 800,
                              color: "var(--text-main)",
                              letterSpacing: "-0.01em",
                              margin: 0,
                            }}
                          >
                            Restaurant Staff & Serving Personnel
                          </h2>
                          <p
                            style={{
                              fontSize: "0.76rem",
                              color: "var(--text-muted)",
                              margin: "2px 0 0 0",
                            }}
                          >
                            Manage waiters, table captains and servers handling dining guests
                          </p>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: "0.5rem", alignItems: "center", flexWrap: "wrap" }}>
                        <button
                          type="button"
                          onClick={handleSyncPosUsers}
                          title="Import POS users from Login Management as serving staff"
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            padding: "0.5rem 0.9rem",
                            background: "rgba(59, 130, 246, 0.12)",
                            border: "1px solid rgba(59, 130, 246, 0.35)",
                            color: "#60a5fa",
                            borderRadius: "8px",
                            fontWeight: 600,
                            fontSize: "0.8rem",
                            cursor: "pointer",
                          }}
                        >
                          <Users size={14} />
                          <span>Sync POS Users</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenStaffModal()}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.45rem",
                            padding: "0.55rem 1.3rem",
                            background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
                            color: "#ffffff",
                            borderRadius: "8px",
                            fontWeight: 700,
                            fontSize: "0.85rem",
                            boxShadow: "0 4px 14px color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                            border: "none",
                            cursor: "pointer",
                            transition: "transform 0.15s ease, box-shadow 0.15s ease",
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.transform = "translateY(-1px)";
                            e.currentTarget.style.boxShadow = "0 6px 18px color-mix(in srgb, var(--accent-amber) 50%, transparent)";
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.transform = "translateY(0)";
                            e.currentTarget.style.boxShadow = "0 4px 14px color-mix(in srgb, var(--accent-amber) 40%, transparent)";
                          }}
                        >
                          <Plus size={16} strokeWidth={2.5} />
                          <span>Add New Person (Staff)</span>
                        </button>
                      </div>
                    </div>

                    {/* Staff Rows Container (Matching Image 2) */}
                    <div
                      style={{
                        background: "var(--bg-tertiary)",
                        borderRadius: "10px",
                        border: "1px solid var(--neutral-border)",
                        overflow: "hidden",
                      }}
                    >
                      <div>
                        <div style={{ width: "100%", minWidth: 0, padding: "0.6rem", boxSizing: "border-box" }}>
                          {/* Column Filters Bar (Matching Image 2 header) */}
                          <div className="staff-filter-toolbar" role="search" aria-label="Staff filters">
                            {/* Col 1: Search Filter */}
                            <label className="menu-filter-field menu-filter-search staff-filter-search" htmlFor="staff-filter-search">
                              <span>Search Staff</span>
                              <div style={{ position: "relative", width: "100%", height: "36px", display: "flex", alignItems: "center" }}>
                                <Search
                                  size={15}
                                  color="var(--text-dim)"
                                  style={{
                                    position: "absolute",
                                    left: "12px",
                                    pointerEvents: "none",
                                  }}
                                />
                                <input
                                  id="staff-filter-search"
                                  type="text"
                                  placeholder="Search Staff..."
                                  value={staffFilters.search}
                                  onChange={(e) => updateStaffFilter("search", e.target.value)}
                                  style={{
                                    width: "100%",
                                    height: "100%",
                                    padding: "0 10px 0 34px",
                                    background: "var(--bg-tertiary)",
                                    border: staffFilters.search
                                      ? "1px solid var(--accent-amber)"
                                      : "1px solid var(--border-card)",
                                    borderRadius: "8px",
                                    color: "var(--text-main)",
                                    fontSize: "0.82rem",
                                    outline: "none",
                                    boxSizing: "border-box",
                                  }}
                                />
                              </div>
                            </label>

                            {/* Col 2: Role Filter */}
                            <label className="menu-filter-field" htmlFor="staff-filter-role">
                              <span>Role</span>
                              <SearchableSelect
                                id="staff-filter-role"
                                value={staffFilters.role}
                                onChange={(e) => updateStaffFilter("role", e.target.value)}
                                style={{
                                  width: "100%",
                                  padding: "0 10px",
                                  background: "var(--bg-tertiary)",
                                  border: staffFilters.role
                                    ? "1px solid var(--accent-amber)"
                                    : "1px solid var(--border-card)",
                                  borderRadius: "8px",
                                  color: staffFilters.role ? "var(--accent-amber-light)" : "var(--text-main)",
                                  fontSize: "0.82rem",
                                  height: "36px",
                                  outline: "none",
                                  cursor: "pointer",
                                  boxSizing: "border-box",
                                }}
                              >
                                <option value="" style={{ background: "var(--input-bg)", color: "var(--text-dim)" }}>
                                  All Roles
                                </option>
                                {staffRoleOptions.map((role) => (
                                  <option key={role} value={role} style={{ background: "var(--input-bg)", color: "var(--text-main)" }}>
                                    {role}
                                  </option>
                                ))}
                              </SearchableSelect>
                            </label>

                            {/* Col 4: Shift Filter */}
                            <label className="menu-filter-field" htmlFor="staff-filter-shift">
                              <span>Shift</span>
                              <SearchableSelect
                                id="staff-filter-shift"
                                value={staffFilters.shift}
                                onChange={(e) => updateStaffFilter("shift", e.target.value)}
                                style={{
                                  width: "100%",
                                  padding: "0 10px",
                                  background: "var(--bg-tertiary)",
                                  border: staffFilters.shift
                                    ? "1px solid var(--accent-amber)"
                                    : "1px solid var(--border-card)",
                                  borderRadius: "8px",
                                  color: staffFilters.shift ? "var(--accent-amber-light)" : "var(--text-main)",
                                  fontSize: "0.82rem",
                                  height: "36px",
                                  outline: "none",
                                  cursor: "pointer",
                                  boxSizing: "border-box",
                                }}
                              >
                                <option value="" style={{ background: "var(--input-bg)", color: "var(--text-dim)" }}>
                                  All Shifts
                                </option>
                                {staffShiftOptions.map((shift) => (
                                  <option key={shift} value={shift} style={{ background: "var(--input-bg)", color: "var(--text-main)" }}>
                                    {shift}
                                  </option>
                                ))}
                              </SearchableSelect>
                            </label>

                            {/* Col 5: Assigned Tables Filter */}
                            <label className="menu-filter-field" htmlFor="staff-filter-assigned">
                              <span>Table Assignment</span>
                              <SearchableSelect
                                id="staff-filter-assigned"
                                value={staffFilters.assigned}
                                onChange={(e) => updateStaffFilter("assigned", e.target.value)}
                                style={{
                                  width: "100%",
                                  padding: "0 10px",
                                  background: "var(--bg-tertiary)",
                                  border: staffFilters.assigned
                                    ? "1px solid var(--accent-amber)"
                                    : "1px solid var(--border-card)",
                                  borderRadius: "8px",
                                  color: staffFilters.assigned ? "var(--accent-amber-light)" : "var(--text-main)",
                                  fontSize: "0.82rem",
                                  height: "36px",
                                  outline: "none",
                                  cursor: "pointer",
                                  boxSizing: "border-box",
                                }}
                              >
                                <option value="" style={{ background: "var(--input-bg)", color: "var(--text-dim)" }}>
                                  All Tables
                                </option>
                                <option value="assigned" style={{ background: "var(--input-bg)", color: "var(--text-main)" }}>
                                  Has Tables
                                </option>
                                <option value="unassigned" style={{ background: "var(--input-bg)", color: "var(--text-main)" }}>
                                  No Tables
                                </option>
                              </SearchableSelect>
                            </label>

                            {/* Col 6: Reset / Count */}
                            <div className="staff-filter-count">
                              {hasActiveStaffFilters ? (
                                <button
                                  type="button"
                                  onClick={clearStaffFilters}
                                  style={{
                                    display: "inline-flex",
                                    alignItems: "center",
                                    gap: "0.3rem",
                                    background: "rgba(239, 68, 68, 0.15)",
                                    border: "1px solid rgba(239, 68, 68, 0.4)",
                                    color: "var(--danger)",
                                    padding: "0.35rem 0.65rem",
                                    borderRadius: "6px",
                                    fontSize: "0.74rem",
                                    fontWeight: 700,
                                    cursor: "pointer",
                                    transition: "all 0.15s ease",
                                    whiteSpace: "nowrap",
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.background = "rgba(239, 68, 68, 0.25)";
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.background = "rgba(239, 68, 68, 0.15)";
                                  }}
                                  title="Clear all active staff filters"
                                >
                                  <RotateCcw size={11} />
                                  <span>Reset</span>
                                </button>
                              ) : (
                                <span>
                                  {staffList.length} Staff
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Staff table headings, separate from the filters */}
                          <div
                            className="staff-table-grid"
                            style={{
                              alignItems: "center",
                              padding: "0.65rem 0.85rem",
                              marginBottom: "0.45rem",
                              background: "var(--bg-secondary)",
                              borderRadius: "8px",
                              color: "var(--text-dim)",
                              fontSize: "0.84rem",
                              fontWeight: 600,
                            }}
                          >
                            <div>Staff Name</div>
                            <div>Role / Designation</div>
                            <div>Shift</div>
                            <div title="Configured monthly salary; recorded payments are tracked separately">Monthly Salary</div>
                            <div>Table Assignment</div>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "center" }}>Actions</div>
                          </div>

                          {/* Empty State */}
                          {filteredStaffList.length === 0 && (
                            <div
                              style={{
                                padding: "3rem 1.5rem",
                                textAlign: "center",
                                color: "var(--text-muted)",
                              }}
                            >
                              <p style={{ margin: 0, fontSize: "0.95rem" }}>
                                {hasActiveStaffFilters
                                  ? "No staff members match the selected filters."
                                  : "No staff members configured yet. Click \"+ Add New Person (Staff)\" to create one."}
                              </p>
                              {hasActiveStaffFilters ? (
                                <button
                                  type="button"
                                  onClick={clearStaffFilters}
                                  style={{
                                    marginTop: "0.75rem",
                                    background: "transparent",
                                    border: "1px solid var(--accent-amber)",
                                    color: "var(--accent-amber-light)",
                                    padding: "0.35rem 0.9rem",
                                    borderRadius: "6px",
                                    fontSize: "0.8rem",
                                    fontWeight: 600,
                                    cursor: "pointer",
                                  }}
                                >
                                  Clear Filters
                                </button>
                              ) : (
                                <div style={{ marginTop: "1rem", display: "flex", gap: "0.75rem", justifyContent: "center", flexWrap: "wrap" }}>
                                  <button
                                    type="button"
                                    onClick={handleSyncPosUsers}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "0.4rem",
                                      background: "rgba(59, 130, 246, 0.15)",
                                      border: "1px solid rgba(59, 130, 246, 0.4)",
                                      color: "#60a5fa",
                                      padding: "0.45rem 1rem",
                                      borderRadius: "6px",
                                      fontSize: "0.85rem",
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    <Users size={14} />
                                    <span>Import from POS User Accounts</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Staff Rows List (Matching Image 2) */}
                          {filteredStaffList.map((person) => {
                            const personName = String(
                              person?.name ||
                                person?.fullName ||
                                person?.FullName ||
                                person?.username ||
                                "Unnamed staff",
                            );
                            const personRole = String(
                              person?.role || person?.roleTitle || "Staff",
                            );
                            const personId = person?.id ?? person?.staffId;
                            const assignedCount = tables.filter(
                              (t) => (t.server || "").trim().toLowerCase() === personName.trim().toLowerCase(),
                            ).length;
                            const paidThisMonth = getStaffSalaryPaidThisMonth(person);
                            const monthlySalary = Number(person.monthlySalary) || 0;
                            const hasMonthlySalary = monthlySalary > 0;
                            const displayedSalary = hasMonthlySalary ? monthlySalary : paidThisMonth;

                            return (
                              <div
                                key={personId ?? personName}
                                style={{
                                  display: "grid",
                                  alignItems: "center",
                                  padding: "0.55rem 0.85rem",
                                  background: "var(--bg-secondary)",
                                  border: "1px solid var(--neutral-border)",
                                  borderRadius: "8px",
                                  marginBottom: "0.45rem",
                                  transition: "background 0.15s ease, border-color 0.15s ease",
                                }}
                                className="staff-table-grid"
                                onMouseEnter={(e) => {
                                  e.currentTarget.style.background = "var(--bg-tertiary)";
                                  e.currentTarget.style.borderColor = "color-mix(in srgb, var(--accent-amber) 30%, transparent)";
                                }}
                                onMouseLeave={(e) => {
                                  e.currentTarget.style.background = "var(--bg-secondary)";
                                  e.currentTarget.style.borderColor = "rgba(var(--surface-rgb),0.05)";
                                }}
                              >
                                {/* Col 1: Staff Avatar Badge + Name (Matching Image 2 table badge) */}
                                <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
                                  <div
                                    style={{
                                      width: "28px",
                                      height: "28px",
                                      borderRadius: "6px",
                                      background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                                      color: "var(--accent-amber-light)",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      fontWeight: 800,
                                      fontSize: "0.82rem",
                                      flexShrink: 0,
                                    }}
                                  >
                                    {personName.charAt(0).toUpperCase()}
                                  </div>
                                  <span
                                    style={{
                                      fontWeight: 700,
                                      color: "var(--text-main)",
                                      fontSize: "0.88rem",
                                      whiteSpace: "nowrap",
                                      overflow: "hidden",
                                      textOverflow: "ellipsis",
                                    }}
                                  >
                                    {personName}
                                  </span>
                                </div>

                                {/* Col 2: Role */}
                                <div
                                  style={{
                                    color: "var(--text-muted)",
                                    fontSize: "0.84rem",
                                    fontWeight: 500,
                                    whiteSpace: "nowrap",
                                    overflow: "hidden",
                                    textOverflow: "ellipsis",
                                  }}
                                  title={personRole}
                                >
                                  {personRole}
                                </div>

                                {/* Col 4: Shift (Full Description without truncation) */}
                                <div
                                  className="staff-shift-cell"
                                  style={{
                                    color: "var(--text-muted)",
                                    fontSize: "0.84rem",
                                    fontWeight: 500,
                                  }}
                                  title={person.shift || "General Shift"}
                                >
                                  {person.shift || "General Shift"}
                                </div>

                                <div
                                  className="staff-salary-cell"
                                  style={{
                                    color: hasMonthlySalary ? "var(--text-main)" : paidThisMonth > 0 ? "var(--success)" : "var(--text-dim)",
                                    fontSize: "0.82rem",
                                    fontWeight: 700,
                                  }}
                                  title={hasMonthlySalary
                                    ? "Configured monthly salary"
                                    : paidThisMonth > 0
                                      ? "Salary paid for this month; set a monthly salary in the staff profile to show the regular amount"
                                      : "Monthly salary has not been set"}
                                >
                                  {displayedSalary > 0 ? formatCurrency(displayedSalary) : "—"}
                                </div>

                                {/* Col 5: Status Pill (Matching Image 2 status pill) */}
                                <div>
                                  <div
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      gap: "0.4rem",
                                      padding: "0.26rem 0.75rem",
                                      borderRadius: "20px",
                                      background:
                                        assignedCount > 0
                                          ? "rgba(16, 185, 129, 0.12)"
                                          : "rgba(100, 116, 139, 0.12)",
                                      border:
                                        assignedCount > 0
                                          ? "1px solid rgba(16, 185, 129, 0.3)"
                                          : "1px solid rgba(100, 116, 139, 0.25)",
                                      color: assignedCount > 0 ? "var(--success)" : "var(--text-dim)",
                                      fontSize: "0.7rem",
                                      fontWeight: 800,
                                      letterSpacing: "0.04em",
                                      width: "fit-content",
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: "6px",
                                        height: "6px",
                                        borderRadius: "50%",
                                        backgroundColor:
                                          assignedCount > 0 ? "#10b981" : "#64748b",
                                        boxShadow:
                                          assignedCount > 0 ? "0 0 6px #10b981" : "none",
                                      }}
                                    />
                                    <span>
                                      {assignedCount > 0
                                        ? `${assignedCount} ${assignedCount === 1 ? "TABLE" : "TABLES"}`
                                        : "0 TABLES"}
                                    </span>
                                  </div>
                                </div>

                                {/* Staff payroll and profile actions */}
                                <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: "0.5rem" }}>
                                  <button
                                    type="button"
                                    onClick={() => handleOpenSalaryPaymentModal(person)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      gap: "0.25rem",
                                      padding: "0.35rem 0.45rem",
                                      background: "rgba(16, 185, 129, 0.08)",
                                      color: "var(--success)",
                                      border: "1px solid rgba(16, 185, 129, 0.35)",
                                      borderRadius: "6px",
                                      fontSize: "0.7rem",
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                    title={`Record a salary payment for ${personName}`}
                                    aria-label={`Record salary payment for ${personName}`}
                                  >
                                    <Banknote size={13} />
                                    Pay
                                  </button>
                                  {/* Edit Staff button */}
                                  <button
                                    type="button"
                                    onClick={() => handleOpenStaffModal(person)}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "0.35rem 0.55rem",
                                      background: "color-mix(in srgb, var(--accent-amber) 8%, transparent)",
                                      color: "var(--accent-amber)",
                                      border: "1px solid color-mix(in srgb, var(--accent-amber) 45%, transparent)",
                                      borderRadius: "6px",
                                      fontSize: "0.74rem",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "color-mix(in srgb, var(--accent-amber) 20%, transparent)";
                                      e.currentTarget.style.borderColor = "var(--accent-amber)";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "color-mix(in srgb, var(--accent-amber) 8%, transparent)";
                                      e.currentTarget.style.borderColor = "color-mix(in srgb, var(--accent-amber) 45%, transparent)";
                                    }}
                                    title="Edit Staff"
                                    aria-label="Edit Staff"
                                  >
                                    <SquarePen size={13} color="var(--accent-amber)" />
                                  </button>

                                  {/* Delete Staff button */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      requestDelete({
                                        title: "Remove Staff?",
                                        message: `Are you sure you want to remove "${personName}" from the staff list? This action cannot be undone.`,
                                        confirmLabel: "Yes, Remove",
                                        onConfirm: () => onDeleteStaff(personId),
                                      });
                                    }}
                                    style={{
                                      display: "inline-flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                      padding: "0.35rem 0.55rem",
                                      background: "rgba(239, 68, 68, 0.08)",
                                      color: "var(--danger)",
                                      border: "1px solid rgba(239, 68, 68, 0.35)",
                                      borderRadius: "6px",
                                      fontSize: "0.74rem",
                                      cursor: "pointer",
                                      transition: "all 0.15s ease",
                                    }}
                                    onMouseEnter={(e) => {
                                      e.currentTarget.style.background = "rgba(239, 68, 68, 0.22)";
                                      e.currentTarget.style.borderColor = "var(--danger)";
                                    }}
                                    onMouseLeave={(e) => {
                                      e.currentTarget.style.background = "rgba(239, 68, 68, 0.08)";
                                      e.currentTarget.style.borderColor = "rgba(239, 68, 68, 0.35)";
                                    }}
                                    title="Remove staff member"
                                  >
                                    <Trash2 size={13} color="var(--danger)" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* ================= TAB 4: KITCHEN KOT (ORDERS RECEIVED) ================= */}
                {activeTab === "kot" && (
                  <div>
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        marginBottom: "1.25rem",
                        flexWrap: "wrap",
                        gap: "0.75rem",
                      }}
                    >
                      <div>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.5rem",
                          }}
                        >
                          <h3
                            style={{
                              fontSize: "1.15rem",
                              fontWeight: 800,
                              color: "var(--text-main)",
                            }}
                          >
                            Kitchen Order Tickets (KOT) Dispatch
                          </h3>
                          <span
                            style={{
                              background: "color-mix(in srgb, var(--accent-amber) 20%, transparent)",
                              color: "var(--accent-amber-light)",
                              border: "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                              fontSize: "0.7rem",
                              fontWeight: 800,
                              padding: "2px 8px",
                              borderRadius: "12px",
                            }}
                          >
                            ADMIN MONITOR
                          </span>
                        </div>
                        <p
                          style={{
                            fontSize: "0.76rem",
                            color: "var(--text-muted)",
                          }}
                        >
                          Select any table number to inspect food orders received and preparation status.
                        </p>
                      </div>

                      <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap", gap: 10 }}>
                        {/* Station Switcher: Kitchen KOT / Bar BOT */}
                        <div
                          role="tablist"
                          aria-label="Admin KOT Station Switcher"
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            background: "var(--bg-secondary)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "8px",
                            padding: "3px",
                            gap: "4px",
                          }}
                        >
                          <button
                            type="button"
                            role="tab"
                            aria-selected={adminKotStation === "kitchen"}
                            onClick={() => {
                              setAdminKotStation("kitchen");
                              setAdminKotTableFilter("all");
                            }}
                            style={{
                              padding: "5px 12px",
                              borderRadius: "6px",
                              border: "none",
                              background: adminKotStation === "kitchen" ? "var(--accent-amber)" : "transparent",
                              color: adminKotStation === "kitchen" ? "#ffffff" : "var(--text-muted)",
                              fontSize: "0.78rem",
                              fontWeight: 750,
                              cursor: "pointer",
                              transition: "all 0.15s ease",
                            }}
                          >
                            🍳 Dine-In KOT ({tablesWithOrders.filter(t => (t.items || []).some(i => !isDrinkItem(i))).length})
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={adminKotStation === "takeaway"}
                            onClick={() => {
                              setAdminKotStation("takeaway");
                              setAdminKotTableFilter("all");
                            }}
                            style={{
                              padding: "5px 12px",
                              borderRadius: "6px",
                              border: "none",
                              background: adminKotStation === "takeaway" ? "var(--accent-amber)" : "transparent",
                              color: adminKotStation === "takeaway" ? "#ffffff" : "var(--text-muted)",
                              fontSize: "0.78rem",
                              fontWeight: 750,
                              cursor: "pointer",
                              transition: "all 0.15s ease",
                            }}
                          >
                            🥡 Takeaway KOT ({allTakeawayKOTList.length})
                          </button>
                          <button
                            type="button"
                            role="tab"
                            aria-selected={adminKotStation === "bar"}
                            onClick={() => setAdminKotStation("bar")}
                            style={{
                              padding: "5px 12px",
                              borderRadius: "6px",
                              border: "none",
                              background: adminKotStation === "bar" ? "var(--accent-amber)" : "transparent",
                              color: adminKotStation === "bar" ? "#ffffff" : "var(--text-muted)",
                              fontSize: "0.78rem",
                              fontWeight: 750,
                              cursor: "pointer",
                              transition: "all 0.15s ease",
                            }}
                          >
                            🍸 Bar BOT
                          </button>
                        </div>

                        {onOpenKOTView && (
                          <button
                          onClick={() => {
                            onClose();
                            onOpenKOTView();
                          }}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.4rem",
                            padding: "0.55rem 1rem",
                            borderRadius: "var(--radius-sm)",
                            background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                            color: "#ffffff",
                            fontWeight: 800,
                            fontSize: "0.82rem",
                            border: "none",
                            cursor: "pointer",
                            boxShadow: "0 2px 10px color-mix(in srgb, var(--accent-amber) 35%, transparent)",
                          }}
                        >
                          <ExternalLink size={15} />
                          <span>Open Full Screen KOT Screen</span>
                        </button>
                      )}
                    </div>
                    </div>

                    {adminKotStation === "bar" ? (
                      <BarBOTView
                        tables={tables}
                        menuItems={menuItems}
                        staffList={staffList}
                        barDrinks={menuItems.filter((i) => isBeverageCategory(i.category))}
                        onItemsUpdated={onBarOrderItemStatusUpdated}
                        onUpdateItemKotStatus={onUpdateItemKotStatus}
                        onCompleteTableKot={onCompleteTableKot}
                        embedded={true}
                      />
                    ) : (
                      <>
                    {/* Table Filter Bar with Dropdown matching TableDetailView */}
                    <div
                      style={{
                        background: "var(--bg-primary)",
                        padding: "0.65rem 1rem",
                        borderRadius: "var(--radius-md)",
                        border: "1px solid var(--border-subtle)",
                        marginBottom: "1.25rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        position: "relative",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "0.5rem",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: "0.35rem",
                            fontSize: "0.76rem",
                            fontWeight: 800,
                            color: "var(--accent-amber-light)",
                          }}
                        >
                          <Filter size={14} />
                          <span>TABLE FILTER:</span>
                        </div>
                        {adminKotTableFilter !== "all" ? (
                          <div
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: "6px",
                              background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                              border: "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                              padding: "3px 8px",
                              borderRadius: "6px",
                              fontSize: "0.75rem",
                              fontWeight: 700,
                              color: "var(--accent-amber-light)",
                            }}
                          >
                            <span>
                              {adminKotTableFilter === "takeaway"
                                ? "Takeaway Orders"
                                : tables.find(
                                    (t) =>
                                      t.id === Number(adminKotTableFilter) ||
                                      t.name === adminKotTableFilter ||
                                      String(t.id) === String(adminKotTableFilter),
                                  )?.name || `Table ${adminKotTableFilter}`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setAdminKotTableFilter("all")}
                              title="Show all tables"
                              style={{
                                background: "transparent",
                                border: "none",
                                color: "var(--accent-amber-light)",
                                cursor: "pointer",
                                fontSize: "0.8rem",
                                lineHeight: 1,
                                padding: 0,
                              }}
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <span
                            style={{
                              fontSize: "0.75rem",
                              color: "var(--text-muted)",
                              fontWeight: 600,
                            }}
                          >
                            {adminKotStation === "takeaway"
                              ? `All Active Takeaways (${allTakeawayKOTList.length} Orders)`
                              : `All Active Dine-In Tables (${tables.filter((t) => (t.items || []).some((i) => i && i.status !== "cancelled" && i.kotStatus !== "cancelled" && !isDrinkItem(i))).length} Tables)`}
                          </span>
                        )}
                      </div>

                      {/* Dropdown Container */}
                      <div style={{ position: "relative" }}>
                        <button
                          type="button"
                          onClick={() =>
                            setIsKotTableDropdownOpen((prev) => !prev)
                          }
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: "0.5rem",
                            minWidth: "132px",
                            padding: "0.5rem 0.8rem",
                            borderRadius: "8px",
                            background: isKotTableDropdownOpen
                              ? "var(--accent-amber)"
                              : "var(--bg-tertiary)",
                            color: isKotTableDropdownOpen
                              ? "#000000"
                              : "var(--text-main)",
                            border: isKotTableDropdownOpen
                              ? "1px solid var(--accent-amber)"
                              : "1px solid var(--border-subtle)",
                            fontSize: "0.8rem",
                            fontWeight: 800,
                            cursor: "pointer",
                            boxShadow: isKotTableDropdownOpen
                              ? "0 4px 12px color-mix(in srgb, var(--accent-amber) 25%, transparent)"
                              : "none",
                          }}
                        >
                          <Filter
                            size={15}
                            color={
                              isKotTableDropdownOpen
                                ? "#000000"
                                : "var(--accent-amber)"
                            }
                          />
                          <span>
                            {adminKotTableFilter === "takeaway"
                              ? "🥡 Takeaway"
                              : adminKotTableFilter === "all"
                                ? "All Orders"
                                : tables.find(
                                    (t) =>
                                      t.id === Number(adminKotTableFilter) ||
                                      t.name === adminKotTableFilter ||
                                      String(t.id) ===
                                        String(adminKotTableFilter),
                                  )?.name || "All Orders"}
                          </span>
                          <ChevronDown
                            size={15}
                            style={{
                              transform: isKotTableDropdownOpen
                                ? "rotate(180deg)"
                                : "rotate(0deg)",
                              transition: "transform 160ms ease",
                            }}
                          />
                        </button>

                        {isKotTableDropdownOpen && (
                          <>
                            {/* Backdrop to close dropdown on click outside */}
                            <div
                              onClick={() => setIsKotTableDropdownOpen(false)}
                              style={{
                                position: "fixed",
                                top: 0,
                                left: 0,
                                right: 0,
                                bottom: 0,
                                zIndex: 99,
                              }}
                            />

                            <div
                              style={{
                                position: "absolute",
                                top: "calc(100% + 8px)",
                                right: 0,
                                width: "280px",
                                maxHeight: "380px",
                                display: "flex",
                                flexDirection: "column",
                                background: "var(--bg-secondary)",
                                border: "1px solid var(--border-subtle)",
                                borderRadius: "10px",
                                boxShadow: "0 14px 32px rgba(0,0,0,0.35)",
                                zIndex: 100,
                                overflow: "hidden",
                              }}
                            >
                              {/* Header */}
                              <div
                                style={{
                                  padding: "0.5rem 0.65rem 0.45rem",
                                  borderBottom: "1px solid var(--border-subtle)",
                                  flexShrink: 0,
                                }}
                              >
                                <div
                                  style={{
                                    color: "var(--text-dim)",
                                    fontSize: "0.68rem",
                                    fontWeight: 800,
                                    textTransform: "uppercase",
                                    letterSpacing: "0.05em",
                                    marginBottom: "0.45rem",
                                  }}
                                >
                                  FILTER BY STATUS
                                </div>

                                {/* Status Filter Pills */}
                                <div
                                  style={{
                                    display: "flex",
                                    gap: "0.3rem",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  {[
                                    {
                                      id: "all",
                                      label: "All",
                                      count: tables.length,
                                      dot: null,
                                    },
                                    {
                                      id: "vacant",
                                      label: "Vacant",
                                      count: tables.filter(
                                        (t) =>
                                          (
                                            t.status || "vacant"
                                          ).toLowerCase() === "vacant",
                                      ).length,
                                      dot: "var(--status-vacant, #10b981)",
                                    },
                                    {
                                      id: "occupied",
                                      label: "Occupied",
                                      count: tables.filter(
                                        (t) =>
                                          (t.status || "").toLowerCase() ===
                                          "occupied",
                                      ).length,
                                      dot: "var(--status-occupied, var(--accent-amber))",
                                    },
                                    {
                                      id: "billed",
                                      label: "Billed",
                                      count: tables.filter(
                                        (t) =>
                                          (t.status || "").toLowerCase() ===
                                          "billed",
                                      ).length,
                                      dot: "var(--status-billed, #a855f7)",
                                    },
                                  ].map((sf) => {
                                    const isActive =
                                      kotTableStatusFilter === sf.id;
                                    return (
                                      <button
                                        key={sf.id}
                                        type="button"
                                        onClick={() =>
                                          setKotTableStatusFilter(sf.id)
                                        }
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "4px",
                                          padding: "0.25rem 0.55rem",
                                          borderRadius: "6px",
                                          fontSize: "0.7rem",
                                          fontWeight: isActive ? 800 : 600,
                                          background: isActive
                                            ? "color-mix(in srgb, var(--accent-amber) 20%, transparent)"
                                            : "var(--bg-tertiary)",
                                          color: isActive
                                            ? "var(--accent-amber-light)"
                                            : "var(--text-muted)",
                                          border: isActive
                                            ? "1px solid var(--accent-amber)"
                                            : "1px solid var(--border-subtle)",
                                          cursor: "pointer",
                                        }}
                                      >
                                        {sf.dot && (
                                          <span
                                            style={{
                                              width: "6px",
                                              height: "6px",
                                              borderRadius: "50%",
                                              backgroundColor: sf.dot,
                                              flexShrink: 0,
                                            }}
                                          />
                                        )}
                                        <span>{sf.label}</span>
                                        <span style={{ opacity: 0.7 }}>
                                          ({sf.count})
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Table List */}
                              <div
                                style={{
                                  overflowY: "auto",
                                  flex: 1,
                                  padding: "0.35rem",
                                }}
                              >
                                {/* All Active Orders Option */}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdminKotTableFilter("all");
                                    setIsKotTableDropdownOpen(false);
                                  }}
                                  style={{
                                    width: "100%",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "0.65rem",
                                    padding: "0.55rem 0.65rem",
                                    marginBottom: "2px",
                                    borderRadius: "7px",
                                    background:
                                      adminKotTableFilter === "all"
                                        ? "color-mix(in srgb, var(--accent-amber) 14%, transparent)"
                                        : "transparent",
                                    color: "var(--text-main)",
                                    border:
                                      adminKotTableFilter === "all"
                                        ? "1px solid color-mix(in srgb, var(--accent-amber) 50%, transparent)"
                                        : "1px solid transparent",
                                    cursor: "pointer",
                                    textAlign: "left",
                                  }}
                                  onMouseEnter={(e) => {
                                    if (adminKotTableFilter !== "all")
                                      e.currentTarget.style.background =
                                        "var(--bg-tertiary)";
                                  }}
                                  onMouseLeave={(e) => {
                                    if (adminKotTableFilter !== "all")
                                      e.currentTarget.style.background =
                                        "transparent";
                                  }}
                                >
                                  <span
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "0.55rem",
                                    }}
                                  >
                                    <span
                                      style={{
                                        width: "7px",
                                        height: "7px",
                                        borderRadius: "50%",
                                        background: "var(--accent-amber)",
                                        flexShrink: 0,
                                      }}
                                    />
                                    <span
                                      style={{
                                        fontWeight:
                                          adminKotTableFilter === "all"
                                            ? 800
                                            : 650,
                                      }}
                                    >
                                      All Active Orders
                                    </span>
                                  </span>
                                  <span
                                    style={{
                                      fontSize: "0.66rem",
                                      fontWeight: 800,
                                      textTransform: "uppercase",
                                      color:
                                        adminKotTableFilter === "all"
                                          ? "var(--accent-amber-light)"
                                          : "var(--text-dim)",
                                    }}
                                  >
                                    {adminKotTableFilter === "all"
                                      ? "CURRENT"
                                      : `${tablesWithOrders.length + allTakeawayKOTList.length} ACTIVE`}
                                  </span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdminKotTableFilter("takeaway");
                                    setIsKotTableDropdownOpen(false);
                                  }}
                                  style={{
                                    width: "100%",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "0.65rem",
                                    padding: "0.55rem 0.65rem",
                                    marginBottom: "2px",
                                    borderRadius: "7px",
                                    background:
                                      adminKotTableFilter === "takeaway"
                                        ? "color-mix(in srgb, var(--accent-amber) 18%, transparent)"
                                        : "transparent",
                                    color: "var(--text-main)",
                                    border:
                                      adminKotTableFilter === "takeaway"
                                        ? "1px solid color-mix(in srgb, var(--accent-amber) 50%, transparent)"
                                        : "1px solid transparent",
                                    cursor: "pointer",
                                    textAlign: "left",
                                  }}
                                  onMouseEnter={(e) => {
                                    if (adminKotTableFilter !== "takeaway")
                                      e.currentTarget.style.background =
                                        "var(--bg-tertiary)";
                                  }}
                                  onMouseLeave={(e) => {
                                    if (adminKotTableFilter !== "takeaway")
                                      e.currentTarget.style.background =
                                        "transparent";
                                  }}
                                >
                                  <span
                                    style={{
                                      display: "flex",
                                      alignItems: "center",
                                      gap: "0.55rem",
                                    }}
                                  >
                                    <span>🥡</span>
                                    <span
                                      style={{
                                        fontWeight:
                                          adminKotTableFilter === "takeaway"
                                            ? 800
                                            : 650,
                                      }}
                                    >
                                      Takeaway Orders
                                    </span>
                                  </span>
                                  <span
                                    style={{
                                      fontSize: "0.66rem",
                                      fontWeight: 800,
                                      textTransform: "uppercase",
                                      color:
                                        adminKotTableFilter === "takeaway"
                                          ? "var(--accent-amber)"
                                          : "var(--text-dim)",
                                    }}
                                  >
                                    {allTakeawayKOTList.length} ACTIVE
                                  </span>
                                </button>

                                {tables
                                  .filter((t) => {
                                    const status = (
                                      t.status || "vacant"
                                    ).toLowerCase();
                                    return (
                                      kotTableStatusFilter === "all" ||
                                      status === kotTableStatusFilter
                                    );
                                  })
                                  .map((t) => {
                                    const isCurrent =
                                      adminKotTableFilter === t.id ||
                                      adminKotTableFilter === t.name ||
                                      String(adminKotTableFilter) ===
                                        String(t.id);
                                    const status = (
                                      t.status || "vacant"
                                    ).toLowerCase();
                                    let statusDot =
                                      "var(--status-vacant, #10b981)";
                                    if (status === "occupied")
                                      statusDot =
                                        "var(--status-occupied, var(--accent-amber))";
                                    if (status === "billed")
                                      statusDot =
                                        "var(--status-billed, #a855f7)";

                                    return (
                                      <button
                                        key={t.id}
                                        type="button"
                                        onClick={() => {
                                          setAdminKotTableFilter(t.id);
                                          setIsKotTableDropdownOpen(false);
                                        }}
                                        style={{
                                          width: "100%",
                                          display: "flex",
                                          alignItems: "center",
                                          justifyContent: "space-between",
                                          gap: "0.65rem",
                                          padding: "0.55rem 0.65rem",
                                          marginBottom: "2px",
                                          borderRadius: "7px",
                                          background: isCurrent
                                            ? "color-mix(in srgb, var(--accent-amber) 14%, transparent)"
                                            : "transparent",
                                          color: "var(--text-main)",
                                          border: isCurrent
                                            ? "1px solid color-mix(in srgb, var(--accent-amber) 50%, transparent)"
                                            : "1px solid transparent",
                                          cursor: "pointer",
                                          textAlign: "left",
                                        }}
                                        onMouseEnter={(e) => {
                                          if (!isCurrent)
                                            e.currentTarget.style.background =
                                              "var(--bg-tertiary)";
                                        }}
                                        onMouseLeave={(e) => {
                                          if (!isCurrent)
                                            e.currentTarget.style.background =
                                              "transparent";
                                        }}
                                      >
                                        <span
                                          style={{
                                            display: "flex",
                                            alignItems: "center",
                                            gap: "0.55rem",
                                          }}
                                        >
                                          <span
                                            style={{
                                              width: "7px",
                                              height: "7px",
                                              borderRadius: "50%",
                                              background: statusDot,
                                              flexShrink: 0,
                                            }}
                                          />
                                          <span
                                            style={{
                                              fontWeight: isCurrent ? 800 : 650,
                                            }}
                                          >
                                            {t.name}
                                          </span>
                                        </span>
                                        <span
                                          style={{
                                            fontSize: "0.66rem",
                                            fontWeight: 800,
                                            textTransform: "uppercase",
                                            color: isCurrent
                                              ? "var(--accent-amber-light)"
                                              : status === "occupied"
                                                ? "var(--status-occupied, var(--accent-amber))"
                                                : status === "billed"
                                                  ? "var(--status-billed, #a855f7)"
                                                  : "var(--text-dim)",
                                          }}
                                        >
                                          {isCurrent
                                            ? "CURRENT"
                                            : t.status || "VACANT"}
                                        </span>
                                      </button>
                                    );
                                  })}

                                {/* Empty state when filter yields nothing */}
                                {tables.filter((t) => {
                                  const status = (
                                    t.status || "vacant"
                                  ).toLowerCase();
                                  return (
                                    kotTableStatusFilter === "all" ||
                                    status === kotTableStatusFilter
                                  );
                                }).length === 0 && (
                                  <div
                                    style={{
                                      textAlign: "center",
                                      padding: "1rem",
                                      color: "var(--text-dim)",
                                      fontSize: "0.75rem",
                                    }}
                                  >
                                    No {kotTableStatusFilter} tables found
                                  </div>
                                )}
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                    </div>

                    {/* Table & Takeaway KOT Cards */}
                    {(() => {
                      const kotDisplayTables = (() => {
                        if (adminKotStation === "takeaway") {
                          return allTakeawayKOTList;
                        }
                        const dineInList = tables.filter((t) => {
                          if (adminKotTableFilter !== "all" && adminKotTableFilter !== "takeaway") {
                            return (
                              t.id === Number(adminKotTableFilter) ||
                              t.name === adminKotTableFilter
                            );
                          }
                          const foodItems = (Array.isArray(t.items) ? t.items : []).filter(
                            (i) => i && i.status !== "cancelled" && i.kotStatus !== "cancelled" && !isDrinkItem(i)
                          );
                          return foodItems.length > 0;
                        });

                        return dineInList;
                      })();

                      const activeKotModalTable = selectedKotModalTable
                        ? (selectedKotModalTable.isTakeaway
                            ? selectedKotModalTable
                            : (tables.find(
                                (t) => String(t.id) === String(selectedKotModalTable.id)
                              ) || selectedKotModalTable))
                        : null;

                      if (kotDisplayTables.length === 0) {
                        return (
                          <div
                            style={{
                              textAlign: "center",
                              padding: "3.5rem 1rem",
                              color: "var(--text-dim)",
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: "0.75rem",
                            }}
                          >
                            <ChefHat size={38} color="var(--accent-amber)" />
                            <h4
                              style={{
                                fontSize: "1.1rem",
                                fontWeight: 700,
                                color: "var(--text-main)",
                              }}
                            >
                              {adminKotTableFilter !== "all"
                                ? (adminKotTableFilter === "takeaway" ? "No Active Takeaway Orders" : `No Active Orders for Table ${adminKotTableFilter}`)
                                : (adminKotStation === "takeaway" ? "No Active Takeaway Orders in Kitchen" : "No Active Kitchen Tickets")}
                            </h4>
                            <p
                              style={{
                                fontSize: "0.82rem",
                                color: "var(--text-muted)",
                              }}
                            >
                              {adminKotStation === "takeaway"
                                ? "Paid takeaway orders sent to the kitchen will appear here live."
                                : "Orders dispatched from dining tables and takeaway counters will appear here live."}
                            </p>
                          </div>
                        );
                      }

                      return (
                        <>
                          {/* Compact Cards Grid matching Image 2 UI */}
                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                adminKotTableFilter !== "all"
                                  ? "minmax(235px, 320px)"
                                  : "repeat(auto-fill, minmax(235px, 1fr))",
                              gap: "0.65rem",
                              justifyContent:
                                adminKotTableFilter !== "all" ? "center" : "stretch",
                              alignItems: "stretch",
                            }}
                          >
                            {kotDisplayTables.map((tbl) => {
                              const isTakeaway = Boolean(tbl.isTakeaway) || String(tbl.orderType).toLowerCase() === "takeaway" || String(tbl.id).startsWith("takeaway-");
                              const items = Array.isArray(tbl.items) ? tbl.items : [];
                              const activeItems = items.filter(
                                (i) => i && i.status !== "cancelled" && i.kotStatus !== "cancelled" && !isDrinkItem(i)
                              );
                              const totalItemsCount = activeItems.reduce(
                                (sum, item) => sum + (Number(item?.quantity) || 1),
                                0
                              );
                              const allCompleted =
                                activeItems.length > 0 &&
                                activeItems.every(
                                  (i) =>
                                    i.kotStatus === "served" ||
                                    i.kotStatus === "ready" ||
                                    i.kotStatus === "completed"
                                );
                              const isCooking = activeItems.some((i) => i.kotStatus === "cooking");

                              const cardBorderColor = allCompleted
                                ? "#10b981"
                                : isCooking
                                  ? "var(--accent-saffron)"
                                  : "color-mix(in srgb, var(--accent-amber) 70%, transparent)";

                              const cardShadow = allCompleted
                                ? "0 4px 16px rgba(16, 185, 129, 0.2)"
                                : isCooking
                                  ? "0 4px 16px color-mix(in srgb, var(--accent-saffron) 20%, transparent)"
                                  : "0 4px 14px color-mix(in srgb, var(--accent-amber) 16%, transparent)";

                              const statusDot = allCompleted
                                ? "var(--status-vacant, #10b981)"
                                : isCooking
                                  ? "var(--accent-saffron, var(--accent-saffron))"
                                  : "var(--status-occupied, var(--accent-amber))";

                              const statusBadge = allCompleted
                                ? { text: isTakeaway ? "🔔 Ready for Pickup" : "🔔 Ready to Serve", color: "#10b981", bg: "rgba(16, 185, 129, 0.15)", border: "rgba(16, 185, 129, 0.3)" }
                                : isCooking
                                  ? { text: "🔥 In Preparation", color: "var(--accent-saffron)", bg: "color-mix(in srgb, var(--accent-saffron) 15%, transparent)", border: "color-mix(in srgb, var(--accent-saffron) 30%, transparent)" }
                                  : { text: "📥 Order Received", color: "var(--accent-amber)", bg: "color-mix(in srgb, var(--accent-amber) 15%, transparent)", border: "color-mix(in srgb, var(--accent-amber) 30%, transparent)" };

                              const firstItem = activeItems[0];
                              const moreCount = activeItems.length - 1;

                              const tableNum = tbl.tableNumberNumeric || tbl.tableNumber || getTableSortNumber(tbl) || tbl.id;
                              const tableNameDisplay = tbl.tableName || tbl.name || (isTakeaway ? `Takeaway #${tbl.orderNumber || tableNum}` : `Table ${tableNum}`);

                              return (
                                <div
                                  key={tbl.id}
                                  onClick={() => setSelectedKotModalTable(tbl)}
                                  title="Click to view ordered items and cook actions"
                                  style={{
                                    background: "var(--bg-secondary)",
                                    borderRadius: "var(--radius-md, 10px)",
                                    border: `1.5px solid ${cardBorderColor}`,
                                    padding: "0.55rem 0.65rem",
                                    position: "relative",
                                    cursor: "pointer",
                                    transition: "all 0.18s ease",
                                    boxShadow: cardShadow,
                                    display: "flex",
                                    flexDirection: "column",
                                    justifyContent: "space-between",
                                    gap: "0.32rem",
                                    boxSizing: "border-box",
                                  }}
                                  onMouseEnter={(e) => {
                                    e.currentTarget.style.transform = "translateY(-2px)";
                                    e.currentTarget.style.boxShadow = "0 6px 18px rgba(0,0,0,0.3)";
                                    e.currentTarget.style.borderColor = "var(--accent-amber)";
                                  }}
                                  onMouseLeave={(e) => {
                                    e.currentTarget.style.transform = "translateY(0)";
                                    e.currentTarget.style.boxShadow = cardShadow;
                                    e.currentTarget.style.borderColor = cardBorderColor;
                                  }}
                                >
                                  <div>
                                    {/* Row 1: T{num} badge + Table Name + Status Dot */}
                                    <div
                                      style={{
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: "0.3rem",
                                        marginBottom: "0.25rem",
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "0.35rem",
                                          minWidth: 0,
                                          flex: 1,
                                        }}
                                      >
                                        <span
                                          style={{
                                            background: isTakeaway
                                              ? "var(--accent-amber)"
                                              : (allCompleted
                                                  ? "var(--status-vacant, #10b981)"
                                                  : "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))"),
                                            color: "#ffffff",
                                            fontWeight: 900,
                                            fontSize: "0.74rem",
                                            padding: "2px 6px",
                                            borderRadius: "4px",
                                            letterSpacing: "0.03em",
                                            flexShrink: 0,
                                          }}
                                        >
                                          {isTakeaway ? "🥡 TAKEAWAY" : `T${tableNum}`}
                                        </span>
                                        <h3
                                          style={{
                                            fontSize: "0.98rem",
                                            fontWeight: 900,
                                            color: "var(--text-main)",
                                            margin: 0,
                                            lineHeight: 1.1,
                                            letterSpacing: "-0.02em",
                                            whiteSpace: "nowrap",
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                          }}
                                        >
                                          {tableNameDisplay}
                                        </h3>
                                      </div>
                                      <span
                                        style={{
                                          width: "9px",
                                          height: "9px",
                                          borderRadius: "50%",
                                          background: statusDot,
                                          boxShadow: `0 0 6px ${statusDot}`,
                                          display: "inline-block",
                                          flexShrink: 0,
                                        }}
                                      />
                                    </div>

                                    {/* Row 2: Section & Server */}
                                    <div
                                      style={{
                                        fontSize: "0.66rem",
                                        color: "var(--text-dim)",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: "0.4rem",
                                        paddingBottom: "0.28rem",
                                        borderBottom: "1px solid var(--border-subtle)",
                                        marginBottom: "0.28rem",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                      }}
                                    >
                                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                                        {isTakeaway ? "🥡 Pickup Counter" : (tbl.section || "Main Hall")}
                                      </span>
                                      <span style={{ flexShrink: 0 }}>
                                        {isTakeaway ? `Customer: ${tbl.customer || "Walk-in"}` : `Server: ${tbl.server || "Staff"}`}
                                      </span>
                                    </div>

                                    {/* Row 3: Status Badge Pill */}
                                    <div
                                      style={{
                                        padding: "0.2rem 0.45rem",
                                        borderRadius: "6px",
                                        background: statusBadge.bg,
                                        border: `1px solid ${statusBadge.border}`,
                                        color: statusBadge.color,
                                        fontSize: "0.66rem",
                                        fontWeight: 800,
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "space-between",
                                        gap: "0.35rem",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        marginBottom: "0.28rem",
                                      }}
                                    >
                                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{statusBadge.text}</span>
                                      <span style={{ fontSize: "0.64rem", opacity: 0.9, fontWeight: 700, flexShrink: 0 }}>
                                        {tbl.orderTime ? formatDisplayTime(tbl.orderTime) : "Just Now"}
                                      </span>
                                    </div>

                                    {/* Row 4: Items Preview Box (compact single-line summary) */}
                                    <div
                                      style={{
                                        background: "var(--bg-primary)",
                                        border: "1px solid var(--border-subtle)",
                                        borderRadius: "6px",
                                        padding: "0.35rem 0.5rem",
                                        fontSize: "0.68rem",
                                        display: "flex",
                                        flexDirection: "column",
                                        gap: "0.14rem",
                                      }}
                                    >
                                      <div
                                        style={{
                                          display: "flex",
                                          justifyContent: "space-between",
                                          alignItems: "center",
                                          fontWeight: 800,
                                          color: "var(--accent-amber-light, var(--accent-amber))",
                                          fontSize: "0.7rem",
                                          whiteSpace: "nowrap",
                                        }}
                                      >
                                        <span>Items ({totalItemsCount}):</span>
                                        <span style={{ fontSize: "0.66rem", color: "var(--text-muted)" }}>
                                          {activeItems.length} {activeItems.length === 1 ? "dish" : "dishes"}
                                        </span>
                                      </div>

                                      {firstItem ? (
                                        <div
                                          title={moreCount > 0 ? `${firstItem.quantity || 1}x ${firstItem.name} (+${moreCount} more)` : `${firstItem.quantity || 1}x ${firstItem.name}`}
                                          style={{
                                            color: "var(--text-main)",
                                            fontWeight: 600,
                                            fontSize: "0.68rem",
                                            whiteSpace: "nowrap",
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                          }}
                                        >
                                          {firstItem.quantity || 1}x {firstItem.name}
                                          {moreCount > 0 ? ` (+${moreCount} more)` : ""}
                                        </div>
                                      ) : (
                                        <div style={{ color: "var(--text-muted)", fontSize: "0.68rem" }}>
                                          No active items
                                        </div>
                                      )}
                                    </div>
                                  </div>

                                  {/* Row 5: Compact Side-by-Side Action Buttons */}
                                  <div
                                    style={{
                                      display: "grid",
                                      gridTemplateColumns: "minmax(0, 1.42fr) minmax(0, 1fr)",
                                      gap: "0.3rem",
                                      marginTop: "0.1rem",
                                    }}
                                  >
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedKotModalTable(tbl);
                                      }}
                                      style={{
                                        width: "100%",
                                        minWidth: 0,
                                        minHeight: "28px",
                                        padding: "0.32rem 0.3rem",
                                        borderRadius: "6px",
                                        background: allCompleted
                                          ? "rgba(16, 185, 129, 0.15)"
                                          : "linear-gradient(135deg, color-mix(in srgb, var(--accent-amber) 20%, transparent), color-mix(in srgb, var(--accent-saffron) 20%, transparent))",
                                        border: allCompleted
                                          ? "1px solid rgba(16, 185, 129, 0.4)"
                                          : "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                                        color: allCompleted ? "#10b981" : "var(--accent-amber-light, var(--accent-amber))",
                                        fontWeight: 800,
                                        fontSize: "0.66rem",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: "0.25rem",
                                        transition: "all 0.15s ease",
                                      }}
                                      title="View Items / Cook"
                                    >
                                      <ChefHat size={11} style={{ flexShrink: 0 }} />
                                      <span>View Items / Cook</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleViewOrderDetails(tbl);
                                      }}
                                      style={{
                                        width: "100%",
                                        minWidth: 0,
                                        minHeight: "28px",
                                        padding: "0.32rem 0.3rem",
                                        borderRadius: "6px",
                                        background: "var(--bg-tertiary)",
                                        border: "1px solid var(--border-focus)",
                                        color: "var(--text-main)",
                                        fontWeight: 750,
                                        fontSize: "0.66rem",
                                        whiteSpace: "nowrap",
                                        overflow: "hidden",
                                        textOverflow: "ellipsis",
                                        cursor: "pointer",
                                        display: "flex",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: "0.25rem",
                                      }}
                                      title="View API order details"
                                    >
                                      <Eye size={11} style={{ flexShrink: 0 }} />
                                      <span>View Order</span>
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>

                          {/* ================= POPUP MODAL: ITEMS TO COOK ================= */}
                          {activeKotModalTable && (
                            <div
                              onClick={() => setSelectedKotModalTable(null)}
                              style={{
                                position: "fixed",
                                inset: 0,
                                background: "var(--modal-overlay, rgba(0,0,0,0.75))",
                                backdropFilter: "blur(8px)",
                                WebkitBackdropFilter: "blur(8px)",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                zIndex: 9999,
                                padding: "1rem",
                                animation: "fadeIn 0.15s ease",
                              }}
                            >
                              <div
                                onClick={(e) => e.stopPropagation()}
                                style={{
                                  background: "var(--bg-secondary, #131d31)",
                                  border: "1.5px solid var(--accent-amber, var(--accent-amber))",
                                  boxShadow:
                                    "0 25px 60px rgba(0,0,0,0.85), 0 0 30px color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                                  borderRadius: "14px",
                                  width: "100%",
                                  maxWidth: "520px",
                                  maxHeight: "90vh",
                                  overflow: "hidden",
                                  display: "flex",
                                  flexDirection: "column",
                                }}
                              >
                                {/* Modal Header */}
                                <div
                                  style={{
                                    padding: "0.85rem 1.15rem",
                                    background: "var(--bg-primary, #0b1120)",
                                    borderBottom: "1px solid var(--border-subtle)",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    gap: "0.75rem",
                                  }}
                                >
                                  <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                                    <div
                                      style={{
                                        background: activeKotModalTable.isTakeaway
                                          ? "var(--accent-amber)"
                                          : "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                                        color: "#ffffff",
                                        padding: "0.3rem 0.65rem",
                                        borderRadius: "7px",
                                        fontWeight: 900,
                                        fontSize: "0.95rem",
                                      }}
                                    >
                                      {activeKotModalTable.isTakeaway
                                        ? "🥡 TAKEOUT"
                                        : `T${activeKotModalTable.tableNumberNumeric || activeKotModalTable.tableNumber || getTableSortNumber(activeKotModalTable) || activeKotModalTable.id}`}
                                    </div>
                                    <div>
                                      <h3
                                        style={{
                                          fontSize: "1.1rem",
                                          fontWeight: 900,
                                          color: "var(--text-main)",
                                          margin: 0,
                                          lineHeight: 1.2,
                                        }}
                                      >
                                        {activeKotModalTable.name} — Items to Cook
                                      </h3>
                                      <div style={{ fontSize: "0.74rem", color: "var(--text-muted)", marginTop: "2px" }}>
                                        {activeKotModalTable.isTakeaway
                                          ? `🥡 Pickup Counter • Customer: ${activeKotModalTable.customer || "Takeaway Customer"} • Ordered: ${formatDisplayTime(activeKotModalTable.orderTime) || "Just Now"}`
                                          : `${activeKotModalTable.section || "Main Hall"} • Server: ${activeKotModalTable.server || "Staff"} • Ordered: ${formatDisplayTime(activeKotModalTable.orderTime) || "Just Now"}`}
                                      </div>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setSelectedKotModalTable(null)}
                                    style={{
                                      background: "transparent",
                                      border: "none",
                                      color: "var(--text-muted)",
                                      cursor: "pointer",
                                      padding: "4px",
                                      borderRadius: "6px",
                                      display: "flex",
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                    title="Close"
                                  >
                                    <X size={20} />
                                  </button>
                                </div>

                                {/* Items List Body: Separated Kitchen & Bar Sections */}
                                <div
                                  style={{
                                    padding: "1rem 1.15rem",
                                    display: "flex",
                                    flexDirection: "column",
                                    gap: "1.1rem",
                                    overflowY: "auto",
                                    flex: 1,
                                    maxHeight: "60vh",
                                  }}
                                >
                                  {(() => {
                                    const allItems = activeKotModalTable.items || [];
                                    const foodItems = allItems.filter((i) => !isDrinkItem(i));
                                    const drinkItems = allItems.filter((i) => isDrinkItem(i));

                                    return (
                                      <>
                                        {/* SECTION 1: KITCHEN ORDER TICKET (KOT) */}
                                        {foodItems.length > 0 && (
                                          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                                            <div
                                              style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                padding: "0.4rem 0.65rem",
                                                background: "color-mix(in srgb, var(--accent-amber) 10%, transparent)",
                                                border: "1px solid color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                                                borderRadius: "7px",
                                              }}
                                            >
                                              <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                                                <ChefHat size={15} color="var(--accent-amber)" />
                                                <span style={{ fontWeight: 800, fontSize: "0.82rem", color: "var(--accent-amber)", letterSpacing: "0.02em" }}>
                                                  🍳 KITCHEN KOT ({activeKotModalTable.kitchenKotNumber || (activeKotModalTable.kotId ? `KOT-${activeKotModalTable.kotId}` : "KOT")})
                                                </span>
                                              </div>
                                              <span style={{ fontSize: "0.72rem", color: "var(--text-dim)", fontWeight: 700 }}>
                                                {foodItems.length} Food Dishes
                                              </span>
                                            </div>

                                            {foodItems.map((item, idx) => {
                                              const isReady = item.kotStatus === "ready" || item.kotStatus === "served" || item.kotStatus === "completed";
                                              const isCooking = item.kotStatus === "cooking";

                                              return (
                                                <div
                                                  key={`food-${idx}`}
                                                  style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    padding: "0.55rem 0.75rem",
                                                    borderRadius: "8px",
                                                    background: "var(--bg-primary, #0b1120)",
                                                    border: isReady
                                                      ? "1px solid rgba(16, 185, 129, 0.4)"
                                                      : isCooking
                                                        ? "1px solid color-mix(in srgb, var(--accent-saffron) 40%, transparent)"
                                                        : "1px solid var(--border-subtle)",
                                                    gap: "0.75rem",
                                                  }}
                                                >
                                                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0, flex: 1 }}>
                                                    <span
                                                      style={{
                                                        background: "color-mix(in srgb, var(--accent-amber) 16%, transparent)",
                                                        border: "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                                                        color: "var(--accent-amber-light, var(--accent-amber))",
                                                        padding: "2px 7px",
                                                        borderRadius: "5px",
                                                        fontWeight: 800,
                                                        fontSize: "0.8rem",
                                                        flexShrink: 0,
                                                      }}
                                                    >
                                                      {item.quantity || 1}x
                                                    </span>
                                                    <div style={{ minWidth: 0, flex: 1 }}>
                                                      <div
                                                        style={{
                                                          fontSize: "0.9rem",
                                                          fontWeight: 700,
                                                          color: "var(--text-main)",
                                                          textTransform: "capitalize",
                                                          whiteSpace: "nowrap",
                                                          overflow: "hidden",
                                                          textOverflow: "ellipsis",
                                                        }}
                                                        title={item.name}
                                                      >
                                                        {item.name}
                                                      </div>
                                                      {item.notes && (
                                                        <div style={{ fontSize: "0.7rem", color: "var(--danger, #ef4444)", fontWeight: 600, marginTop: "2px" }}>
                                                          Note: {item.notes}
                                                        </div>
                                                      )}
                                                    </div>
                                                  </div>

                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      if (onUpdateItemKotStatus) {
                                                        const nextStatus = isReady ? "cooking" : "ready";
                                                        onUpdateItemKotStatus(activeKotModalTable.id, nextStatus, item.id);
                                                      }
                                                    }}
                                                    title="Click to toggle food cooking status"
                                                    style={{
                                                      fontSize: "0.68rem",
                                                      fontWeight: 800,
                                                      letterSpacing: "0.04em",
                                                      textTransform: "uppercase",
                                                      padding: "4px 9px",
                                                      borderRadius: "6px",
                                                      flexShrink: 0,
                                                      cursor: onUpdateItemKotStatus ? "pointer" : "default",
                                                      background: isReady ? "rgba(16, 185, 129, 0.18)" : isCooking ? "color-mix(in srgb, var(--accent-saffron) 18%, transparent)" : "color-mix(in srgb, var(--accent-amber) 18%, transparent)",
                                                      border: isReady ? "1px solid rgba(16, 185, 129, 0.4)" : isCooking ? "1px solid color-mix(in srgb, var(--accent-saffron) 40%, transparent)" : "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                                                      color: isReady ? "#10b981" : isCooking ? "var(--accent-saffron)" : "var(--accent-amber)",
                                                      transition: "all 0.15s ease",
                                                    }}
                                                  >
                                                    {isReady ? "✓ READY" : isCooking ? "🔥 COOKING" : "📥 RECEIVED"}
                                                  </button>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}

                                        {/* SECTION 2: BAR ORDER TICKET (BOT) */}
                                        {drinkItems.length > 0 && (
                                          <div style={{ display: "flex", flexDirection: "column", gap: "0.5rem" }}>
                                            <div
                                              style={{
                                                display: "flex",
                                                alignItems: "center",
                                                justifyContent: "space-between",
                                                padding: "0.4rem 0.65rem",
                                                background: "rgba(56, 189, 248, 0.1)",
                                                border: "1px solid rgba(56, 189, 248, 0.25)",
                                                borderRadius: "7px",
                                              }}
                                            >
                                              <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                                                <Wine size={15} color="#38bdf8" />
                                                <span style={{ fontWeight: 800, fontSize: "0.82rem", color: "#38bdf8", letterSpacing: "0.02em" }}>
                                                  🍸 BAR BOT ({activeKotModalTable.barBotNumber || (activeKotModalTable.botId ? `BOT-${activeKotModalTable.botId}` : "BOT")})
                                                </span>
                                              </div>
                                              <span style={{ fontSize: "0.72rem", color: "var(--text-dim)", fontWeight: 700 }}>
                                                {drinkItems.length} Drinks
                                              </span>
                                            </div>

                                            {drinkItems.map((item, idx) => {
                                              const isReady = item.kotStatus === "ready" || item.kotStatus === "served" || item.kotStatus === "completed";
                                              const isMixing = item.kotStatus === "cooking" || item.kotStatus === "mixing";

                                              return (
                                                <div
                                                  key={`drink-${idx}`}
                                                  style={{
                                                    display: "flex",
                                                    justifyContent: "space-between",
                                                    alignItems: "center",
                                                    padding: "0.55rem 0.75rem",
                                                    borderRadius: "8px",
                                                    background: "var(--bg-primary, #0b1120)",
                                                    border: isReady
                                                      ? "1px solid rgba(16, 185, 129, 0.4)"
                                                      : isMixing
                                                        ? "1px solid rgba(56, 189, 248, 0.4)"
                                                        : "1px solid var(--border-subtle)",
                                                    gap: "0.75rem",
                                                  }}
                                                >
                                                  <div style={{ display: "flex", alignItems: "center", gap: "0.65rem", minWidth: 0, flex: 1 }}>
                                                    <span
                                                      style={{
                                                        background: "rgba(56, 189, 248, 0.16)",
                                                        border: "1px solid rgba(56, 189, 248, 0.4)",
                                                        color: "#38bdf8",
                                                        padding: "2px 7px",
                                                        borderRadius: "5px",
                                                        fontWeight: 800,
                                                        fontSize: "0.8rem",
                                                        flexShrink: 0,
                                                      }}
                                                    >
                                                      {item.quantity || 1}x
                                                    </span>
                                                    <div style={{ minWidth: 0, flex: 1 }}>
                                                      <div
                                                        style={{
                                                          fontSize: "0.9rem",
                                                          fontWeight: 700,
                                                          color: "var(--text-main)",
                                                          textTransform: "capitalize",
                                                          whiteSpace: "nowrap",
                                                          overflow: "hidden",
                                                          textOverflow: "ellipsis",
                                                        }}
                                                        title={item.name}
                                                      >
                                                        {item.name}
                                                      </div>
                                                      {item.notes && (
                                                        <div style={{ fontSize: "0.7rem", color: "var(--danger, #ef4444)", fontWeight: 600, marginTop: "2px" }}>
                                                          Note: {item.notes}
                                                        </div>
                                                      )}
                                                    </div>
                                                  </div>

                                                  <button
                                                    type="button"
                                                    onClick={() => {
                                                      if (onUpdateItemKotStatus) {
                                                        const nextStatus = isReady ? "cooking" : "ready";
                                                        onUpdateItemKotStatus(activeKotModalTable.id, nextStatus, item.id);
                                                      }
                                                    }}
                                                    title="Click to toggle drink mixing status"
                                                    style={{
                                                      fontSize: "0.68rem",
                                                      fontWeight: 800,
                                                      letterSpacing: "0.04em",
                                                      textTransform: "uppercase",
                                                      padding: "4px 9px",
                                                      borderRadius: "6px",
                                                      flexShrink: 0,
                                                      cursor: onUpdateItemKotStatus ? "pointer" : "default",
                                                      background: isReady ? "rgba(16, 185, 129, 0.18)" : isMixing ? "rgba(56, 189, 248, 0.18)" : "rgba(100, 116, 139, 0.18)",
                                                      border: isReady ? "1px solid rgba(16, 185, 129, 0.4)" : isMixing ? "1px solid rgba(56, 189, 248, 0.4)" : "1px solid rgba(100, 116, 139, 0.4)",
                                                      color: isReady ? "#10b981" : isMixing ? "#38bdf8" : "#94a3b8",
                                                      transition: "all 0.15s ease",
                                                    }}
                                                  >
                                                    {isReady ? "✓ READY" : isMixing ? "🍸 MIXING" : "📥 QUEUED"}
                                                  </button>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        )}

                                        {foodItems.length === 0 && drinkItems.length === 0 && (
                                          <p style={{ fontSize: "0.82rem", color: "var(--text-muted)", textAlign: "center", margin: "2rem auto" }}>
                                            No items currently ordered for this table.
                                          </p>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>

                                {/* Modal Footer with Department-Specific Actions */}
                                <div
                                  style={{
                                    padding: "0.85rem 1.15rem",
                                    background: "var(--bg-primary, #0b1120)",
                                    borderTop: "1px solid var(--border-subtle)",
                                    display: "flex",
                                    gap: "0.6rem",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    flexWrap: "wrap",
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setSelectedKotModalTable(null)}
                                    style={{
                                      padding: "0.55rem 1rem",
                                      borderRadius: "7px",
                                      background: "var(--bg-tertiary)",
                                      border: "1px solid var(--border-subtle)",
                                      color: "var(--text-main)",
                                      fontWeight: 700,
                                      fontSize: "0.82rem",
                                      cursor: "pointer",
                                    }}
                                  >
                                    Close
                                  </button>

                                  <div style={{ display: "flex", gap: "0.5rem", flex: 1, justifyContent: "flex-end", flexWrap: "wrap" }}>
                                    {activeKotModalTable.items && activeKotModalTable.items.some((i) => !isDrinkItem(i)) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (onCompleteTableKot) {
                                            onCompleteTableKot(activeKotModalTable.id);
                                          }
                                        }}
                                        style={{
                                          padding: "0.55rem 0.9rem",
                                          borderRadius: "7px",
                                          background: "linear-gradient(135deg, var(--accent-amber), var(--accent-amber))",
                                          border: "none",
                                          color: "#ffffff",
                                          fontWeight: 800,
                                          fontSize: "0.8rem",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "0.35rem",
                                          boxShadow: "0 3px 10px color-mix(in srgb, var(--accent-amber) 25%, transparent)",
                                        }}
                                        title="Mark only kitchen food items as ready"
                                      >
                                        <ChefHat size={14} />
                                        <span>{activeKotModalTable.isTakeaway ? "Mark Ready for Pickup" : "Mark Food Ready"}</span>
                                      </button>
                                    )}

                                    {activeKotModalTable.items && activeKotModalTable.items.some((i) => isDrinkItem(i)) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (onUpdateItemKotStatus) {
                                            (activeKotModalTable.items || [])
                                              .filter((i) => isDrinkItem(i))
                                              .forEach((drink) => {
                                                onUpdateItemKotStatus(activeKotModalTable.id, "ready", drink.id);
                                              });
                                          }
                                        }}
                                        style={{
                                          padding: "0.55rem 0.9rem",
                                          borderRadius: "7px",
                                          background: "linear-gradient(135deg, #0284c7, #0369a1)",
                                          border: "none",
                                          color: "#ffffff",
                                          fontWeight: 800,
                                          fontSize: "0.8rem",
                                          cursor: "pointer",
                                          display: "flex",
                                          alignItems: "center",
                                          gap: "0.35rem",
                                          boxShadow: "0 3px 10px rgba(2, 132, 199, 0.25)",
                                        }}
                                        title="Mark only bar drink items as ready"
                                      >
                                        <Wine size={14} />
                                        <span>Mark Drinks Ready</span>
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      );
                    })()}
                    </>
                  )}
                  </div>
                )}

                {orderDetailsTarget && (
                  <div
                    onClick={() => setOrderDetailsTarget(null)}
                    style={{ position: "fixed", inset: 0, zIndex: 10020, background: "var(--modal-overlay, rgba(0,0,0,0.72))", backdropFilter: "blur(6px)", display: "flex", alignItems: "center", justifyContent: "center", padding: "1rem" }}
                  >
                    <section
                      role="dialog"
                      aria-modal="true"
                      aria-label="Order details"
                      onClick={(event) => event.stopPropagation()}
                      style={{ width: "min(100%, 620px)", maxHeight: "90vh", overflow: "hidden", display: "flex", flexDirection: "column", background: "var(--bg-secondary)", border: "1.5px solid var(--accent-amber)", borderRadius: "14px", boxShadow: "0 25px 60px rgba(0,0,0,0.65)" }}
                    >
                      <header style={{ padding: "0.9rem 1.1rem", borderBottom: "1px solid var(--border-subtle)", display: "flex", justifyContent: "space-between", alignItems: "center", gap: "1rem" }}>
                        <div>
                          <h3 style={{ margin: 0, color: "var(--text-main)", fontSize: "1.05rem", fontWeight: 850 }}>Order Details</h3>
                          <div style={{ marginTop: "0.25rem", color: "var(--text-muted)", fontSize: "0.78rem" }}>
                            T{orderDetails?.tableNumber ?? orderDetails?.TableNumber ?? orderDetailsTarget.table?.tableNumberNumeric ?? orderDetailsTarget.table?.tableNumber ?? orderDetailsTarget.table?.id} · {orderDetails?.tableName ?? orderDetails?.TableName ?? orderDetailsTarget.table?.tableName ?? orderDetailsTarget.table?.name ?? ""}
                          </div>
                        </div>
                        <button type="button" onClick={() => setOrderDetailsTarget(null)} aria-label="Close order details" style={{ border: 0, background: "transparent", color: "var(--text-muted)", cursor: "pointer", padding: "0.25rem" }}><X size={20} /></button>
                      </header>
                      <div style={{ padding: "1rem 1.1rem", overflowY: "auto", display: "flex", flexDirection: "column", gap: "0.85rem" }}>
                        {orderDetailsLoading ? (
                          <div role="status" style={{ padding: "2rem 1rem", textAlign: "center", color: "var(--text-muted)" }}>Loading order details…</div>
                        ) : orderDetailsError ? (
                          <div role="alert" style={{ padding: "1rem", borderRadius: "8px", color: "#fca5a5", background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.25)" }}>{orderDetailsError}</div>
                        ) : orderDetails ? (() => {
                          const order = orderDetails;
                          const items = Array.isArray(order.items) ? order.items : Array.isArray(order.Items) ? order.Items : [];
                          const dateValue = order.createdAt ?? order.CreatedAt ?? order.orderTime ?? order.OrderTime;
                          const dateText = dateValue ? new Date(dateValue).toLocaleString() : "—";
                          const value = (...keys) => keys.map((key) => order[key]).find((item) => item !== undefined && item !== null && item !== "");
                          const metadata = [
                            ["Order ID", value("orderId", "OrderId", "id", "Id") ?? orderDetailsTarget.orderId ?? "—"],
                            ["Date & time", dateText],
                            ["Status", value("status", "Status", "orderStatus", "OrderStatus") ?? "—"],
                            ["Assigned server", value("serverName", "ServerName", "assignedServerName", "AssignedServerName", "waiterName", "WaiterName") ?? orderDetailsTarget.table?.server ?? "—"],
                          ];
                          return (
                            <>
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: "0.6rem" }}>
                                {metadata.map(([label, content]) => <div key={label} style={{ padding: "0.65rem 0.75rem", borderRadius: "8px", background: "var(--bg-tertiary)", minWidth: 0 }}><div style={{ color: "var(--text-muted)", fontSize: "0.7rem", marginBottom: "0.2rem" }}>{label}</div><div style={{ color: "var(--text-main)", fontSize: "0.82rem", fontWeight: 700, overflowWrap: "anywhere" }}>{content}</div></div>)}
                              </div>
                              <div style={{ border: "1px solid var(--border-subtle)", borderRadius: "9px", overflow: "hidden" }}>
                                <div style={{ padding: "0.65rem 0.75rem", background: "var(--bg-tertiary)", color: "var(--text-main)", fontWeight: 800, fontSize: "0.8rem" }}>Ordered Items</div>
                                {items.length ? items.map((item, index) => {
                                  const quantity = Number(item.quantity ?? item.Quantity) || 0;
                                  const price = Number(item.price ?? item.unitPrice ?? item.Price ?? item.UnitPrice);
                                  return <div key={item.orderItemId ?? item.OrderItemId ?? item.id ?? item.Id ?? index} style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto auto", gap: "0.8rem", padding: "0.65rem 0.75rem", borderTop: "1px solid var(--border-subtle)", color: "var(--text-main)", fontSize: "0.8rem" }}><span>{item.name ?? item.Name ?? item.dishName ?? item.DishName ?? "Menu item"}</span><span>× {quantity}</span><span>{Number.isFinite(price) ? formatCurrency(price) : "—"}</span></div>;
                                }) : <div style={{ padding: "1rem", color: "var(--text-muted)", textAlign: "center", fontSize: "0.8rem" }}>No order items were returned by the API.</div>}
                              </div>
                              {(() => {
                                const totals = [["Subtotal", value("subtotal", "Subtotal")], ["Tax", value("taxAmount", "TaxAmount", "tax", "Tax")], ["Total", value("totalAmount", "TotalAmount", "grandTotal", "GrandTotal", "total", "Total")]].filter(([, amount]) => amount !== undefined && amount !== null);
                                return totals.length ? <div style={{ display: "flex", flexDirection: "column", gap: "0.4rem", alignItems: "flex-end", color: "var(--text-main)", fontSize: "0.82rem" }}>{totals.map(([label, amount]) => <div key={label} style={{ display: "flex", justifyContent: "space-between", gap: "2rem", minWidth: "180px", fontWeight: label === "Total" ? 850 : 600 }}><span>{label}</span><span>{formatCurrency(Number(amount) || 0)}</span></div>)}</div> : null;
                              })()}
                            </>
                          );
                        })() : (
                          <div style={{ padding: "2rem 1rem", textAlign: "center", color: "var(--text-muted)" }}>No order details are available.</div>
                        )}
                      </div>
                    </section>
                  </div>
                )}

                {/* ================= TAB 5: INVENTORY ================= */}
                {activeTab === "inventory" && (
                  <AdminInventory
                    menuItems={menuItems}
                    onUpdateMenuItem={onUpdateMenuItem}
                    inventory={inventory}
                     inventoryApiError={inventoryApiError}
                     onRecordInventoryPurchase={onRecordInventoryPurchase}
                   />
                )}

                {/* ================= TAB 6: INVOICES ================= */}
                {activeTab === "invoices" && (
                  <AdminInvoices
                    restaurantName={restaurantName}
                    restaurantSettings={restaurantSettings}
                    onUpdateInvoiceDiscount={onUpdateInvoiceDiscount}
                  />
                )}

                {/* ================= TAB 7: REPORTS & ACCOUNTING SUITE ================= */}
                {(activeTab === "reports" ||
                  activeTab === "daily-balances" ||
                  activeTab === "coa" ||
                  activeTab === "general-ledger" ||
                  activeTab === "journal-entries" ||
                  activeTab === "audit") && (
                  <AdminReports
                    pastOrders={pastOrders}
                    menuItems={menuItems}
                    restaurantSettings={restaurantSettings}
                    inventory={inventory}
                    staffList={staffList}
                    salaryPayments={salaryPayments}
                    inventoryPurchases={inventoryPurchases}
                    initialTab={
                      activeTab === "audit"
                        ? "audit-documents"
                        : activeTab === "daily-balances"
                        ? "daily-register"
                        : activeTab === "coa"
                        ? "coa"
                        : activeTab === "general-ledger"
                        ? "general-ledger"
                        : activeTab === "journal-entries"
                        ? "journal-entries"
                        : "sales"
                    }
                  />
                )}

                {/* ================= TAB: DELIVERY ================= */}
                {activeTab === "delivery" && (
                  <DeliveryManagement isLight={isLight} showToast={showToast} />
                )}

                {/* ================= TAB: RESERVATIONS ================= */}
                {activeTab === "reservations" && (
                  <ReservationsManagement
                    isLight={isLight}
                    showToast={showToast}
                    tables={tables}
                    restaurantName={restaurantName}
                    restaurantSettings={restaurantSettings}
                  />
                )}

                {/* ================= TAB: SUPPLIERS ================= */}
                {activeTab === "suppliers" && (
                  <SuppliersManagement isLight={isLight} showToast={showToast} />
                )}

                {/* ================= TAB: CUSTOMERS ================= */}
                {activeTab === "customers" && (
                  <CustomersManagement isLight={isLight} showToast={showToast} />
                )}

                {/* ================= TAB: ATTENDANCE ================= */}
                {activeTab === "attendance" && (
                  <AttendanceManagement isLight={isLight} showToast={showToast} />
                )}

                {/* ================= TAB: PROMOTIONS ================= */}
                {activeTab === "promotions" && (
                  <PromotionsManagement isLight={isLight} showToast={showToast} />
                )}

                {/* ================= TAB: ROLES & RBAC ================= */}
                {activeTab === "roles" && (
                  <RolesManagement isLight={isLight} showToast={showToast} />
                )}

                {/* ================= TAB 8: LOGIN MANAGEMENT ================= */}
                {activeTab === "logins" && (
                  <>
                    <MultiAdminManagement showToast={showToast} />
                    <LoginManagement currentAdminSession={currentSession} />
                  </>
                )}

                {/* ================= TAB 9: SETTINGS ================= */}
                {activeTab === "settings" && (
                  <AdminSettings
                    currentTheme={currentTheme}
                    onChangeTheme={handleThemeChange}
                    initialSettings={restaurantSettings}
                    onSaveSettings={handleSaveRestaurantSettings}
                    showBarHeaderToggle={showBarHeaderToggle}
                    onToggleShowBarHeader={handleToggleShowBarHeader}
                    currentAdminSession={currentSession}
                  />
                )}
              </>
            )}
            </Suspense>
          </div>
        </div>
      </div>

      {/* ================= MODAL: ADD / EDIT MENU ITEM ================= */}
      {isItemModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--modal-overlay)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 130,
            padding: "1rem",
          }}
        >
          <form
            onSubmit={handleSaveItem}
            style={{
              background: "var(--bg-secondary)",
              border: "1.5px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-lg)",
              width: "100%",
              maxWidth: "580px",
              maxHeight: "calc(100dvh - 2rem)",
              padding: "1.6rem",
              display: "flex",
              flexDirection: "column",
              gap: "1.1rem",
              overflowY: "auto",
              overscrollBehavior: "contain",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1.5px solid var(--border-subtle)",
                paddingBottom: "0.85rem",
              }}
            >
              <h3
                style={{
                  fontSize: "1.15rem",
                  fontWeight: 800,
                  color: "var(--text-main)",
                  letterSpacing: "-0.01em",
                }}
              >
                {editingItem ? "Edit Dish / Item" : "Add New Menu Item"}
              </h3>
              <button
                type="button"
                onClick={() => setIsItemModalOpen(false)}
                style={{
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "6px",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-main)",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Dish Name <span style={{ color: "var(--accent-saffron)" }}>*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Special Chilli Chicken Pizza (10\x22)"
                value={itemForm.name}
                onChange={(e) =>
                  setItemForm({ ...itemForm, name: e.target.value })
                }
                style={{
                  width: "100%",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0.65rem 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 600,
                  fontSize: "0.92rem",
                  outline: "none",
                }}
              />
            </div>

            <div className="responsive-form-grid" style={{ gap: "0.85rem", alignItems: "start" }}>
              <div>
                <label
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--text-main)",
                    display: "block",
                    marginBottom: "5px",
                  }}
                >
                  Category <span style={{ color: "var(--accent-saffron)" }}>*</span>
                </label>
                <CustomCreatableDropdown
                  value={itemForm.category}
                  onChange={(val) =>
                    setItemForm({ ...itemForm, category: val })
                  }
                  options={allCategoryOptions}
                  placeholder="Select Category"
                  customPlaceholder="Type new category..."
                  required
                  allowCustom
                  onSaveCustomOption={saveCustomCategory}
                />
              </div>

              <div>
                <label
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--text-main)",
                    display: "block",
                    marginBottom: "5px",
                  }}
                >
                  Price in Rupees (₹){" "}
                  <span style={{ color: "var(--accent-saffron)" }}>*</span>
                </label>
                <input
                  type="number"
                  required
                  min="0"
                  step="5"
                  value={itemForm.price}
                  onChange={(e) =>
                    setItemForm({ ...itemForm, price: e.target.value })
                  }
                  style={{
                    width: "100%",
                    height: "38px",
                    boxSizing: "border-box",
                    background: "var(--bg-tertiary)",
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "0 0.85rem",
                    color: "var(--text-main)",
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    fontFamily: "var(--font-mono)",
                    outline: "none",
                  }}
                />
              </div>
            </div>

            <div className="responsive-form-grid" style={{ gap: "0.85rem" }}>
              <div>
                <label
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--text-main)",
                    display: "block",
                    marginBottom: "5px",
                  }}
                >
                  Dietary Type <span style={{ color: "var(--accent-saffron)" }}>*</span>
                </label>
                <select
                  value={itemForm.isVeg ? "veg" : "non-veg"}
                  onChange={(e) =>
                    setItemForm({
                      ...itemForm,
                      isVeg: e.target.value === "veg",
                    })
                  }
                  style={{
                    width: "100%",
                    background: "var(--bg-tertiary)",
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "0.65rem 0.85rem",
                    color: "var(--text-main)",
                    fontWeight: 600,
                    fontSize: "0.9rem",
                    outline: "none",
                    cursor: "pointer",
                  }}
                >
                  <option value="non-veg">Non-Veg 🔴</option>
                  <option value="veg">Pure Veg 🟢</option>
                </select>
              </div>

              <div>
                <label
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--text-main)",
                    display: "block",
                    marginBottom: "5px",
                  }}
                >
                  Spice Level (0 to 3)
                </label>
                <input
                  type="number"
                  min="0"
                  max="3"
                  value={itemForm.spiceLevel}
                  onChange={(e) =>
                    setItemForm({
                      ...itemForm,
                      spiceLevel: Number(e.target.value),
                    })
                  }
                  style={{
                    width: "100%",
                    background: "var(--bg-tertiary)",
                    border: "1.5px solid var(--border-subtle)",
                    borderRadius: "8px",
                    padding: "0.65rem 0.85rem",
                    color: "var(--text-main)",
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    outline: "none",
                  }}
                />
              </div>
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Short Description
              </label>
              <textarea
                rows="2"
                placeholder="Delicious tender marinated chicken dum biryani cooked with basmati rice..."
                value={itemForm.description}
                onChange={(e) =>
                  setItemForm({ ...itemForm, description: e.target.value })
                }
                style={{
                  width: "100%",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0.65rem 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 500,
                  fontSize: "0.88rem",
                  outline: "none",
                  resize: "vertical",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Dish Image (Upload)
              </label>

              {/* File Upload Input */}
              <input
                id="dish-image-file-input"
                type="file"
                accept="image/*"
                disabled={isImageUploading}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;

                  // 1. Immediately read as Base64 Data URL so local preview is instant
                  const reader = new FileReader();
                  reader.onload = (uploadEvent) => {
                    const base64Data = uploadEvent.target?.result;
                    if (base64Data) {
                      setItemForm((current) => ({
                        ...current,
                        image: base64Data,
                      }));
                    }
                  };
                  reader.readAsDataURL(file);

                  // 2. Upload to backend API
                  setIsImageUploading(true);
                  try {
                    const result = await apiUploadMenuImage(file);
                    if (result && result.success && result.imageUrl) {
                      setItemForm((current) => ({
                        ...current,
                        image: result.imageUrl,
                      }));
                      showToast("Image uploaded successfully!");
                    } else {
                      showToast(`Upload notice: ${result?.error || "Saved as local image"}`);
                    }
                  } catch (err) {
                    showToast(`Upload error: ${err?.message || "Saved as local image"}`);
                  } finally {
                    setIsImageUploading(false);
                  }
                }}
                style={{
                  width: "100%",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0.55rem 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 500,
                  fontSize: "0.85rem",
                  outline: "none",
                }}
              />

              {/* Dish Image Live Preview - only shown when an image is actually chosen or uploaded */}
              {itemForm.image ? (
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    marginTop: "8px",
                    padding: "6px 10px",
                    borderRadius: "8px",
                    background: "var(--bg-tertiary)",
                    border: "1px dashed var(--border-subtle)",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "12px",
                    }}
                  >
                    <img
                      src={itemForm.image}
                      alt="Dish preview"
                      onError={(e) => {
                        e.currentTarget.onerror = null;
                        e.currentTarget.src = "/assets/dishes/default.svg";
                      }}
                      style={{
                        width: "56px",
                        height: "44px",
                        objectFit: "cover",
                        borderRadius: "6px",
                        border: "1px solid var(--border-card)",
                        background: "var(--bg-card)",
                        flexShrink: 0,
                      }}
                    />
                    <div
                      style={{
                        fontSize: "0.76rem",
                        color: "var(--text-muted)",
                      }}
                    >
                      <div
                        style={{ fontWeight: 600, color: "var(--text-main)" }}
                      >
                        Live Preview
                      </div>
                      <div>Uploaded image ready</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setItemForm((curr) => ({ ...curr, image: "" }));
                      const fileInput = document.getElementById(
                        "dish-image-file-input",
                      );
                      if (fileInput) fileInput.value = "";
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--danger)",
                      fontSize: "0.75rem",
                      fontWeight: 600,
                      cursor: "pointer",
                      padding: "4px 8px",
                      borderRadius: "4px",
                    }}
                  >
                    ✕ Remove
                  </button>
                </div>
              ) : null}
            </div>

            <div
              style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}
            >
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  cursor: "pointer",
                }}
              >
                <input
                  type="checkbox"
                  checked={Boolean(itemForm.isChefSpecial)}
                  onChange={(e) =>
                    setItemForm({
                      ...itemForm,
                      isChefSpecial: e.target.checked,
                    })
                  }
                  style={{
                    width: "16px",
                    height: "16px",
                    accentColor: "var(--accent-amber)",
                    cursor: "pointer",
                  }}
                />
                <span>Mark as Chef's Special ⭐</span>
              </label>
            </div>

            {/* INGREDIENTS & INVENTORY BREAKDOWN (RECIPE) */}
            <div
              style={{
                background: "color-mix(in srgb, var(--accent-amber) 3%, transparent)",
                border: "1.5px solid var(--border-subtle)",
                borderRadius: "10px",
                padding: "0.9rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.7rem",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: "0.5rem",
                }}
              >
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.45rem" }}>
                    <Boxes size={16} color="var(--accent-amber)" />
                    <span style={{ fontSize: "0.88rem", fontWeight: 800, color: "var(--text-main)" }}>
                      Ingredients Breakdown (Inventory)
                    </span>
                    <span
                      style={{
                        fontSize: "0.68rem",
                        fontWeight: 800,
                        background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                        color: "var(--accent-amber-light)",
                        padding: "2px 7px",
                        borderRadius: "10px",
                      }}
                    >
                      {itemForm.recipe?.length || 0} Ingredients
                    </span>
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "var(--text-dim)", marginTop: "2px" }}>
                    Ingredients auto-generate in Inventory and auto-deduct when this dish is billed.
                  </div>
                </div>

                <div style={{ display: "flex", gap: "0.4rem" }}>
                  {itemForm.name.trim() && (
                    <button
                      type="button"
                      onClick={handleAutoSuggestIngredients}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.3rem",
                        padding: "0.3rem 0.6rem",
                        background: "rgba(16, 185, 129, 0.12)",
                        border: "1px solid rgba(16, 185, 129, 0.35)",
                        color: "var(--success)",
                        borderRadius: "6px",
                        fontSize: "0.73rem",
                        fontWeight: 700,
                        cursor: "pointer",
                      }}
                      title="Auto-suggest standard ingredients based on dish name"
                    >
                      <Sparkles size={12} />
                      <span>Auto-Suggest</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleAddRecipeRow}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: "0.3rem",
                      padding: "0.3rem 0.65rem",
                      background: "color-mix(in srgb, var(--accent-amber) 15%, transparent)",
                      border: "1px solid color-mix(in srgb, var(--accent-amber) 40%, transparent)",
                      color: "var(--accent-amber-light)",
                      borderRadius: "6px",
                      fontSize: "0.74rem",
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    <Plus size={13} />
                    <span>+ Add Ingredient</span>
                  </button>
                </div>
              </div>

              {/* List of Ingredients */}
              {(!itemForm.recipe || itemForm.recipe.length === 0) ? (
                <div
                  style={{
                    padding: "0.85rem",
                    background: "var(--bg-tertiary)",
                    borderRadius: "8px",
                    textAlign: "center",
                    border: "1px dashed var(--border-subtle)",
                    color: "var(--text-dim)",
                    fontSize: "0.76rem",
                  }}
                >
                  <span>No ingredients added yet. Click </span>
                  <strong style={{ color: "var(--accent-amber-light)" }}>"+ Add Ingredient"</strong>
                  <span> or </span>
                  <strong style={{ color: "var(--success)" }}>"Auto-Suggest"</strong>
                  <span> to divide this dish into inventory stock items.</span>
                </div>
              ) : (
                <div
                  style={{
                    display: "flex",
                    flexDirection: "column",
                    gap: "0.45rem",
                    maxHeight: "180px",
                    overflowY: "auto",
                    paddingRight: "2px",
                  }}
                >
                  {itemForm.recipe.map((ing, idx) => (
                    <div
                      key={idx}
                      className="responsive-recipe-grid"
                      style={{
                        gap: "0.4rem",
                        alignItems: "center",
                        background: "var(--bg-tertiary)",
                        padding: "0.4rem 0.55rem",
                        borderRadius: "7px",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      {/* Ingredient Name (with datalist autocomplete) */}
                      <div style={{ minWidth: 0 }}>
                        <input
                          type="text"
                          list={`inv-item-suggestions-${idx}`}
                          placeholder="Ingredient (e.g. Basmati Rice)"
                          value={ing.name || ""}
                          onChange={(e) => handleUpdateRecipeRow(idx, { name: e.target.value })}
                          style={{
                            width: "100%",
                            padding: "0.35rem 0.5rem",
                            background: "var(--bg-card)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "5px",
                            color: "var(--text-main)",
                            fontSize: "0.77rem",
                            fontWeight: 600,
                            outline: "none",
                            boxSizing: "border-box",
                          }}
                        />
                        <datalist id={`inv-item-suggestions-${idx}`}>
                          {availableIngredients.map((ai) => (
                            <option key={ai.id} value={ai.name} />
                          ))}
                        </datalist>
                      </div>

                      {/* Quantity */}
                      <div style={{ minWidth: 0 }}>
                        <input
                          type="number"
                          step="any"
                          min="0.001"
                          placeholder="Qty (e.g. 0.25)"
                          value={ing.quantity || ""}
                          onChange={(e) => handleUpdateRecipeRow(idx, { quantity: e.target.value })}
                          style={{
                            width: "100%",
                            padding: "0.35rem 0.45rem",
                            background: "var(--bg-card)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "5px",
                            color: "var(--text-main)",
                            fontSize: "0.77rem",
                            fontWeight: 600,
                            outline: "none",
                            boxSizing: "border-box",
                          }}
                        />
                      </div>

                      {/* Unit */}
                      <div style={{ minWidth: 0 }}>
                        <select
                          value={ing.unit || "KG"}
                          onChange={(e) => handleUpdateRecipeRow(idx, { unit: e.target.value })}
                          style={{
                            width: "100%",
                            padding: "0.35rem 0.4rem",
                            background: "var(--bg-card)",
                            border: "1px solid var(--border-subtle)",
                            borderRadius: "5px",
                            color: "var(--text-main)",
                            fontSize: "0.77rem",
                            fontWeight: 600,
                            outline: "none",
                            cursor: "pointer",
                            boxSizing: "border-box",
                          }}
                        >
                          {MENU_RECIPE_UNITS.map((u) => (
                            <option key={u} value={u}>
                              {u}
                            </option>
                          ))}
                        </select>
                      </div>

                      {/* Remove Button */}
                      <button
                        type="button"
                        onClick={() => handleRemoveRecipeRow(idx)}
                        style={{
                          width: "26px",
                          height: "26px",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "rgba(239, 68, 68, 0.12)",
                          color: "var(--danger)",
                          border: "1px solid rgba(239, 68, 68, 0.3)",
                          borderRadius: "5px",
                          cursor: "pointer",
                          flexShrink: 0,
                          padding: 0,
                        }}
                        title="Remove ingredient"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              style={{ display: "flex", gap: "0.75rem", marginTop: "0.6rem" }}
            >
              <button
                type="button"
                onClick={() => setIsItemModalOpen(false)}
                style={{
                  flex: 1,
                  padding: "0.7rem",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  color: "var(--text-main)",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                style={{
                  flex: 2,
                  padding: "0.7rem",
                  background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                  color: "#ffffff",
                  borderRadius: "8px",
                  fontSize: "0.88rem",
                  fontWeight: 800,
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-saffron) 40%, transparent)",
                }}
              >
                {isImageUploading
                  ? "Uploading image..."
                  : editingItem
                    ? "Save Item Changes"
                    : "Create Item"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ================= MODAL: ADD / EDIT TABLE & CHAIRS ================= */}
      {isTableModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--modal-overlay)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 130,
            padding: "1rem",
          }}
        >
          <form
            onSubmit={handleSaveTable}
            style={{
              background: "var(--bg-secondary)",
              border: "1.5px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-lg)",
              width: "100%",
              maxWidth: "480px",
              padding: "1.6rem",
              display: "flex",
              flexDirection: "column",
              gap: "1.1rem",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1.5px solid var(--border-subtle)",
                paddingBottom: "0.85rem",
              }}
            >
              <h3
                style={{
                  fontSize: "1.15rem",
                  fontWeight: 800,
                  color: "var(--text-main)",
                  letterSpacing: "-0.01em",
                }}
              >
                {editingTable
                  ? `Edit ${editingTable.name}`
                  : "Add New Restaurant Table"}
              </h3>
              <button
                type="button"
                onClick={() => setIsTableModalOpen(false)}
                style={{
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "6px",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-main)",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Table Name / Identifier{" "}
                <span style={{ color: "var(--accent-saffron)" }}>*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. spin-1, Table-5, VIP-1"
                value={tableForm.name}
                onChange={(e) =>
                  setTableForm({ ...tableForm, name: e.target.value })
                }
                style={{
                  width: "100%",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0.65rem 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 600,
                  fontSize: "0.92rem",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Dining Section / Area{" "}
                <span style={{ color: "var(--accent-saffron)" }}>*</span>
              </label>
              <CustomCreatableDropdown
                value={tableForm.section}
                onChange={(val) => setTableForm({ ...tableForm, section: val })}
                options={allSectionOptions}
                placeholder="Select dining section"
                customPlaceholder="Type new section..."
                required
                allowCustom
                onSaveCustomOption={saveCustomSection}
              />
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "6px",
                }}
              >
                Chairs / Seating Capacity (Persons){" "}
                <span style={{ color: "var(--accent-saffron)" }}>*</span>
              </label>
              <div className="responsive-choice-grid" style={{ gap: "0.5rem", marginBottom: "0.6rem" }}>
                {[2, 4, 6, 8, 10].map((chairCount) => {
                  const isSelected = tableForm.capacity === chairCount;
                  return (
                    <button
                      key={chairCount}
                      type="button"
                      onClick={() =>
                        setTableForm({ ...tableForm, capacity: chairCount })
                      }
                      style={{
                        padding: "0.55rem 0.3rem",
                        borderRadius: "8px",
                        background: isSelected
                          ? "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))"
                          : "var(--bg-tertiary)",
                        color: isSelected ? "#ffffff" : "var(--text-main)",
                        fontWeight: 800,
                        fontSize: "0.82rem",
                        border: isSelected
                          ? "1.5px solid var(--accent-saffron)"
                          : "1.5px solid var(--border-subtle)",
                        boxShadow: isSelected
                          ? "0 3px 10px color-mix(in srgb, var(--accent-saffron) 35%, transparent)"
                          : "none",
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {chairCount} Seats
                    </button>
                  );
                })}
              </div>
              <input
                type="number"
                min="1"
                max="30"
                value={tableForm.capacity}
                onChange={(e) =>
                  setTableForm({
                    ...tableForm,
                    capacity: Number(e.target.value),
                  })
                }
                style={{
                  width: "100%",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0.65rem 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 700,
                  fontSize: "0.92rem",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <div
                style={{
                  marginBottom: "5px",
                }}
              >
                <label
                  style={{
                    fontSize: "0.82rem",
                    fontWeight: 700,
                    color: "var(--text-main)",
                  }}
                >
                  Default Server (Person)
                </label>
              </div>

              <CustomCreatableDropdown
                value={tableForm.server}
                onChange={(val) => {
                  setTableForm({ ...tableForm, server: val });
                }}
                options={staffList.map((staff) => {
                  const staffName = String(
                    staff?.name ||
                      staff?.fullName ||
                      staff?.FullName ||
                      staff?.username ||
                      "Unnamed staff",
                  );
                  const staffRole =
                    staff?.role || staff?.roleTitle || "Staff";
                  return {
                    value: staffName,
                    label: `${staffName} (${staffRole})`,
                  };
                })}
                placeholder="Select server"
                customPlaceholder="Type new server name..."
                allowCustom
                onSaveCustomOption={(newServer) => {
                  if (newServer && newServer !== "__add_new__") {
                    setTableForm({ ...tableForm, server: newServer });
                    if (
                      !staffList.some(
                        (s) =>
                          s.name?.toLowerCase() === newServer.toLowerCase(),
                      )
                    ) {
                      onAddStaff({
                        name: newServer,
                        role: "",
                        phone: "",
                        shift: "",
                      });
                    }
                  }
                }}
              />
            </div>

            <div
              style={{ display: "flex", gap: "0.75rem", marginTop: "0.6rem" }}
            >
              <button
                type="button"
                onClick={() => setIsTableModalOpen(false)}
                style={{
                  flex: 1,
                  padding: "0.7rem",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  color: "var(--text-main)",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                style={{
                  flex: 2,
                  padding: "0.7rem",
                  background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                  color: "#ffffff",
                  borderRadius: "8px",
                  fontSize: "0.88rem",
                  fontWeight: 800,
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-saffron) 40%, transparent)",
                }}
              >
                {editingTable ? "Update Table Chairs" : "Add Table"}
              </button>
            </div>
          </form>
        </div>
      )}



      {/* ================= MODAL: ADD / EDIT STAFF PERSON ================= */}
      {isStaffModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "var(--modal-overlay)",
            backdropFilter: "blur(4px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 130,
            padding: "1rem",
          }}
        >
          <form
            onSubmit={handleSaveStaff}
            style={{
              background: "var(--bg-secondary)",
              border: "1.5px solid var(--border-subtle)",
              borderRadius: "var(--radius-lg)",
              boxShadow: "var(--shadow-lg)",
              width: "100%",
              maxWidth: "460px",
              padding: "1.6rem",
              display: "flex",
              flexDirection: "column",
              gap: "1.1rem",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1.5px solid var(--border-subtle)",
                paddingBottom: "0.85rem",
              }}
            >
              <h3
                style={{
                  fontSize: "1.15rem",
                  fontWeight: 800,
                  color: "var(--text-main)",
                  letterSpacing: "-0.01em",
                }}
              >
                {editingStaff ? "Edit Staff Details" : "Add New Staff Person"}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingStaff(null);
                  setIsStaffModalOpen(false);
                }}
                style={{
                  background: "var(--bg-tertiary)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "6px",
                  width: "32px",
                  height: "32px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  color: "var(--text-main)",
                  cursor: "pointer",
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Person Full Name <span style={{ color: "var(--accent-saffron)" }}>*</span>
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Ramesh Kumar"
                value={staffForm.name}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, name: e.target.value })
                }
                style={{
                  width: "100%",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0.65rem 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 600,
                  fontSize: "0.92rem",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Role / Designation
              </label>
              <CustomCreatableDropdown
                value={staffForm.role}
                onChange={(val) => setStaffForm({ ...staffForm, role: val })}
                options={allRoleOptions}
                placeholder="Select role"
                customPlaceholder="Type new role..."
                required
                allowCustom
                onSaveCustomOption={saveCustomRole}
              />
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Contact Phone
              </label>
              <input
                type="text"
                placeholder="+91 98450 12345"
                value={staffForm.phone}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, phone: e.target.value })
                }
                style={{
                  width: "100%",
                  height: "38px",
                  boxSizing: "border-box",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 600,
                  fontSize: "0.92rem",
                  outline: "none",
                }}
              />
            </div>

            <div>
              <label
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Shift
              </label>
              <CustomCreatableDropdown
                value={staffForm.shift}
                onChange={(val) => setStaffForm({ ...staffForm, shift: val })}
                options={allShiftOptions}
                placeholder="Select shift"
                customPlaceholder="Type new shift..."
                allowCustom
                onSaveCustomOption={saveCustomShift}
              />
            </div>

            <div>
              <label
                htmlFor="staff-monthly-salary"
                style={{
                  fontSize: "0.82rem",
                  fontWeight: 700,
                  color: "var(--text-main)",
                  display: "block",
                  marginBottom: "5px",
                }}
              >
                Monthly Salary (INR)
              </label>
              <input
                id="staff-monthly-salary"
                type="number"
                min="0"
                max="99999999"
                step="0.01"
                value={staffForm.monthlySalary}
                onChange={(e) =>
                  setStaffForm({ ...staffForm, monthlySalary: e.target.value })
                }
                placeholder="0.00"
                style={{
                  width: "100%",
                  height: "38px",
                  boxSizing: "border-box",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  borderRadius: "8px",
                  padding: "0 0.85rem",
                  color: "var(--text-main)",
                  fontWeight: 600,
                  fontSize: "0.92rem",
                  outline: "none",
                }}
              />
            </div>

            <div
              style={{ display: "flex", gap: "0.75rem", marginTop: "0.6rem" }}
            >
              <button
                type="button"
                onClick={() => {
                  setEditingStaff(null);
                  setIsStaffModalOpen(false);
                }}
                style={{
                  flex: 1,
                  padding: "0.7rem",
                  background: "var(--bg-tertiary)",
                  border: "1.5px solid var(--border-subtle)",
                  color: "var(--text-main)",
                  borderRadius: "8px",
                  fontSize: "0.85rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                style={{
                  flex: 2,
                  padding: "0.7rem",
                  background: "linear-gradient(135deg, var(--accent-amber), var(--accent-saffron))",
                  color: "#ffffff",
                  borderRadius: "8px",
                  fontSize: "0.88rem",
                  fontWeight: 800,
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 3px 12px color-mix(in srgb, var(--accent-saffron) 40%, transparent)",
                }}
              >
                {editingStaff ? "Save Changes" : "Add Person"}
              </button>
            </div>
          </form>
        </div>
      )}

      {salaryPaymentStaff && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 190,
            padding: "1rem",
            background: "var(--modal-overlay)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <form
            onSubmit={handleSaveSalaryPayment}
            style={{
              width: "100%",
              maxWidth: "430px",
              padding: "1.1rem",
              borderRadius: "14px",
              background: "var(--bg-card)",
              border: "1px solid var(--border-card)",
              boxShadow: "var(--shadow-lg)",
              display: "grid",
              gap: "0.75rem",
            }}
          >
            <div>
              <h3 style={{ margin: 0, color: "var(--text-main)", fontSize: "1rem" }}>
                Record salary payment
              </h3>
              <p style={{ margin: "0.25rem 0 0", color: "var(--text-muted)", fontSize: "0.78rem" }}>
                {salaryPaymentStaff.name || salaryPaymentStaff.fullName || "Staff"} · {formatCurrency(Number(salaryPaymentStaff.monthlySalary) || 0)} monthly salary
              </p>
              <p style={{ margin: "0.2rem 0 0", color: "var(--text-dim)", fontSize: "0.72rem", lineHeight: 1.4 }}>
                This records an actual payment. To change the monthly salary shown in the staff list, edit the staff profile.
              </p>
            </div>
            <label style={{ display: "grid", gap: "0.3rem", color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 700 }}>
              PAYMENT AMOUNT (INR)
              <input
                autoFocus
                required
                type="number"
                min="0.01"
                max="99999999"
                step="0.01"
                value={salaryPaymentForm.amount}
                onChange={(event) => setSalaryPaymentForm({ ...salaryPaymentForm, amount: event.target.value })}
                style={{ height: "38px", boxSizing: "border-box", padding: "0 0.65rem", borderRadius: "8px", border: "1px solid var(--border-card)", background: "var(--bg-tertiary)", color: "var(--text-main)", fontSize: "0.82rem" }}
              />
            </label>
            <div className="responsive-form-grid" style={{ gap: "0.65rem" }}>
              <label style={{ display: "grid", gap: "0.3rem", color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 700 }}>
                PAYMENT DATE
                <input
                  required
                  type="date"
                  value={salaryPaymentForm.paidOn}
                  onChange={(event) => setSalaryPaymentForm({ ...salaryPaymentForm, paidOn: event.target.value })}
                  style={{ height: "38px", boxSizing: "border-box", padding: "0 0.55rem", borderRadius: "8px", border: "1px solid var(--border-card)", background: "var(--bg-tertiary)", color: "var(--text-main)", fontSize: "0.8rem" }}
                />
              </label>
              <label style={{ display: "grid", gap: "0.3rem", color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 700 }}>
                SALARY FOR
                <input
                  required
                  type="month"
                  value={salaryPaymentForm.salaryPeriod}
                  onChange={(event) => setSalaryPaymentForm({ ...salaryPaymentForm, salaryPeriod: event.target.value })}
                  style={{ height: "38px", boxSizing: "border-box", padding: "0 0.55rem", borderRadius: "8px", border: "1px solid var(--border-card)", background: "var(--bg-tertiary)", color: "var(--text-main)", fontSize: "0.8rem" }}
                />
              </label>
            </div>
            <label style={{ display: "grid", gap: "0.3rem", color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 700 }}>
              PAYMENT METHOD
              <select
                value={salaryPaymentForm.paymentMethod}
                onChange={(event) => setSalaryPaymentForm({ ...salaryPaymentForm, paymentMethod: event.target.value })}
                style={{ height: "38px", boxSizing: "border-box", padding: "0 0.55rem", borderRadius: "8px", border: "1px solid var(--border-card)", background: "var(--bg-tertiary)", color: "var(--text-main)", fontSize: "0.8rem" }}
              >
                <option>Bank Transfer</option>
                <option>UPI</option>
                <option>Cash</option>
                <option>Cheque</option>
              </select>
            </label>
            <label style={{ display: "grid", gap: "0.3rem", color: "var(--text-muted)", fontSize: "0.75rem", fontWeight: 700 }}>
              NOTE (OPTIONAL)
              <input
                maxLength={255}
                value={salaryPaymentForm.notes}
                onChange={(event) => setSalaryPaymentForm({ ...salaryPaymentForm, notes: event.target.value })}
                placeholder="Installment, advance, or other note"
                style={{ height: "38px", boxSizing: "border-box", padding: "0 0.65rem", borderRadius: "8px", border: "1px solid var(--border-card)", background: "var(--bg-tertiary)", color: "var(--text-main)", fontSize: "0.82rem" }}
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: "0.5rem", marginTop: "0.2rem" }}>
              <button type="button" onClick={() => setSalaryPaymentStaff(null)} style={{ height: "36px", padding: "0 0.85rem", border: "1px solid var(--border-card)", borderRadius: "8px", color: "var(--text-main)", background: "var(--bg-tertiary)", fontWeight: 700, fontSize: "0.76rem", cursor: "pointer" }}>
                Cancel
              </button>
              <button type="submit" disabled={salaryPaymentSaving} style={{ height: "36px", padding: "0 0.9rem", border: 0, borderRadius: "8px", color: "#fff", background: "linear-gradient(135deg, #059669, #10b981)", fontWeight: 800, fontSize: "0.76rem", cursor: salaryPaymentSaving ? "wait" : "pointer", opacity: salaryPaymentSaving ? 0.7 : 1 }}>
                {salaryPaymentSaving ? "Recording..." : "Record Payment"}
              </button>
            </div>
          </form>
        </div>
      )}
      {/* Global Custom Delete Confirmation Modal */}
      <ConfirmDeleteModal {...confirmState} onCancel={cancelDelete} />

      {/* Single Universal Restaurant Menu QR Code Modal */}
      {isMenuQrModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0, 0, 0, 0.75)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 99999,
            padding: "1rem",
          }}
          onClick={() => setIsMenuQrModalOpen(false)}
        >
          <div
            style={{
              background: "var(--bg-secondary)",
              border: "1px solid var(--border-card)",
              borderRadius: "16px",
              width: "100%",
              maxWidth: "460px",
              padding: "1.75rem",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.5)",
              color: "var(--text-main)",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.25rem" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                <div style={{ width: "38px", height: "38px", borderRadius: "10px", background: "rgba(59, 130, 246, 0.15)", color: "#60a5fa", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  <QrCode size={22} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: "1.1rem", fontWeight: 800 }}>Restaurant Menu QR Code</h3>
                  <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--text-muted)" }}>Place on all dining tables for instant customer menu view</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsMenuQrModalOpen(false)}
                style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: "0.25rem" }}
              >
                <X size={18} />
              </button>
            </div>

            {/* QR Target Network Mode (Local Wi-Fi vs Cloud / 4G-5G) */}
            <div style={{ marginBottom: "0.85rem", background: "var(--bg-tertiary)", padding: "0.65rem 0.75rem", borderRadius: "10px", border: "1px solid var(--border-subtle)" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "0.45rem" }}>
                <span style={{ fontSize: "0.72rem", fontWeight: 750, color: "var(--text-muted)", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                  QR Target Network
                </span>
                <span style={{ fontSize: "0.72rem", color: customQrHost ? "#10b981" : "#3b82f6", fontWeight: 750 }}>
                  {customQrHost ? "🌐 Cloud (4G / 5G Scannable)" : "📶 Local Wi-Fi / Hotspot"}
                </span>
              </div>
              <div className="responsive-form-grid" style={{ gap: "0.45rem", marginBottom: customQrHost ? "0.55rem" : "0" }}>
                <button
                  type="button"
                  onClick={() => {
                    setCustomQrHost("");
                    try { localStorage.removeItem("rustic_spin_custom_qr_host"); } catch {}
                  }}
                  style={{
                    padding: "0.45rem 0.5rem",
                    borderRadius: "7px",
                    border: !customQrHost ? "1.5px solid #3b82f6" : "1px solid var(--border-subtle)",
                    background: !customQrHost ? "rgba(59, 130, 246, 0.16)" : "transparent",
                    color: !customQrHost ? "#60a5fa" : "var(--text-dim)",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.35rem",
                  }}
                >
                  <span>📶 Current Wi-Fi</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const publicCloudUrl = "http://65.0.8.48:3000";
                    setCustomQrHost(publicCloudUrl);
                    try { localStorage.setItem("rustic_spin_custom_qr_host", publicCloudUrl); } catch {}
                  }}
                  style={{
                    padding: "0.45rem 0.5rem",
                    borderRadius: "7px",
                    border: customQrHost ? "1.5px solid #10b981" : "1px solid var(--border-subtle)",
                    background: customQrHost ? "rgba(16, 185, 129, 0.16)" : "transparent",
                    color: customQrHost ? "#34d399" : "var(--text-dim)",
                    fontSize: "0.75rem",
                    fontWeight: 700,
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.35rem",
                  }}
                >
                  <span>🌐 Cloud (4G/5G)</span>
                </button>
              </div>
              {customQrHost && (
                <div style={{ marginTop: "0.45rem" }}>
                  <input
                    type="text"
                    value={customQrHost}
                    onChange={(e) => {
                      let val = e.target.value;
                      if (val.includes(":5000")) {
                        val = val.replace(/:5000(\/.*)?$/, ":3000$1");
                      }
                      setCustomQrHost(val);
                      try { localStorage.setItem("rustic_spin_custom_qr_host", val); } catch {}
                    }}
                    placeholder="Enter public frontend URL (e.g. http://65.0.8.48:3000)"
                    style={{
                      width: "100%",
                      padding: "0.4rem 0.6rem",
                      borderRadius: "6px",
                      border: "1px solid #10b981",
                      background: "var(--bg-secondary)",
                      color: "var(--text-main)",
                      fontSize: "0.75rem",
                      fontFamily: "monospace",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                  <small style={{ display: "block", color: "var(--text-muted)", fontSize: "0.68rem", marginTop: "3px" }}>
                    * Customers on mobile cellular data (Jio, Airtel 4G/5G) can scan this from any phone without being on Wi-Fi.
                  </small>
                </div>
              )}
            </div>

            {/* QR Card Preview */}
            <div
              style={{
                background: "#ffffff",
                color: "#0f172a",
                borderRadius: "14px",
                padding: "1.5rem",
                textAlign: "center",
                border: "2px dashed #cbd5e1",
                boxShadow: "0 10px 25px rgba(0,0,0,0.15)",
                margin: "0.75rem 0",
              }}
            >
              <div style={{ fontSize: "1.1rem", fontWeight: 900, textTransform: "uppercase", letterSpacing: "0.5px", color: "var(--accent-saffron)" }}>
                {restaurantSettings?.restaurantName || "THE RUSTIC SPIN"}
              </div>
              <div style={{ fontSize: "0.78rem", color: "#64748b", margin: "0.2rem 0 0.8rem" }}>
                {restaurantSettings?.tagline || "Scan with camera to view live menu & prices"}
              </div>

              {qrDataUrl ? (
                <div style={{ display: "inline-block", padding: "0.5rem", background: "#fff", borderRadius: "10px" }}>
                  <img
                    src={qrDataUrl}
                    alt="Menu QR Code"
                    style={{ width: "220px", height: "220px", display: "block", margin: "0 auto" }}
                  />
                </div>
              ) : (
                <div style={{ width: "220px", height: "220px", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto", color: "#94a3b8" }}>
                  Generating QR...
                </div>
              )}

              <div style={{ marginTop: "0.85rem" }}>
                <span
                  style={{
                    display: "inline-block",
                    background: "var(--accent-saffron)",
                    color: "#ffffff",
                    fontSize: "0.85rem",
                    fontWeight: 800,
                    padding: "0.35rem 1.25rem",
                    borderRadius: "20px",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                  }}
                >
                  DIGITAL MENU
                </span>
              </div>
              <p style={{ margin: "0.6rem 0 0", fontSize: "0.76rem", color: "#475569", fontWeight: 600 }}>
                Scan with any mobile camera (4G / 5G / Wi-Fi) — no app or login needed!
              </p>
            </div>

            {/* Menu Link URL & Copy */}
            <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", background: "var(--bg-tertiary)", padding: "0.5rem 0.75rem", borderRadius: "8px", border: "1px solid var(--neutral-border)", marginBottom: "1.25rem" }}>
              <input
                type="text"
                readOnly
                value={menuPublicUrl}
                style={{
                  flex: 1,
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  fontSize: "0.76rem",
                  fontFamily: "monospace",
                  outline: "none",
                }}
              />
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(menuPublicUrl).then(() => {
                    setCopiedLink(true);
                    setTimeout(() => setCopiedLink(false), 2000);
                  });
                }}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.3rem",
                  background: copiedLink ? "#10b981" : "rgba(255, 255, 255, 0.08)",
                  color: "#ffffff",
                  border: "none",
                  padding: "0.35rem 0.65rem",
                  borderRadius: "6px",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {copiedLink ? <Check size={12} /> : <Copy size={12} />}
                <span>{copiedLink ? "Copied!" : "Copy"}</span>
              </button>
            </div>

            {/* Actions: Print Slip & Download PNG */}
            <div className="responsive-form-grid" style={{ gap: "0.75rem" }}>
              <button
                type="button"
                onClick={() => {
                  const printWin = window.open("", "_blank", "width=600,height=700");
                  if (!printWin) return;
                  printWin.document.write(`
                    <!DOCTYPE html>
                    <html>
                    <head>
                      <title>Restaurant Menu QR Code</title>
                      <style>
                        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; text-align: center; padding: 40px 20px; background: #fff; color: #111; }
                        .card { border: 2px dashed #cbd5e1; border-radius: 16px; padding: 32px 24px; max-width: 360px; margin: 0 auto; box-shadow: 0 4px 12px rgba(0,0,0,0.06); }
                        .rest-name { font-size: 22px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; margin-bottom: 4px; color: var(--accent-saffron); }
                        .tagline { font-size: 13px; color: #64748b; margin-bottom: 20px; }
                        .qr-box { margin: 16px auto; }
                        .qr-box img { width: 230px; height: 230px; display: block; margin: 0 auto; }
                        .table-badge { display: inline-block; background: var(--accent-saffron); color: #fff; font-size: 16px; font-weight: 800; padding: 6px 20px; border-radius: 20px; margin-top: 14px; text-transform: uppercase; }
                        .instruction { font-size: 13px; font-weight: 600; color: #475569; margin-top: 14px; line-height: 1.4; }
                        .instruction span { color: var(--accent-saffron); font-weight: 700; }
                        @media print { body { padding: 0; } .card { border: 2px solid #000; box-shadow: none; } }
                      </style>
                    </head>
                    <body>
                      <div class="card">
                        <div class="rest-name">\${restaurantSettings?.restaurantName || "THE RUSTIC SPIN"}</div>
                        <div class="tagline">\${restaurantSettings?.tagline || "Scan with your phone camera to browse our menu"}</div>
                        <div class="qr-box">
                          <img src="\${qrDataUrl}" alt="Menu QR Code" />
                        </div>
                        <div class="table-badge">DIGITAL MENU</div>
                        <div class="instruction">Point your mobile camera to scan<br/>and browse our complete <span>Restaurant Menu</span>!</div>
                      </div>
                      <script>window.onload = function() { window.print(); };</script>
                    </body>
                    </html>
                  `);
                  printWin.document.close();
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.45rem",
                  padding: "0.65rem 1rem",
                  background: "linear-gradient(135deg, var(--accent-amber) 0%, var(--accent-saffron) 100%)",
                  color: "#ffffff",
                  borderRadius: "8px",
                  fontWeight: 800,
                  fontSize: "0.82rem",
                  border: "none",
                  cursor: "pointer",
                  boxShadow: "0 4px 12px color-mix(in srgb, var(--accent-amber) 30%, transparent)",
                }}
              >
                <Printer size={15} />
                <span>Print QR Slip</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const a = document.createElement("a");
                  a.href = qrDataUrl;
                  a.download = "Restaurant-Menu-QR.png";
                  a.click();
                }}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: "0.45rem",
                  padding: "0.65rem 1rem",
                  background: "rgba(255, 255, 255, 0.08)",
                  color: "var(--text-main)",
                  borderRadius: "8px",
                  fontWeight: 700,
                  fontSize: "0.82rem",
                  border: "1px solid var(--border-card)",
                  cursor: "pointer",
                }}
              >
                <Download size={15} />
                <span>Download PNG</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Select Seats & Seating Structure Popup Modal (Matching Image 1) */}
      <SelectSeatsModal
        table={seatingStructureTable}
        isOpen={Boolean(seatingStructureTable)}
        onClose={() => setSeatingStructureTable(null)}
        onUpdateTable={(updatedTable) => {
          setTables((prev) => {
            const isSame = (a, b) => {
              if (!a || !b) return false;
              if (a.id != null && b.id != null && String(a.id) === String(b.id)) return true;
              if (a.backendTableId != null && b.backendTableId != null && String(a.backendTableId) === String(b.backendTableId)) return true;
              if (a.backendTableId != null && b.id != null && String(a.backendTableId) === String(b.id)) return true;
              if (a.id != null && b.backendTableId != null && String(a.id) === String(b.backendTableId)) return true;
              if (a.tableId != null && b.tableId != null && String(a.tableId) === String(b.tableId)) return true;
              const nameA = String(a.name || a.tableName || a.tableNumber || '').trim().toLowerCase();
              const nameB = String(b.name || b.tableName || b.tableNumber || '').trim().toLowerCase();
              if (nameA && nameB && nameA === nameB) return true;
              return false;
            };
            return prev.map((t) => isSame(t, updatedTable) ? { ...t, ...updatedTable } : t);
          });
          if (onUpdateTable) {
            onUpdateTable(updatedTable);
          }
          setSeatingStructureTable(updatedTable);
        }}
        isLight={currentTheme === "light-bistro"}
        role="admin"
      />

      {/* Admin Floating Toast Notification */}
      {internalToast && (
        <div
          style={{
            position: "fixed",
            bottom: "24px",
            right: "24px",
            zIndex: 99999,
            background: "rgba(15, 23, 42, 0.95)",
            color: "#ffffff",
            padding: "10px 18px",
            borderRadius: "8px",
            boxShadow: "0 10px 25px rgba(0,0,0,0.4)",
            border: "1.5px solid color-mix(in srgb, var(--accent-amber) 60%, transparent)",
            fontSize: "13px",
            fontWeight: 700,
            display: "flex",
            alignItems: "center",
            gap: "8px",
            pointerEvents: "none"
          }}
        >
          <span>{internalToast}</span>
        </div>
      )}
    </div>
  );
}
