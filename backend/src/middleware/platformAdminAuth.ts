import { NextFunction, Request, Response } from "express";
import { PlatformAdminRole } from "@prisma/client";
import { prisma } from "../config/database";
import { PlatformAdminContext } from "./tenantContext";
import { AppError } from "../utils/apiResponse";
import { verifyPlatformAdminAccessToken } from "../utils/crypto";

const ROLE_PERMISSIONS: Record<PlatformAdminRole, readonly string[]> = {
  SUPER_ADMIN: ["*"],
  OPERATIONS_ADMIN: [
    "dashboard.read",
    "organizations.read",
    "organizations.manage",
    "branches.read",
    "branches.manage",
    "credits.read",
    "subscriptions.read",
    "plans.read",
    "sales.read",
    "sales.manage",
    "audit.read",
  ],
  BILLING_ADMIN: [
    "dashboard.read",
    "organizations.read",
    "credits.read",
    "credits.manage",
    "subscriptions.read",
    "subscriptions.manage",
    "plans.read",
    "plans.manage",
    "revenue.read",
    "audit.read",
  ],
  SUPPORT_ADMIN: [
    "dashboard.read",
    "organizations.read",
    "organizations.manage",
    "branches.read",
    "credits.read",
    "subscriptions.read",
    "audit.read",
  ],
  VIEWER: [
    "dashboard.read",
    "organizations.read",
    "branches.read",
    "credits.read",
    "subscriptions.read",
    "plans.read",
    "revenue.read",
    "audit.read",
  ],
};

export async function authenticatePlatformAdmin(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith("Bearer ")) {
      throw new AppError("Platform admin authentication required", 401);
    }

    let decoded;
    try {
      decoded = verifyPlatformAdminAccessToken(authHeader.slice(7).trim());
    } catch {
      throw new AppError("Invalid or expired platform admin access token", 401);
    }

    const session = await prisma.platformAdminSession.findFirst({
      where: {
        id: decoded.sessionId,
        userId: decoded.sub,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
            status: true,
            deletedAt: true,
            organizationId: true,
            platformAdminGrant: {
              select: {
                role: true,
                mustChangePassword: true,
                revokedAt: true,
              },
            },
          },
        },
      },
    });

    const grant = session?.user.platformAdminGrant;
    if (
      !session ||
      !session.user ||
      session.user.deletedAt ||
      session.user.status !== "ACTIVE" ||
      session.user.organizationId !== null ||
      !grant ||
      grant.revokedAt
    ) {
      throw new AppError("Platform admin account is inactive or access has been revoked", 401);
    }

    const context: PlatformAdminContext = {
      userId: session.user.id,
      email: session.user.email,
      fullName: session.user.fullName,
      role: grant.role,
      sessionId: session.id,
      mustChangePassword: grant.mustChangePassword,
    };
    req.platformAdmin = context;
    next();
  } catch (err) {
    next(err);
  }
}

export function requirePlatformAdminSetupComplete(
  req: Request,
  _res: Response,
  next: NextFunction
) {
  if (!req.platformAdmin) {
    return next(new AppError("Platform admin authentication required", 401));
  }
  if (req.platformAdmin.mustChangePassword) {
    return next(new AppError("Change your temporary password before using the admin portal", 428));
  }
  next();
}

export function requirePlatformAdminPermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const admin = req.platformAdmin;
    if (!admin) return next(new AppError("Platform admin authentication required", 401));
    if (admin.mustChangePassword) {
      return next(new AppError("Change your temporary password before using the admin portal", 428));
    }
    const permissions = ROLE_PERMISSIONS[admin.role];
    if (!permissions.includes("*") && !permissions.includes(permission)) {
      return next(new AppError(`Missing platform admin permission: ${permission}`, 403));
    }
    next();
  };
}

export function requirePlatformAdminRole(role: PlatformAdminRole) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const admin = req.platformAdmin;
    if (!admin) return next(new AppError("Platform admin authentication required", 401));
    if (admin.mustChangePassword) {
      return next(new AppError("Change your temporary password before using the admin portal", 428));
    }
    if (admin.role !== role) {
      return next(new AppError(`Required platform admin role: ${role}`, 403));
    }
    next();
  };
}
