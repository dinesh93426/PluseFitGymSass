import { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "../../config/database";
import { AppError } from "../../utils/apiResponse";
import { hashPassword } from "../../utils/crypto";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import {
  getHighestRoleRank,
  ROLE_RANK,
  SYSTEM_ROLE_SLUGS,
} from "../rbac/permissions";
import { createUserSchema, updateUserSchema } from "./users.validation";

type CreateUserInput = z.infer<typeof createUserSchema>;
type UpdateUserInput = z.infer<typeof updateUserSchema>;

function serializeUser(u: {
  id: string;
  organizationId: string | null;
  fullName: string;
  email: string;
  phone: string | null;
  status: string;
  allBranchesAccess: boolean;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  role: { id: string; slug: string; name: string } | null;
  userRoles: Array<{ role: { id: string; slug: string; name: string } }>;
  userBranches: Array<{ branch: { id: string; code: string; name: string } }>;
}) {
  return {
    id: u.id,
    organizationId: u.organizationId,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    status: u.status,
    allBranchesAccess: u.allBranchesAccess,
    emailVerified: Boolean(u.emailVerifiedAt),
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    roles: Array.from(
      new Map(
        [
          ...(u.role ? [u.role] : []),
          ...u.userRoles.map((ur) => ur.role),
        ].map((role) => [role.slug, role])
      ).values()
    ),
    branches: u.userBranches.map((ub) => ub.branch),
  };
}

const USER_SELECT_INCLUDE = {
  role: { select: { id: true, slug: true, name: true } },
  userRoles: { include: { role: { select: { id: true, slug: true, name: true } } } },
  userBranches: { include: { branch: { select: { id: true, code: true, name: true } } } },
} as const;

function getUserBranchScope(caller: AuthenticatedContext): Prisma.UserWhereInput {
  if (caller.allBranchesAccess) return {};
  return {
    OR: [
      { branchId: { in: caller.branchIds } },
      { userBranches: { some: { branchId: { in: caller.branchIds } } } },
    ],
  };
}

export async function listUsers(caller: AuthenticatedContext) {
  const users = await prisma.user.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      ...getUserBranchScope(caller),
    },
    include: USER_SELECT_INCLUDE,
    orderBy: { createdAt: "desc" },
  });
  return users.map(serializeUser);
}

export async function getUserById(caller: AuthenticatedContext, targetUserId: string) {
  const user = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      organizationId: caller.organizationId,
      deletedAt: null,
      ...getUserBranchScope(caller),
    },
    include: USER_SELECT_INCLUDE,
  });
  if (!user) {
    throw new AppError("User not found in your organization", 404);
  }
  return serializeUser(user);
}

export async function createUser(
  caller: AuthenticatedContext,
  input: CreateUserInput,
  ipAddress?: string
) {
  const existingEmail = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existingEmail) {
    throw new AppError("A user with this email already exists", 409);
  }

  const roles = await prisma.role.findMany({
    where: { organizationId: caller.organizationId, slug: { in: input.roleSlugs } },
  });
  if (roles.length !== input.roleSlugs.length) {
    throw new AppError("One or more specified roles do not exist in your organization", 400);
  }
  if (roles.some((role) => role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN)) {
    throw new AppError("Platform administrator access can only be provisioned from the FitBoat Admin Portal", 403);
  }

  const callerRank = getHighestRoleRank(caller.roles);
  for (const r of roles) {
    const rank = ROLE_RANK[r.slug] ?? 40;
    if (rank > callerRank || (r.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN && !caller.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN))) {
      throw new AppError(`Forbidden: cannot grant role '${r.slug}' above your privilege level`, 403);
    }
  }

  const branchLimitedRole = roles.some(
    (role) =>
      role.slug === SYSTEM_ROLE_SLUGS.BRANCH_MANAGER ||
      role.slug === SYSTEM_ROLE_SLUGS.TRAINER
  );
  if (branchLimitedRole && roles.length !== 1) {
    throw new AppError("Branch managers and trainers cannot be combined with other roles", 400);
  }
  if (branchLimitedRole && input.branchIds.length !== 1) {
    throw new AppError("Branch managers and trainers must be assigned to exactly one branch", 400);
  }
  if (branchLimitedRole && input.allBranchesAccess) {
    throw new AppError("Branch managers and trainers cannot be granted all-branch access", 400);
  }
  if (!caller.allBranchesAccess && !input.branchIds.every((id) => caller.branchIds.includes(id))) {
    throw new AppError("Forbidden: cannot assign a user outside your branch access", 403);
  }

  if (input.branchIds.length > 0) {
    const branchCount = await prisma.branch.count({
      where: {
        id: { in: input.branchIds },
        organizationId: caller.organizationId,
        deletedAt: null,
      },
    });
    if (branchCount !== input.branchIds.length) {
      throw new AppError("One or more branch IDs do not belong to your organization", 403);
    }
  }

  const passwordHash = await hashPassword(input.password);

  const created = await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchIds[0] ?? null,
        roleId: roles[0]!.id,
        fullName: input.fullName,
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        allBranchesAccess: branchLimitedRole ? false : input.allBranchesAccess,
        status: "ACTIVE",
      },
    });

    await tx.userRole.createMany({
      data: roles.map((r) => ({ userId: user.id, roleId: r.id })),
    });

    if (input.branchIds.length > 0) {
      await tx.userBranch.createMany({
        data: input.branchIds.map((branchId) => ({ userId: user.id, branchId })),
      });
    }

    return tx.user.findUniqueOrThrow({
      where: { id: user.id },
      include: USER_SELECT_INCLUDE,
    });
  }, { timeout: 20000, maxWait: 10000 });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "USER_CREATED",
    targetType: "User",
    targetId: created.id,
    metadata: { roleSlugs: input.roleSlugs },
    ipAddress,
  });

  return serializeUser(created);
}

