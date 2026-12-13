import crypto from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { env } from "../config/env";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
    }
  }
}

/**
 * Attaches a unique X-Request-Id and emits structured request logs without headers, tokens, or PII.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction) {
  const incomingId = req.headers["x-request-id"];
  const requestId =
    typeof incomingId === "string" && incomingId.trim().length > 0 && incomingId.length <= 64
      ? incomingId.trim()
      : crypto.randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  if (env.NODE_ENV === "test") {
    return next();
  }

  const start = Date.now();
  res.on("finish", () => {
    const durationMs = Date.now() - start;
    const payload = {
      timestamp: new Date().toISOString(),
      level: res.statusCode >= 500 ? "error" : res.statusCode >= 400 ? "warn" : "info",
      requestId,
      method: req.method,
      path: req.originalUrl.split("?")[0],
      statusCode: res.statusCode,
      durationMs,
      organizationId: req.auth?.organizationId ?? null,
    };
    console.info(JSON.stringify(payload));
  });
  next();
}
