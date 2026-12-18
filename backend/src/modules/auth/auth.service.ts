import crypto from "node:crypto";
import { z } from "zod";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { AppError } from "../../utils/apiResponse";
import { assertOrganizationCapacity } from "../saas/entitlements.service";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  parseDurationMs,
  signAccessToken,
  signRefreshToken,
  verifyPassword,
  verifyRefreshToken,
} from "../../utils/crypto";
import { emailService } from "../../services/email.service";
import { recordAuditLog } from "../../services/audit.service";
import {
  getHighestRoleRank,
  provisionOrganizationRbac,
  ROLE_RANK,
  SYSTEM_ROLE_SLUGS,
} from "../rbac/permissions";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { registerOrganizationSchema, registerUserSchema } from "./auth.validation";

type RegisterOrgInput = z.infer<typeof registerOrganizationSchema>;
type RegisterUserInput = z.infer<typeof registerUserSchema>;

interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

const REFRESH_TTL_MS = parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000);
const EMAIL_VERIFY_TTL_MS = 24 * 60 * 60 * 1000;
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

function slugifyOrgName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 42);
  const suffix = crypto.randomBytes(3).toString("hex");
  return `${base || "gym"}-${suffix}`;
}

async function createUserSession(params: {
  userId: string;
  organizationId: string;
  familyId?: string;
  meta: RequestMeta;
}) {
  const sessionId = crypto.randomUUID();
  const familyId = params.familyId ?? crypto.randomUUID();
  const rawRefreshToken = signRefreshToken({
    sub: params.userId,
    orgId: params.organizationId,
    sessionId,
    familyId,
  });

  await prisma.session.create({
    data: {
      id: sessionId,
      userId: params.userId,
      organizationId: params.organizationId,
      refreshTokenHash: hashToken(rawRefreshToken),
      familyId,
      userAgent: params.meta.userAgent?.slice(0, 250),
      ipAddress: params.meta.ipAddress?.slice(0, 64),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });

  const accessToken = signAccessToken({
    sub: params.userId,
    orgId: params.organizationId,
  });

  return { accessToken, rawRefreshToken, sessionId, familyId };
}

export async function registerOrganization(input: RegisterOrgInput, meta: RequestMeta) {
  const existingEmail = await prisma.user.findUnique({
    where: { email: input.owner.email },
    select: { id: true },
  });

  if (existingEmail) {
    throw new AppError("An account with this email is already registered", 409);
  }

  const passwordHash = await hashPassword(input.owner.password);
  const rawVerifyToken = generateOpaqueToken(32);
  const verifyTokenHash = hashToken(rawVerifyToken);

  const result = await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.create({
      data: {
        name: input.gym.name,
        legalName: input.gym.name,
        slug: slugifyOrgName(input.gym.name),
        email: input.gym.businessEmail,
        phone: input.gym.businessPhone,
        address: input.gym.address,
        city: input.gym.city,
        state: input.gym.state,
        country: input.gym.country,
        gstin: input.gym.gstin || null,
        status: "TRIAL",
      },
    });

    const branch = await tx.branch.create({
      data: {
        organizationId: organization.id,
        code: `${input.gym.city.slice(0, 3).toUpperCase()}-01`,
        name: input.branch.name,
        city: input.gym.city,
        address: input.branch.address,
        phone: input.branch.phone,
        managerName: input.owner.fullName,
        status: "ACTIVE",
      },
    });

    const roleMap = await provisionOrganizationRbac(tx, organization.id);
    const ownerRoleId = roleMap.get(SYSTEM_ROLE_SLUGS.GYM_OWNER);
    if (!ownerRoleId) {
      throw new AppError("Failed to provision GYM_OWNER role", 500);
    }

    const user = await tx.user.create({
      data: {
        organizationId: organization.id,
        branchId: branch.id,
        roleId: ownerRoleId,
        fullName: input.owner.fullName,
        email: input.owner.email,
        phone: input.owner.phone,
        passwordHash,
        allBranchesAccess: true,
        status: "ACTIVE",
      },
    });

    await tx.userRole.create({
      data: { userId: user.id, roleId: ownerRoleId },
    });

    await tx.userBranch.create({
      data: { userId: user.id, branchId: branch.id },
    });

    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: verifyTokenHash,
        expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
      },
    });

    const starterPlan = await tx.subscriptionPlan.findFirst({
      where: { code: "STARTER", isActive: true, trialEligible: true },
      orderBy: { sortOrder: "asc" },
    });
    if (!starterPlan) {
      throw new AppError("FitBoat subscription plans are not configured. Please contact support.", 503);
    }

    const trialStart = new Date();
    const trialEnd = new Date(trialStart.getTime() + starterPlan.trialDays * 86400000);
    await tx.organizationSubscription.create({
      data: {
        organizationId: organization.id,
        subscriptionPlanId: starterPlan.id,
        cycle: starterPlan.billingCycleDefault,
        status: starterPlan.trialDays > 0 ? "TRIALING" : "UNPAID",
        currentPeriodStart: trialStart,
        currentPeriodEnd: trialEnd,
        trialStart: starterPlan.trialDays > 0 ? trialStart : null,
        trialEnd: starterPlan.trialDays > 0 ? trialEnd : null,
        nextBillingAt: starterPlan.trialDays > 0 ? trialEnd : null,
        billingEmail: input.owner.email,
        billingName: input.owner.fullName,
      },
    });

    return { organization, branch, user };
  }, { timeout: 45000, maxWait: 20000 });

  await emailService.sendVerificationEmail({
    to: result.user.email,
    fullName: result.user.fullName,
    rawToken: rawVerifyToken,
  });

  await recordAuditLog({
    organizationId: result.organization.id,
    actorUserId: result.user.id,
    action: "ORG_REGISTERED",
    targetType: "Organization",
    targetId: result.organization.id,
    ipAddress: meta.ipAddress,
  });

  return {
    organization: {
      id: result.organization.id,
      name: result.organization.name,
      slug: result.organization.slug,
      city: result.organization.city,
      state: result.organization.state,
      country: result.organization.country,
    },
    branch: {
      id: result.branch.id,
      code: result.branch.code,
      name: result.branch.name,
    },
    user: {
      id: result.user.id,
      fullName: result.user.fullName,
      email: result.user.email,
      role: SYSTEM_ROLE_SLUGS.GYM_OWNER,
      emailVerified: false,
    },
    verificationEmailSent: true,
  };
}

