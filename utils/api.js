export function getApiBaseUrl() {
  if (process.env.NEXT_PUBLIC_API_URL) {
    return process.env.NEXT_PUBLIC_API_URL.replace(/\/+$/, '');
  }
  // In production browser environments (Vercel, custom domain), fallback to production backend API URL
  if (typeof window !== 'undefined') {
    const hostname = window.location.hostname;
    if (hostname !== 'localhost' && hostname !== '127.0.0.1') {
      return 'https://api.swaatienterprises.com/api/v1';
    }
  }
  return 'http://localhost:4000/api/v1';
}

export async function apiRequest(endpoint, method = 'GET', data = null, customHeaders = {}, requestOptions = {}) {
  const baseUrl = getApiBaseUrl();
  const token = typeof window !== 'undefined' ? localStorage.getItem('crm_token') : null;
  const timeoutMs = requestOptions.timeoutMs ?? 20000;

  const headers = {
    ...customHeaders,
  };

  if (token && !requestOptions.skipAuth) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let timer = null;
  if (controller && timeoutMs > 0) {
    timer = setTimeout(() => controller.abort(), timeoutMs);
  }

  const options = {
    method,
    headers,
    credentials: 'include',
    ...(requestOptions.cache ? { cache: requestOptions.cache } : {}),
    ...(controller ? { signal: controller.signal } : {}),
  };

  if (data) {
    if (data instanceof FormData) {
      // Browser automatically sets multipart/form-data with boundary
      options.body = data;
    } else if (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') {
      headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(data);
    }
  }

  try {
    const res = await fetch(`${baseUrl}${endpoint}`, options);
    const rawText = await res.text();
    let json = null;

    if (rawText) {
      try {
        json = JSON.parse(rawText);
      } catch {
        json = null;
      }
    }

    if (!json || typeof json !== 'object') {
      return {
        success: res.ok,
        status: res.status,
        message: res.ok
          ? 'Success'
          : res.status >= 500
          ? `Server temporarily unavailable (HTTP ${res.status}). Please try again.`
          : `Request failed (HTTP ${res.status}).`,
        error: res.ok
          ? undefined
          : {
              code: res.status >= 500 ? 'SERVER_UNAVAILABLE' : 'HTTP_ERROR',
              message: `Request failed (HTTP ${res.status}).`,
            },
      };
    }

    // Normalize error message shape so callers can safely read either message or error.message
    const normalizedErrorMessage =
      typeof json.error === 'string'
        ? json.error
        : json.error?.message || json.message || (!res.ok ? `Request failed (HTTP ${res.status}).` : undefined);

    return {
      ...json,
      status: res.status,
      ...(normalizedErrorMessage && !json.success ? { message: normalizedErrorMessage } : {}),
    };
  } catch (err) {
    const isTimeout = err?.name === 'AbortError';
    console.error(`[API Call Error]: ${endpoint}`, err);
    const message = isTimeout
      ? 'Request timed out. Please check your connection and try again.'
      : err?.message || 'Network error occurred';
    return {
      success: false,
      status: 0,
      isTimeout,
      isNetworkError: !isTimeout,
      message,
      error: {
        code: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        message,
      },
    };
  } finally {
    if (timer) clearTimeout(timer);
  }
}
