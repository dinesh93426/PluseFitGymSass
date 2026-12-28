import { NextFunction, Request, Response } from "express";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { verifyAccessToken } from "../utils/crypto";
import { AppError } from "../utils/apiResponse";
import { SYSTEM_ROLE_SLUGS } from "../modules/rbac/permissions";

/**
 * Verifies Bearer access token, loads live user, organization, roles, permissions, and branches.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Authentication required", 401);
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError("Authentication token missing", 401);
    }

    let decoded;
    try {
      decoded = verifyAccessToken(token);
    } catch {
      throw new AppError("Invalid or expired access token", 401);
    }

    const rows = await prisma.$queryRaw<
      Array<{
        id: string;
        organizationId: string | null;
        email: string;
        fullName: string;
        status: string;
        branchId: string | null;
        allBranchesAccess: boolean;
        orgStatus: string | null;
        orgDeletedAt: Date | null;
        roleSlugs: string[] | null;
        permissionCodes: string[] | null;
        userBranchIds: string[] | null;
      }>
    >`
      SELECT
        u."id",
        u."organizationId",
        u."email",
        u."fullName",
        u."status"::text AS "status",
        u."branchId",
        u."allBranchesAccess",
        o."status"::text AS "orgStatus",
        o."deletedAt" AS "orgDeletedAt",
        ARRAY(
          SELECT DISTINCT r."slug"
          FROM "roles" r
          WHERE r."slug" <> ${SYSTEM_ROLE_SLUGS.SUPER_ADMIN}
            AND (
              r."id" = u."roleId"
              OR EXISTS (
                SELECT 1 FROM "user_roles" ur
                WHERE ur."userId" = u."id" AND ur."roleId" = r."id"
              )
            )
        ) AS "roleSlugs",
        ARRAY(
          SELECT DISTINCT p."code"
          FROM "permissions" p
          INNER JOIN "role_permissions" rp ON rp."permissionId" = p."id"
          INNER JOIN "roles" r ON r."id" = rp."roleId"
          WHERE r."slug" <> ${SYSTEM_ROLE_SLUGS.SUPER_ADMIN}
            AND (
              r."id" = u."roleId"
              OR EXISTS (
                SELECT 1 FROM "user_roles" ur
                WHERE ur."userId" = u."id" AND ur."roleId" = r."id"
              )
            )
        ) AS "permissionCodes",
        ARRAY(
          SELECT DISTINCT ub."branchId"::text
          FROM "user_branches" ub
          WHERE ub."userId" = u."id"
        ) AS "userBranchIds"
      FROM "users" u
      LEFT JOIN "organizations" o ON o."id" = u."organizationId"
      WHERE u."id" = ${decoded.sub}::uuid
        AND u."organizationId" = ${decoded.orgId}::uuid
        AND u."deletedAt" IS NULL
      LIMIT 1
    `;

    const user = rows[0];
    if (!user || user.status !== "ACTIVE" || !user.organizationId) {
      throw new AppError("Account is inactive or no longer exists", 401);
    }

    if (user.orgDeletedAt || user.orgStatus === "SUSPENDED" || !user.orgStatus) {
      throw new AppError("Organization is suspended or unavailable", 403);
    }

    const roles = user.roleSlugs ?? [];
    const branchIdSet = new Set<string>(user.userBranchIds ?? []);
    if (user.branchId) {
      branchIdSet.add(user.branchId);
    }

    const isTopOrgAdmin = roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER);
    const isBranchLimited =
      roles.includes(SYSTEM_ROLE_SLUGS.BRANCH_MANAGER) ||
      roles.includes(SYSTEM_ROLE_SLUGS.TRAINER);

    req.auth = {
      userId: user.id,
      organizationId: user.organizationId,
      email: user.email,
      fullName: user.fullName,
      roles,
      permissions: user.permissionCodes ?? [],
      branchIds: Array.from(branchIdSet),
      allBranchesAccess: !isBranchLimited && (isTopOrgAdmin || user.allBranchesAccess),
    };

    req.tenant = {
      organizationId: user.organizationId,
      userId: user.id,
      roleSlug: roles[0],
    };

    next();
  } catch (err) {
    next(err);
  }
}

export function authorize(...allowedRoles: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError("Authentication required", 401));
    }
    const hasRole = req.auth.roles.some((r) => allowedRoles.includes(r));
    if (!hasRole) {
      return next(new AppError("Insufficient role privileges", 403));
    }
    next();
  };
}

export function requirePermission(permissionCode: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError("Authentication required", 401));
    }
    const isSuperOrOwner = req.auth.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER);

    if (!isSuperOrOwner && !req.auth.permissions.includes(permissionCode)) {
      return next(new AppError(`Missing required permission: ${permissionCode}`, 403));
    }
    next();
  };
}

export function requireAnyPermission(...permissionCodes: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.auth) {
      return next(new AppError("Authentication required", 401));
    }
    const isSuperOrOwner = req.auth.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER);

    if (!isSuperOrOwner && !permissionCodes.some((c) => req.auth!.permissions.includes(c))) {
      return next(
        new AppError(`Missing required permission: ${permissionCodes.join(" or ")}`, 403)
      );
    }
    next();
  };
}

/**
 * Verifies authenticated organization scope and rejects any attempt to override organizationId via params/query/body.
 */
export function requireOrganization(req: Request, _res: Response, next: NextFunction) {
  if (!req.auth?.organizationId) {
    return next(new AppError("Organization context required", 401));
  }

  const candidateOrgId =
    (typeof req.params.organizationId === "string" && req.params.organizationId) ||
    (typeof req.query.organizationId === "string" && req.query.organizationId) ||
    (req.body && typeof req.body.organizationId === "string" && req.body.organizationId) ||
    null;

  if (candidateOrgId && candidateOrgId !== req.auth.organizationId) {
    return next(new AppError("Forbidden: cross-organization access is not permitted", 403));
  }

  next();
}

/**
 * Enforces branch-level access within the authenticated organization.
 */
export function requireBranchAccess(paramName = "branchId") {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) {
        throw new AppError("Authentication required", 401);
      }

      const branchId =
        (typeof req.params[paramName] === "string" && req.params[paramName]) ||
        (typeof req.query[paramName] === "string" && req.query[paramName]) ||
        (req.body && typeof req.body[paramName] === "string" && req.body[paramName]) ||
        null;

      if (!branchId) {
        return next();
      }

      const branch = await prisma.branch.findFirst({
        where: { id: branchId, organizationId: req.auth.organizationId, deletedAt: null },
        select: { id: true },
      });

      if (!branch) {
        throw new AppError("Branch not found in your organization", 404);
      }

      if (!req.auth.allBranchesAccess && !req.auth.branchIds.includes(branchId)) {
        throw new AppError("Forbidden: you do not have access to this branch", 403);
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

/**
 * CSRF protection for cookie-based refresh/logout routes by validating Origin/Referer when supplied by browsers.
 */
export function verifyCookieOrigin(req: Request, _res: Response, next: NextFunction) {
  const origin = req.headers.origin;
  if (!origin) {
    return next();
  }
  const hostOrigin = req.headers.host ? `${req.protocol}://${req.headers.host}` : null;
  const allowed = [...env.corsOrigins, ...(hostOrigin ? [hostOrigin] : [])];
  if (!allowed.includes(origin)) {
    return next(new AppError("Forbidden cross-site cookie request origin", 403));
  }
  next();
}
