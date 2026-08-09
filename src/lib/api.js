const API_URL = import.meta.env.VITE_API_URL || "/api";
const authKey = "studentcart-auth";

export function getStoredAuth() {
  try {
    return JSON.parse(localStorage.getItem(authKey) || "null");
  } catch {
    return null;
  }
}

export function setStoredAuth(auth) {
  if (!auth) {
    localStorage.removeItem(authKey);
    return;
  }
  localStorage.setItem(authKey, JSON.stringify(auth));
}

async function refreshAccessToken(auth) {
  if (!auth?.refreshToken) return null;
  const response = await fetch(`${API_URL}/auth/refresh`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken: auth.refreshToken })
  });
  if (!response.ok) return null;
  const data = await response.json();
  const nextAuth = { ...auth, ...data, refreshToken: auth.refreshToken };
  setStoredAuth(nextAuth);
  return nextAuth;
}

export async function apiFetch(path, options = {}) {
  const auth = getStoredAuth();
  const headers = {
    ...(options.headers || {})
  };

  if (options.body && !(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  if (auth?.accessToken) {
    headers.Authorization = `Bearer ${auth.accessToken}`;
  }

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
    body: options.body && typeof options.body !== "string" ? JSON.stringify(options.body) : options.body
  });

  if (response.status === 401 && auth?.refreshToken && !options.__retried) {
    const refreshed = await refreshAccessToken(auth);
    if (refreshed?.accessToken) {
      return apiFetch(path, { ...options, __retried: true });
    }
  }

  if (!response.ok) {
    let message = "Request failed";
    try {
      const payload = await response.json();
      message = payload.message || message;
    } catch {
      message = response.statusText;
    }
    throw new Error(message);
  }

  if (response.status === 204) return null;
  if (options.responseType === "blob") return response.blob();
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return response.json();
  }
  return response.text();
}

export function formatMoney(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

export function formatDate(value) {
  if (!value) return "Not available";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  }).format(new Date(value));
}

export function statusLabel(status) {
  return String(status || "")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
