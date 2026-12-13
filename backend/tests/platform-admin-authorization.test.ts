import assert from "node:assert/strict";
import test from "node:test";
import { PlatformAdminRole } from "@prisma/client";
import { NextFunction, Request, Response } from "express";
import { requirePlatformAdminRole } from "../src/middleware/platformAdminAuth";
import { AppError } from "../src/utils/apiResponse";

function runRoleGuard(role?: PlatformAdminRole, mustChangePassword = false) {
  const req = {
    platformAdmin: role
      ? {
          userId: "admin-user",
          email: "admin@example.com",
          fullName: "Platform Admin",
          role,
          sessionId: "admin-session",
          mustChangePassword,
        }
      : undefined,
  } as Request;
  let error: unknown;
  let proceeded = false;
  const next: NextFunction = (nextError?: unknown) => {
    error = nextError;
    proceeded = nextError === undefined;
  };

  requirePlatformAdminRole(PlatformAdminRole.SUPER_ADMIN)(req, {} as Response, next);
  return { error, proceeded };
}

test("only SUPER_ADMIN can pass the organization provisioning role guard", () => {
  assert.equal(runRoleGuard(PlatformAdminRole.SUPER_ADMIN).proceeded, true);

  for (const role of [
    PlatformAdminRole.OPERATIONS_ADMIN,
    PlatformAdminRole.BILLING_ADMIN,
    PlatformAdminRole.SUPPORT_ADMIN,
    PlatformAdminRole.VIEWER,
  ]) {
    const result = runRoleGuard(role);
    assert.equal(result.proceeded, false);
    assert.ok(result.error instanceof AppError);
    assert.equal((result.error as AppError).statusCode, 403);
  }
});

test("organization provisioning role guard requires an authenticated setup-complete admin", () => {
  const unauthenticated = runRoleGuard();
  assert.ok(unauthenticated.error instanceof AppError);
  assert.equal((unauthenticated.error as AppError).statusCode, 401);

  const setupIncomplete = runRoleGuard(PlatformAdminRole.SUPER_ADMIN, true);
  assert.ok(setupIncomplete.error instanceof AppError);
  assert.equal((setupIncomplete.error as AppError).statusCode, 428);
});
