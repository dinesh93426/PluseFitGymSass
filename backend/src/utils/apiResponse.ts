import { Response } from "express";

export function defaultErrorCodeForStatus(statusCode: number): string {
  switch (statusCode) {
    case 400:
      return "BAD_REQUEST";
    case 401:
      return "UNAUTHORIZED";
    case 403:
      return "FORBIDDEN";
    case 404:
      return "NOT_FOUND";
    case 409:
      return "CONFLICT";
    case 422:
      return "VALIDATION_ERROR";
    case 429:
      return "RATE_LIMITED";
    case 501:
      return "NOT_IMPLEMENTED";
    case 503:
      return "SERVICE_UNAVAILABLE";
    default:
      return statusCode >= 500 ? "INTERNAL_ERROR" : "API_ERROR";
  }
}

export class AppError extends Error {
  public readonly statusCode: number;
  public readonly errors: unknown[];
  public readonly code: string;

  constructor(message: string, statusCode = 400, errors: unknown[] = [], code?: string) {
    super(message);
    this.statusCode = statusCode;
    this.errors = errors;
    this.code = code ?? defaultErrorCodeForStatus(statusCode);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export function sendSuccess<T>(
  res: Response,
  message: string,
  data: T,
  statusCode = 200,
  meta: Record<string, unknown> | null = null
) {
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    meta,
  });
}

export function sendError(
  res: Response,
  message: string,
  statusCode = 500,
  errors: unknown[] = [],
  code?: string
) {
  const resolvedCode = code ?? defaultErrorCodeForStatus(statusCode);
  return res.status(statusCode).json({
    success: false,
    message,
    errors,
    error: {
      code: resolvedCode,
      details: errors,
    },
  });
}
