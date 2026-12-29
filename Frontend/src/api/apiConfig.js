function getResolvedApiBase() {
  if (typeof window !== "undefined") {
    // When accessing via deployment server (port 3000), use same-origin relative paths.
    // Nginx on port 3000 proxies /api/, /hubs/, and /uploads/ directly to backend:5000,
    // eliminating CORS issues and client/ISP port 5000 blocks.
    if (window.location.port === "3000" || (window.location.hostname === "65.0.8.48" && window.location.port !== "5000")) {
      return "";
    }
  }
  const envVal = (import.meta.env?.VITE_API_BASE_URL || import.meta.env?.VITE_API_BASE_UR || "")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/\/$/, "");
  if (!envVal) return "";
  return envVal;
}

// API requests use the configured backend directly in every environment.
export const API_BASE_URL = getResolvedApiBase();
export const RESERVATION_API_BASE_URL = API_BASE_URL;
export const API_HTTP_BASE = API_BASE_URL;
export const API_SYNC_BASE = API_BASE_URL;

export function getActiveApiBase() {
  return API_HTTP_BASE;
}
export const apiUrl = (path) => `${getActiveApiBase()}${path.startsWith("/") ? path : `/${path}`}`;

export function hasValidStaffJwt() {
  try {
    const token = typeof localStorage !== "undefined"
      ? localStorage.getItem("avsr_jwt_token")
      : null;
    if (!token || token.startsWith("mock-jwt-token")) return false;

    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return false;
    const normalizedPayload = parts[1].replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload = normalizedPayload.padEnd(Math.ceil(normalizedPayload.length / 4) * 4, "=");
    const payload = JSON.parse(atob(paddedPayload));
    if (!(Number(payload.exp) * 1000 > Date.now())) return false;

    const roleClaim = payload.role ?? payload["http://schemas.microsoft.com/ws/2008/06/identity/claims/role"];
    const roles = Array.isArray(roleClaim) ? roleClaim : [roleClaim];
    return !roles.some((role) => String(role || "").toLowerCase() === "customer");
  } catch {
    return false;
  }
}

const DEFAULT_HEADERS = {
  "Content-Type": "application/json",
};

const inFlightGetRequests = new Map();
const getResponseCache = new Map();

export function invalidateApiCache(endpointPrefix = "") {
  if (!endpointPrefix) {
    getResponseCache.clear();
    return;
  }
  const normalized = endpointPrefix.startsWith("/") ? endpointPrefix : `/${endpointPrefix}`;
  for (const key of getResponseCache.keys()) {
    if (key.includes(normalized)) {
      getResponseCache.delete(key);
    }
  }
}

function recordApiMetric(endpoint, durationMs, status, error = false) {
  if (typeof window === "undefined") return;
  const route = window.location.pathname || "/";
  const metrics = window.__apiPerformanceMetrics || (window.__apiPerformanceMetrics = {});
  const routeMetrics = metrics[route] || (metrics[route] = { requests: 0, duplicates: 0, totalDurationMs: 0, endpoints: {} });
  routeMetrics.requests += 1;
  routeMetrics.totalDurationMs += durationMs;
  const endpointMetrics = routeMetrics.endpoints[endpoint] || (routeMetrics.endpoints[endpoint] = { requests: 0, totalDurationMs: 0, lastStatus: null });
  endpointMetrics.requests += 1;
  endpointMetrics.totalDurationMs += durationMs;
  endpointMetrics.lastStatus = status;
  const details = { route, endpoint, status, durationMs: Math.round(durationMs * 10) / 10 };
  if (error) console.warn("[API performance] Request failed", details);
  else console.debug("[API performance] Request completed", details);
}

