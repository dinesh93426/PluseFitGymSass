import crypto from "node:crypto";
import { MemberPaymentRequestStatus, PaymentMethod, Prisma } from "@prisma/client";
import jwt from "jsonwebtoken";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import {
  generateOpaqueToken,
  hashToken,
  signMemberPortalAccessToken,
  signMemberPortalRefreshToken,
  verifyMemberPortalRefreshToken,
} from "../../utils/crypto";
import { logger } from "../../utils/logger";
import { decryptSecret, encryptSecret } from "../../utils/encryption";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import { MemberPortalAuthContext } from "./member-portal.auth";
import { resolveCatalogExercise } from "../fitness/exercise-catalog";
import { getDaysUntilInZone } from "../memberships/membership.utils";
import { invalidateOrgAnalyticsCache } from "../../utils/cache";
import {
  buildPortalQrUrl,
  buildWhatsAppClickToChatUrl,
  DEFAULT_WHATSAPP_PAYMENT_TEMPLATE,
  extractLocal10Digits,
  generateNumericOtp,
  generateQrDataUrl,
  generateQrSvg,
  hashOtp,
  normalizePhoneDigits,
  renderWhatsAppPaymentMessage,
  validateWhatsAppNumber,
} from "./member-portal.utils";

const OTP_TTL_MS = 5 * 60 * 1000; // 5 minutes
const OTP_RESEND_COOLDOWN_MS = 45 * 1000; // 45 seconds
const OTP_MAX_RESENDS_PER_WINDOW = 3;
const OTP_MAX_ATTEMPTS = 5;
const MEMBER_SESSION_TTL_MS = 365 * 24 * 60 * 60 * 1000; // 365 days until logout

// Test-only OTP outbox captured strictly when NODE_ENV === "test"
const testOtpOutbox: Array<{
  phoneNormalized: string;
  branchId: string;
  otp: string;
  createdAt: Date;
}> = [];

export function getTestMemberOtpOutbox() {
  return env.NODE_ENV === "test" ? testOtpOutbox : [];
}

export function clearTestMemberOtpOutbox() {
  if (env.NODE_ENV === "test") {
    testOtpOutbox.length = 0;
  }
}

async function resolveEffectiveWhatsAppNumber(params: {
  organizationId: string;
  org: {
    whatsappBusinessNumber?: string | null;
    phone?: string | null;
    whatsappConnection?: { displayPhoneNumber?: string | null; status?: string } | null;
  };
  branchPhone?: string | null;
}): Promise<string | null> {
  const direct = getEffectiveWhatsAppNumber({
    ...params.org,
    branchPhone: params.branchPhone,
  });
  if (direct) return direct;

  const ownerWithPhone = await prisma.user.findFirst({
    where: {
      organizationId: params.organizationId,
      deletedAt: null,
      phone: { not: null },
    },
    orderBy: { createdAt: "asc" },
    select: { phone: true },
  });
  return validateWhatsAppNumber(ownerWithPhone?.phone);
}

function getEffectiveWhatsAppNumber(org: {
  whatsappBusinessNumber?: string | null;
  phone?: string | null;
  branchPhone?: string | null;
  whatsappConnection?: { displayPhoneNumber?: string | null; status?: string } | null;
}): string | null {
  if (org.whatsappBusinessNumber) {
    const validated = validateWhatsAppNumber(org.whatsappBusinessNumber);
    if (validated) return validated;
  }
  if (org.whatsappConnection?.status === "CONNECTED" && org.whatsappConnection.displayPhoneNumber) {
    const validated = validateWhatsAppNumber(org.whatsappConnection.displayPhoneNumber);
    if (validated) return validated;
  }
  if (org.phone) {
    const validated = validateWhatsAppNumber(org.phone);
    if (validated) return validated;
  }
  if (org.branchPhone) {
    const validated = validateWhatsAppNumber(org.branchPhone);
    if (validated) return validated;
  }
  return null;
}

