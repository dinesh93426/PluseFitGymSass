export interface ApiEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
}

export class AdminApiError extends Error {
  constructor(
    message: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "AdminApiError";
  }
}

export interface AdminRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  public?: boolean;
  retry?: boolean;
}

const apiBaseUrl = "/api/v1";

const ADMIN_AT_KEY = "fitboat_admin_at";
const ADMIN_RT_KEY = "fitboat_admin_rt";

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

function readAdminStorage(key: string): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeAdminStorage(key: string, val: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (val) window.localStorage.setItem(key, val);
    else window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export function setAdminAccessToken(token: string | null) {
  accessToken = token;
  writeAdminStorage(ADMIN_AT_KEY, token);
}

export function getAdminAccessToken(): string | null {
  if (!accessToken) {
    accessToken = readAdminStorage(ADMIN_AT_KEY);
  }
  return accessToken;
}

export function setAdminRefreshToken(token: string | null) {
  writeAdminStorage(ADMIN_RT_KEY, token);
}

export function getAdminRefreshToken(): string | null {
  return readAdminStorage(ADMIN_RT_KEY);
}

async function refreshAdminAccessToken() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const storedRt = getAdminRefreshToken();
      const response = await fetch(`${apiBaseUrl}/admin/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(storedRt ? { refreshToken: storedRt } : {}),
      });
      if (!response.ok) {
        setAdminAccessToken(null);
        setAdminRefreshToken(null);
        return null;
      }
      const payload = (await response.json()) as ApiEnvelope<{
        accessToken: string;
        refreshToken?: string;
      }>;
      setAdminAccessToken(payload.data.accessToken);
      if (payload.data.refreshToken) {
        setAdminRefreshToken(payload.data.refreshToken);
      }
      return payload.data.accessToken;
    } catch {
      setAdminAccessToken(null);
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

async function fetchAdminApi<T>(path: string, options: AdminRequestOptions, token: string | null) {
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !(options.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${apiBaseUrl}${path}`, {
    ...options,
    credentials: "include",
    headers,
    body:
      options.body === undefined
        ? undefined
        : options.body instanceof FormData
          ? options.body
          : JSON.stringify(options.body),
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { message?: string }
      | null;
    throw new AdminApiError(payload?.message || `Request failed (${response.status})`, response.status);
  }
  const payload = (await response.json()) as ApiEnvelope<T>;
  return payload.data;
}

export async function adminRequest<T>(
  path: string,
  options: AdminRequestOptions = {}
): Promise<T> {
  const { public: isPublic = false, retry = true, ...requestOptions } = options;
  let token = accessToken ?? readAdminStorage(ADMIN_AT_KEY);
  if (token) accessToken = token;
  if (!isPublic && !token) token = await refreshAdminAccessToken();
  let result: T;
  try {
    result = await fetchAdminApi<T>(path, requestOptions, isPublic ? null : token);
  } catch (error) {
    if (!(error instanceof AdminApiError) || error.status !== 401 || isPublic || !retry) {
      throw error;
    }
    token = await refreshAdminAccessToken();
    if (!token) throw error;
    result = await fetchAdminApi<T>(path, requestOptions, token);
  }
  return result;
}

export async function downloadAdminCsv(path: string) {
  let token = accessToken ?? (await refreshAdminAccessToken());
  if (!token) throw new AdminApiError("Sign in to download this report", 401);

  const request = () =>
    fetch(`${apiBaseUrl}${path}`, {
      credentials: "include",
      headers: { Authorization: `Bearer ${token}` },
    });
  let response = await request();
  if (response.status === 401) {
    token = await refreshAdminAccessToken();
    if (!token) throw new AdminApiError("Session expired. Sign in again.", 401);
    response = await request();
  }
  if (!response.ok) {
    throw new AdminApiError("Could not export credit transactions", response.status);
  }
  return response.blob();
}
