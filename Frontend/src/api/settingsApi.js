import { apiClient, hasValidStaffJwt } from './apiConfig';

/**
 * Fetch Restaurant Brand Identity & Global Settings from ASP.NET Backend
 * GET /api/v1/restaurant-settings
 */
export async function apiGetRestaurantSettings() {
  if (!hasValidStaffJwt()) {
    return { success: false, status: 401, skipped: true };
  }
  return await apiClient('/api/v1/restaurant-settings');
}

/**
 * Update Restaurant Brand Identity & Global Settings in ASP.NET Backend
 * PUT /api/v1/restaurant-settings
 */
export async function apiUpdateRestaurantSettings(settingsData) {
  return await apiClient('/api/v1/restaurant-settings', {
    method: 'PUT',
    body: JSON.stringify(settingsData)
  });
}

export const apiSaveRestaurantSettings = apiUpdateRestaurantSettings;

/**
 * Fetch the restaurant-wide accent theme color from ASP.NET Backend
 * GET /api/v1/settings/theme (requires Authorization Bearer token)
 */
export async function apiGetRestaurantTheme() {
  return await apiClient('/api/v1/settings/theme');
}

/**
 * Persist the restaurant-wide accent theme color in ASP.NET Backend
 * PUT /api/v1/settings/theme (requires Authorization Bearer token)
 */
export async function apiUpdateRestaurantTheme(accentColor) {
  const normalized = String(accentColor || '').trim().toLowerCase();
  return await apiClient('/api/v1/settings/theme', {
    method: 'PUT',
    body: JSON.stringify({ accentColor: normalized }),
  });
}
