import { apiGetUsers, apiUpdateUser, apiDeleteUser, apiUpdateUserPassword } from '../api/userApi';
import { apiUrl } from '../api/apiConfig';
import { apiLogin, apiVerifyMfaLogin, apiRegister, apiGetMe } from '../api/authApi';
import { AUTH_SESSION_STORAGE_KEYS, isAllowedForRoute as checkRouteAccess, isTokenExpired } from './authSecurity';
import { clearTenantBrandingCache } from './branding';

export { isTokenExpired };

const STORAGE_KEY_SESSION  = 'avsr_auth_session_v1';
const STORAGE_KEY_MANAGED_USERS = 'avsr_auth_users_v1';

export function parseJwt(token) {
  try {
    if (!token || typeof token !== 'string') return null;
    const parts = token.split('.');
    if (parts.length < 2) return null;
    const base64Url = parts[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(atob(base64).split('').map(c => {
      return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
    }).join(''));
    return JSON.parse(jsonPayload);
  } catch {
    return null;
  }
}

export const mapRole = (r) => {
  if (r === undefined || r === null) return 'pos';
  const str = String(r).toLowerCase().trim();
  const compact = str.replace(/[\s_-]+/g, '');
  if (compact === 'platformsuperadmin' || compact === 'superadmin') return 'PlatformSuperAdmin';
  if (str === '0' || str === 'admin' || str.includes('admin') || str.includes('manager') || str.includes('owner')) return 'admin';
  if (str === '2' || str === 'kot' || str.includes('kitchen') || str.includes('kot') || str.includes('chef') || str.includes('cook')) return 'kot';
  if (str === '1' || str === 'pos' || str.includes('pos') || str.includes('user') || str.includes('cashier') || str.includes('waiter') || str.includes('staff')) return 'pos';
  return str;
};

function getRegisteredEmail(user, jwt, usernameOrEmail) {
  let managedUsers = [];
  try {
    managedUsers = JSON.parse(localStorage.getItem(STORAGE_KEY_MANAGED_USERS) || '[]');
  } catch {}

  if (!Array.isArray(managedUsers)) return '';

  const loginUsername = String(
    user?.username || user?.Username || jwt?.unique_name || jwt?.name || usernameOrEmail || ''
  ).trim().toLowerCase();
  const loginId = String(
    user?.id || user?.userId || user?.Id || user?.UserId || jwt?.nameid || jwt?.sub || ''
  );
  const loginEmail = usernameOrEmail.includes('@') ? usernameOrEmail.toLowerCase() : '';

  const registeredUser = managedUsers.find((managedUser) => {
    const managedId = String(
      managedUser?.id || managedUser?.Id || managedUser?.userId || managedUser?.UserId || ''
    );
    const managedUsername = String(managedUser?.username || managedUser?.Username || '').trim().toLowerCase();
    const managedEmail = String(
      managedUser?.email || managedUser?.Email ||
      managedUser?.emailAddress || managedUser?.EmailAddress || ''
    ).trim().toLowerCase();
    return (loginId && managedId && managedId === loginId) ||
      (loginUsername && managedUsername && managedUsername === loginUsername) ||
      (loginEmail && managedEmail && managedEmail === loginEmail);
  });

  const email = String(
    registeredUser?.email || registeredUser?.Email ||
    registeredUser?.emailAddress || registeredUser?.EmailAddress || ''
  ).trim();
  return email.includes('@') ? email : '';
}

export async function getUsers() {
  const res = await apiGetUsers();
  const extractList = (value, depth = 0) => {
    if (Array.isArray(value)) return value;
    if (!value || typeof value !== 'object' || depth > 5) return [];
    for (const key of ['users', 'Users', '$values', 'data', 'Data', 'items', 'Items', 'results', 'Results']) {
      const result = extractList(value[key], depth + 1);
      if (result.length) return result;
    }
    return [];
  };

  const normalizeUser = (u) => {
    const username = u.username || u.Username || '';
    return {
      id: String(u.id || u.Id || u.userId || u.UserId || `username:${username.toLowerCase()}`),
      username,
      name: u.fullName || u.FullName || u.name || u.Name || username || 'User',
      role: mapRole(u.role ?? u.Role ?? u.roleName ?? u.RoleName ?? u.roleId ?? u.RoleId),
      email: u.email || u.Email || '',
      mobile: u.phone || u.Phone || u.mobile || u.Mobile || u.phoneNumber || u.PhoneNumber || '',
      createdAt: u.createdAt || u.CreatedAt || null,
    };
  };

  // If server responded successfully with users, update the local cache.
  // Never overwrite with an empty array if local accounts already exist.
  if (res.success) {
    const remoteUsers = extractList(res.data)
      .filter((user) => user && typeof user === 'object')
      .map(normalizeUser);
    if (remoteUsers.length > 0) {
      try {
        localStorage.setItem(STORAGE_KEY_MANAGED_USERS, JSON.stringify(remoteUsers));
      } catch {}
      return { users: remoteUsers, error: '' };
    }
  }

  // Fallback to cached users only when API request fails or returns empty
  let cachedUsers = [];
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_MANAGED_USERS) || '[]');
    cachedUsers = extractList(saved)
      .filter((user) => user && typeof user === 'object')
      .map(normalizeUser);
  } catch {}
  return {
    users: cachedUsers,
    error: res.error || '',
  };
}

