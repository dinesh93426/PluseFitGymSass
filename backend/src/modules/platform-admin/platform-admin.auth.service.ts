import crypto from "node:crypto";
import { PlatformAdminRole, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { emailService } from "../../services/email.service";
import { AppError } from "../../utils/apiResponse";
import {
  generateOpaqueToken,
  hashPassword,
  hashToken,
  parseDurationMs,
  signPlatformAdminAccessToken,
  signPlatformAdminRefreshToken,
  verifyPassword,
  verifyPlatformAdminRefreshToken,
} from "../../utils/crypto";

export interface AdminRequestMeta {
  ipAddress?: string;
  userAgent?: string;
}

const REFRESH_TTL_MS = parseDurationMs(env.PLATFORM_ADMIN_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000);
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

async function writePlatformAudit(
  tx: Prisma.TransactionClient,
  params: {
    actorUserId?: string | null;
    action: string;
    targetType: string;
    targetId?: string | null;
    metadata?: Prisma.InputJsonValue;
    ipAddress?: string;
  }
) {
  await tx.platformAuditLog.create({
    data: {
      actorUserId: params.actorUserId ?? null,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId ?? null,
      metadata: params.metadata,
      ipAddress: params.ipAddress?.slice(0, 64),
    },
  });
}

async function createSession(params: {
  userId: string;
  meta: AdminRequestMeta;
  familyId?: string;
}) {
  const sessionId = crypto.randomUUID();
  const familyId = params.familyId ?? crypto.randomUUID();
  const rawRefreshToken = signPlatformAdminRefreshToken({
    userId: params.userId,
    sessionId,
    familyId,
  });

  await prisma.platformAdminSession.create({
    data: {
      id: sessionId,
      userId: params.userId,
      refreshTokenHash: hashToken(rawRefreshToken),
      familyId,
      userAgent: params.meta.userAgent?.slice(0, 250),
      ipAddress: params.meta.ipAddress?.slice(0, 64),
      expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
    },
  });

  return {
    sessionId,
    familyId,
    rawRefreshToken,
    accessToken: signPlatformAdminAccessToken(params.userId, sessionId),
  };
}

export async function loginPlatformAdmin(email: string, password: string, meta: AdminRequestMeta) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { platformAdminGrant: true },
  });

  if (
    !user ||
    user.deletedAt ||
    user.status !== "ACTIVE" ||
    user.organizationId !== null ||
    !user.passwordHash ||
    !user.platformAdminGrant ||
    user.platformAdminGrant.revokedAt
  ) {
    throw new AppError("Invalid email or password", 401);
  }

  if (user.lockedUntil && user.lockedUntil > new Date()) {
    throw new AppError("Account temporarily locked due to repeated failed attempts. Try again later.", 429);
  }

  const valid = await verifyPassword(password, user.passwordHash);
  if (!valid) {
    const nextAttempts = user.failedLoginAttempts + 1;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          failedLoginAttempts: nextAttempts,
          lockedUntil: nextAttempts >= MAX_FAILED_ATTEMPTS ? new Date(Date.now() + LOCKOUT_MS) : null,
        },
      });
      await writePlatformAudit(tx, {
        actorUserId: user.id,
        action: "PLATFORM_ADMIN_LOGIN_FAILED",
        targetType: "User",
        targetId: user.id,
        ipAddress: meta.ipAddress,
      });
    });
    throw new AppError("Invalid email or password", 401);
  }

  const session = await createSession({ userId: user.id, meta });
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { failedLoginAttempts: 0, lockedUntil: null, lastLoginAt: new Date() },
    });
    await writePlatformAudit(tx, {
      actorUserId: user.id,
      action: "PLATFORM_ADMIN_LOGIN",
      targetType: "PlatformAdminSession",
      targetId: session.sessionId,
      ipAddress: meta.ipAddress,
    });
  });

  return {
    rawRefreshToken: session.rawRefreshToken,
    payload: {
      accessToken: session.accessToken,
      user: {
        id: user.id,
        fullName: user.fullName,
        email: user.email,
        role: user.platformAdminGrant.role,
        mustChangePassword: user.platformAdminGrant.mustChangePassword,
        sessionId: session.sessionId,
      },
    },
  };
}