async function performApiRequest(endpoint, options = {}) {
  const startedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
  let responseStatus = null;
  let requestFailed = false;
  const { remoteOnly = false, baseUrl, skipDefaultAuth = false, timeoutMs = 15000, ...requestOptions } = options;
  const requestBase = String(baseUrl || "").trim().replace(/\/$/, "");
  const normalizedEndpoint = endpoint.startsWith("/") ? endpoint : `/${endpoint}`;
  const url = requestBase
    ? `${requestBase}${normalizedEndpoint}`
    : apiUrl(normalizedEndpoint);

  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const externalSignal = requestOptions.signal;
  let timeoutId = null;
  const abortFromExternalSignal = () => controller?.abort(externalSignal?.reason);
  if (controller) {
    if (externalSignal?.aborted) abortFromExternalSignal();
    else externalSignal?.addEventListener("abort", abortFromExternalSignal, { once: true });
    timeoutId = setTimeout(() => controller.abort(), timeoutMs);
  }

  try {
    const token =
      !skipDefaultAuth && typeof localStorage !== "undefined"
        ? localStorage.getItem("avsr_jwt_token")
        : null;

    const headers = {
      ...DEFAULT_HEADERS,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    };

    const config = {
      ...requestOptions,
      headers,
      signal: controller?.signal || externalSignal,
    };

    let res;
    res = await fetch(url, config);
    responseStatus = res.status;
    requestFailed = !res.ok;


    if (res.status === 401) {
      if (typeof window !== "undefined" && token) {
        window.dispatchEvent(new CustomEvent("avsr-auth-expired", { detail: { endpoint } }));
      }
    }

    if (!res.ok) {
      const errorText = await res.text();
      let errorJson;
      try {
        errorJson = JSON.parse(errorText);
      } catch {
        // Not JSON
      }

      const validationErrors = errorJson?.errors;
      const validationMessages =
        validationErrors && typeof validationErrors === "object"
          ? Object.entries(validationErrors).flatMap(([field, messages]) =>
              (Array.isArray(messages) ? messages : [messages]).map(
                (message) => `${field}: ${message}`,
              ),
            )
          : [];
      let displayError =
        validationMessages.join("; ") ||
        errorJson?.message ||
        errorJson?.error ||
        errorJson?.detail ||
        errorJson?.title;

      if (!displayError) {
        if (
          res.status >= 500 ||
          errorText.includes("Microsoft.AspNetCore") ||
          errorText.includes("System.") ||
          errorText.includes("Exception")
        ) {
          displayError = `Server Error (${res.status}): An unexpected error occurred on the server.`;
        } else if (errorText.length > 200) {
          displayError = `Request Error (${res.status}): Unable to process request.`;
        } else {
          displayError = errorText || `HTTP Error ${res.status}`;
        }
      }

      return {
        success: false,
        error: displayError,
        rawError: errorText,
        status: res.status,
        retryAfterSeconds: (() => {
          const retryAfter = res.headers.get("Retry-After");
          if (!retryAfter) return undefined;
          const seconds = Number(retryAfter);
          if (Number.isFinite(seconds)) return Math.max(0, Math.ceil(seconds));
          const retryAt = Date.parse(retryAfter);
          return Number.isNaN(retryAt) ? undefined : Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
        })(),
      };
    }

    // Some endpoints might return empty response (like 204 No Content)
    const text = await res.text();
    if (!text) {
      return { success: true, data: null };
    }

    if (text.trim().startsWith('<') || res.headers.get('content-type')?.includes('text/html')) {
      const isViteFallback = text.includes('<!doctype html>') || text.includes('<div id="root">');
      let msg = `Backend API returned HTML instead of JSON (HTTP ${res.status}).`;
      if (isViteFallback) {
        msg = `The backend API server is offline or route ${endpoint} is unhandled.`;
      }
      return {
        success: false,
        error: msg,
        rawError: text,
        status: res.status,
      };
    }

    try {
      const data = JSON.parse(text);
      return { success: true, data };
    } catch {
      return {
        success: false,
        error: 'Invalid response format: server returned unparseable response.',
        rawError: text,
        status: res.status,
      };
    }
  } catch (err) {
    requestFailed = true;
    const isTimeout = err.name === "AbortError" && !externalSignal?.aborted;
    const isOffline = typeof navigator !== "undefined" && navigator.onLine === false;
    const isFailedToFetch = String(err.message || "").toLowerCase().includes("failed to fetch") ||
                            String(err.message || "").toLowerCase().includes("networkerror") ||
                            String(err.message || "").toLowerCase().includes("econnrefused");

    let displayMsg = err.message || "Network error occurred";
    if (isTimeout) {
      displayMsg = `API request timed out (${Math.ceil(timeoutMs / 1000)}s). The backend server took too long to respond.`;
    } else if (isOffline) {
      displayMsg = "You are currently offline. Please check your internet connection.";
    } else if (isFailedToFetch) {
      displayMsg = `Cannot connect to the backend server at ${url}. Please verify the backend is running.`;
    }
    return {
      success: false,
      error: displayMsg,
      isNetworkError: isFailedToFetch || isOffline,
      isTimeout,
    };
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    externalSignal?.removeEventListener?.("abort", abortFromExternalSignal);
    const endedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    recordApiMetric(normalizedEndpoint, endedAt - startedAt, responseStatus, requestFailed);
  }
}

/** Share concurrent identical GETs (including React StrictMode remounts) with optional TTL caching. */
export function apiClient(endpoint, options = {}) {
  const method = String(options.method || "GET").toUpperCase();
  const cacheTtlMs = Number(options.cacheTtlMs) || 0;
  if (method !== "GET" || options.signal) {
    return performApiRequest(endpoint, options);
  }

  let token = "";
  try {
    token = !options.skipDefaultAuth && typeof localStorage !== "undefined"
      ? localStorage.getItem("avsr_jwt_token") || ""
      : "";
  } catch {
    // The request layer still supports environments where storage is blocked.
  }
  const key = JSON.stringify({
    url: `${options.baseUrl || API_BASE_URL}${endpoint}`,
    token,
    remoteOnly: Boolean(options.remoteOnly),
    skipDefaultAuth: Boolean(options.skipDefaultAuth),
    headers: options.headers || {},
  });

  if (cacheTtlMs > 0 && !options.bypassCache) {
    const cached = getResponseCache.get(key);
    if (cached && cached.expiresAt > Date.now()) {
      return Promise.resolve(cached.value);
    }
    if (cached) getResponseCache.delete(key);
  }

  const existing = inFlightGetRequests.get(key);
  if (existing) {
    if (typeof window !== "undefined") {
      const route = window.location.pathname || "/";
      const metrics = window.__apiPerformanceMetrics || (window.__apiPerformanceMetrics = {});
      const routeMetrics = metrics[route] || (metrics[route] = { requests: 0, duplicates: 0, totalDurationMs: 0, endpoints: {} });
      routeMetrics.duplicates += 1;
    }
    return existing;
  }

  const request = performApiRequest(endpoint, options).then((result) => {
    if (cacheTtlMs > 0 && result?.success) {
      getResponseCache.set(key, { value: result, expiresAt: Date.now() + cacheTtlMs });
    }
    return result;
  }).finally(() => {
    if (inFlightGetRequests.get(key) === request) inFlightGetRequests.delete(key);
  });
  inFlightGetRequests.set(key, request);
  return request;
}