export async function updateUser(
  caller: AuthenticatedContext,
  targetUserId: string,
  input: UpdateUserInput,
  ipAddress?: string
) {
  const target = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      organizationId: caller.organizationId,
      deletedAt: null,
      ...getUserBranchScope(caller),
    },
    include: USER_SELECT_INCLUDE,
  });
  if (!target) {
    throw new AppError("User not found in your organization", 404);
  }

  const targetRoles = Array.from(
    new Set([
      ...(target.role ? [target.role.slug] : []),
      ...target.userRoles.map((ur) => ur.role.slug),
    ])
  );
  const callerRank = getHighestRoleRank(caller.roles);
  const targetRank = getHighestRoleRank(targetRoles);

  if (targetUserId !== caller.userId && targetRank > callerRank) {
    throw new AppError("Forbidden: cannot modify a user with higher privileges", 403);
  }

  // Prevent self-escalation via role or allBranchesAccess changes
  if (targetUserId === caller.userId && (input.roleSlugs || input.allBranchesAccess !== undefined || input.status === "INACTIVE")) {
    throw new AppError("Forbidden: cannot alter your own roles, branch scope, or deactivate yourself", 403);
  }

  let resolvedRoles: Array<{ id: string; slug: string }> | null = null;
  if (input.roleSlugs) {
    const found = await prisma.role.findMany({
      where: { organizationId: caller.organizationId, slug: { in: input.roleSlugs } },
      select: { id: true, slug: true },
    });
    if (found.length !== input.roleSlugs.length) {
      throw new AppError("Invalid role slug(s) for organization", 400);
    }
    if (found.some((role) => role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN)) {
      throw new AppError("Platform administrator access can only be provisioned from the FitBoat Admin Portal", 403);
    }
    for (const r of found) {
      const rank = ROLE_RANK[r.slug] ?? 40;
      if (rank > callerRank || (r.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN && !caller.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN))) {
        throw new AppError(`Forbidden: cannot grant role '${r.slug}' above your privilege level`, 403);
      }
    }
    // Protect last GYM_OWNER from demotion
    const wasOwner = targetRoles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER);
    const remainsOwner = found.some((r) => r.slug === SYSTEM_ROLE_SLUGS.GYM_OWNER);
    if (wasOwner && !remainsOwner) {
      const ownerCount = await prisma.userRole.count({
        where: {
          role: { organizationId: caller.organizationId, slug: SYSTEM_ROLE_SLUGS.GYM_OWNER },
          user: { deletedAt: null, status: "ACTIVE" },
        },
      });
      if (ownerCount <= 1) {
        throw new AppError("Organization must retain at least one active Gym Owner", 400);
      }
    }
    resolvedRoles = found;
  }

  const effectiveRoles = resolvedRoles?.map((role) => role.slug) ?? targetRoles;
  const branchLimitedRole =
    effectiveRoles.includes(SYSTEM_ROLE_SLUGS.BRANCH_MANAGER) ||
    effectiveRoles.includes(SYSTEM_ROLE_SLUGS.TRAINER);
  if (branchLimitedRole && effectiveRoles.length !== 1) {
    throw new AppError("Branch managers and trainers cannot be combined with other roles", 400);
  }
  const effectiveBranchIds =
    input.branchIds ??
    Array.from(new Set([
      ...target.userBranches.map((userBranch) => userBranch.branch.id),
      ...(target.branchId ? [target.branchId] : []),
    ]));
  if (branchLimitedRole && effectiveBranchIds.length !== 1) {
    throw new AppError("Branch managers and trainers must be assigned to exactly one branch", 400);
  }
  if (branchLimitedRole && input.allBranchesAccess === true) {
    throw new AppError("Branch managers and trainers cannot be granted all-branch access", 400);
  }
  if (
    !caller.allBranchesAccess &&
    !effectiveBranchIds.every((branchId) => caller.branchIds.includes(branchId))
  ) {
    throw new AppError("Forbidden: cannot assign a user outside your branch access", 403);
  }

  if (input.status === "INACTIVE" && targetRoles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER)) {
    const ownerCount = await prisma.userRole.count({
      where: {
        role: { organizationId: caller.organizationId, slug: SYSTEM_ROLE_SLUGS.GYM_OWNER },
        user: { deletedAt: null, status: "ACTIVE" },
      },
    });
    if (ownerCount <= 1) {
      throw new AppError("Cannot deactivate the last active Gym Owner", 400);
    }
  }

  if (input.branchIds) {
    const branchCount = await prisma.branch.count({
      where: {
        id: { in: input.branchIds },
        organizationId: caller.organizationId,
        deletedAt: null,
      },
    });
    if (branchCount !== input.branchIds.length) {
      throw new AppError("One or more branch IDs do not belong to your organization", 403);
    }
  }

  const updated = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: targetUserId },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(branchLimitedRole
          ? { allBranchesAccess: false }
          : input.allBranchesAccess !== undefined
            ? { allBranchesAccess: input.allBranchesAccess }
            : {}),
        ...(resolvedRoles ? { roleId: resolvedRoles[0]!.id } : {}),
        ...(input.branchIds ? { branchId: input.branchIds[0] ?? null } : {}),
      },
    });

    if (resolvedRoles) {
      await tx.userRole.deleteMany({ where: { userId: targetUserId } });
      await tx.userRole.createMany({
        data: resolvedRoles.map((r) => ({ userId: targetUserId, roleId: r.id })),
      });
    }

    if (input.branchIds) {
      await tx.userBranch.deleteMany({ where: { userId: targetUserId } });
      if (input.branchIds.length > 0) {
        await tx.userBranch.createMany({
          data: input.branchIds.map((branchId) => ({ userId: targetUserId, branchId })),
        });
      }
    }

    if (input.status === "INACTIVE") {
      await tx.session.updateMany({
        where: { userId: targetUserId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }

    return tx.user.findUniqueOrThrow({
      where: { id: targetUserId },
      include: USER_SELECT_INCLUDE,
    });
  }, { timeout: 20000, maxWait: 10000 });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "USER_UPDATED",
    targetType: "User",
    targetId: targetUserId,
    metadata: { updatedFields: Object.keys(input) },
    ipAddress,
  });

  return serializeUser(updated);
}