export async function registerUserInOrganization(
  caller: AuthenticatedContext,
  input: RegisterUserInput,
  meta: RequestMeta
) {
  const existingEmail = await prisma.user.findUnique({
    where: { email: input.email },
    select: { id: true },
  });
  if (existingEmail) {
    throw new AppError("An account with this email is already registered", 409);
  }

  const targetRole = await prisma.role.findFirst({
    where: { organizationId: caller.organizationId, slug: input.roleSlug },
  });
  if (!targetRole) {
    throw new AppError(`Role '${input.roleSlug}' not found in your organization`, 404);
  }

  if (targetRole.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN) {
    throw new AppError("Platform administrator access can only be provisioned from the FitBoat Admin Portal", 403);
  }

  const callerRank = getHighestRoleRank(caller.roles);
  const targetRank = ROLE_RANK[targetRole.slug] ?? 40;
  if (targetRank > callerRank || (targetRole.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN && !caller.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN))) {
    throw new AppError("Cannot assign a role higher than your own privileges", 403);
  }

  const branchLimitedRole =
    targetRole.slug === SYSTEM_ROLE_SLUGS.BRANCH_MANAGER ||
    targetRole.slug === SYSTEM_ROLE_SLUGS.TRAINER;
  if (branchLimitedRole && input.branchIds.length !== 1) {
    throw new AppError("Branch managers and trainers must be assigned to exactly one branch", 400);
  }
  if (branchLimitedRole && input.allBranchesAccess) {
    throw new AppError("Branch managers and trainers cannot be granted all-branch access", 400);
  }
  if (
    !caller.allBranchesAccess &&
    !input.branchIds.every((branchId) => caller.branchIds.includes(branchId))
  ) {
    throw new AppError("Forbidden: cannot assign a user outside your branch access", 403);
  }

  if (input.branchIds.length > 0) {
    const validCount = await prisma.branch.count({
      where: {
        id: { in: input.branchIds },
        organizationId: caller.organizationId,
        deletedAt: null,
      },
    });
    if (validCount !== input.branchIds.length) {
      throw new AppError("One or more branch IDs do not belong to your organization", 403);
    }
  }

  const passwordHash = await hashPassword(input.password);
  const rawVerifyToken = generateOpaqueToken(32);

  const created = await prisma.$transaction(async (tx) => {
    await assertOrganizationCapacity(tx, caller.organizationId, "maxStaff");
    const user = await tx.user.create({
      data: {
        organizationId: caller.organizationId,
        branchId: input.branchIds[0] ?? null,
        roleId: targetRole.id,
        fullName: input.fullName,
        email: input.email,
        phone: input.phone ?? null,
        passwordHash,
        allBranchesAccess: branchLimitedRole ? false : input.allBranchesAccess,
        status: "ACTIVE",
      },
    });

    await tx.userRole.create({
      data: { userId: user.id, roleId: targetRole.id },
    });

    if (input.branchIds.length > 0) {
      await tx.userBranch.createMany({
        data: input.branchIds.map((branchId) => ({ userId: user.id, branchId })),
      });
    }

    await tx.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawVerifyToken),
        expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
      },
    });

    return user;
  }, { timeout: 20000, maxWait: 10000 });

  await emailService.sendVerificationEmail({
    to: created.email,
    fullName: created.fullName,
    rawToken: rawVerifyToken,
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "USER_CREATED",
    targetType: "User",
    targetId: created.id,
    metadata: { roleSlug: targetRole.slug },
    ipAddress: meta.ipAddress,
  });

  return {
    id: created.id,
    fullName: created.fullName,
    email: created.email,
    organizationId: created.organizationId,
    roles: [targetRole.slug],
    branchIds: input.branchIds,
    allBranchesAccess: created.allBranchesAccess,
    emailVerified: false,
  };
}

