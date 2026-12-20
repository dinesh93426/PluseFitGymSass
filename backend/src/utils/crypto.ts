import crypto from "node:crypto";
import bcrypt from "bcrypt";
import jwt, { SignOptions } from "jsonwebtoken";
import { env } from "../config/env";

export interface AccessTokenPayload {
  sub: string;
  orgId: string;
  type: "access";
}

export interface RefreshTokenPayload {
  sub: string;
  orgId: string;
  sessionId: string;
  familyId: string;
  type: "refresh";
}

export interface PlatformAdminAccessTokenPayload {
  sub: string;
  sessionId: string;
  type: "platform-admin-access";
  aud: "fitboat-platform-admin";
}

export interface PlatformAdminRefreshTokenPayload {
  sub: string;
  sessionId: string;
  familyId: string;
  type: "platform-admin-refresh";
  aud: "fitboat-platform-admin";
}

export interface MemberPortalAccessTokenPayload {
  sub: string; // memberId
  orgId: string;
  branchId: string;
  sessionId: string;
  type: "member-portal-access";
  aud: "fitboat-member-portal";
}

export interface MemberPortalRefreshTokenPayload {
  sub: string; // memberId
  orgId: string;
  branchId: string;
  sessionId: string;
  familyId: string;
  type: "member-portal-refresh";
  aud: "fitboat-member-portal";
}

export async function hashPassword(plainText: string): Promise<string> {
  return bcrypt.hash(plainText, env.BCRYPT_ROUNDS);
}

export async function verifyPassword(plainText: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plainText, hash);
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("hex");
}

export function hashToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export function signAccessToken(payload: Omit<AccessTokenPayload, "type">): string {
  return jwt.sign({ ...payload, type: "access" }, env.jwtAccessSecret, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  const decoded = jwt.verify(token, env.jwtAccessSecret) as AccessTokenPayload;
  if (decoded.type !== "access" || !decoded.sub || !decoded.orgId) {
    throw new Error("Invalid access token payload");
  }
  return decoded;
}

export function signRefreshToken(payload: Omit<RefreshTokenPayload, "type">): string {
  return jwt.sign({ ...payload, type: "refresh" }, env.jwtRefreshSecret, {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
  });
}

export function verifyRefreshToken(token: string): RefreshTokenPayload {
  const decoded = jwt.verify(token, env.jwtRefreshSecret) as RefreshTokenPayload;
  if (decoded.type !== "refresh" || !decoded.sub || !decoded.orgId || !decoded.sessionId || !decoded.familyId) {
    throw new Error("Invalid refresh token payload");
  }
  return decoded;
}

export function signPlatformAdminAccessToken(userId: string, sessionId: string): string {
  return jwt.sign(
    { sub: userId, sessionId, type: "platform-admin-access" },
    env.platformAdminAccessSecret,
    {
      audience: "fitboat-platform-admin",
      expiresIn: env.PLATFORM_ADMIN_ACCESS_EXPIRES_IN as SignOptions["expiresIn"],
    }
  );
}

export function verifyPlatformAdminAccessToken(token: string): PlatformAdminAccessTokenPayload {
  const decoded = jwt.verify(token, env.platformAdminAccessSecret, {
    audience: "fitboat-platform-admin",
  }) as PlatformAdminAccessTokenPayload;
  if (
    decoded.type !== "platform-admin-access" ||
    decoded.aud !== "fitboat-platform-admin" ||
    !decoded.sub ||
    !decoded.sessionId
  ) {
    throw new Error("Invalid platform admin access token payload");
  }
  return decoded;
}

export function signPlatformAdminRefreshToken(params: {
  userId: string;
  sessionId: string;
  familyId: string;
}): string {
  return jwt.sign(
    {
      sub: params.userId,
      sessionId: params.sessionId,
      familyId: params.familyId,
      type: "platform-admin-refresh",
    },
    env.platformAdminRefreshSecret,
    {
      audience: "fitboat-platform-admin",
      expiresIn: env.PLATFORM_ADMIN_REFRESH_EXPIRES_IN as SignOptions["expiresIn"],
    }
  );
}

export function verifyPlatformAdminRefreshToken(token: string): PlatformAdminRefreshTokenPayload {
  const decoded = jwt.verify(token, env.platformAdminRefreshSecret, {
    audience: "fitboat-platform-admin",
  }) as PlatformAdminRefreshTokenPayload;
  if (
    decoded.type !== "platform-admin-refresh" ||
    decoded.aud !== "fitboat-platform-admin" ||
    !decoded.sub ||
    !decoded.sessionId ||
    !decoded.familyId
  ) {
    throw new Error("Invalid platform admin refresh token payload");
  }
  return decoded;
}

export function signMemberPortalAccessToken(params: {
  memberId: string;
  organizationId: string;
  branchId: string;
  sessionId: string;
}): string {
  return jwt.sign(
    {
      sub: params.memberId,
      orgId: params.organizationId,
      branchId: params.branchId,
      sessionId: params.sessionId,
      type: "member-portal-access",
    },
    env.jwtAccessSecret,
    {
      audience: "fitboat-member-portal",
      expiresIn: "30m",
    }
  );
}

export function verifyMemberPortalAccessToken(token: string): MemberPortalAccessTokenPayload {
  const decoded = jwt.verify(token, env.jwtAccessSecret, {
    audience: "fitboat-member-portal",
  }) as MemberPortalAccessTokenPayload;
  if (
    decoded.type !== "member-portal-access" ||
    decoded.aud !== "fitboat-member-portal" ||
    !decoded.sub ||
    !decoded.orgId ||
    !decoded.branchId ||
    !decoded.sessionId
  ) {
    throw new Error("Invalid member portal access token");
  }
  return decoded;
}

export function signMemberPortalRefreshToken(params: {
  memberId: string;
  organizationId: string;
  branchId: string;
  sessionId: string;
  familyId: string;
}): string {
  return jwt.sign(
    {
      sub: params.memberId,
      orgId: params.organizationId,
      branchId: params.branchId,
      sessionId: params.sessionId,
      familyId: params.familyId,
      type: "member-portal-refresh",
    },
    env.jwtRefreshSecret,
    {
      audience: "fitboat-member-portal",
      expiresIn: "365d",
    }
  );
}

export function verifyMemberPortalRefreshToken(token: string): MemberPortalRefreshTokenPayload {
  const decoded = jwt.verify(token, env.jwtRefreshSecret, {
    audience: "fitboat-member-portal",
  }) as MemberPortalRefreshTokenPayload;
  if (
    decoded.type !== "member-portal-refresh" ||
    decoded.aud !== "fitboat-member-portal" ||
    !decoded.sub ||
    !decoded.orgId ||
    !decoded.branchId ||
    !decoded.sessionId ||
    !decoded.familyId
  ) {
    throw new Error("Invalid member portal refresh token");
  }
  return decoded;
}

export function parseDurationMs(expr: string, fallbackMs: number): number {
  const match = expr.trim().match(/^(\d+)(ms|s|m|h|d)$/i);
  if (!match) return fallbackMs;
  const val = Number(match[1]);
  const unit = match[2]!.toLowerCase();
  switch (unit) {
    case "ms":
      return val;
    case "s":
      return val * 1000;
    case "m":
      return val * 60 * 1000;
    case "h":
      return val * 60 * 60 * 1000;
    case "d":
      return val * 24 * 60 * 60 * 1000;
    default:
      return fallbackMs;
  }
}
