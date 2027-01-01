"use client";

import { API_ENDPOINTS } from "./endpoints";

export interface ApiFieldError {
  field?: string;
  message: string;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
  pagination?: ApiPagination;
  meta?: Record<string, unknown> | null;
}

export interface ApiPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export type PaginatedListData<T> =
  | T[]
  | {
      items: T[];
      pagination?: ApiPagination;
    };

export function normalizePaginatedList<T>(
  response: ApiSuccessEnvelope<PaginatedListData<T>>
): { items: T[]; pagination: ApiPagination } {
  const isArrayData = Array.isArray(response.data);
  const objectData = response.data as { items: T[]; pagination?: ApiPagination };
  const items = isArrayData ? response.data as T[] : objectData.items;
  const pagination = isArrayData
    ? response.pagination
    : objectData.pagination ?? response.pagination;

  return {
    items,
    pagination: pagination ?? {
      page: 1,
      limit: items.length,
      total: items.length,
      totalPages: items.length > 0 ? 1 : 0,
    },
  };
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  errors?: ApiFieldError[];
  error?: {
    code?: string;
    details?: unknown[];
  };
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly fieldErrors: ApiFieldError[];

  constructor(
    message: string,
    status: number,
    code = "API_ERROR",
    fieldErrors: ApiFieldError[] = []
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

export function getApiBaseUrl(): string {
  // Server-side (SSR/Route Handlers): prefer Vercel service binding BACKEND_URL
  if (typeof window === "undefined") {
    const boundBackend = process.env.BACKEND_URL?.trim();
    if (boundBackend) {
      return `${boundBackend.replace(/\/+$/, "")}/api/v1`;
    }
    const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
    if (configured) {
      return configured.replace(/\/+$/, "");
    }
    if (process.env.NODE_ENV === "production") {
      throw new Error("Set BACKEND_URL or NEXT_PUBLIC_API_BASE_URL for server-side API requests.");
    }
    return "http://localhost:5000/api/v1";
  }

  // Browser-side: use explicit override if provided, otherwise same-origin /api/v1 via Vercel rewrites
  const configured = process.env.NEXT_PUBLIC_API_BASE_URL?.trim();
  if (configured) {
    return configured.replace(/\/+$/, "");
  }
  return "/api/v1";
}

// Persistent token storage (paired with HttpOnly cookie) so sessions survive across reloads,
// cross-origin deployments, Android APK restarts, and Windows EXE restarts until explicit logout.
const OWNER_AT_KEY = "fitboat_owner_at";
const OWNER_RT_KEY = "fitboat_owner_rt";

let accessTokenMemory: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

function readStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, val: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (val) {
      window.localStorage.setItem(key, val);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}

export function setAccessToken(token: string | null) {
  accessTokenMemory = token;
  writeStorage(OWNER_AT_KEY, token);
}

export function setRefreshToken(token: string | null) {
  writeStorage(OWNER_RT_KEY, token);
}

export function getRefreshToken(): string | null {
  return readStorage(OWNER_RT_KEY);
}

export function getAccessToken(): string | null {
  if (!accessTokenMemory) {
    accessTokenMemory = readStorage(OWNER_AT_KEY);
  }
  return accessTokenMemory;
}

export function setUnauthorizedHandler(handler: (() => void) | null) {
  onUnauthorizedCallback = handler;
}

export function buildQueryString(params?: Record<string, unknown>): string {
  if (!params) return "";
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "" || value === "all") continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const baseUrl = getApiBaseUrl();
      const storedRefreshToken = getRefreshToken();
      const res = await fetch(`${baseUrl}${API_ENDPOINTS.AUTH.REFRESH}`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(storedRefreshToken ? { refreshToken: storedRefreshToken } : {}),
      });

      if (!res.ok) {
        if (res.status === 401) {
          setAccessToken(null);
          setRefreshToken(null);
          return null;
        }
        throw await parseErrorResponse(res);
      }

      const json = (await res.json()) as ApiSuccessEnvelope<{
        accessToken: string;
        refreshToken?: string;
      }>;
      const nextToken = json?.data?.accessToken ?? null;
      if (!nextToken) {
        throw new ApiClientError("Session refresh returned no access token.", 502, "INVALID_REFRESH_RESPONSE");
      }
      setAccessToken(nextToken);
      if (json?.data?.refreshToken) {
        setRefreshToken(json.data.refreshToken);
      }
      return nextToken;
    } catch (error) {
      if (error instanceof ApiClientError) throw error;
      throw new ApiClientError(
        "Could not refresh the session because the server is unreachable.",
        0,
        "SESSION_REFRESH_UNAVAILABLE"
      );
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  query?: Record<string, unknown>;
  timeoutMs?: number;
  skipAuth?: boolean;
  skipRefreshRetry?: boolean;
}