async function logMemberActivity(params: {
  organizationId: string;
  branchId: string;
  memberId: string;
  action: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
}) {
  await prisma.memberPortalActivity
    .create({
      data: {
        organizationId: params.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        action: params.action,
        metadata: (params.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        ipAddress: params.ipAddress?.slice(0, 64) ?? null,
      },
    })
    .catch(() => undefined);
}

// =============================================================================
// OWNER-SIDE BRANCH PORTAL QR MANAGEMENT
// =============================================================================

export async function getBranchPortalQr(auth: AuthenticatedContext, branchId: string) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, organizationId: auth.organizationId, deletedAt: null },
    select: {
      id: true,
      name: true,
      code: true,
      organizationId: true,
      organization: { select: { name: true } },
      _count: { select: { members: { where: { deletedAt: null } } } },
    },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  const qr = await prisma.branchPortalQr.findUnique({
    where: { branchId: branch.id },
    select: {
      id: true,
      tokenHint: true,
      encryptedToken: true,
      qrVersion: true,
      isActive: true,
      lastScannedAt: true,
      scanCount: true,
      revokedAt: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  let portalUrl: string | null = null;
  let qrDataUrl: string | null = null;
  if (qr && qr.isActive && qr.encryptedToken) {
    try {
      const rawToken = decryptSecret(qr.encryptedToken);
      portalUrl = buildPortalQrUrl(rawToken);
      qrDataUrl = await generateQrDataUrl(portalUrl);
    } catch {
      portalUrl = null;
      qrDataUrl = null;
    }
  }

  const portalActiveMembers = await prisma.member.count({
    where: {
      organizationId: auth.organizationId,
      branchId: branch.id,
      deletedAt: null,
      portalRegisteredAt: { not: null },
    },
  });

  return {
    branch: {
      id: branch.id,
      name: branch.name,
      code: branch.code,
      gymName: branch.organization.name,
      totalMembers: branch._count.members,
      portalActiveMembers,
    },
    qr: qr
      ? {
          id: qr.id,
          tokenHint: qr.tokenHint,
          qrVersion: qr.qrVersion,
          isActive: qr.isActive,
          lastScannedAt: qr.lastScannedAt,
          scanCount: qr.scanCount,
          revokedAt: qr.revokedAt,
          createdAt: qr.createdAt,
          updatedAt: qr.updatedAt,
          portalUrl,
          qrDataUrl,
        }
      : null,
  };
}

export async function generateOrRegenerateBranchPortalQr(
  auth: AuthenticatedContext,
  branchId: string,
  options: { regenerate?: boolean; ipAddress?: string }
) {
  const branch = await prisma.branch.findFirst({
    where: { id: branchId, organizationId: auth.organizationId, deletedAt: null },
    select: { id: true, name: true, code: true, city: true, organization: { select: { name: true } } },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  const existing = await prisma.branchPortalQr.findUnique({
    where: { branchId: branch.id },
  });

  if (existing && !options.regenerate && existing.isActive) {
    throw new AppError(
      "An active Member Portal QR already exists for this branch. Use Regenerate QR to replace and invalidate it.",
      409,
      [],
      "QR_ALREADY_EXISTS"
    );
  }

  // Opaque 256-bit cryptographically random token — zero internal DB IDs exposed
  const rawToken = generateOpaqueToken(24);
  const tokenHash = hashToken(rawToken);
  const encryptedToken = encryptSecret(rawToken);
  const tokenHint = rawToken.slice(-6).toUpperCase();
  const nextVersion = existing ? existing.qrVersion + 1 : 1;

  const saved = await prisma.$transaction(async (tx) => {
    const upserted = await tx.branchPortalQr.upsert({
      where: { branchId: branch.id },
      create: {
        organizationId: auth.organizationId,
        branchId: branch.id,
        tokenHash,
        encryptedToken,
        tokenHint,
        qrVersion: nextVersion,
        isActive: true,
        generatedByUserId: auth.userId,
        scanCount: 0,
      },
      update: {
        tokenHash,
        encryptedToken,
        tokenHint,
        qrVersion: nextVersion,
        isActive: true,
        generatedByUserId: auth.userId,
        revokedAt: null,
        scanCount: 0,
        lastScannedAt: null,
      },
    });

    if (options.regenerate && existing) {
      // Invalidate pending OTP challenges issued under the previous QR
      await tx.memberOtpChallenge.updateMany({
        where: { branchId: branch.id, consumedAt: null, invalidatedAt: null },
        data: { invalidatedAt: new Date() },
      });
    }
    return upserted;
  });

  const portalUrl = buildPortalQrUrl(rawToken);
  const [qrDataUrl, qrSvg] = await Promise.all([generateQrDataUrl(portalUrl), generateQrSvg(portalUrl)]);

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: options.regenerate ? "BRANCH_PORTAL_QR_REGENERATED" : "BRANCH_PORTAL_QR_GENERATED",
    targetType: "BranchPortalQr",
    targetId: saved.id,
    metadata: { branchId: branch.id, qrVersion: saved.qrVersion, tokenHint },
    ipAddress: options.ipAddress,
  });

  return {
    id: saved.id,
    branchId: branch.id,
    branchName: branch.name,
    branchCode: branch.code,
    gymName: branch.organization.name,
    tokenHint: saved.tokenHint,
    qrVersion: saved.qrVersion,
    isActive: saved.isActive,
    portalUrl,
    qrDataUrl,
    qrSvg,
    updatedAt: saved.updatedAt,
  };
}

export async function triggerMemberAccountRecovery(
  auth: AuthenticatedContext,
  memberId: string,
  ipAddress?: string
) {
  const member = await prisma.member.findFirst({
    where: { id: memberId, organizationId: auth.organizationId, deletedAt: null },
    select: { id: true, branchId: true, phone: true, fullName: true },
  });
  if (!member) throw new AppError("Member not found in your organization", 404);

  // Revoke all active member portal sessions and invalidate pending OTP challenges
  const result = await prisma.$transaction(async (tx) => {
    const revoked = await tx.memberPortalSession.updateMany({
      where: { organizationId: auth.organizationId, memberId: member.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.memberOtpChallenge.updateMany({
      where: { organizationId: auth.organizationId, memberId: member.id, consumedAt: null, invalidatedAt: null },
      data: { invalidatedAt: new Date() },
    });
    return revoked.count;
  });

  invalidateOrgAnalyticsCache(auth.organizationId);

  await logMemberActivity({
    organizationId: auth.organizationId,
    branchId: member.branchId,
    memberId: member.id,
    action: "ACCOUNT_RECOVERY_TRIGGERED_BY_STAFF",
    metadata: { revokedSessions: result, staffUserId: auth.userId },
    ipAddress,
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: "MEMBER_PORTAL_RECOVERY_TRIGGERED",
    targetType: "Member",
    targetId: member.id,
    metadata: { revokedSessions: result },
    ipAddress,
  });

  return {
    memberId: member.id,
    revokedSessions: result,
    message: "All active member portal sessions revoked. Member can sign in again by scanning the branch QR and verifying OTP.",
  };
}

// =============================================================================
// PUBLIC QR RESOLUTION & OTP AUTHENTICATION
// =============================================================================

async function lookupActiveBranchQr(rawQrToken: string) {
  const trimmed = rawQrToken.trim();
  if (!trimmed || trimmed.length < 16) {
    throw new AppError("Invalid branch QR code", 400, [], "INVALID_QR");
  }
  const tokenHash = hashToken(trimmed);
  const qr = await prisma.branchPortalQr.findUnique({
    where: { tokenHash },
    include: {
      branch: {
        select: {
          id: true,
          organizationId: true,
          name: true,
          code: true,
          city: true,
          address: true,
          phone: true,
          openHours: true,
          status: true,
          deletedAt: true,
        },
      },
      organization: {
        select: {
          id: true,
          name: true,
          tagline: true,
          logoUrl: true,
          brandColor: true,
          phone: true,
          status: true,
          deletedAt: true,
        },
      },
    },
  });

  if (!qr || !qr.isActive || qr.revokedAt) {
    throw new AppError(
      "This branch QR code is invalid or has been regenerated. Please scan the latest QR at your gym reception.",
      404,
      [],
      "QR_EXPIRED_OR_INVALID"
    );
  }
  if (qr.branch.deletedAt || qr.organization.deletedAt || qr.organization.status === "SUSPENDED") {
    throw new AppError("This gym branch portal is currently unavailable.", 403, [], "BRANCH_UNAVAILABLE");
  }

  return qr;
}

export async function resolveBranchByQrToken(rawQrToken: string) {
  const qr = await lookupActiveBranchQr(rawQrToken);

  await prisma.branchPortalQr
    .update({
      where: { id: qr.id },
      data: {
        scanCount: { increment: 1 },
        lastScannedAt: new Date(),
      },
    })
    .catch(() => undefined);

  // Return strictly public branch/gym branding — zero internal DB IDs exposed
  return {
    gymName: qr.organization.name,
    tagline: qr.organization.tagline,
    logoUrl: qr.organization.logoUrl,
    brandColor: qr.organization.brandColor ?? "#075B55",
    branchName: qr.branch.name,
    branchCode: qr.branch.code,
    city: qr.branch.city,
    openHours: qr.branch.openHours,
    qrVersion: qr.qrVersion,
  };
}

export async function loginMemberByPhoneOnly(input: {
  qrToken: string;
  phone: string;
  memberCode?: string;
  userAgent?: string;
  ipAddress?: string;
}) {
  const qr = await lookupActiveBranchQr(input.qrToken);
  const phoneNormalized = normalizePhoneDigits(input.phone);
  const local10 = extractLocal10Digits(input.phone);
  if (local10.length < 8) {
    throw new AppError("Please enter a valid registered mobile number.", 400, [], "INVALID_PHONE");
  }

  // Strictly scope lookup to THIS organization AND THIS branch derived from the QR token
  const candidates = await prisma.member.findMany({
    where: {
      organizationId: qr.organizationId,
      branchId: qr.branchId,
      deletedAt: null,
      OR: [{ phone: { contains: local10 } }, { phone: phoneNormalized }],
    },
    select: {
      id: true,
      organizationId: true,
      branchId: true,
      memberCode: true,
      fullName: true,
      status: true,
      phone: true,
    },
    take: 10,
  });

  const matching = candidates.filter((m) => extractLocal10Digits(m.phone) === local10);
  if (matching.length === 0) {
    throw new AppError("Member not found. Please contact your gym.", 404, [], "MEMBER_NOT_FOUND");
  }

  let selected = matching[0]!;
  if (matching.length > 1) {
    if (!input.memberCode) {
      return {
        requiresAccountSelection: true as const,
        accounts: matching.map((m) => ({
          memberCode: m.memberCode,
          maskedName: `${m.fullName.slice(0, 2)}***`,
          status: m.status,
        })),
      };
    }
    const found = matching.find(
      (m) => m.memberCode.toUpperCase() === input.memberCode!.trim().toUpperCase()
    );
    if (!found) {
      throw new AppError("Member not found. Please contact your gym.", 404, [], "MEMBER_NOT_FOUND");
    }
    selected = found;
  }

  const tokens = await createMemberSessionTokens({
    memberId: selected.id,
    organizationId: selected.organizationId,
    branchId: selected.branchId,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
  });

  await logMemberActivity({
    organizationId: selected.organizationId,
    branchId: selected.branchId,
    memberId: selected.id,
    action: "PORTAL_LOGIN_MOBILE_ONLY",
    metadata: { lowSecurityAccess: true, qrVersion: qr.qrVersion },
    ipAddress: input.ipAddress,
  });

  return {
    requiresAccountSelection: false as const,
    lowSecurityAccess: true,
    accessToken: tokens.accessToken,
    rawRefreshToken: tokens.rawRefreshToken,
    member: {
      id: selected.id,
      memberCode: selected.memberCode,
      fullName: selected.fullName,
      status: selected.status,
    },
  };
}

export async function requestMemberOtp(input: {
  qrToken: string;
  phone: string;
  ipAddress?: string;
}) {
  const qr = await lookupActiveBranchQr(input.qrToken);
  const phoneNormalized = normalizePhoneDigits(input.phone);
  const local10 = extractLocal10Digits(input.phone);
  if (local10.length < 8) {
    throw new AppError("Please enter a valid registered mobile number.", 400, [], "INVALID_PHONE");
  }

  // Strictly match members belonging to THIS organization AND THIS branch
  const candidates = await prisma.member.findMany({
    where: {
      organizationId: qr.organizationId,
      branchId: qr.branchId,
      deletedAt: null,
      OR: [{ phone: { contains: local10 } }, { phone: phoneNormalized }],
    },
    select: { id: true, phone: true, fullName: true, memberCode: true },
    take: 10,
  });

  const matchingMembers = candidates.filter(
    (m) => extractLocal10Digits(m.phone) === local10
  );

  if (matchingMembers.length === 0) {
    throw new AppError(
      "No member account found with this mobile number at this branch. Please contact your gym reception.",
      404,
      [],
      "MEMBER_NOT_FOUND"
    );
  }

  const now = new Date();
  const windowStart = new Date(now.getTime() - 15 * 60 * 1000);
  const recentChallenges = await prisma.memberOtpChallenge.findMany({
    where: {
      organizationId: qr.organizationId,
      branchId: qr.branchId,
      phoneNormalized,
      createdAt: { gte: windowStart },
    },
    orderBy: { createdAt: "desc" },
    take: 10,
  });

  const latest = recentChallenges[0];
  if (latest && now.getTime() - latest.createdAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
    const waitSeconds = Math.ceil(
      (OTP_RESEND_COOLDOWN_MS - (now.getTime() - latest.createdAt.getTime())) / 1000
    );
    throw new AppError(
      `Please wait ${waitSeconds} seconds before requesting another OTP.`,
      429,
      [],
      "OTP_COOLDOWN"
    );
  }

  if (recentChallenges.length >= OTP_MAX_RESENDS_PER_WINDOW + 1) {
    throw new AppError(
      "Maximum OTP resend limit reached. Please try again after 15 minutes.",
      429,
      [],
      "OTP_RESEND_LIMIT"
    );
  }

  // Invalidate prior unused OTPs for this phone+branch
  await prisma.memberOtpChallenge.updateMany({
    where: {
      organizationId: qr.organizationId,
      branchId: qr.branchId,
      phoneNormalized,
      consumedAt: null,
      invalidatedAt: null,
    },
    data: { invalidatedAt: now },
  });

  const otp = generateNumericOtp(6);
  const otpHash = hashOtp(otp, phoneNormalized, qr.branchId);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  const challenge = await prisma.memberOtpChallenge.create({
    data: {
      organizationId: qr.organizationId,
      branchId: qr.branchId,
      memberId: matchingMembers.length === 1 ? matchingMembers[0]!.id : null,
      phoneNormalized,
      otpHash,
      purpose: "PORTAL_LOGIN",
      expiresAt,
      maxAttempts: OTP_MAX_ATTEMPTS,
      resendCount: recentChallenges.length,
      ipAddress: input.ipAddress?.slice(0, 64) ?? null,
    },
  });

  if (env.NODE_ENV === "test") {
    testOtpOutbox.push({
      phoneNormalized,
      branchId: qr.branchId,
      otp,
      createdAt: now,
    });
  } else {
    // Log event without leaking full phone or OTP in production logs
    logger.info("Member portal OTP generated", {
      branchId: qr.branchId,
      challengeId: challenge.id,
      phoneSuffix: local10.slice(-4),
    });
  }

  const maskedPhone = `••••••${local10.slice(-4)}`;
  return {
    challengeId: challenge.id,
    maskedPhone,
    expiresInSeconds: Math.round(OTP_TTL_MS / 1000),
    resendCooldownSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    multipleMatches: matchingMembers.length > 1,
    // Expose OTP strictly in non-production local development when SMS/WhatsApp OTP gateway is not wired
    ...(env.NODE_ENV === "development" ? { devOtp: otp } : {}),
    message: `Verification OTP sent to ${maskedPhone}.`,
  };
}

async function createMemberSessionTokens(params: {
  memberId: string;
  organizationId: string;
  branchId: string;
  userAgent?: string;
  ipAddress?: string;
}) {
  const sessionId = crypto.randomUUID();
  const familyId = crypto.randomUUID();
  const rawRefreshToken = signMemberPortalRefreshToken({
    memberId: params.memberId,
    organizationId: params.organizationId,
    branchId: params.branchId,
    sessionId,
    familyId,
  });

  await prisma.$transaction(async (tx) => {
    await tx.memberPortalSession.create({
      data: {
        id: sessionId,
        organizationId: params.organizationId,
        branchId: params.branchId,
        memberId: params.memberId,
        refreshTokenHash: hashToken(rawRefreshToken),
        familyId,
        userAgent: params.userAgent?.slice(0, 250) ?? null,
        ipAddress: params.ipAddress?.slice(0, 64) ?? null,
        expiresAt: new Date(Date.now() + MEMBER_SESSION_TTL_MS),
      },
    });
    const member = await tx.member.findUnique({
      where: { id: params.memberId },
      select: { portalRegisteredAt: true },
    });
    await tx.member.update({
      where: { id: params.memberId },
      data: {
        lastPortalLoginAt: new Date(),
        ...(member?.portalRegisteredAt ? {} : { portalRegisteredAt: new Date() }),
      },
    });
  });

  const accessToken = signMemberPortalAccessToken({
    memberId: params.memberId,
    organizationId: params.organizationId,
    branchId: params.branchId,
    sessionId,
  });

  return { accessToken, rawRefreshToken, sessionId };
}

export async function verifyMemberOtp(input: {
  challengeId: string;
  otp: string;
  userAgent?: string;
  ipAddress?: string;
}) {
  const challenge = await prisma.memberOtpChallenge.findUnique({
    where: { id: input.challengeId },
  });

  if (!challenge || challenge.consumedAt || challenge.invalidatedAt) {
    throw new AppError("OTP session is invalid or already used. Please request a new OTP.", 400, [], "INVALID_OTP_SESSION");
  }

  if (challenge.expiresAt.getTime() < Date.now()) {
    throw new AppError("OTP has expired. Please request a new OTP.", 400, [], "OTP_EXPIRED");
  }

  if (challenge.attempts >= challenge.maxAttempts) {
    throw new AppError("Too many invalid OTP attempts. Please request a new OTP.", 429, [], "OTP_MAX_ATTEMPTS");
  }

  const expectedHash = hashOtp(input.otp.trim(), challenge.phoneNormalized, challenge.branchId);
  const hashMatch =
    expectedHash.length === challenge.otpHash.length &&
    crypto.timingSafeEqual(Buffer.from(expectedHash), Buffer.from(challenge.otpHash));

  if (!hashMatch) {
    await prisma.memberOtpChallenge.update({
      where: { id: challenge.id },
      data: { attempts: { increment: 1 } },
    });
    throw new AppError("Invalid OTP. Please check the 6-digit code and try again.", 401, [], "INVALID_OTP");
  }

  // Mark consumed atomically
  await prisma.memberOtpChallenge.update({
    where: { id: challenge.id },
    data: { consumedAt: new Date() },
  });

  const local10 = extractLocal10Digits(challenge.phoneNormalized);
  const candidates = await prisma.member.findMany({
    where: {
      organizationId: challenge.organizationId,
      branchId: challenge.branchId,
      deletedAt: null,
      OR: [{ phone: { contains: local10 } }, { phone: challenge.phoneNormalized }],
    },
    select: {
      id: true,
      organizationId: true,
      branchId: true,
      memberCode: true,
      fullName: true,
      phone: true,
      email: true,
      status: true,
    },
    take: 10,
  });

  const matching = candidates.filter((m) => extractLocal10Digits(m.phone) === local10);
  if (matching.length === 0) {
    throw new AppError("Member account no longer exists at this branch.", 404, [], "MEMBER_NOT_FOUND");
  }

  if (matching.length > 1) {
    // Issue a short-lived selection token so user must verify memberCode to pick their exact profile
    const selectionToken = jwt.sign(
      {
        type: "member-portal-selection",
        orgId: challenge.organizationId,
        branchId: challenge.branchId,
        phoneNormalized: challenge.phoneNormalized,
        memberIds: matching.map((m) => m.id),
      },
      env.jwtAccessSecret,
      { audience: "fitboat-member-portal", expiresIn: "5m" }
    );

    return {
      requiresAccountSelection: true as const,
      selectionToken,
      accounts: matching.map((m) => ({
        memberCode: m.memberCode,
        maskedName: `${m.fullName.slice(0, 2)}***`,
        status: m.status,
      })),
    };
  }

  const member = matching[0]!;
  const tokens = await createMemberSessionTokens({
    memberId: member.id,
    organizationId: member.organizationId,
    branchId: member.branchId,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
  });

  await logMemberActivity({
    organizationId: member.organizationId,
    branchId: member.branchId,
    memberId: member.id,
    action: "PORTAL_LOGIN_OTP_VERIFIED",
    ipAddress: input.ipAddress,
  });

  return {
    requiresAccountSelection: false as const,
    accessToken: tokens.accessToken,
    rawRefreshToken: tokens.rawRefreshToken,
    member: {
      id: member.id,
      memberCode: member.memberCode,
      fullName: member.fullName,
      status: member.status,
    },
  };
}

export async function selectMemberAccountAfterOtp(input: {
  selectionToken: string;
  memberCode: string;
  userAgent?: string;
  ipAddress?: string;
}) {
  let decoded: {
    type: string;
    orgId: string;
    branchId: string;
    phoneNormalized: string;
    memberIds: string[];
  };
  try {
    decoded = jwt.verify(input.selectionToken, env.jwtAccessSecret, {
      audience: "fitboat-member-portal",
    }) as typeof decoded;
  } catch {
    throw new AppError("Account selection session expired. Please verify OTP again.", 401);
  }

  if (decoded.type !== "member-portal-selection") {
    throw new AppError("Invalid selection token", 401);
  }

  const member = await prisma.member.findFirst({
    where: {
      id: { in: decoded.memberIds },
      organizationId: decoded.orgId,
      branchId: decoded.branchId,
      memberCode: input.memberCode.trim().toUpperCase(),
      deletedAt: null,
    },
    select: { id: true, organizationId: true, branchId: true, memberCode: true, fullName: true, status: true },
  });

  if (!member) {
    throw new AppError("Member ID does not match your verified mobile number at this branch.", 401);
  }

  const tokens = await createMemberSessionTokens({
    memberId: member.id,
    organizationId: member.organizationId,
    branchId: member.branchId,
    userAgent: input.userAgent,
    ipAddress: input.ipAddress,
  });

  return {
    accessToken: tokens.accessToken,
    rawRefreshToken: tokens.rawRefreshToken,
    member,
  };
}

export async function refreshMemberPortalSession(rawRefreshToken: string) {
  let decoded;
  try {
    decoded = verifyMemberPortalRefreshToken(rawRefreshToken);
  } catch {
    throw new AppError("Invalid or expired refresh session", 401);
  }

  const tokenHash = hashToken(rawRefreshToken);
  const existing = await prisma.memberPortalSession.findFirst({
    where: {
      id: decoded.sessionId,
      refreshTokenHash: tokenHash,
      memberId: decoded.sub,
      organizationId: decoded.orgId,
      branchId: decoded.branchId,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });

  if (!existing) {
    throw new AppError("Member portal session has been revoked or expired", 401);
  }

  const newSessionId = crypto.randomUUID();
  const nextRawRefresh = signMemberPortalRefreshToken({
    memberId: existing.memberId,
    organizationId: existing.organizationId,
    branchId: existing.branchId,
    sessionId: newSessionId,
    familyId: existing.familyId,
  });

  await prisma.$transaction(async (tx) => {
    await tx.memberPortalSession.update({
      where: { id: existing.id },
      data: { revokedAt: new Date() },
    });
    await tx.memberPortalSession.create({
      data: {
        id: newSessionId,
        organizationId: existing.organizationId,
        branchId: existing.branchId,
        memberId: existing.memberId,
        refreshTokenHash: hashToken(nextRawRefresh),
        familyId: existing.familyId,
        userAgent: existing.userAgent,
        ipAddress: existing.ipAddress,
        expiresAt: new Date(Date.now() + MEMBER_SESSION_TTL_MS),
      },
    });
  });

  const accessToken = signMemberPortalAccessToken({
    memberId: existing.memberId,
    organizationId: existing.organizationId,
    branchId: existing.branchId,
    sessionId: newSessionId,
  });

  return { accessToken, rawRefreshToken: nextRawRefresh };
}

export async function logoutMemberPortalSession(rawRefreshToken?: string) {
  if (!rawRefreshToken) return;
  const tokenHash = hashToken(rawRefreshToken);
  await prisma.memberPortalSession
    .updateMany({
      where: { refreshTokenHash: tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    .catch(() => undefined);
}

// =============================================================================
// AUTHENTICATED MEMBER DASHBOARD & DATA
// =============================================================================

function daysRemainingFrom(endDate: Date, timeZone = "Asia/Kolkata"): number {
  return Math.max(0, getDaysUntilInZone(endDate, new Date(), timeZone));
}

function classifyMembershipBadge(
  m: {
    status: string;
    endDate: Date;
  },
  timeZone = "Asia/Kolkata"
): "Active" | "Expiring Soon" | "Expired" | "Frozen" | "Cancelled" | "Pending Payment" {
  if (m.status === "FROZEN") return "Frozen";
  if (m.status === "CANCELLED") return "Cancelled";
  if (m.status === "PENDING_PAYMENT") return "Pending Payment";
  const remaining = getDaysUntilInZone(m.endDate, new Date(), timeZone);
  if (m.status === "EXPIRED" || remaining < 0) return "Expired";
  if (remaining <= 7) return "Expiring Soon";
  return "Active";
}

export async function getMemberDashboard(auth: MemberPortalAuthContext) {
  const [member, org, branch, memberships, invoices, payments, attendanceCount, recentAttendance, pendingRequests] =
    await Promise.all([
      prisma.member.findFirst({
        where: { id: auth.memberId, organizationId: auth.organizationId, branchId: auth.branchId, deletedAt: null },
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          avatarUrl: true,
          phone: true,
          email: true,
          gender: true,
          joinDate: true,
          status: true,
          lastVisitAt: true,
          fitnessGoal: true,
        },
      }),
      prisma.organization.findFirst({
        where: { id: auth.organizationId, deletedAt: null },
        select: {
          name: true,
          logoUrl: true,
          brandColor: true,
          phone: true,
          email: true,
          currency: true,
          timezone: true,
          whatsappBusinessNumber: true,
          whatsappConnection: { select: { displayPhoneNumber: true, status: true } },
        },
      }),
      prisma.branch.findFirst({
        where: { id: auth.branchId, organizationId: auth.organizationId, deletedAt: null },
        select: {
          name: true,
          code: true,
          city: true,
          address: true,
          phone: true,
          email: true,
          openHours: true,
        },
      }),
      prisma.membership.findMany({
        where: { organizationId: auth.organizationId, branchId: auth.branchId, memberId: auth.memberId },
        include: {
          membershipPlan: { select: { name: true, durationValue: true, durationUnit: true, durationDays: true } },
        },
        orderBy: { endDate: "desc" },
      }),
      prisma.invoice.findMany({
        where: {
          organizationId: auth.organizationId,
          branchId: auth.branchId,
          memberId: auth.memberId,
          status: { notIn: ["VOID", "DRAFT"] },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.payment.findMany({
        where: { organizationId: auth.organizationId, branchId: auth.branchId, memberId: auth.memberId },
        orderBy: { paidAt: "desc" },
        take: 10,
      }),
      prisma.attendance.count({
        where: { organizationId: auth.organizationId, branchId: auth.branchId, memberId: auth.memberId },
      }),
      prisma.attendance.findMany({
        where: { organizationId: auth.organizationId, branchId: auth.branchId, memberId: auth.memberId },
        orderBy: { checkInTime: "desc" },
        take: 5,
      }),
      prisma.memberPaymentRequest.findMany({
        where: {
          organizationId: auth.organizationId,
          branchId: auth.branchId,
          memberId: auth.memberId,
          status: "PENDING",
        },
        orderBy: { requestedAt: "desc" },
        take: 5,
      }),
    ]);

  if (!member || !org || !branch) {
    throw new AppError("Member profile not found", 404);
  }

  const currentMembership =
    memberships.find((m) => m.status === "ACTIVE" || m.status === "FROZEN" || m.status === "PENDING_PAYMENT") ??
    memberships[0] ??
    null;

  const orgTimeZone = org.timezone || "Asia/Kolkata";

  const expiredMemberships = memberships
    .filter((m) => m.status === "EXPIRED" || getDaysUntilInZone(m.endDate, new Date(), orgTimeZone) < 0)
    .map((m) => ({
      id: m.id,
      planName: m.membershipPlan.name,
      startDate: m.startDate,
      endDate: m.endDate,
      durationDays: m.membershipPlan.durationDays,
      originalAmountInr: Number(m.finalAmountInr),
      paymentStatus: m.paymentStatus,
      status: "Expired",
    }));

  const totalInvoiceAmount = invoices.reduce((sum, i) => sum + Number(i.totalInr), 0);
  const totalPaidFromInvoices = invoices.reduce((sum, i) => sum + Number(i.amountPaidInr), 0);
  const totalPaidFromPayments = payments
    .filter((p) => p.status === "PAID" || p.status === "SUCCESS" || p.status === "PARTIALLY_REFUNDED")
    .reduce((sum, p) => sum + Math.max(0, Number(p.amountInr) - Number(p.refundedAmountInr)), 0);

  const totalMembershipAmount =
    totalInvoiceAmount > 0 ? totalInvoiceAmount : Number(currentMembership?.finalAmountInr ?? 0);
  const amountPaidInr =
    invoices.length > 0 ? totalPaidFromInvoices : totalPaidFromPayments;
  const totalPendingAmount =
    invoices.length > 0
      ? invoices.reduce((sum, i) => sum + Number(i.balanceDueInr), 0)
      : currentMembership && currentMembership.paymentStatus !== "PAID" && currentMembership.paymentStatus !== "SUCCESS"
        ? Math.max(0, totalMembershipAmount - amountPaidInr)
        : 0;

  const whatsappConfigured = Boolean(
    await resolveEffectiveWhatsAppNumber({
      organizationId: auth.organizationId,
      org,
      branchPhone: branch.phone,
    })
  );

  return {
    profile: {
      id: member.id,
      memberCode: member.memberCode,
      fullName: member.fullName,
      avatarUrl: member.avatarUrl,
      phone: member.phone,
      email: member.email,
      gender: member.gender,
      joinDate: member.joinDate,
      status: member.status,
      fitnessGoal: member.fitnessGoal,
      gymName: org.name,
      gymLogoUrl: org.logoUrl,
      brandColor: org.brandColor ?? "#075B55",
      currency: org.currency,
      branchName: branch.name,
      branchCode: branch.code,
      branchCity: branch.city,
      branchPhone: branch.phone,
      branchAddress: branch.address,
      branchOpenHours: branch.openHours,
    },
    currentMembership: currentMembership
      ? {
          id: currentMembership.id,
          planName: currentMembership.membershipPlan.name,
          startDate: currentMembership.startDate,
          endDate: currentMembership.endDate,
          totalDurationDays: currentMembership.membershipPlan.durationDays,
          remainingDays: daysRemainingFrom(currentMembership.endDate, orgTimeZone),
          finalAmountInr: Number(currentMembership.finalAmountInr),
          paymentStatus: currentMembership.paymentStatus,
          status: currentMembership.status,
          displayStatus: classifyMembershipBadge(currentMembership, orgTimeZone),
        }
      : null,
    membershipHistory: memberships.map((m) => ({
      id: m.id,
      planName: m.membershipPlan.name,
      startDate: m.startDate,
      endDate: m.endDate,
      durationDays: m.membershipPlan.durationDays,
      finalAmountInr: Number(m.finalAmountInr),
      paymentStatus: m.paymentStatus,
      status: m.status,
      displayStatus: classifyMembershipBadge(m, orgTimeZone),
    })),
    expiredMemberships,
    paymentsSummary: {
      totalAmountInr: totalMembershipAmount,
      amountPaidInr,
      pendingAmountInr: totalPendingAmount,
      currency: org.currency,
      whatsappPaymentAvailable: whatsappConfigured,
      needsPaymentAction:
        totalPendingAmount > 0 ||
        !currentMembership ||
        ["Expired", "Expiring Soon", "Pending Payment"].includes(
          currentMembership ? classifyMembershipBadge(currentMembership, orgTimeZone) : "Expired"
        ),
    },
    recentPayments: payments.map((p) => ({
      id: p.id,
      receiptNo: p.receiptNo,
      amountInr: Number(p.amountInr),
      method: p.method,
      status: p.status,
      paidAt: p.paidAt,
      referenceId: p.referenceId,
      invoiceId: p.invoiceId,
    })),
    invoices: invoices.map((i) => ({
      id: i.id,
      invoiceNo: i.invoiceNo,
      totalInr: Number(i.totalInr),
      amountPaidInr: Number(i.amountPaidInr),
      balanceDueInr: Number(i.balanceDueInr),
      status: i.status,
      issuedAt: i.issuedAt ?? i.createdAt,
      dueDate: i.dueDate,
    })),
    pendingPaymentRequests: pendingRequests.map((r) => ({
      id: r.id,
      referenceNo: r.referenceNo,
      amountInr: Number(r.amountInr),
      planName: r.planName,
      status: r.status,
      requestedAt: r.requestedAt,
    })),
    attendance: {
      totalVisits: attendanceCount,
      lastVisitedAt: member.lastVisitAt ?? recentAttendance[0]?.checkInTime ?? null,
      isCheckedIn: Boolean(recentAttendance[0] && recentAttendance[0].status === "CHECKED_IN" && !recentAttendance[0].checkOutTime),
      activeCheckIn:
        recentAttendance[0] && recentAttendance[0].status === "CHECKED_IN" && !recentAttendance[0].checkOutTime
          ? { id: recentAttendance[0].id, checkInAt: recentAttendance[0].checkInTime }
          : null,
      recentCheckIns: recentAttendance.map((a) => ({
        id: a.id,
        checkInAt: a.checkInTime,
        checkOutAt: a.checkOutTime,
        method: a.method,
        status: a.status,
      })),
    },
  };
}

export async function getMemberAttendanceDetails(auth: MemberPortalAuthContext) {
  const since90d = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const [totalVisits, records, member] = await Promise.all([
    prisma.attendance.count({
      where: { organizationId: auth.organizationId, branchId: auth.branchId, memberId: auth.memberId },
    }),
    prisma.attendance.findMany({
      where: {
        organizationId: auth.organizationId,
        branchId: auth.branchId,
        memberId: auth.memberId,
        checkInTime: { gte: since90d },
      },
      orderBy: { checkInTime: "desc" },
      take: 120,
    }),
    prisma.member.findUnique({
      where: { id: auth.memberId },
      select: { lastVisitAt: true },
    }),
  ]);

  const calendarDays = Array.from(
    new Set(records.map((r) => r.checkInTime.toISOString().slice(0, 10)))
  ).sort();

  return {
    totalVisits,
    lastVisitedAt: member?.lastVisitAt ?? records[0]?.checkInTime ?? null,
    calendarDays,
    recentCheckIns: records.map((r) => ({
      id: r.id,
      checkInAt: r.checkInTime,
      checkOutAt: r.checkOutTime,
      method: r.method,
      status: r.status,
    })),
  };
}

export async function memberPortalCheckIn(auth: MemberPortalAuthContext) {
  const openRecord = await prisma.attendance.findFirst({
    where: {
      organizationId: auth.organizationId,
      branchId: auth.branchId,
      memberId: auth.memberId,
      status: "CHECKED_IN",
      checkOutTime: null,
    },
    orderBy: { checkInTime: "desc" },
  });

  if (openRecord) {
    return {
      alreadyCheckedIn: true,
      record: {
        id: openRecord.id,
        checkInAt: openRecord.checkInTime,
        status: openRecord.status,
      },
    };
  }

  const now = new Date();
  const created = await prisma.$transaction(async (tx) => {
    const rec = await tx.attendance.create({
      data: {
        organizationId: auth.organizationId,
        branchId: auth.branchId,
        memberId: auth.memberId,
        attendanceDate: now,
        checkInTime: now,
        method: "QR_CODE",
        deviceLabel: "Member Portal",
        status: "CHECKED_IN",
      },
    });
    await tx.member.update({
      where: { id: auth.memberId },
      data: { lastVisitAt: now },
    });
    return rec;
  });

  return {
    alreadyCheckedIn: false,
    record: {
      id: created.id,
      checkInAt: created.checkInTime,
      status: created.status,
    },
  };
}

export async function memberPortalCheckOut(auth: MemberPortalAuthContext) {
  const openRecord = await prisma.attendance.findFirst({
    where: {
      organizationId: auth.organizationId,
      branchId: auth.branchId,
      memberId: auth.memberId,
      status: "CHECKED_IN",
      checkOutTime: null,
    },
    orderBy: { checkInTime: "desc" },
  });

  if (!openRecord) {
    throw new AppError("You are not currently checked in.", 400);
  }

  const now = new Date();
  const durationMinutes = Math.max(1, Math.round((now.getTime() - openRecord.checkInTime.getTime()) / 60000));
  const updated = await prisma.attendance.update({
    where: { id: openRecord.id },
    data: {
      checkOutTime: now,
      checkOutMethod: "QR_CODE",
      durationMinutes,
      status: "CHECKED_OUT",
    },
  });

  return {
    id: updated.id,
    checkInAt: updated.checkInTime,
    checkOutAt: updated.checkOutTime,
    durationMinutes: updated.durationMinutes,
    status: updated.status,
  };
}

export async function createWhatsAppPaymentRequest(
  auth: MemberPortalAuthContext,
  input: { membershipId?: string; ipAddress?: string }
) {
  const [member, org, branch, openInvoices, targetMembership] = await Promise.all([
    prisma.member.findFirst({
      where: { id: auth.memberId, organizationId: auth.organizationId, branchId: auth.branchId, deletedAt: null },
      select: { id: true, memberCode: true, fullName: true },
    }),
    prisma.organization.findFirst({
      where: { id: auth.organizationId, deletedAt: null },
      select: {
        name: true,
        phone: true,
        currency: true,
        whatsappBusinessNumber: true,
        whatsappPaymentTemplate: true,
        whatsappConnection: { select: { displayPhoneNumber: true, status: true } },
      },
    }),
    prisma.branch.findFirst({
      where: { id: auth.branchId, organizationId: auth.organizationId, deletedAt: null },
      select: { name: true, phone: true },
    }),
    prisma.invoice.findMany({
      where: {
        organizationId: auth.organizationId,
        branchId: auth.branchId,
        memberId: auth.memberId,
        status: { in: ["ISSUED", "PENDING", "PARTIALLY_PAID", "OVERDUE"] },
        balanceDueInr: { gt: 0 },
      },
      orderBy: { createdAt: "desc" },
    }),
    input.membershipId
      ? prisma.membership.findFirst({
          where: {
            id: input.membershipId,
            organizationId: auth.organizationId,
            branchId: auth.branchId,
            memberId: auth.memberId,
          },
          include: { membershipPlan: { select: { name: true } } },
        })
      : prisma.membership.findFirst({
          where: {
            organizationId: auth.organizationId,
            branchId: auth.branchId,
            memberId: auth.memberId,
          },
          include: { membershipPlan: { select: { name: true } } },
          orderBy: { endDate: "desc" },
        }),
  ]);

  if (!member || !org || !branch) {
    throw new AppError("Member account or branch details not found", 404);
  }

  const whatsappNumber = await resolveEffectiveWhatsAppNumber({
    organizationId: auth.organizationId,
    org,
    branchPhone: branch.phone,
  });
  if (!whatsappNumber) {
    throw new AppError(
      "This gym does not have a valid registered mobile or WhatsApp number yet. Please pay at reception.",
      400,
      [],
      "WHATSAPP_NOT_CONFIGURED"
    );
  }

  const primaryInvoice = openInvoices[0] ?? null;
  const totalOpenBalance = openInvoices.reduce((sum, inv) => sum + Number(inv.balanceDueInr), 0);
  const amountInr =
    totalOpenBalance > 0
      ? totalOpenBalance
      : Number(targetMembership?.finalAmountInr ?? 0);

  if (amountInr <= 0) {
    throw new AppError("No pending balance or renewable plan amount found for your account.", 400);
  }

  const planName = targetMembership?.membershipPlan.name ?? "Membership Renewal";
  const referenceNo = `PAY-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

  const messagePreview = renderWhatsAppPaymentMessage(
    org.whatsappPaymentTemplate || DEFAULT_WHATSAPP_PAYMENT_TEMPLATE,
    {
      memberName: member.fullName,
      memberCode: member.memberCode,
      gymName: org.name,
      branchName: branch.name,
      planName,
      pendingAmount: amountInr,
      paymentRef: referenceNo,
    }
  );

  const whatsappUrl = buildWhatsAppClickToChatUrl(whatsappNumber, messagePreview);

  // IMPORTANT PAYMENT RULE: Always create as PENDING. Sending WhatsApp NEVER marks payment completed.
  const requestRecord = await prisma.memberPaymentRequest.create({
    data: {
      organizationId: auth.organizationId,
      branchId: auth.branchId,
      memberId: auth.memberId,
      membershipId: targetMembership?.id ?? null,
      invoiceId: primaryInvoice?.id ?? null,
      referenceNo,
      amountInr,
      currency: org.currency,
      planName,
      channel: "WHATSAPP",
      whatsappNumber,
      messagePreview,
      status: "PENDING",
    },
  });

  invalidateOrgAnalyticsCache(auth.organizationId);

  await logMemberActivity({
    organizationId: auth.organizationId,
    branchId: auth.branchId,
    memberId: auth.memberId,
    action: "WHATSAPP_PAYMENT_REQUEST_CREATED",
    metadata: { referenceNo, amountInr, requestId: requestRecord.id },
    ipAddress: input.ipAddress,
  });

  return {
    id: requestRecord.id,
    referenceNo: requestRecord.referenceNo,
    status: requestRecord.status,
    amountInr: Number(requestRecord.amountInr),
    currency: requestRecord.currency,
    planName,
    whatsappNumber: `+${whatsappNumber}`,
    messagePreview,
    whatsappUrl,
    notice:
      "Your payment request will remain Pending until the gym verifies and records your payment.",
  };
}

export async function getMemberReceipt(auth: MemberPortalAuthContext, paymentId: string) {
  const payment = await prisma.payment.findFirst({
    where: {
      id: paymentId,
      organizationId: auth.organizationId,
      branchId: auth.branchId,
      memberId: auth.memberId,
    },
    include: {
      member: { select: { fullName: true, memberCode: true, phone: true, email: true } },
      branch: { select: { name: true, address: true, city: true, phone: true } },
      organization: { select: { name: true, legalName: true, gstin: true, email: true, phone: true } },
      invoice: { select: { invoiceNo: true, subtotalInr: true, taxTotalInr: true, totalInr: true, balanceDueInr: true } },
    },
  });
  if (!payment) throw new AppError("Receipt not found", 404);
  return payment;
}

// =============================================================================
// OWNER-SIDE WHATSAPP PAYMENT REQUESTS & VERIFICATION
// =============================================================================

export async function listOwnerPaymentRequests(
  auth: AuthenticatedContext,
  query: { branchId?: string; status?: MemberPaymentRequestStatus }
) {
  const where: Prisma.MemberPaymentRequestWhereInput = {
    organizationId: auth.organizationId,
    ...(query.branchId
      ? { branchId: query.branchId }
      : auth.allBranchesAccess
        ? {}
        : { branchId: { in: auth.branchIds } }),
    ...(query.status ? { status: query.status } : {}),
  };

  const items = await prisma.memberPaymentRequest.findMany({
    where,
    include: {
      member: { select: { id: true, fullName: true, memberCode: true, phone: true } },
      branch: { select: { id: true, name: true, code: true } },
    },
    orderBy: { requestedAt: "desc" },
    take: 100,
  });

  return items.map((r) => ({
    ...r,
    amountInr: Number(r.amountInr),
  }));
}

export async function verifyOwnerPaymentRequest(
  auth: AuthenticatedContext,
  requestId: string,
  input: {
    method: PaymentMethod;
    referenceId?: string;
    notes?: string;
    ipAddress?: string;
  }
) {
  const existing = await prisma.memberPaymentRequest.findFirst({
    where: { id: requestId, organizationId: auth.organizationId },
  });
  if (!existing) throw new AppError("Payment request not found", 404);
  if (!auth.allBranchesAccess && !auth.branchIds.includes(existing.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  if (existing.status !== "PENDING") {
    throw new AppError(`Payment request is already ${existing.status}`, 409);
  }

  const result = await prisma.$transaction(async (tx) => {
    let targetInvoice = existing.invoiceId
      ? await tx.invoice.findFirst({
          where: { id: existing.invoiceId, organizationId: auth.organizationId },
        })
      : null;

    if (targetInvoice && targetInvoice.status !== "VOID" && Number(targetInvoice.balanceDueInr) <= 0) {
      throw new AppError(
        "This invoice is already fully paid. Reject or close the duplicate payment request.",
        409
      );
    }

    if (!targetInvoice && existing.membershipId) {
      const membership = await tx.membership.findUnique({
        where: { id: existing.membershipId },
      });
      const openMembershipInvoice = await tx.invoice.findFirst({
        where: {
          organizationId: auth.organizationId,
          membershipId: existing.membershipId,
          status: { not: "VOID" },
          balanceDueInr: { gt: 0 },
        },
        orderBy: { issueDate: "desc" },
      });
      if (openMembershipInvoice) {
        targetInvoice = openMembershipInvoice;
      } else if (membership && membership.paymentStatus === "PAID") {
        throw new AppError(
          "This membership is already fully paid. Reject or close the duplicate payment request.",
          409
        );
      }
    }

    const receiptNo = await generateNextDocumentNumber(tx, {
      organizationId: auth.organizationId,
      prefix: "RCP",
    });

    const payment = await tx.payment.create({
      data: {
        organizationId: auth.organizationId,
        branchId: existing.branchId,
        memberId: existing.memberId,
        membershipId: existing.membershipId,
        invoiceId: targetInvoice?.id ?? existing.invoiceId,
        receiptNo,
        amountInr: existing.amountInr,
        method: input.method,
        status: "PAID",
        referenceId: input.referenceId || existing.referenceNo,
        notes: input.notes || `Verified from Member Portal WhatsApp request ${existing.referenceNo}`,
        createdByUserId: auth.userId,
      },
    });

    if (targetInvoice && targetInvoice.status !== "VOID") {
      await tx.paymentAllocation.create({
        data: {
          organizationId: auth.organizationId,
          paymentId: payment.id,
          invoiceId: targetInvoice.id,
          memberId: existing.memberId,
          allocatedAmountInr: existing.amountInr,
        },
      });
      const newPaid = Number(targetInvoice.amountPaidInr) + Number(existing.amountInr);
      const newBalance = Math.max(0, Number(targetInvoice.totalInr) - newPaid);
      await tx.invoice.update({
        where: { id: targetInvoice.id },
        data: {
          amountPaidInr: newPaid,
          balanceDueInr: newBalance,
          status: newBalance <= 0 ? "PAID" : "PARTIALLY_PAID",
        },
      });
    }

    if (existing.membershipId) {
      const membership = await tx.membership.findUnique({ where: { id: existing.membershipId } });
      if (membership && membership.status === "PENDING_PAYMENT") {
        await tx.membership.update({
          where: { id: membership.id },
          data: { status: "ACTIVE", paymentStatus: "PAID", paymentReference: payment.receiptNo },
        });
      } else if (membership) {
        await tx.membership.update({
          where: { id: membership.id },
          data: { paymentStatus: "PAID", paymentReference: payment.receiptNo },
        });
      }
    }

    const updatedRequest = await tx.memberPaymentRequest.update({
      where: { id: existing.id },
      data: {
        status: "VERIFIED",
        paymentId: payment.id,
        verifiedByUserId: auth.userId,
        verifiedAt: new Date(),
        verificationNotes: input.notes ?? null,
      },
    });

    return { updatedRequest, payment };
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: "WHATSAPP_PAYMENT_REQUEST_VERIFIED",
    targetType: "MemberPaymentRequest",
    targetId: existing.id,
    metadata: {
      referenceNo: existing.referenceNo,
      receiptNo: result.payment.receiptNo,
      amountInr: Number(existing.amountInr),
    },
    ipAddress: input.ipAddress,
  });

  invalidateOrgAnalyticsCache(auth.organizationId);

  await logMemberActivity({
    organizationId: auth.organizationId,
    branchId: existing.branchId,
    memberId: existing.memberId,
    action: "PAYMENT_REQUEST_VERIFIED",
    metadata: { referenceNo: existing.referenceNo, receiptNo: result.payment.receiptNo },
    ipAddress: input.ipAddress,
  });

  return {
    request: result.updatedRequest,
    payment: {
      id: result.payment.id,
      receiptNo: result.payment.receiptNo,
      amountInr: Number(result.payment.amountInr),
      status: result.payment.status,
    },
  };
}

export async function rejectOwnerPaymentRequest(
  auth: AuthenticatedContext,
  requestId: string,
  notes?: string,
  ipAddress?: string
) {
  const existing = await prisma.memberPaymentRequest.findFirst({
    where: { id: requestId, organizationId: auth.organizationId },
  });
  if (!existing) throw new AppError("Payment request not found", 404);
  if (!auth.allBranchesAccess && !auth.branchIds.includes(existing.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  if (existing.status !== "PENDING") {
    throw new AppError(`Payment request is already ${existing.status}`, 409);
  }

  const updated = await prisma.memberPaymentRequest.update({
    where: { id: existing.id },
    data: {
      status: "REJECTED",
      verifiedByUserId: auth.userId,
      verifiedAt: new Date(),
      verificationNotes: notes ?? "Rejected by gym staff",
    },
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: "WHATSAPP_PAYMENT_REQUEST_REJECTED",
    targetType: "MemberPaymentRequest",
    targetId: existing.id,
    metadata: { referenceNo: existing.referenceNo, notes },
    ipAddress,
  });

  return updated;
}

// -----------------------------------------------------------------------------
// MEMBER PORTAL WORKOUT PLANS & PROGRESS TRACKING
// -----------------------------------------------------------------------------

function getGymLocalDateAndDay(timezone?: string | null): { dateStr: string; dayNumber: number } {
  const tz = timezone?.trim() || "Asia/Kolkata";
  const now = new Date();
  let dateStr: string;
  let weekdayShort: string;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value ?? String(now.getUTCFullYear());
    const m = parts.find((p) => p.type === "month")?.value ?? String(now.getUTCMonth() + 1).padStart(2, "0");
    const d = parts.find((p) => p.type === "day")?.value ?? String(now.getUTCDate()).padStart(2, "0");
    dateStr = `${y}-${m}-${d}`;
    weekdayShort = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(now);
  } catch {
    dateStr = now.toISOString().slice(0, 10);
    weekdayShort = new Intl.DateTimeFormat("en-US", { weekday: "short" }).format(now);
  }
  const map: Record<string, number> = {
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
    Sun: 7,
  };
  return { dateStr, dayNumber: map[weekdayShort] ?? 1 };
}

function getWeekStartDateStr(dateStr: string, dayNumber: number): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (dayNumber - 1));
  return d.toISOString().slice(0, 10);
}

export async function getMemberWorkouts(auth: MemberPortalAuthContext) {
  const org = await prisma.organization.findFirst({
    where: { id: auth.organizationId },
    select: { id: true, name: true, timezone: true },
  });

  const { dateStr: todayDate, dayNumber: todayDayNumber } = getGymLocalDateAndDay(org?.timezone);
  const weekStartStr = getWeekStartDateStr(todayDate, todayDayNumber);

  const assignments = await prisma.workoutPlanAssignment.findMany({
    where: {
      organizationId: auth.organizationId,
      memberId: auth.memberId,
      status: "ACTIVE",
    },
    orderBy: [{ status: "asc" }, { assignedAt: "desc" }],
    include: {
      workoutPlan: {
        include: {
          trainer: { select: { id: true, fullName: true } },
          days: {
            orderBy: { dayNumber: "asc" },
            include: {
              exercises: {
                orderBy: { orderIndex: "asc" },
                include: {
                  exercise: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const planIds = assignments.map((a) => a.workoutPlanId);

  const [weekProgress, recentHistory] = planIds.length
    ? await Promise.all([
        prisma.workoutProgress.findMany({
          where: {
            organizationId: auth.organizationId,
            memberId: auth.memberId,
            workoutPlanId: { in: planIds },
            progressDate: { gte: weekStartStr, lte: todayDate },
          },
          orderBy: { completedAt: "desc" },
        }),
        prisma.workoutProgress.findMany({
          where: {
            organizationId: auth.organizationId,
            memberId: auth.memberId,
          },
          orderBy: { completedAt: "desc" },
          take: 25,
          select: {
            id: true,
            workoutPlanId: true,
            workoutDayId: true,
            workoutExerciseId: true,
            exerciseName: true,
            completed: true,
            actualSets: true,
            actualRepetitions: true,
            durationMinutes: true,
            progressDate: true,
            completedAt: true,
          },
        }),
      ])
    : [[], []];

  const enrichedAssignments = assignments.map((assignment) => {
    const plan = assignment.workoutPlan;
    const enrichedDays = plan.days.map((day) => {
      const enrichedExercises = day.exercises.map((ex) => {
        const catalog = resolveCatalogExercise(ex.exerciseName);
        const dbEx = ex.exercise;
        const animationKey = dbEx?.animationKey ?? catalog?.animationKey ?? null;
        const animationUrl = dbEx?.animationUrl ?? null;
        const focusAreas =
          dbEx?.focusAreas && dbEx.focusAreas.length > 0
            ? dbEx.focusAreas
            : catalog?.focusAreas ?? (dbEx?.muscleGroup ? [dbEx.muscleGroup] : []);
        const instructions = ex.instructions || dbEx?.instructions || catalog?.instructions || null;
        const durationSeconds = ex.durationSeconds ?? dbEx?.defaultDurationSec ?? catalog?.defaultDurationSec ?? null;

        const todayEntry = weekProgress.find(
          (p) =>
            p.workoutPlanId === plan.id &&
            p.progressDate === todayDate &&
            (p.workoutExerciseId === ex.id ||
              (p.workoutDayId === day.id && p.exerciseName.toLowerCase() === ex.exerciseName.toLowerCase()))
        );

        return {
          id: ex.id,
          workoutDayId: ex.workoutDayId,
          exerciseId: ex.exerciseId,
          exerciseName: ex.exerciseName,
          orderIndex: ex.orderIndex,
          sets: ex.sets,
          repetitions: ex.repetitions,
          weightKg: ex.weightKg ? Number(ex.weightKg) : null,
          restSeconds: ex.restSeconds,
          durationMinutes: ex.durationMinutes,
          durationSeconds,
          instructions,
          category: dbEx?.category ?? catalog?.category ?? "Strength",
          muscleGroup: dbEx?.muscleGroup ?? catalog?.muscleGroup ?? "Full Body",
          focusAreas,
          equipment: dbEx?.equipment ?? catalog?.equipment ?? null,
          difficulty: dbEx?.difficulty ?? catalog?.difficulty ?? "Intermediate",
          animationKey,
          animationUrl,
          completedToday: Boolean(todayEntry?.completed),
          todayProgress: todayEntry
            ? {
                id: todayEntry.id,
                completed: todayEntry.completed,
                actualSets: todayEntry.actualSets,
                actualRepetitions: todayEntry.actualRepetitions,
                durationMinutes: todayEntry.durationMinutes,
                loggedAt: todayEntry.completedAt,
              }
            : null,
        };
      });

      const completedCount = enrichedExercises.filter((e) => e.completedToday).length;
      const isRestDay =
        enrichedExercises.length === 0 ||
        day.title.toLowerCase().includes("rest") ||
        (day.focusArea?.toLowerCase().includes("recovery") ?? false);

      return {
        id: day.id,
        dayNumber: day.dayNumber,
        dayOfWeek: day.dayOfWeek,
        title: day.title,
        focusArea: day.focusArea,
        notes: day.notes,
        isRestDay,
        isToday: day.dayNumber === todayDayNumber,
        completedCount,
        totalCount: enrichedExercises.length,
        exercises: enrichedExercises,
      };
    });

    const totalWeeklyExercises = enrichedDays.reduce((acc, d) => acc + d.exercises.length, 0);
    const completedWeeklyKeys = new Set(
      weekProgress
        .filter((p) => p.workoutPlanId === plan.id && p.completed)
        .map((p) => `${p.progressDate}:${p.workoutExerciseId ?? p.exerciseName.toLowerCase()}`)
    );
    const weeklyCompletionPercent =
      totalWeeklyExercises > 0
        ? Math.min(100, Math.round((completedWeeklyKeys.size / totalWeeklyExercises) * 100))
        : 0;

    return {
      id: assignment.id,
      status: assignment.status,
      assignedAt: assignment.assignedAt,
      startDate: assignment.startDate,
      endDate: assignment.endDate,
      notes: assignment.notes,
      weeklyCompletionPercent,
      workoutPlan: {
        id: plan.id,
        name: plan.name,
        description: plan.description,
        goal: plan.goal,
        level: plan.level,
        daysPerWeek: plan.daysPerWeek,
        durationWeeks: plan.durationWeeks,
        instructions: plan.instructions,
        trainerName: plan.trainer?.fullName ?? null,
        days: enrichedDays,
      },
    };
  });

  return {
    timezone: org?.timezone ?? "Asia/Kolkata",
    todayDate,
    todayDayNumber,
    assignments: enrichedAssignments,
    recentHistory: recentHistory.map((h) => ({
      id: h.id,
      workoutPlanId: h.workoutPlanId,
      workoutDayId: h.workoutDayId,
      workoutExerciseId: h.workoutExerciseId,
      exerciseName: h.exerciseName,
      completed: h.completed,
      actualSets: h.actualSets,
      actualRepetitions: h.actualRepetitions,
      durationMinutes: h.durationMinutes,
      progressDate: h.progressDate,
      loggedAt: h.completedAt,
    })),
  };
}

export async function recordMemberWorkoutProgress(
  auth: MemberPortalAuthContext,
  input: {
    workoutPlanId: string;
    workoutDayId?: string;
    workoutExerciseId?: string;
    exerciseName: string;
    completed?: boolean;
    actualSets?: number;
    actualRepetitions?: string;
    durationMinutes?: number;
  }
) {
  const assignment = await prisma.workoutPlanAssignment.findFirst({
    where: {
      organizationId: auth.organizationId,
      memberId: auth.memberId,
      workoutPlanId: input.workoutPlanId,
      status: "ACTIVE",
    },
    select: { id: true, workoutPlanId: true },
  });

  if (!assignment) {
    throw new AppError("Workout plan is not assigned to your account", 403);
  }

  const org = await prisma.organization.findFirst({
    where: { id: auth.organizationId },
    select: { timezone: true },
  });
  const { dateStr: todayDate } = getGymLocalDateAndDay(org?.timezone);

  const completed = input.completed ?? true;
  const existing = await prisma.workoutProgress.findFirst({
    where: {
      organizationId: auth.organizationId,
      memberId: auth.memberId,
      workoutPlanId: input.workoutPlanId,
      progressDate: todayDate,
      ...(input.workoutExerciseId
        ? { workoutExerciseId: input.workoutExerciseId }
        : {
            workoutDayId: input.workoutDayId ?? null,
            exerciseName: input.exerciseName,
          }),
    },
  });

  if (existing) {
    return prisma.workoutProgress.update({
      where: { id: existing.id },
      data: {
        completed,
        ...(input.actualSets !== undefined ? { actualSets: input.actualSets } : {}),
        ...(input.actualRepetitions !== undefined ? { actualRepetitions: input.actualRepetitions } : {}),
        ...(input.durationMinutes !== undefined ? { durationMinutes: input.durationMinutes } : {}),
        completedAt: new Date(),
      },
    });
  }

  return prisma.workoutProgress.create({
    data: {
      organizationId: auth.organizationId,
      memberId: auth.memberId,
      workoutPlanId: input.workoutPlanId,
      workoutDayId: input.workoutDayId ?? null,
      workoutExerciseId: input.workoutExerciseId ?? null,
      exerciseName: input.exerciseName,
      completed,
      actualSets: input.actualSets ?? 0,
      actualRepetitions: input.actualRepetitions ?? null,
      durationMinutes: input.durationMinutes ?? null,
      progressDate: todayDate,
      completedAt: new Date(),
    },
  });
}

// -----------------------------------------------------------------------------
// MEMBER PORTAL DIET PLANS
// -----------------------------------------------------------------------------

export async function getMemberDiets(auth: MemberPortalAuthContext) {
  const assignments = await prisma.dietPlanAssignment.findMany({
    where: {
      organizationId: auth.organizationId,
      memberId: auth.memberId,
      status: "ACTIVE",
    },
    orderBy: [{ assignedAt: "desc" }],
    include: {
      trainer: { select: { id: true, fullName: true } },
      dietPlan: {
        include: {
          trainer: { select: { id: true, fullName: true } },
          meals: {
            orderBy: { orderIndex: "asc" },
            include: {
              foodItems: true,
            },
          },
        },
      },
    },
  });

  return {
    assignments: assignments
      .filter((a) => !a.dietPlan.deletedAt)
      .map((a) => ({
        id: a.id,
        status: a.status,
        assignedAt: a.assignedAt,
        startDate: a.startDate,
        endDate: a.endDate,
        notes: a.notes,
        trainerName: a.trainer?.fullName ?? a.dietPlan.trainer?.fullName ?? null,
        dietPlan: {
          id: a.dietPlan.id,
          name: a.dietPlan.name,
          description: a.dietPlan.description,
          preference: a.dietPlan.preference,
          goal: a.dietPlan.goal,
          calories: a.dietPlan.calories,
          proteinGrams: a.dietPlan.proteinGrams,
          carbsGrams: a.dietPlan.carbsGrams,
          fatsGrams: a.dietPlan.fatsGrams,
          instructions: a.dietPlan.instructions,
          disclaimer: a.dietPlan.disclaimer,
          meals: a.dietPlan.meals.map((m) => ({
            id: m.id,
            mealName: m.mealName,
            mealTiming: m.mealTiming,
            orderIndex: m.orderIndex,
            notes: m.notes,
            foodItems: m.foodItems.map((fi) => ({
              id: fi.id,
              foodName: fi.foodName,
              portionSize: fi.portionSize,
              calories: fi.calories,
              proteinGrams: Number(fi.proteinGrams),
              carbsGrams: Number(fi.carbsGrams),
              fatsGrams: Number(fi.fatsGrams),
              notes: fi.notes,
            })),
          })),
        },
      })),
  };
}