export async function setUserPassword(
  caller: AuthenticatedContext,
  targetUserId: string,
  password: string,
  ipAddress?: string
) {
  if (!caller.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER)) {
    throw new AppError("Only a Gym Owner can set another user's password", 403);
  }
  if (targetUserId === caller.userId) {
    throw new AppError("Use the change-password flow to update your own password", 400);
  }

  const target = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      organizationId: caller.organizationId,
      deletedAt: null,
      ...getUserBranchScope(caller),
    },
    include: USER_SELECT_INCLUDE,
  });
  if (!target) {
    throw new AppError("User not found in your organization", 404);
  }

  const targetRoles = Array.from(
    new Set([
      ...(target.role ? [target.role.slug] : []),
      ...target.userRoles.map((userRole) => userRole.role.slug),
    ])
  );
  if (
    targetRoles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER) ||
    targetRoles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN)
  ) {
    throw new AppError("A Gym Owner can only set passwords for non-owner team accounts", 403);
  }

  const passwordHash = await hashPassword(password);
  const resetResult = await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: target.id },
      data: {
        passwordHash,
        mustChangePassword: false,
        failedLoginAttempts: 0,
        lockedUntil: null,
      },
    });
    const sessions = await tx.session.updateMany({
      where: {
        userId: target.id,
        organizationId: caller.organizationId,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
    await tx.passwordResetToken.deleteMany({ where: { userId: target.id } });
    return sessions.count;
  }, { timeout: 20000, maxWait: 10000 });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "USER_PASSWORD_SET_BY_OWNER",
    targetType: "User",
    targetId: target.id,
    metadata: { revokedSessions: resetResult },
    ipAddress,
  });

  return { userId: target.id, revokedSessions: resetResult };
}

