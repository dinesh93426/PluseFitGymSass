import crypto from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";
import { recordApiMetric } from "../services/monitoring.service";
import { logger } from "../utils/logger";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/**
 * Attaches a unique X-Request-Id, records response-time metrics, and emits structured logs without headers, tokens, or PII.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const incomingId = req.headers["x-request-id"];
  const requestId =
    typeof incomingId === "string" && incomingId.trim().length > 0 && incomingId.length <= 64
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  const start = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - start;
    const cleanPath = req.originalUrl.split("?")[0] ?? req.originalUrl;

    recordApiMetric({
      method: req.method,
      path: cleanPath,
      statusCode: res.statusCode,
      durationMs,
    });

    if (env.NODE_ENV === "test") return;

    const meta = {
      requestId,
      method: req.method,
      path: cleanPath,
      statusCode: res.statusCode,
      durationMs,
      organizationId: req.auth?.organizationId ?? null,
    };

    if (res.statusCode >= 500) {
      logger.error("HTTP request failed", meta);
    } else if (res.statusCode >= 400) {
      logger.warn("HTTP client error", meta);
    } else {
      logger.info("HTTP request completed", meta);
    }
  });
  next();
}
