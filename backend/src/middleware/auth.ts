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

    const user = await prisma.user.findFirst({
      where: {
        id: decoded.sub,
        organizationId: decoded.orgId,
        deletedAt: null,
      },
      include: {
        organization: {
          select: { id: true, status: true, deletedAt: true },
        },
        role: {
          include: {
            rolePermissions: { include: { permission: true } },
          },
        },
        userRoles: {
          include: {
            role: {
              include: {
                rolePermissions: { include: { permission: true } },
              },
            },
          },
        },
        userBranches: {
          select: { branchId: true },
        },
      },
    });

    if (!user || user.status !== "ACTIVE" || !user.organizationId) {
      throw new AppError("Account is inactive or no longer exists", 401);
    }

    if (!user.organization || user.organization.deletedAt || user.organization.status === "SUSPENDED") {
      throw new AppError("Organization is suspended or unavailable", 403);
    }

    const roleSlugSet = new Set<string>();
    const permissionSet = new Set<string>();

    if (user.role && user.role.slug !== SYSTEM_ROLE_SLUGS.SUPER_ADMIN) {
      roleSlugSet.add(user.role.slug);
      for (const rp of user.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    for (const ur of user.userRoles) {
      if (ur.role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN) continue;
      roleSlugSet.add(ur.role.slug);
      for (const rp of ur.role.rolePermissions) {
        permissionSet.add(rp.permission.code);
      }
    }

    const branchIdSet = new Set<string>(user.userBranches.map((ub) => ub.branchId));
    if (user.branchId) {
      branchIdSet.add(user.branchId);
    }

    const roles = Array.from(roleSlugSet);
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
      permissions: Array.from(permissionSet),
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