export async function createUser(userData) {
  // Use the working auth registration endpoint instead of /api/Users which returns 405
  const res = await apiRegister(userData);
  if (res.success) {
    return { success: true, user: res.data };
  }
  return { success: false, error: res.error || 'Failed to create user' };
}

export async function registerUser(userData) {
  const res = await apiRegister(userData);
  if (res.success) {
    return { success: true, user: res.data };
  }
  return { success: false, error: res.error || 'Failed to register user' };
}

export async function deleteUser(userId) {
  // 1. Remove from localStorage immediately so it doesn't resurrect on next fetch
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_MANAGED_USERS) || '[]');
    const nextSaved = saved.filter(
      (u) =>
        String(u.id || u.Id || u.userId || '') !== String(userId) &&
        String(u.username || u.Username || '').toLowerCase() !== String(userId).toLowerCase()
    );
    localStorage.setItem(STORAGE_KEY_MANAGED_USERS, JSON.stringify(nextSaved));
  } catch {}

  // 2. Delete from server-db.json (permanent backend delete)
  let res = { success: false };
  try {
    res = await apiDeleteUser(userId);
  } catch (err) {
    res = { success: false, error: err?.message };
  }

  return { success: true, error: res.success ? null : res.error };
}

export async function updateUserDetails(userId, userData) {
  let res = { success: false };
  try {
    res = await apiUpdateUser(userId, userData);
  } catch (err) {
    res = { success: false, error: err?.message };
  }
  const rejected = res.data?.success === false;

  // Always sync updated fields into localStorage cache
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY_MANAGED_USERS) || '[]');
    const nextSaved = saved.map(u => {
      if (
        String(u.id || u.Id || '') === String(userId) ||
        String(u.username || u.Username || '').toLowerCase() === String(userId).toLowerCase()
      ) {
        return {
          ...u,
          name: userData.fullName || userData.name || u.name,
          fullName: userData.fullName || userData.name || u.fullName,
          role: mapRole(userData.role || userData.Role || u.role),
          mobile: userData.phone || userData.mobile || u.mobile,
          email: userData.email || userData.Email || u.email,
        };
      }
      return u;
    });
    localStorage.setItem(STORAGE_KEY_MANAGED_USERS, JSON.stringify(nextSaved));
    window.dispatchEvent(new Event('avsr-auth-users-updated'));
  } catch {}

  return {
    success: res.success && !rejected,
    error: res.error || (rejected ? res.data?.error || res.data?.message : null),
    data: res.data,
  };
}

export async function updateUserPassword(userId, newPassword) {
  const res = await apiUpdateUserPassword(userId, newPassword);
  const rejected = res.data?.success === false;
  return {
    success: res.success && !rejected,
    error: res.error || (rejected ? res.data?.error || res.data?.message : null),
  };
}

export async function fetchCurrentAuthUser() {
  const res = await apiGetMe();
  if (res.success && res.data) {
    return { success: true, user: res.data, status: res.status };
  }
  return {
    success: false,
    error: res.error || 'Failed to fetch user profile',
    status: res.status,
  };
}

function buildAuthErrorResult(res) {
  const isConnectionError =
    !res.status ||
    [502, 503, 504].includes(res.status) ||
    /failed to fetch|network error|networkerror|load failed/i.test(res.error || '');

  return {
    success: false,
    isLockedOut: Boolean(res.data?.isLockedOut),
    lockoutUntil: res.data?.lockoutUntil || null,
    retryAfterSeconds: res.data?.retryAfterSeconds ?? null,
    error: isConnectionError
      ? 'Cannot connect to the server. Please make sure it is running and try again.'
      : res.error || res.data?.message || 'Invalid credentials',
  };
}

