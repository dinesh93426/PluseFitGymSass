import assert from "node:assert/strict";
import test from "node:test";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";
import { errorHandler } from "../src/middleware/errorHandler";

test("reports missing Prisma tables or columns as schema-not-ready", () => {
  let statusCode = 0;
  let responseBody: Record<string, unknown> | undefined;
  const response = {
    status(code: number) {
      statusCode = code;
      return this;
    },
    json(body: Record<string, unknown>) {
      responseBody = body;
      return this;
    },
  } as unknown as Response;
  const request = {
    method: "POST",
    originalUrl: "/api/v1/trainers",
  } as Request;
  const error = new Prisma.PrismaClientKnownRequestError("Column does not exist", {
    code: "P2022",
    clientVersion: "test",
  });

  errorHandler(error, request, response, () => undefined);

  assert.equal(statusCode, 503);
  assert.equal(responseBody?.message, "Database schema is not up to date. Apply pending Prisma migrations before serving requests.");
  assert.equal(
    (responseBody?.error as { code?: string } | undefined)?.code,
    "DATABASE_SCHEMA_NOT_READY"
  );
});
