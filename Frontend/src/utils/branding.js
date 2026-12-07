export const LEGACY_RESTAURANT_SETTINGS_KEY = "avsr_restaurant_settings_v1";
export const GOURMET_RESTAURANT_SETTINGS_KEY = "gourmet_pos_settings_v1";
export const SCOPED_SETTINGS_PREFIX = "pirnav_restaurant_settings_";

export const NEUTRAL_BRANDING = {
  restaurantName: "Restaurant POS",
  tagline: "Restaurant Management",
  logo: "",
  restaurantLogo: "",
};

export function getScopedSettingsKey(scope = {}) {
  const org = String(scope?.organizationId || "").trim();
  const rest = String(scope?.restaurantId || "").trim();
  const branch = String(scope?.branchId || "").trim();
  if (!org && !rest && !branch) {
    return LEGACY_RESTAURANT_SETTINGS_KEY;
  }
  return `${SCOPED_SETTINGS_PREFIX}${org || "0"}_${rest || "0"}_${branch || "0"}`;
}

export function resolveBranding(settings) {
  if (!settings || typeof settings !== "object") {
    return { ...NEUTRAL_BRANDING };
  }
  const restaurantName = String(settings.restaurantName || "").trim() || NEUTRAL_BRANDING.restaurantName;
  const tagline = String(settings.tagline || "").trim() || NEUTRAL_BRANDING.tagline;
  const logo = String(settings.logo || settings.restaurantLogo || "").trim();
  return {
    restaurantName,
    tagline,
    logo,
    restaurantLogo: logo,
  };
}

export function readScopedBranding(scope = {}) {
  try {
    const key = getScopedSettingsKey(scope);
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

export function writeScopedBranding(scope = {}, settings = {}) {
  try {
    const key = getScopedSettingsKey(scope);
    localStorage.setItem(key, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearTenantBrandingCache() {
  try {
    localStorage.removeItem(LEGACY_RESTAURANT_SETTINGS_KEY);
    localStorage.removeItem(GOURMET_RESTAURANT_SETTINGS_KEY);
    const keysToRemove = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SCOPED_SETTINGS_PREFIX)) {
        keysToRemove.push(k);
      }
    }
    keysToRemove.forEach((k) => localStorage.removeItem(k));
  } catch {
    // Ignore storage errors
  }
}