export async function rotatePlatformAdminRefreshToken(
  rawRefreshToken: string,
  meta: AdminRequestMeta
) {
  let decoded;
  try {
    decoded = verifyPlatformAdminRefreshToken(rawRefreshToken);
  } catch {
    throw new AppError("Invalid or expired platform admin refresh token", 401);
  }

  const presentedHash = hashToken(rawRefreshToken);
  const oldSession = await prisma.platformAdminSession.findUnique({
    where: { id: decoded.sessionId },
    include: { user: { include: { platformAdminGrant: true } } },
  });
  if (!oldSession || oldSession.userId !== decoded.sub) {
    throw new AppError("Platform admin session not found", 401);
  }

  if (oldSession.revokedAt || oldSession.refreshTokenHash !== presentedHash) {
    await prisma.$transaction(async (tx) => {
      await tx.platformAdminSession.updateMany({
        where: { familyId: oldSession.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await writePlatformAudit(tx, {
        actorUserId: oldSession.userId,
        action: "PLATFORM_ADMIN_TOKEN_REUSE_DETECTED",
        targetType: "PlatformAdminSession",
        targetId: oldSession.id,
        ipAddress: meta.ipAddress,
      });
    });
    throw new AppError("Refresh token reuse detected; session family revoked", 401);
  }

  const grant = oldSession.user.platformAdminGrant;
  if (
    oldSession.expiresAt <= new Date() ||
    oldSession.user.status !== "ACTIVE" ||
    oldSession.user.deletedAt ||
    oldSession.user.organizationId !== null ||
    !grant ||
    grant.revokedAt
  ) {
    throw new AppError("Platform admin account is inactive", 401);
  }

  const newSessionId = crypto.randomUUID();
  const newRawRefreshToken = signPlatformAdminRefreshToken({
    userId: oldSession.userId,
    sessionId: newSessionId,
    familyId: oldSession.familyId,
  });
  const accessToken = signPlatformAdminAccessToken(oldSession.userId, newSessionId);

  await prisma.$transaction(async (tx) => {
    await tx.platformAdminSession.create({
      data: {
        id: newSessionId,
        userId: oldSession.userId,
        refreshTokenHash: hashToken(newRawRefreshToken),
        familyId: oldSession.familyId,
        userAgent: meta.userAgent?.slice(0, 250),
        ipAddress: meta.ipAddress?.slice(0, 64),
        expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
      },
    });
    await tx.platformAdminSession.update({
      where: { id: oldSession.id },
      data: { revokedAt: new Date(), replacedBySessionId: newSessionId },
    });
    await writePlatformAudit(tx, {
      actorUserId: oldSession.userId,
      action: "PLATFORM_ADMIN_SESSION_REFRESHED",
      targetType: "PlatformAdminSession",
      targetId: newSessionId,
      ipAddress: meta.ipAddress,
    });
  });

  return { accessToken, rawRefreshToken: newRawRefreshToken };
}

export async function logoutPlatformAdmin(
  rawRefreshToken: string | undefined,
  meta: AdminRequestMeta
) {
  if (!rawRefreshToken) return;

  const session = await prisma.platformAdminSession.findUnique({
    where: { refreshTokenHash: hashToken(rawRefreshToken) },
    select: { id: true, userId: true, revokedAt: true },
  });
  if (!session || session.revokedAt) return;

  await prisma.$transaction(async (tx) => {
    await tx.platformAdminSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    await writePlatformAudit(tx, {
      actorUserId: session.userId,
      action: "PLATFORM_ADMIN_LOGOUT",
      targetType: "PlatformAdminSession",
      targetId: session.id,
      ipAddress: meta.ipAddress,
    });
  });
}

export function getPlatformAdminProfile(user: {
  userId: string;
  fullName: string;
  email: string;
  role: PlatformAdminRole;
  sessionId: string;
  mustChangePassword: boolean;
}) {
  return {
    user: {
      id: user.userId,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      sessionId: user.sessionId,
      mustChangePassword: user.mustChangePassword,
    },
  };
}

export async function listPlatformAdminSessions(userId: string) {
  return prisma.platformAdminSession.findMany({
    where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { id: true, userAgent: true, ipAddress: true, createdAt: true, expiresAt: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokePlatformAdminSession(
  userId: string,
  sessionId: string,
  meta: AdminRequestMeta
) {
  const session = await prisma.platformAdminSession.findFirst({
    where: { id: sessionId, userId, revokedAt: null },
    select: { id: true },
  });
  if (!session) throw new AppError("Active platform admin session not found", 404);

  await prisma.$transaction(async (tx) => {
    await tx.platformAdminSession.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });
    await writePlatformAudit(tx, {
      actorUserId: userId,
      action: "PLATFORM_ADMIN_SESSION_REVOKED",
      targetType: "PlatformAdminSession",
      targetId: session.id,
      ipAddress: meta.ipAddress,
    });
  });
}

export async function changePlatformAdminPassword(params: {
  userId: string;
  sessionId: string;
  currentPassword: string;
  newPassword: string;
  meta: AdminRequestMeta;
}) {
  const user = await prisma.user.findUnique({
    where: { id: params.userId },
    include: { platformAdminGrant: true },
  });
  if (
    !user ||
    !user.passwordHash ||
    user.organizationId !== null ||
    !user.platformAdminGrant ||
    user.platformAdminGrant.revokedAt
  ) {
    throw new AppError("Platform admin account not found", 404);
  }

  if (!(await verifyPassword(params.currentPassword, user.passwordHash))) {
    throw new AppError("Current password is incorrect", 400);
  }

  const passwordHash = await hashPassword(params.newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    });
    await tx.platformAdminGrant.update({
      where: { userId: user.id },
      data: { mustChangePassword: false },
    });
    await tx.platformAdminSession.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writePlatformAudit(tx, {
      actorUserId: user.id,
      action: "PLATFORM_ADMIN_PASSWORD_CHANGED",
      targetType: "User",
      targetId: user.id,
      metadata: { changedFromSessionId: params.sessionId },
      ipAddress: params.meta.ipAddress,
    });
  });
}

export async function requestPlatformAdminPasswordReset(email: string, meta: AdminRequestMeta) {
  const user = await prisma.user.findUnique({
    where: { email },
    include: { platformAdminGrant: true },
  });
  if (
    !user ||
    user.deletedAt ||
    user.status !== "ACTIVE" ||
    user.organizationId !== null ||
    !user.platformAdminGrant ||
    user.platformAdminGrant.revokedAt
  ) {
    return;
  }

  const rawToken = generateOpaqueToken(32);
  await prisma.$transaction(async (tx) => {
    await tx.passwordResetToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(rawToken),
        expiresAt: new Date(Date.now() + PASSWORD_RESET_TTL_MS),
      },
    });
    await writePlatformAudit(tx, {
      actorUserId: user.id,
      action: "PLATFORM_ADMIN_PASSWORD_RESET_REQUESTED",
      targetType: "User",
      targetId: user.id,
      ipAddress: meta.ipAddress,
    });
  });

  await emailService.sendPasswordResetEmail({
    to: user.email,
    fullName: user.fullName,
    rawToken,
    portalUrl:
      env.PLATFORM_ADMIN_PORTAL_ORIGIN ||
      (env.NODE_ENV === "production" ? undefined : "http://localhost:3001"),
  });
}

export async function resetPlatformAdminPassword(
  rawToken: string,
  newPassword: string,
  meta: AdminRequestMeta
) {
  const token = await prisma.passwordResetToken.findUnique({
    where: { tokenHash: hashToken(rawToken) },
    include: {
      user: { include: { platformAdminGrant: true } },
    },
  });
  if (
    !token ||
    token.usedAt ||
    token.expiresAt <= new Date() ||
    token.user.deletedAt ||
    token.user.status !== "ACTIVE" ||
    token.user.organizationId !== null ||
    !token.user.platformAdminGrant ||
    token.user.platformAdminGrant.revokedAt
  ) {
    throw new AppError("Password reset token is invalid or expired", 400);
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: token.userId },
      data: { passwordHash, failedLoginAttempts: 0, lockedUntil: null },
    });
    await tx.passwordResetToken.update({
      where: { id: token.id },
      data: { usedAt: new Date() },
    });
    await tx.platformAdminSession.updateMany({
      where: { userId: token.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await writePlatformAudit(tx, {
      actorUserId: token.userId,
      action: "PLATFORM_ADMIN_PASSWORD_RESET",
      targetType: "User",
      targetId: token.userId,
      ipAddress: meta.ipAddress,
    });
  });
}
