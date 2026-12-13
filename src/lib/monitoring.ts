"use client";

import { apiClient } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";

let installed = false;

export async function reportFrontendError(params: {
  message: string;
  route?: string;
  code?: string;
  component?: string;
}) {
  try {
    await apiClient.post(
      API_ENDPOINTS.MONITORING.FRONTEND_ERROR,
      {
        message: params.message.slice(0, 500),
        route: params.route ?? (typeof window !== "undefined" ? window.location.pathname : "unknown"),
        code: params.code ?? "FRONTEND_ERROR",
        component: params.component,
      },
      { skipAuth: true, skipRefreshRetry: true }
    );
  } catch {
    // Never throw from error reporter
  }
}

export function installGlobalFrontendErrorListeners() {
  if (installed || typeof window === "undefined") return;
  installed = true;

  window.addEventListener("error", (event) => {
    void reportFrontendError({
      message: event.message || "Unhandled window error",
      code: "WINDOW_ERROR",
    });
  });

  window.addEventListener("unhandledrejection", (event) => {
    const reason = event.reason;
    const message =
      reason instanceof Error
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "Unhandled promise rejection";
    void reportFrontendError({
      message,
      code: "UNHANDLED_REJECTION",
    });
  });
}