async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  const payload = (await res.json().catch(() => null)) as ApiErrorEnvelope | null;
  const message =
    payload?.message ||
    (res.status === 401
      ? "Session expired. Please sign in again."
      : res.status === 403
        ? "You do not have permission to perform this action."
        : res.status === 404
          ? "Requested resource was not found."
          : `Request failed with status ${res.status}`);

  const fieldErrors = Array.isArray(payload?.errors) ? payload.errors : [];
  const firstField = fieldErrors[0];
  const detailedMessage =
    firstField?.message && message.toLowerCase().includes("validation failed")
      ? `${firstField.field ? `${firstField.field}: ` : ""}${firstField.message}`
      : message;

  const code = payload?.error?.code || `HTTP_${res.status}`;
  return new ApiClientError(detailedMessage, res.status, code, fieldErrors);
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<ApiSuccessEnvelope<T>> {
  const {
    body,
    query,
    timeoutMs = 45000,
    skipAuth = false,
    skipRefreshRetry = false,
    headers: customHeaders,
    signal: externalSignal,
    ...rest
  } = options;

  const baseUrl = getApiBaseUrl();
  const url = `${baseUrl}${path}${buildQueryString(query)}`;

  const executeFetch = async (token: string | null): Promise<Response> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) {
        controller.abort();
      } else {
        externalSignal.addEventListener("abort", onExternalAbort, { once: true });
      }
    }

    try {
      const headers = new Headers(customHeaders);
      if (body !== undefined && !(body instanceof FormData) && !headers.has("Content-Type")) {
        headers.set("Content-Type", "application/json");
      }
      if (!skipAuth && token) {
        headers.set("Authorization", `Bearer ${token}`);
      }

      return await fetch(url, {
        ...rest,
        credentials: "include",
        headers,
        signal: controller.signal,
        body:
          body === undefined
            ? undefined
            : body instanceof FormData
              ? body
              : JSON.stringify(body),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") {
        throw new ApiClientError(
          "Request timed out. Please check your connection and try again.",
          408,
          "REQUEST_TIMEOUT"
        );
      }
      throw new ApiClientError(
        err instanceof Error ? err.message : "Network error while contacting server.",
        0,
        "NETWORK_ERROR"
      );
    } finally {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener("abort", onExternalAbort);
      }
    }
  };

  let res = await executeFetch(accessTokenMemory);

  if (
    res.status === 401 &&
    !skipAuth &&
    !skipRefreshRetry &&
    !path.includes("/auth/login") &&
    !path.includes("/auth/refresh")
  ) {
    const refreshed = await refreshAccessTokenSingleFlight();
    if (refreshed) {
      res = await executeFetch(refreshed);
      if (res.status === 401) {
        setAccessToken(null);
        onUnauthorizedCallback?.();
      }
    } else {
      onUnauthorizedCallback?.();
    }
  }

  if (!res.ok) {
    throw await parseErrorResponse(res);
  }

  return (await res.json()) as ApiSuccessEnvelope<T>;
}

export const apiClient = {
  get: <T>(path: string, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiRequest<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiRequest<T>(path, { ...options, method: "POST", body }),
  patch: <T>(path: string, body?: unknown, options?: Omit<ApiRequestOptions, "method" | "body">) =>
    apiRequest<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: Omit<ApiRequestOptions, "method">) =>
    apiRequest<T>(path, { ...options, method: "DELETE" }),
};