export async function deleteUser(
  caller: AuthenticatedContext,
  targetUserId: string,
  ipAddress?: string
) {
  if (targetUserId === caller.userId) {
    throw new AppError("Cannot delete your own active account", 400);
  }

  const target = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      organizationId: caller.organizationId,
      deletedAt: null,
      ...getUserBranchScope(caller),
    },
    include: USER_SELECT_INCLUDE,
  });
  if (!target) {
    throw new AppError("User not found in your organization", 404);
  }

  const targetRoles = target.userRoles.map((ur) => ur.role.slug);
  if (targetRoles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER)) {
    const ownerCount = await prisma.userRole.count({
      where: {
        role: { organizationId: caller.organizationId, slug: SYSTEM_ROLE_SLUGS.GYM_OWNER },
        user: { deletedAt: null, status: "ACTIVE" },
      },
    });
    if (ownerCount <= 1) {
      throw new AppError("Cannot delete the last Gym Owner of the organization", 400);
    }
  }

  const callerRank = getHighestRoleRank(caller.roles);
  if (getHighestRoleRank(targetRoles) > callerRank) {
    throw new AppError("Forbidden: cannot delete a user with higher privileges", 403);
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: targetUserId },
      data: { deletedAt: new Date(), status: "INACTIVE" },
    }),
    prisma.session.updateMany({
      where: { userId: targetUserId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "USER_DELETED",
    targetType: "User",
    targetId: targetUserId,
    ipAddress,
  });
}

export async function revokeUserSessions(
  caller: AuthenticatedContext,
  targetUserId: string,
  ipAddress?: string
) {
  const target = await prisma.user.findFirst({
    where: {
      id: targetUserId,
      organizationId: caller.organizationId,
      deletedAt: null,
      ...getUserBranchScope(caller),
    },
    select: { id: true },
  });
  if (!target) {
    throw new AppError("User not found in your organization", 404);
  }

  const result = await prisma.session.updateMany({
    where: { userId: targetUserId, organizationId: caller.organizationId, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "SESSIONS_REVOKED",
    targetType: "User",
    targetId: targetUserId,
    metadata: { count: result.count },
    ipAddress,
  });

  return { revokedCount: result.count };
}

export async function getRolesCatalog(organizationId: string) {
  const roles = await prisma.role.findMany({
    where: { organizationId },
    include: {
      rolePermissions: {
        include: { permission: { select: { id: true, code: true, module: true, action: true } } },
      },
    },
    orderBy: { name: "asc" },
  });

  return roles.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    permissions: r.rolePermissions.map((rp) => rp.permission.code),
  }));
}

export async function updateRolePermissions(
  caller: AuthenticatedContext,
  roleId: string,
  permissionCodes: string[],
  ipAddress?: string
) {
  const role = await prisma.role.findFirst({
    where: { id: roleId, organizationId: caller.organizationId },
  });
  if (!role) {
    throw new AppError("Role not found in your organization", 404);
  }

  if (role.slug === SYSTEM_ROLE_SLUGS.GYM_OWNER || role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN) {
    throw new AppError("System owner role permissions cannot be restricted or altered", 400);
  }

  const callerRank = getHighestRoleRank(caller.roles);
  if ((ROLE_RANK[role.slug] ?? 40) >= callerRank) {
    throw new AppError("Forbidden: cannot modify permissions for an equal or higher role", 403);
  }

  const perms = await prisma.permission.findMany({
    where: { code: { in: permissionCodes } },
    select: { id: true, code: true },
  });
  if (perms.length !== permissionCodes.length) {
    throw new AppError("One or more permission codes are invalid", 400);
  }

  const isCallerOwner =
    caller.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER);
  if (!isCallerOwner) {
    for (const p of perms) {
      if (!caller.permissions.includes(p.code)) {
        throw new AppError(`Forbidden: cannot grant permission '${p.code}' that you do not hold`, 403);
      }
    }
  }

  await prisma.$transaction([
    prisma.rolePermission.deleteMany({ where: { roleId: role.id } }),
    prisma.rolePermission.createMany({
      data: perms.map((p) => ({ roleId: role.id, permissionId: p.id })),
    }),
  ]);

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "ROLE_PERMISSIONS_UPDATED",
    targetType: "Role",
    targetId: role.id,
    metadata: { permissionCount: perms.length },
    ipAddress,
  });

  return { id: role.id, slug: role.slug, permissions: perms.map((p) => p.code) };
}
