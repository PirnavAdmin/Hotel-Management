import { apiClient, invalidateApiCache } from './apiConfig';

const ROLES_CACHE_TTL_MS = 60000;

/**
 * Fetch all defined system roles
 * GET /api/v1/roles
 */
export async function apiGetRoles(options = {}) {
  return await apiClient('/api/v1/roles', { cacheTtlMs: ROLES_CACHE_TTL_MS, ...options });
}

/**
 * Fetch role details by role ID
 * GET /api/v1/roles/{roleId}
 */
export async function apiGetRoleById(roleId) {
  return await apiClient(`/api/v1/roles/${encodeURIComponent(roleId)}`);
}

/**
 * Create a new custom role
 * POST /api/v1/roles
 */
export async function apiCreateRole(roleData) {
  const res = await apiClient('/api/v1/roles', {
    method: 'POST',
    body: JSON.stringify(roleData),
  });
  if (res?.success) invalidateApiCache('/api/v1/roles');
  return res;
}
