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

const apiBaseUrl = (
  process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || "http://localhost:5000/api/v1"
).replace(/\/+$/, "");

let accessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAdminAccessToken(token: string | null) {
  accessToken = token;
}

async function refreshAdminAccessToken() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${apiBaseUrl}/admin/auth/refresh`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
      });
      if (!response.ok) {
        accessToken = null;
        return null;
      }
      const payload = (await response.json()) as ApiEnvelope<{ accessToken: string }>;
      accessToken = payload.data.accessToken;
      return accessToken;
    } catch {
      accessToken = null;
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
  let token = accessToken;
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
