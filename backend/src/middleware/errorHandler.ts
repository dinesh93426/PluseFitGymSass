import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { Prisma } from "@prisma/client";
import { env } from "../config/env";
import { AppError, sendError } from "../utils/apiResponse";

export function notFoundHandler(req: Request, res: Response) {
  return sendError(res, `Route ${req.method} ${req.originalUrl} not found`, 404, [], "NOT_FOUND");
}

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
) {
  if (err instanceof AppError) {
    if (env.NODE_ENV !== "test" && err.statusCode >= 500) {
      console.error(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level: "error",
          requestId: req.requestId ?? null,
          method: req.method,
          path: req.originalUrl,
          statusCode: err.statusCode,
          code: err.code,
          message: err.message,
        })
      );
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
    return sendError(res, "Database operation failed safely.", 400, [], "DATABASE_ERROR");
  }

  const safeMessage =
    env.NODE_ENV === "production"
      ? "Internal server error"
      : err instanceof Error
        ? err.message
        : "Something went wrong";

  if (env.NODE_ENV !== "test") {
    console.error(
      JSON.stringify({
        timestamp: new Date().toISOString(),
        level: "error",
        requestId: req.requestId ?? null,
        method: req.method,
        path: req.originalUrl,
        statusCode: 500,
        code: "INTERNAL_ERROR",
        message: err instanceof Error ? err.message : "Unknown error",
      })
    );
  }

  return sendError(res, safeMessage, 500, [], "INTERNAL_ERROR");
}