export async function loginWithPassword(
  email: string,
  password: string,
  meta: RequestMeta
) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: {
      organization: { select: { id: true, name: true, slug: true, status: true, deletedAt: true } },
      role: { include: { rolePermissions: { include: { permission: true } } } },
      userRoles: { include: { role: { include: { rolePermissions: { include: { permission: true } } } } } },
      userBranches: { select: { branchId: true } },
    },
  });

  if (!user || user.deletedAt || !user.passwordHash) {
    throw new AppError("Invalid email or password", 401);
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError("Account temporarily locked due to repeated failed attempts. Try again later.", 429);
  }

  if (user.status !== "ACTIVE") {
    throw new AppError("User account is inactive", 403);
  }

  if (!user.organizationId || !user.organization) {
    throw new AppError("Invalid email or password", 401);
  }

  if (user.organization.deletedAt || user.organization.status === "SUSPENDED") {
    throw new AppError("Organization account is suspended", 403);
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    await prisma.user.update({
      where: { id: user.id },
      data: {
        failedLoginAttempts: nextAttempts,
        lockedUntil: nextAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS) : null,
      },
    });
    await recordAuditLog({
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: "LOGIN_FAILED",
      targetType: "User",
      targetId: user.id,
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Invalid email or password", 401);
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
  });

  const { accessToken, rawRefreshToken, sessionId } = await createUserSession({
    userId: user.id,
    organizationId: user.organizationId,
    meta,
  });

  const roleSet = new Set<string>();
  const permSet = new Set<string>();
  if (user.role && user.role.slug !== SYSTEM_ROLE_SLUGS.SUPER_ADMIN) {
    roleSet.add(user.role.slug);
    user.role.rolePermissions.forEach((rp) => permSet.add(rp.permission.code));
  }
  for (const ur of user.userRoles) {
    if (ur.role.slug === SYSTEM_ROLE_SLUGS.SUPER_ADMIN) continue;
    roleSet.add(ur.role.slug);
    ur.role.rolePermissions.forEach((rp) => permSet.add(rp.permission.code));
  }

  const branchSet = new Set<string>(user.userBranches.map((ub) => ub.branchId));
  if (user.branchId) branchSet.add(user.branchId);

  const roles = Array.from(roleSet);
  const isBranchLimited =
    roles.includes(SYSTEM_ROLE_SLUGS.BRANCH_MANAGER) ||
    roles.includes(SYSTEM_ROLE_SLUGS.TRAINER);
  const allBranchesAccess =
    !isBranchLimited &&
    (roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER) || user.allBranchesAccess);

  await recordAuditLog({
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "USER_LOGIN",
    targetType: "Session",
    targetId: sessionId,
    ipAddress: meta.ipAddress,
  });

  return {
    accessToken,
    rawRefreshToken,
    payload: {
      accessToken,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        emailVerified: Boolean(user.emailVerifiedAt),
        mustChangePassword: user.mustChangePassword,
      },
      organization: {
        id: user.organization.id,
        name: user.organization.name,
        slug: user.organization.slug,
      },
      roles,
      branchIds: Array.from(branchSet),
      allBranchesAccess,
      permissions: Array.from(permSet),
    },
  };
}