function finalizeLoginSession(res, trimmedInput, expectedRole) {
  const token = res.data?.token || res.data?.Token;
  const user = res.data?.user || res.data?.User || res.data;
  const jwt = token ? parseJwt(token) : null;

  if (!token) {
    return { success: false, error: 'Invalid response from server' };
  }

  const rawRole = user?.role ?? user?.Role ?? user?.roleName ?? user?.RoleName ?? user?.roleId ?? user?.RoleId ?? jwt?.['http://schemas.microsoft.com/ws/2008/06/identity/claims/role'] ?? jwt?.role ?? jwt?.Role;
  const actualRole = mapRole(rawRole);
  const targetExpected = expectedRole ? mapRole(expectedRole) : null;

  const isSuperOrAdmin = actualRole === 'admin' || actualRole === 'PlatformSuperAdmin';
  if (targetExpected && actualRole !== targetExpected && !isSuperOrAdmin) {
    return {
      success: false,
      error: targetExpected === 'admin' || targetExpected === 'PlatformSuperAdmin'
        ? 'This account does not have access to the administration portal.'
        : `Unauthorized. Required role: ${expectedRole}`,
    };
  }

  const isInputEmail = trimmedInput.includes('@');
  const registeredEmail = getRegisteredEmail(user, jwt, trimmedInput);
  let resolvedEmail = (registeredEmail ||
    (isInputEmail
      ? trimmedInput
      : String(user?.email || user?.Email || user?.emailAddress || jwt?.email || '').trim())
  ).toLowerCase();

  const sessionName = user?.name || user?.FullName || user?.fullName || jwt?.name || trimmedInput;

  const jwtPermissions = Array.isArray(jwt?.permissions)
    ? jwt.permissions
    : (typeof jwt?.permissions === 'string' && jwt.permissions.trim()
      ? jwt.permissions.split(',').map((p) => p.trim()).filter(Boolean)
      : []);

  const session = {
    userId: user?.id || user?.userId || user?.Id || user?.UserId || jwt?.nameid || jwt?.sub || '1',
    username: user?.username || user?.Username || jwt?.unique_name || jwt?.name || trimmedInput,
    name: sessionName,
    role: actualRole,
    rawRole: rawRole ? String(rawRole) : actualRole,
    permissions: Array.isArray(user?.permissions) ? user.permissions : jwtPermissions,
    email: resolvedEmail,
    loginEmail: resolvedEmail,
    loginIdentifier: trimmedInput,
    mobile: user?.mobile || user?.Phone || user?.PhoneNumber || '',
    loginAt: new Date().toISOString()
  };

  setSession(session, token);
  return { success: true, session };
}

export async function loginUser(usernameOrEmail, password, expectedRole) {
  const trimmedInput = String(usernameOrEmail || '').trim();
  const res = await apiLogin(trimmedInput, String(password ?? ''));
  if (res.success && res.data?.requiresMfa && res.data?.mfaChallengeToken) {
    return {
      success: false,
      requiresMfa: true,
      mfaChallengeToken: res.data.mfaChallengeToken,
      mfaMethod: res.data.mfaMethod || 'totp',
      message: res.data.message || 'Multi-factor authentication verification is required.',
    };
  }

  if (!res.success) {
    return buildAuthErrorResult(res);
  }

  return finalizeLoginSession(res, trimmedInput, expectedRole);
}

export async function verifyMfaLogin({
  mfaChallengeToken,
  otpCode = '',
  recoveryCode = '',
  loginIdentifier = '',
  expectedRole,
}) {
  const res = await apiVerifyMfaLogin({
    mfaChallengeToken,
    otpCode,
    recoveryCode,
  });

  if (!res.success) {
    return buildAuthErrorResult(res);
  }

  return finalizeLoginSession(res, String(loginIdentifier || '').trim(), expectedRole);
}

export function getSession() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY_SESSION);
    if (saved) {
      return JSON.parse(saved);
    }
  } catch {}
  return null;
}

export function setSession(session, token = null) {
  try {
    if (session) {
      const sessStr = JSON.stringify(session);
      localStorage.setItem(STORAGE_KEY_SESSION, sessStr);
      localStorage.setItem('auth_user', sessStr);
      localStorage.setItem('auth_token_timestamp', Date.now().toString());
      
      if (token) {
        localStorage.setItem('avsr_jwt_token', token);
      }

      // Persist to role-specific storage keys
      if (session.role === 'admin') {
        localStorage.setItem('avsr_admin_session', sessStr);
        sessionStorage.setItem('avsr_admin_session', sessStr);
      } else if (session.role === 'kot') {
        localStorage.setItem('avsr_kot_session', sessStr);
        sessionStorage.setItem('avsr_kot_session', sessStr);
      } else {
        localStorage.setItem('avsr_pos_session', sessStr);
        sessionStorage.setItem('avsr_pos_session', sessStr);
      }
    } else {
      logoutUser();
    }
  } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new Event("avsr-auth-changed"));
}

export function logoutUser() {
  try {
    const token = typeof localStorage !== 'undefined' ? String(localStorage.getItem('avsr_jwt_token') || '').trim() : '';
    if (token && !token.startsWith('mock-jwt-token') && !isTokenExpired(token) && typeof fetch === 'function') {
      fetch(apiUrl('/api/v1/auth/logout'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        keepalive: true,
      }).catch(() => {});
    }
    AUTH_SESSION_STORAGE_KEYS.forEach(key => {
      localStorage.removeItem(key);
      sessionStorage.removeItem(key);
    });
    clearTenantBrandingCache();
  } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new Event("avsr-auth-changed"));
}

export function isAllowedForRoute(session, route) {
  return checkRouteAccess(session, route);
}
