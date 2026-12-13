import { env } from "../config/env";

type LogLevel = "debug" | "info" | "warn" | "error";

const LEVEL_PRIORITY: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const SENSITIVE_KEY_PATTERN =
  /password|passwd|secret|token|authorization|cookie|api[-_]?key|access[-_]?key|private[-_]?key|smtp[-_]?pass|rawBody|cvv|pin|otp/i;

const PII_KEY_PATTERN = /^(email|toEmail|phone|mobile|address|dob|dateOfBirth|gstin|pan|aadhaar)$/i;

function maskPiiValue(key: string, val: string): string {
  if (key.toLowerCase().includes("email") && val.includes("@")) {
    const [local, domain] = val.split("@");
    return `${(local ?? "").slice(0, 2)}***@${domain ?? "***"}`;
  }
  if (val.length > 4) {
    return `***${val.slice(-4)}`;
  }
  return "***";
}

export function sanitizeLogMeta(value: unknown, depth = 0): unknown {
  if (depth > 5) return "[TRUNCATED]";
  if (value === null || value === undefined) return value;
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      ...(env.NODE_ENV !== "production" && value.stack ? { stack: value.stack.split("\n").slice(0, 5).join("\n") } : {}),
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeLogMeta(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = "[REDACTED]";
      } else if (PII_KEY_PATTERN.test(k) && typeof v === "string") {
        out[k] = maskPiiValue(k, v);
      } else {
        out[k] = sanitizeLogMeta(v, depth + 1);
      }
    }
    return out;
  }
  return value;
}

function shouldLog(level: LogLevel): boolean {
  if (env.NODE_ENV === "test" && level !== "error") return false;
  const configured = (env.LOG_LEVEL as LogLevel) ?? "info";
  return LEVEL_PRIORITY[level] >= (LEVEL_PRIORITY[configured] ?? 20);
}

function emit(level: LogLevel, message: string, meta?: Record<string, unknown>) {
  if (!shouldLog(level)) return;
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    service: "pulsefit-os-api",
    environment: env.NODE_ENV,
    message,
    ...(meta ? (sanitizeLogMeta(meta) as Record<string, unknown>) : {}),
  };
  const line = JSON.stringify(entry);
  if (level === "error") {
    console.error(line);
  } else if (level === "warn") {
    console.warn(line);
  } else {
    console.info(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => emit("debug", message, meta),
  info: (message: string, meta?: Record<string, unknown>) => emit("info", message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => emit("warn", message, meta),
  error: (message: string, meta?: Record<string, unknown>) => emit("error", message, meta),
};