export async function rotateRefreshToken(rawRefreshToken: string, meta: RequestMeta) {
  let decoded;
  try {
    decoded = verifyRefreshToken(rawRefreshToken);
  } catch {
    throw new AppError("Invalid or expired refresh token", 401);
  }

  const presentedHash = hashToken(rawRefreshToken);
  const existingSession = await prisma.session.findUnique({
    where: { id: decoded.sessionId },
    include: {
      user: { select: { id: true, status: true, deletedAt: true, organizationId: true } },
    },
  });

  if (!existingSession) {
    throw new AppError("Session not found", 401);
  }

  // Token reuse / replay detection: if revoked or mismatched hash, revoke whole token family
  if (existingSession.revokedAt !== null || existingSession.refreshTokenHash !== presentedHash) {
    await prisma.session.updateMany({
      where: { familyId: existingSession.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog({
      organizationId: existingSession.organizationId,
      actorUserId: existingSession.userId,
      action: "TOKEN_REUSE_DETECTED",
      targetType: "Session",
      targetId: existingSession.id,
      ipAddress: meta.ipAddress,
    });
    throw new AppError("Refresh token reuse detected; session family revoked", 401);
  }

  if (existingSession.expiresAt <= new Date()) {
    await prisma.session.update({
      where: { id: existingSession.id },
      data: { revokedAt: new Date() },
    });
    throw new AppError("Refresh session expired", 401);
  }

  if (!existingSession.user || existingSession.user.deletedAt || existingSession.user.status !== "ACTIVE") {
    throw new AppError("Account inactive", 401);
  }

  const newSessionId = crypto.randomUUID();
  const newRawRefreshToken = signRefreshToken({
    sub: existingSession.userId,
    orgId: existingSession.organizationId,
    sessionId: newSessionId,
    familyId: existingSession.familyId,
  });

  await prisma.$transaction([
    prisma.session.create({
      data: {
        id: newSessionId,
        userId: existingSession.userId,
        organizationId: existingSession.organizationId,
        refreshTokenHash: hashToken(newRawRefreshToken),
        familyId: existingSession.familyId,
        userAgent: meta.userAgent?.slice(0, 250),
        ipAddress: meta.ipAddress?.slice(0, 64),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    }),
    prisma.session.update({
      where: { id: existingSession.id },
      data: { revokedAt: new Date(), replacedBySessionId: newSessionId },
    }),
  ]);

  const accessToken = signAccessToken({
    sub: existingSession.userId,
    orgId: existingSession.organizationId,
  });

  return { accessToken, rawRefreshToken: newRawRefreshToken };
}

export async function logoutSession(rawRefreshToken: string | undefined, meta: RequestMeta) {
  if (!rawRefreshToken) {
    return;
  }
  const tokenHash = hashToken(rawRefreshToken);
  const session = await prisma.session.findUnique({
    where: { refreshTokenHash: tokenHash },
    select: { id: true, userId: true, organizationId: true, revokedAt: true },
  });
  if (session && !session.revokedAt) {
    await prisma.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    await recordAuditLog({
      organizationId: session.organizationId,
      actorUserId: session.userId,
      action: "USER_LOGOUT",
      targetType: "Session",
      targetId: session.id,
      ipAddress: meta.ipAddress,
    });
  }
}

export async function getAuthenticatedProfile(auth: AuthenticatedContext) {
  const user = await prisma.user.findFirst({
    where: { id: auth.userId, organizationId: auth.organizationId, deletedAt: null },
    select: {
      id: true,
      fullName: true,
      email: true,
      phone: true,
      emailVerifiedAt: true,
      mustChangePassword: true,
      lastLoginAt: true,
      status: true,
      organization: {
        select: { id: true, name: true, slug: true, city: true, state: true, country: true },
      },
    },
  });

  if (!user) {
    throw new AppError("User not found", 404);
  }

  return {
    user: {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      phone: user.phone,
      emailVerified: Boolean(user.emailVerifiedAt),
      mustChangePassword: user.mustChangePassword,
      lastLoginAt: user.lastLoginAt,
      status: user.status,
    },
    organization: user.organization,
    roles: auth.roles,
    branchIds: auth.branchIds,
    allBranchesAccess: auth.allBranchesAccess,
    permissions: auth.permissions,
  };
}

export async function listActiveSessions(userId: string, organizationId: string) {
  return prisma.session.findMany({
    where: { userId, organizationId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: {
      id: true,
      userAgent: true,
      ipAddress: true,
      createdAt: true,
      expiresAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokeSingleSession(userId: string, organizationId: string, sessionId: string) {
  const target = await prisma.session.findFirst({
    where: { id: sessionId, userId, organizationId },
  });
  if (!target) {
    throw new AppError("Session not found", 404);
  }
  await prisma.session.update({
    where: { id: target.id },
    data: { revokedAt: new Date() },
  });
}

export async function changePassword(
  auth: AuthenticatedContext,
  currentPassword: string,
  newPassword: string,
  meta: RequestMeta
) {
  const user = await prisma.user.findFirst({
    where: { id: auth.userId, organizationId: auth.organizationId, deletedAt: null },
    select: { id: true, passwordHash: true },
  });
  if (!user || !user.passwordHash) {
    throw new AppError("User account not found", 404);
  }

  const ok = await verifyPassword(currentPassword, user.passwordHash);
  if (!ok) {
    throw new AppError("Current password is incorrect", 400);
  }

  const newHash = await hashPassword(newPassword);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: newHash, mustChangePassword: false },
    }),
    prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: "PASSWORD_CHANGED",
    targetType: "User",
    targetId: auth.userId,
    ipAddress: meta.ipAddress,
  });
}

export async function requestPasswordReset(email: string, meta: RequestMeta) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, fullName: true, organizationId: true, status: true, deletedAt: true },
  });

  if (!user || user.deletedAt || user.status !== "ACTIVE") {
    return false;
  }

  const rawToken = generateOpaqueToken(32);
  await prisma.$transaction([
    prisma.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      },
    }),
  ]);

  const delivery = await emailService.sendPasswordResetEmail({
    to: user.email,
    fullName: user.fullName,
    rawToken,
  });

  await recordAuditLog({
    organizationId: user.organizationId,
    actorUserId: user.id,
    action: "PASSWORD_RESET_REQUESTED",
    targetType: "User",
    targetId: user.id,
    ipAddress: meta.ipAddress,
  });
  return delivery.delivered;
}

