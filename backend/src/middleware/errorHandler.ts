import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { env } from "../config/env";
import { AppError, sendError } from "../utils/apiResponse";
import { recordMonitoringError } from "../services/monitoring.service";
import { logger } from "../utils/logger";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(res, `Route ${req.method} ${req.originalUrl} not found`, 404, [], "NOT_FOUND");
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  const cleanPath = req.originalUrl.split("?")[0] ?? req.originalUrl;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      recordMonitoringError({
        source: "backend",
        code: err.code,
        message: err.message,
        path: cleanPath,
        statusCode: err.statusCode,
        requestId: req.requestId ?? null,
      });
      logger.error("Application error", {
        requestId: req.requestId ?? null,
        method: req.method,
        path: cleanPath,
        statusCode: err.statusCode,
        code: err.code,
        errorMessage: err.message,
      });
    }
    return sendError(res, err.message, err.statusCode, err.errors, err.code);
  }

  if (err instanceof ZodError) {
    const formatted = err.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
    return sendError(res, "Validation failed", 422, formatted, "VALIDATION_ERROR");
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return sendError(res, "A record with this unique value already exists.", 409, [], "CONFLICT");
    }
    if (err.code === "P2025") {
      return sendError(res, "Requested record was not found.", 404, [], "NOT_FOUND");
    }
    if (err.code === "P2021" || err.code === "P2022") {
      return sendError(
        res,
        "Database schema is not up to date. Apply pending Prisma migrations before serving requests.",
        503,
        [],
        "DATABASE_SCHEMA_NOT_READY"
      );
    }
    return sendError(res, "Database operation failed safely.", 400, [], "DATABASE_ERROR");
  }

  const safeMessage =
    env.NODE_ENV === "production"
      ? "Internal server error"
      : err instanceof Error
        ? err.message
        : "Something went wrong";

  recordMonitoringError({
    source: "backend",
    code: "INTERNAL_ERROR",
    message: err instanceof Error ? err.message : "Unknown error",
    path: cleanPath,
    statusCode: 500,
    requestId: req.requestId ?? null,
  });

  logger.error("Unhandled internal error", {
    requestId: req.requestId ?? null,
    method: req.method,
    path: cleanPath,
    statusCode: 500,
    code: "INTERNAL_ERROR",
    error: err,
  });

  return sendError(res, safeMessage, 500, [], "INTERNAL_ERROR");
}
