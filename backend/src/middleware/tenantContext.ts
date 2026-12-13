import { PlatformAdminRole } from "@prisma/client";
import { NextFunction, Request, Response } from "express";

export interface AuthenticatedContext {
  userId: string;
  organizationId: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
  branchIds: string[];
  allBranchesAccess: boolean;
}

export interface TenantContext {
  organizationId: string;
  userId: string;
  roleSlug?: string;
}

export interface PlatformAdminContext {
  userId: string;
  email: string;
  fullName: string;
  role: PlatformAdminRole;
  sessionId: string;
  mustChangePassword: boolean;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedContext;
      tenant?: TenantContext;
      platformAdmin?: PlatformAdminContext;
    }
  }
}

/**
 * Resets per-request auth/tenant context before route handlers run.
 * Authenticated routes populate `req.auth` and `req.tenant` exclusively from verified JWTs.
 */
export function attachTenantContext(req: Request, _res: Response, next: NextFunction) {
  req.auth = undefined;
  req.tenant = undefined;
  req.platformAdmin = undefined;
  next();
}