export async function resetPasswordWithToken(rawToken: string, newPassword: string, meta: RequestMeta) {
  const record = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: { select: { id: true, organizationId: true, deletedAt: true } } },
  });

  if (!record || record.usedAt !== null || record.expiresAt <= new Date() || record.user.deletedAt) {
    throw new AppError("Password reset token is invalid or expired", 400);
  }

  const newHash = await hashPassword(newPassword);

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { passwordHash: newHash, failedLoginAttempts: 0, lockedUntil: null, mustChangePassword: false },
    }),
    prisma.passwordResetToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
    prisma.session.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
    prisma.platformAdminSession.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    organizationId: record.user.organizationId,
    actorUserId: record.userId,
    action: "PASSWORD_RESET",
    targetType: "User",
    targetId: record.userId,
    ipAddress: meta.ipAddress,
  });
}

export async function verifyEmailWithToken(rawToken: string, meta: RequestMeta) {
  const record = await prisma.emailVerificationToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: { user: { select: { id: true, organizationId: true, emailVerifiedAt: true, deletedAt: true } } },
  });

  if (!record || record.usedAt !== null || record.expiresAt <= new Date() || record.user.deletedAt) {
    throw new AppError("Email verification token is invalid or expired", 400);
  }

  await prisma.$transaction([
    prisma.user.update({
      where: { id: record.userId },
      data: { emailVerifiedAt: record.user.emailVerifiedAt ?? new Date() },
    }),
    prisma.emailVerificationToken.update({
      where: { id: record.id },
      data: { usedAt: new Date() },
    }),
  ]);

  await recordAuditLog({
    organizationId: record.user.organizationId,
    actorUserId: record.userId,
    action: "EMAIL_VERIFIED",
    targetType: "User",
    targetId: record.userId,
    ipAddress: meta.ipAddress,
  });
}

export async function resendVerificationEmail(email: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, email: true, fullName: true, emailVerifiedAt: true, deletedAt: true, status: true },
  });

  if (!user || user.deletedAt || user.status !== "ACTIVE" || user.emailVerifiedAt) {
    return;
  }

  const rawToken = generateOpaqueToken(32);
  await prisma.$transaction([
    prisma.emailVerificationToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    }),
    prisma.emailVerificationToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + EMAIL_VERIFY_TTL_MS),
      },
    }),
  ]);

  await emailService.sendVerificationEmail({
    to: user.email,
    fullName: user.fullName,
    rawToken,
  });
}
