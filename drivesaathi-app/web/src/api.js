const TOKEN_KEY = 'ds_token';
const DEVICE_KEY = 'ds_device';

function storage(fn, fallback = null) {
  try { return fn(); } catch { return fallback; }
}

export function getToken() { return storage(() => localStorage.getItem(TOKEN_KEY)); }
export function setToken(t) { storage(() => (t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY))); }

/** A random id for this phone/browser — used to detect many fake accounts from one handset. */
export function deviceId() {
  let id = storage(() => localStorage.getItem(DEVICE_KEY));
  if (!id) {
    id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2)).replace(/[^A-Za-z0-9-]/g, '');
    storage(() => localStorage.setItem(DEVICE_KEY, id));
  }
  return id;
}

export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

let onUnauthorized = () => {};
export function setUnauthorizedHandler(fn) { onUnauthorized = fn; }

// In the offline demo build the API runs inside the page (see demo/boot.js).
const doFetch = (...a) => (window.__DEMO_FETCH__ ? window.__DEMO_FETCH__(...a) : fetch(...a));

export async function api(path, { method = 'GET', body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await doFetch('/api' + path, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-device-id': deviceId(),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'इंटरनेट कनेक्शन नहीं है। नेटवर्क जाँचकर दोबारा कोशिश करें।', 'network');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 || data.code === 'blocked') onUnauthorized(data.error);
    throw new ApiError(res.status, data.error || 'कुछ गड़बड़ हुई', data.code);
  }
  return data;
}

export const get = (p) => api(p);
export const post = (p, body = {}) => api(p, { method: 'POST', body });
export const put = (p, body = {}) => api(p, { method: 'PUT', body });
export const del = (p) => api(p, { method: 'DELETE' });

/** Loads a protected image (KYC, trip photos) with the login token and returns an object URL. */
export async function fetchImage(id) {
  const res = await doFetch(`/api/files/${id}`, { headers: { authorization: `Bearer ${getToken()}` } });
  if (!res.ok) throw new ApiError(res.status, 'फ़ोटो नहीं खुली');
  return URL.createObjectURL(await res.blob());
}
