import crypto from "node:crypto";
import {
  CampaignStatus,
  ConsentStatus,
  Prisma,
  WhatsAppConnectionStatus,
  WhatsAppMessageDirection,
  WhatsAppMessageStatus,
  WhatsAppMessageType,
  WhatsAppTemplateCategory,
  WhatsAppTemplateStatus,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import {
  enqueueBackgroundJob,
  markJobCompleted,
  markJobFailedOrRetry,
  markJobProcessing,
  QUEUE_NAMES,
} from "../../jobs/queue.manager";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import {
  decryptSecret,
  encryptSecret,
  maskSecret,
  verifyMetaWebhookSignature,
} from "../../utils/encryption";
import { DEFAULT_GYM_WHATSAPP_TEMPLATES, seedDefaultWhatsAppTemplatesForOrg } from "./whatsapp.defaults";
import { getWhatsAppProviderAdapter } from "./whatsapp.provider";
import {
  assertWhatsAppMessagingAllowed,
  authorizeAndDebitWhatsAppMessage,
  getGymWhatsAppWalletSummary,
  listGymWhatsAppWalletTransactions,
  reconcileMetaUsageFromWebhook,
  refundWhatsAppMessageCharge,
} from "./whatsapp-wallet.service";
import {
  ConnectWhatsAppInput,
  CreateWhatsAppCampaignInput,
  CreateWhatsAppTemplateInput,
  ListWhatsAppCampaignsQuery,
  ListWhatsAppMessagesQuery,
  ListWhatsAppTemplatesQuery,
  SendTestWhatsAppMessageInput,
  SendWhatsAppMessageInput,
  UpdateWhatsAppTemplateInput,
  UploadWhatsAppMediaInput,
  UpsertWhatsAppConsentInput,
} from "./whatsapp.validation";

function normalizePhone(phone: string): string {
  const cleaned = phone.replace(/[^\d+]/g, "");
  if (cleaned.startsWith("+")) return cleaned;
  if (cleaned.length === 10) return `+91${cleaned}`;
  return `+${cleaned}`;
}

function serializeConnection(c: {
  id: string;
  organizationId: string;
  provider: string;
  onboardingMode?: string;
  coexistenceEnabled?: boolean;
  businessId?: string | null;
  wabaId: string;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedBusinessName: string;
  phoneVerified?: boolean;
  verifiedAt?: Date | null;
  status: WhatsAppConnectionStatus;
  tokenHint: string;
  tokenExpiresAt: Date | null;
  webhookConfigured: boolean;
  messagingPaused?: boolean;
  pauseReason?: string | null;
  pausedAt?: Date | null;
  lastTestedAt: Date | null;
  lastConnectedAt: Date | null;
  lastSyncedAt: Date | null;
  lastError: string | null;
  disconnectedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: c.id,
    organizationId: c.organizationId,
    provider: c.provider,
    onboardingMode: c.onboardingMode ?? "NEW_NUMBER",
    coexistenceEnabled: Boolean(c.coexistenceEnabled),
    businessId: c.businessId ?? null,
    wabaId: c.wabaId,
    phoneNumberId: c.phoneNumberId,
    displayPhoneNumber: c.displayPhoneNumber,
    verifiedBusinessName: c.verifiedBusinessName,
    phoneVerified: Boolean(c.phoneVerified),
    verifiedAt: c.verifiedAt ?? null,
    status: c.status,
    tokenHint: c.tokenHint,
    tokenExpiresAt: c.tokenExpiresAt,
    webhookConfigured: c.webhookConfigured,
    messagingPaused: Boolean(c.messagingPaused),
    pauseReason: c.pauseReason ?? null,
    pausedAt: c.pausedAt ?? null,
    lastTestedAt: c.lastTestedAt,
    lastConnectedAt: c.lastConnectedAt,
    lastSyncedAt: c.lastSyncedAt,
    lastError: c.lastError,
    disconnectedAt: c.disconnectedAt,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
  };
}

// -----------------------------------------------------------------------------
// CONNECTION MANAGEMENT
// -----------------------------------------------------------------------------

export async function connectWhatsAppAccount(
  caller: AuthenticatedContext,
  input: ConnectWhatsAppInput,
  ipAddress?: string,
  embeddedSignup = false,
  webhookConfigured = false
) {
  const provider = getWhatsAppProviderAdapter();
  let verifiedName = input.verifiedBusinessName ?? "WhatsApp Business Account";
  let displayPhone = input.displayPhoneNumber ? normalizePhone(input.displayPhoneNumber) : "";
  let status: WhatsAppConnectionStatus;
  let lastTestedAt: Date;
  if (env.NODE_ENV === "production" && !embeddedSignup) {
    throw new AppError("Manual WhatsApp credential onboarding is disabled in production. Use Meta Embedded Signup.", 403);
  }
  if (!input.verifyWithProvider) {
    throw new AppError("Manual development connections must be verified with Meta before activation", 400);
  }

  try {
    const testRes = await provider.testConnection({
      phoneNumberId: input.phoneNumberId,
      accessToken: input.accessToken,
    });
    if (!testRes.ok || testRes.phoneNumberId !== input.phoneNumberId) {
      throw new AppError("Meta WhatsApp connection verification failed", 400);
    }
    const wabaPhones = await provider.fetchPhoneNumbers({
      wabaId: input.wabaId,
      accessToken: input.accessToken,
    });
    const selectedPhone = wabaPhones.find((phone) => phone.phoneNumberId === input.phoneNumberId);
    if (!selectedPhone) {
      throw new AppError("The selected phone number does not belong to this WhatsApp Business Account", 400);
    }
    verifiedName = selectedPhone.verifiedName || testRes.verifiedName || verifiedName;
    displayPhone = selectedPhone.displayPhoneNumber
      ? normalizePhone(selectedPhone.displayPhoneNumber)
      : testRes.displayPhoneNumber
        ? normalizePhone(testRes.displayPhoneNumber)
        : displayPhone;
    status = WhatsAppConnectionStatus.CONNECTED;
    lastTestedAt = new Date();
  } catch (err) {
    const safeMessage = err instanceof Error ? err.message : "Verification error";
    throw err instanceof AppError
      ? err
      : new AppError(`Failed to verify Meta WhatsApp credentials: ${safeMessage}`, 400);
  }

  if (!displayPhone) {
    throw new AppError("displayPhoneNumber could not be resolved from Meta and is required", 400);
  }

  const encryptedAccessToken = encryptSecret(input.accessToken);
  const tokenHint = maskSecret(input.accessToken);
  const webhookVerifyHint = env.META_WEBHOOK_VERIFY_TOKEN
    ? maskSecret(env.META_WEBHOOK_VERIFY_TOKEN)
    : null;

  let conn;
  try {
    conn = await prisma.whatsAppConnection.upsert({
      where: { organizationId: caller.organizationId },
      create: {
        organizationId: caller.organizationId,
        provider: provider.providerName,
        onboardingMode: input.onboardingMode ?? "NEW_NUMBER",
        coexistenceEnabled: Boolean(
          input.coexistenceEnabled || input.onboardingMode === "COEXISTENCE"
        ),
        businessId: input.businessId ?? null,
        wabaId: input.wabaId,
        phoneNumberId: input.phoneNumberId,
        displayPhoneNumber: displayPhone,
        verifiedBusinessName: verifiedName,
        phoneVerified: true,
        verifiedAt: lastTestedAt,
        status,
        encryptedAccessToken,
        tokenHint,
        tokenExpiresAt: input.tokenExpiresAt ? new Date(input.tokenExpiresAt) : null,
        webhookConfigured,
        webhookVerifyHint,
        lastTestedAt,
        lastConnectedAt: lastTestedAt,
        lastError: null,
        connectedByUserId: caller.userId,
        disconnectedAt: null,
      },
      update: {
        provider: provider.providerName,
        onboardingMode: input.onboardingMode ?? "NEW_NUMBER",
        coexistenceEnabled: Boolean(
          input.coexistenceEnabled || input.onboardingMode === "COEXISTENCE"
        ),
        businessId: input.businessId ?? null,
        wabaId: input.wabaId,
        phoneNumberId: input.phoneNumberId,
        displayPhoneNumber: displayPhone,
        verifiedBusinessName: verifiedName,
        phoneVerified: true,
        verifiedAt: lastTestedAt,
        status,
        encryptedAccessToken,
        tokenHint,
        tokenExpiresAt: input.tokenExpiresAt ? new Date(input.tokenExpiresAt) : null,
        webhookConfigured,
        webhookVerifyHint,
        lastTestedAt,
        lastConnectedAt: lastTestedAt,
        lastError: null,
        connectedByUserId: caller.userId,
        disconnectedAt: null,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("This WhatsApp Business Account or phone number is already connected to another organization", 409);
    }
    throw err;
  }

  await seedDefaultWhatsAppTemplatesForOrg(caller.organizationId);
  await prisma.whatsAppWallet.upsert({
    where: { organizationId: caller.organizationId },
    create: { organizationId: caller.organizationId },
    update: {},
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_CONNECTED",
    targetType: "WhatsAppConnection",
    targetId: conn.id,
    metadata: { wabaId: conn.wabaId, phoneNumberId: conn.phoneNumberId, status: conn.status },
    ipAddress,
  });

  return serializeConnection(conn);
}

export async function connectWhatsAppWithEmbeddedSignup(
  caller: AuthenticatedContext,
  input: {
    authorizationCode: string;
    wabaId: string;
    phoneNumberId: string;
    businessId?: string;
    onboardingMode?: "NEW_NUMBER" | "EXISTING_NUMBER" | "COEXISTENCE";
    enableCoexistence?: boolean;
    registrationPin?: string;
  },
  ipAddress?: string
) {
  if (
    env.WHATSAPP_PROVIDER !== "meta_cloud" ||
    !env.META_EMBEDDED_SIGNUP_CONFIG_ID ||
    !env.META_APP_ID ||
    !env.META_APP_SECRET ||
    !env.META_WEBHOOK_VERIFY_TOKEN
  ) {
    throw new AppError(
      "Meta Embedded Signup is not configured. Set WHATSAPP_PROVIDER=meta_cloud and configure the Meta app, app secret, signup config ID, and webhook verify token.",
      503
    );
  }
  const provider = getWhatsAppProviderAdapter();
  if (!provider.exchangeEmbeddedSignupCode) {
    throw new AppError("The configured WhatsApp provider does not support Meta Embedded Signup", 503);
  }
  if (!provider.completeEmbeddedSignup) {
    throw new AppError("The configured WhatsApp provider cannot subscribe and register the Meta account", 503);
  }
  const effectiveMode =
    input.enableCoexistence || input.onboardingMode === "COEXISTENCE"
      ? "COEXISTENCE"
      : input.onboardingMode ?? "NEW_NUMBER";

  const tokenResult = await provider.exchangeEmbeddedSignupCode({
    authorizationCode: input.authorizationCode,
  });
  const phoneNumbers = await provider.fetchPhoneNumbers({
    wabaId: input.wabaId,
    accessToken: tokenResult.accessToken,
  });
  if (!phoneNumbers.some((phone) => phone.phoneNumberId === input.phoneNumberId)) {
    throw new AppError("The selected phone number does not belong to the completed Meta signup", 400);
  }
  await provider.completeEmbeddedSignup({
    wabaId: input.wabaId,
    phoneNumberId: input.phoneNumberId,
    accessToken: tokenResult.accessToken,
    registrationPin: input.registrationPin,
    onboardingMode: effectiveMode,
  });
  const tokenExpiresAt = tokenResult.expiresInSeconds
    ? new Date(Date.now() + tokenResult.expiresInSeconds * 1000)
    : undefined;
  return connectWhatsAppAccount(
    caller,
    {
      wabaId: input.wabaId,
      phoneNumberId: input.phoneNumberId,
      businessId: input.businessId,
      onboardingMode: effectiveMode,
      coexistenceEnabled: effectiveMode === "COEXISTENCE",
      displayPhoneNumber: phoneNumbers.find((phone) => phone.phoneNumberId === input.phoneNumberId)?.displayPhoneNumber,
      accessToken: tokenResult.accessToken,
      tokenExpiresAt: tokenExpiresAt?.toISOString(),
      verifyWithProvider: true,
    },
    ipAddress,
    true,
    true
  );
}

export async function requestPhoneVerification(
  caller: AuthenticatedContext,
  input: { codeMethod: "SMS" | "VOICE"; language: string },
  ipAddress?: string
) {
  const { conn, accessToken } = await getActiveConnectionWithDecryptedToken(caller.organizationId);
  const provider = getWhatsAppProviderAdapter();
  if (provider.requestVerificationCode) {
    await provider.requestVerificationCode({
      phoneNumberId: conn.phoneNumberId,
      accessToken,
      codeMethod: input.codeMethod,
      language: input.language,
    });
  }
  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_VERIFICATION_CODE_REQUESTED",
    targetType: "WhatsAppConnection",
    targetId: conn.id,
    metadata: { codeMethod: input.codeMethod },
    ipAddress,
  });
  return { sent: true, codeMethod: input.codeMethod, displayPhoneNumber: conn.displayPhoneNumber };
}

export async function confirmPhoneVerification(
  caller: AuthenticatedContext,
  input: { code: string },
  ipAddress?: string
) {
  const { conn, accessToken } = await getActiveConnectionWithDecryptedToken(caller.organizationId);
  const provider = getWhatsAppProviderAdapter();
  if (provider.verifyCode) {
    const res = await provider.verifyCode({
      phoneNumberId: conn.phoneNumberId,
      accessToken,
      code: input.code,
    });
    if (!res.verified) {
      throw new AppError("Meta verification code could not be confirmed", 400);
    }
  }
  const updated = await prisma.whatsAppConnection.update({
    where: { id: conn.id },
    data: {
      phoneVerified: true,
      verifiedAt: new Date(),
      status: WhatsAppConnectionStatus.CONNECTED,
      lastError: null,
    },
  });
  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_PHONE_VERIFIED",
    targetType: "WhatsAppConnection",
    targetId: conn.id,
    ipAddress,
  });
  return serializeConnection(updated);
}

export async function getWhatsAppWallet(caller: AuthenticatedContext) {
  return getGymWhatsAppWalletSummary(caller.organizationId);
}

export async function listWhatsAppWalletTransactions(
  caller: AuthenticatedContext,
  query: { page: number; limit: number }
) {
  return listGymWhatsAppWalletTransactions(caller.organizationId, query);
}

function hasCentralizedMetaConfig(): boolean {
  return Boolean(
    env.WHATSAPP_ACCESS_TOKEN.trim() &&
      env.WHATSAPP_PHONE_NUMBER_ID.trim() &&
      env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim()
  );
}

export async function getWhatsAppConnection(caller: AuthenticatedContext) {
  const conn = await prisma.whatsAppConnection.findUnique({
    where: { organizationId: caller.organizationId },
  });
  const embeddedSignupConfigured = Boolean(
    env.META_EMBEDDED_SIGNUP_CONFIG_ID &&
      env.WHATSAPP_PROVIDER === "meta_cloud" &&
      env.META_APP_ID &&
      env.META_APP_SECRET &&
      env.META_WEBHOOK_VERIFY_TOKEN
  );

  if (!conn) {
    if (hasCentralizedMetaConfig()) {
      return {
        connected: true,
        mode: "CENTRALIZED" as const,
        managedBy: "VYQORA" as const,
        senderDisplayName: "VYQORA Official WhatsApp",
        status: "CONNECTED" as WhatsAppConnectionStatus,
        connection: null,
        embeddedSignupConfigured,
      };
    }
    return {
      connected: false,
      mode: "CENTRALIZED" as const,
      managedBy: "VYQORA" as const,
      senderDisplayName: "VYQORA Official WhatsApp",
      status: "DISCONNECTED" as WhatsAppConnectionStatus,
      connection: null,
      embeddedSignupConfigured,
    };
  }
  const isExpired = Boolean(conn.tokenExpiresAt && conn.tokenExpiresAt < new Date());
  return {
    connected: conn.status === "CONNECTED" && !isExpired,
    mode: "DEDICATED" as const,
    managedBy: "GYM" as const,
    senderDisplayName: conn.verifiedBusinessName,
    status: isExpired ? "TOKEN_EXPIRED" : conn.status,
    connection: serializeConnection(conn),
    embeddedSignupConfigured,
  };
}

export async function disconnectWhatsAppAccount(caller: AuthenticatedContext, ipAddress?: string) {
  const existing = await prisma.whatsAppConnection.findUnique({
    where: { organizationId: caller.organizationId },
  });
  if (!existing) {
    throw new AppError("WhatsApp Business connection not found", 404);
  }

  const updated = await prisma.whatsAppConnection.update({
    where: { id: existing.id },
    data: {
      status: WhatsAppConnectionStatus.DISCONNECTED,
      encryptedAccessToken: "",
      tokenHint: "",
      disconnectedAt: new Date(),
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_DISCONNECTED",
    targetType: "WhatsAppConnection",
    targetId: updated.id,
    ipAddress,
  });

  return serializeConnection(updated);
}

async function resolveWhatsAppSender(organizationId: string) {
  const conn = await prisma.whatsAppConnection.findUnique({
    where: { organizationId },
  });
  if (conn) {
    if (conn.status === "DISCONNECTED" || !conn.encryptedAccessToken) {
      throw new AppError("No active WhatsApp Business connection for your organization", 400);
    }
    if (conn.tokenExpiresAt && conn.tokenExpiresAt < new Date()) {
      await prisma.whatsAppConnection.update({
        where: { id: conn.id },
        data: { status: "TOKEN_EXPIRED", lastError: "Meta access token has expired" },
      });
      throw new AppError("WhatsApp Business access token has expired. Please reconnect.", 401);
    }
    if (conn.status !== "CONNECTED") {
      throw new AppError(`WhatsApp Business connection is not active (status: ${conn.status})`, 400);
    }
    const accessToken = decryptSecret(conn.encryptedAccessToken);
    return {
      conn,
      accessToken,
      wabaId: conn.wabaId,
      phoneNumberId: conn.phoneNumberId,
      displayPhoneNumber: conn.displayPhoneNumber,
      isCentralized: false as const,
    };
  }

  const accessToken = env.WHATSAPP_ACCESS_TOKEN.trim();
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID.trim();
  const wabaId = env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim();
  if (!accessToken || !phoneNumberId || !wabaId) {
    throw new AppError(
      "VYQORA centralized WhatsApp service is not configured yet. Contact VYQORA Super Admin.",
      503
    );
  }

  return {
    conn: null,
    accessToken,
    wabaId,
    phoneNumberId,
    displayPhoneNumber: "VYQORA Official WhatsApp",
    isCentralized: true as const,
  };
}

async function getActiveConnectionWithDecryptedToken(organizationId: string) {
  const sender = await resolveWhatsAppSender(organizationId);
  if (!sender.conn) {
    throw new AppError("No dedicated WhatsApp Business connection for your organization", 400);
  }
  return { conn: sender.conn, accessToken: sender.accessToken };
}

export async function testWhatsAppConnection(caller: AuthenticatedContext, ipAddress?: string) {
  const sender = await resolveWhatsAppSender(caller.organizationId);
  const provider = getWhatsAppProviderAdapter();

  if (sender.isCentralized || !sender.conn) {
    const result = await provider.testConnection({
      phoneNumberId: sender.phoneNumberId,
      accessToken: sender.accessToken,
    });
    return {
      ok: result.ok,
      mode: "CENTRALIZED" as const,
      senderDisplayName: "VYQORA Official WhatsApp",
      qualityRating: result.qualityRating ?? null,
      connection: null,
    };
  }

  const conn = sender.conn;
  try {
    const result = await provider.testConnection({
      phoneNumberId: conn.phoneNumberId,
      accessToken: sender.accessToken,
    });
    const updated = await prisma.whatsAppConnection.update({
      where: { id: conn.id },
      data: {
        status: result.ok ? WhatsAppConnectionStatus.CONNECTED : WhatsAppConnectionStatus.ERROR,
        displayPhoneNumber: result.displayPhoneNumber
          ? normalizePhone(result.displayPhoneNumber)
          : conn.displayPhoneNumber,
        verifiedBusinessName: result.verifiedName || conn.verifiedBusinessName,
        lastTestedAt: new Date(),
        ...(result.ok ? { lastConnectedAt: new Date() } : {}),
        lastError: result.ok ? null : "Provider verification returned false",
      },
    });

    await recordAuditLog({
      organizationId: caller.organizationId,
      actorUserId: caller.userId,
      action: "WHATSAPP_CONNECTION_TESTED",
      targetType: "WhatsAppConnection",
      targetId: conn.id,
      metadata: { ok: result.ok, qualityRating: result.qualityRating },
      ipAddress,
    });

    return {
      ok: result.ok,
      mode: "DEDICATED" as const,
      qualityRating: result.qualityRating ?? null,
      connection: serializeConnection(updated),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Provider connection test failed";
    await prisma.whatsAppConnection.update({
      where: { id: conn.id },
      data: {
        status: WhatsAppConnectionStatus.ERROR,
        lastTestedAt: new Date(),
        lastError: message.slice(0, 500),
      },
    });
    throw err;
  }
}

export async function sendTestWhatsAppMessage(
  caller: AuthenticatedContext,
  input: SendTestWhatsAppMessageInput,
  ipAddress?: string
) {
  const sender = await resolveWhatsAppSender(caller.organizationId);
  const recipientPhone = normalizePhone(input.recipientPhone);
  const msg = await prisma.whatsAppMessage.create({
    data: {
      organizationId: caller.organizationId,
      connectionId: sender.conn?.id ?? null,
      direction: WhatsAppMessageDirection.OUTBOUND,
      messageType: input.messageType,
      recipientPhone,
      senderPhone: sender.displayPhoneNumber,
      templateName: input.messageType === "TEMPLATE" ? input.templateName : null,
      templateParamsJson: input.templateParameters,
      textBody: input.textBody ?? `Test template: ${input.templateName}`,
      status: WhatsAppMessageStatus.SENDING,
      attempts: 1,
      createdByUserId: caller.userId,
    },
  });

  const provider = getWhatsAppProviderAdapter();
  try {
    const result = await provider.sendMessage({
      phoneNumberId: sender.phoneNumberId,
      accessToken: sender.accessToken,
      toPhone: recipientPhone,
      messageType: input.messageType,
      templateName: input.templateName,
      languageCode: input.languageCode,
      templateParameters: input.templateParameters,
      textBody: input.textBody,
    });

    await prisma.whatsAppMessage.update({
      where: { id: msg.id },
      data: {
        status: WhatsAppMessageStatus.SENT,
        metaMessageId: result.metaMessageId,
        sentAt: new Date(),
        providerResponseJson: result.rawResponse as Prisma.InputJsonValue,
      },
    });

    await recordAuditLog({
      organizationId: caller.organizationId,
      actorUserId: caller.userId,
      action: "WHATSAPP_TEST_MESSAGE_SENT",
      targetType: "WhatsAppMessage",
      targetId: msg.id,
      metadata: {
        metaMessageId: result.metaMessageId,
        templateName: input.templateName,
        mode: sender.isCentralized ? "CENTRALIZED" : "DEDICATED",
      },
      ipAddress,
    });

    return {
      sent: true,
      messageId: msg.id,
      metaMessageId: result.metaMessageId,
      status: result.status,
      senderDisplayName: sender.displayPhoneNumber,
      recipientPhone,
    };
  } catch (sendErr) {
    const errText = sendErr instanceof Error ? sendErr.message : "Meta Cloud API send failed";
    await prisma.whatsAppMessage.update({
      where: { id: msg.id },
      data: {
        status: WhatsAppMessageStatus.FAILED,
        failedAt: new Date(),
        errorCode: "META_API_ERROR",
        errorMessage: errText.slice(0, 500),
      },
    });
    throw sendErr;
  }
}

export async function listWhatsAppPhoneNumbers(caller: AuthenticatedContext) {
  const { conn, accessToken } = await getActiveConnectionWithDecryptedToken(caller.organizationId);
  const provider = getWhatsAppProviderAdapter();
  const numbers = await provider.fetchPhoneNumbers({
    wabaId: conn.wabaId,
    accessToken,
  });
  return {
    wabaId: conn.wabaId,
    activePhoneNumberId: conn.phoneNumberId,
    phoneNumbers: numbers,
  };
}

// -----------------------------------------------------------------------------
// CONSENT & OPT-OUT POLICY
// -----------------------------------------------------------------------------

export async function upsertWhatsAppConsent(
  caller: AuthenticatedContext,
  input: UpsertWhatsAppConsentInput,
  ipAddress?: string
) {
  let phone = input.phone ? normalizePhone(input.phone) : "";
  if (!phone && input.memberId) {
    const member = await prisma.member.findFirst({
      where: { id: input.memberId, organizationId: caller.organizationId, deletedAt: null },
      select: { phone: true },
    });
    if (!member) throw new AppError("Member not found in your organization", 404);
    phone = normalizePhone(member.phone);
  } else if (!phone && input.leadId) {
    const lead = await prisma.lead.findFirst({
      where: { id: input.leadId, organizationId: caller.organizationId, deletedAt: null },
      select: { phone: true },
    });
    if (!lead) throw new AppError("Lead not found in your organization", 404);
    phone = normalizePhone(lead.phone);
  }

  const now = new Date();
  const optedOut = input.optedOut ?? false;
  const saved = await prisma.whatsAppConsent.upsert({
    where: {
      organizationId_phone: {
        organizationId: caller.organizationId,
        phone,
      },
    },
    create: {
      organizationId: caller.organizationId,
      memberId: input.memberId ?? null,
      leadId: input.leadId ?? null,
      phone,
      transactionalStatus:
        input.transactionalStatus ?? (optedOut ? ConsentStatus.OPTED_OUT : ConsentStatus.OPTED_IN),
      promotionalStatus:
        input.promotionalStatus ?? (optedOut ? ConsentStatus.OPTED_OUT : ConsentStatus.UNKNOWN),
      optedOut,
      optOutReason: optedOut ? (input.optOutReason ?? "Manual opt-out") : null,
      optOutAt: optedOut ? now : null,
      optInSource: input.optInSource ?? "API",
      optInAt: !optedOut ? now : null,
    },
    update: {
      ...(input.memberId !== undefined ? { memberId: input.memberId } : {}),
      ...(input.leadId !== undefined ? { leadId: input.leadId } : {}),
      ...(input.transactionalStatus !== undefined
        ? { transactionalStatus: input.transactionalStatus }
        : {}),
      ...(input.promotionalStatus !== undefined
        ? { promotionalStatus: input.promotionalStatus }
        : {}),
      ...(input.optedOut !== undefined
        ? {
            optedOut: input.optedOut,
            optOutReason: input.optedOut ? (input.optOutReason ?? "Manual opt-out") : null,
            optOutAt: input.optedOut ? now : null,
            ...(input.optedOut ? { promotionalStatus: ConsentStatus.OPTED_OUT } : {}),
          }
        : {}),
      ...(input.optInSource !== undefined ? { optInSource: input.optInSource } : {}),
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_CONSENT_UPDATED",
    targetType: "WhatsAppConsent",
    targetId: saved.id,
    metadata: {
      phone: maskSecret(saved.phone),
      optedOut: saved.optedOut,
      promotionalStatus: saved.promotionalStatus,
    },
    ipAddress,
  });

  return saved;
}

export async function recordMemberRegistrationConsentIfAllowed(params: {
  organizationId: string;
  memberId: string;
  phone: string;
  promotionalOptIn?: boolean;
}) {
  const normalized = normalizePhone(params.phone);
  if (!normalized || normalized === "+") return null;

  const existing = await prisma.whatsAppConsent.findUnique({
    where: {
      organizationId_phone: {
        organizationId: params.organizationId,
        phone: normalized,
      },
    },
    select: { id: true, optedOut: true, promotionalStatus: true },
  });
  if (existing?.optedOut) return existing;

  const now = new Date();
  if (!existing) {
    return prisma.whatsAppConsent.create({
      data: {
        organizationId: params.organizationId,
        memberId: params.memberId,
        phone: normalized,
        transactionalStatus: ConsentStatus.OPTED_IN,
        promotionalStatus: params.promotionalOptIn
          ? ConsentStatus.OPTED_IN
          : ConsentStatus.UNKNOWN,
        optedOut: false,
        optInAt: now,
        optInSource: "MEMBER_REGISTRATION",
      },
    });
  }

  return prisma.whatsAppConsent.update({
    where: { id: existing.id },
    data: {
      memberId: params.memberId,
      transactionalStatus: ConsentStatus.OPTED_IN,
      ...(params.promotionalOptIn ? { promotionalStatus: ConsentStatus.OPTED_IN } : {}),
      optInAt: now,
    },
  });
}

export async function getWhatsAppConsentSummary(
  organizationId: string,
  caller?: AuthenticatedContext
) {
  const branchFilter =
    caller && !caller.allBranchesAccess ? { branchId: { in: caller.branchIds } } : {};
  const members = await prisma.member.findMany({
    where: {
      organizationId,
      deletedAt: null,
      phone: { not: "" },
      ...branchFilter,
    },
    select: { id: true, phone: true },
  });
  const phones = Array.from(
    new Set(members.map((m) => normalizePhone(m.phone)).filter((ph) => ph.length > 3))
  );
  if (phones.length === 0) {
    return { totalMembers: 0, optedInCount: 0, transactionalOnlyCount: 0, optedOutCount: 0, missingConsentCount: 0 };
  }
  const consents = await prisma.whatsAppConsent.findMany({
    where: { organizationId, phone: { in: phones } },
    select: { phone: true, optedOut: true, transactionalStatus: true, promotionalStatus: true },
  });
  const byPhone = new Map(consents.map((c) => [c.phone, c]));

  let optedInCount = 0;
  let transactionalOnlyCount = 0;
  let optedOutCount = 0;
  let missingConsentCount = 0;

  for (const m of members) {
    const ph = normalizePhone(m.phone);
    const consent = byPhone.get(ph);
    if (consent?.optedOut) {
      optedOutCount += 1;
    } else if (
      consent &&
      consent.transactionalStatus === ConsentStatus.OPTED_IN &&
      consent.promotionalStatus === ConsentStatus.OPTED_IN
    ) {
      optedInCount += 1;
    } else if (consent && consent.transactionalStatus === ConsentStatus.OPTED_IN) {
      transactionalOnlyCount += 1;
    } else {
      missingConsentCount += 1;
    }
  }

  return {
    totalMembers: members.length,
    optedInCount,
    transactionalOnlyCount,
    optedOutCount,
    missingConsentCount,
  };
}

export async function syncMemberWhatsAppConsents(
  caller: AuthenticatedContext,
  ipAddress?: string
) {
  const members = await prisma.member.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      phone: { not: "" },
      ...(caller.allBranchesAccess ? {} : { branchId: { in: caller.branchIds } }),
    },
    select: { id: true, phone: true },
  });

  const phones = Array.from(
    new Set(members.map((m) => normalizePhone(m.phone)).filter((ph) => ph.length > 3))
  );
  const existing = phones.length
    ? await prisma.whatsAppConsent.findMany({
        where: { organizationId: caller.organizationId, phone: { in: phones } },
        select: { phone: true, optedOut: true },
      })
    : [];
  const optedOutPhones = new Set(existing.filter((c) => c.optedOut).map((c) => c.phone));

  const now = new Date();
  let updatedCount = 0;
  let skippedOptOutCount = 0;
  const eligible = members.filter((m) => {
    const ph = normalizePhone(m.phone);
    if (!ph || ph.length <= 3) return false;
    if (optedOutPhones.has(ph)) {
      skippedOptOutCount += 1;
      return false;
    }
    return true;
  });

  for (let i = 0; i < eligible.length; i += 20) {
    await Promise.all(
      eligible.slice(i, i + 20).map(async (m) => {
        const ph = normalizePhone(m.phone);
        await prisma.whatsAppConsent.upsert({
          where: {
            organizationId_phone: { organizationId: caller.organizationId, phone: ph },
          },
          create: {
            organizationId: caller.organizationId,
            memberId: m.id,
            phone: ph,
            transactionalStatus: ConsentStatus.OPTED_IN,
            promotionalStatus: ConsentStatus.OPTED_IN,
            optedOut: false,
            optInAt: now,
            optInSource: "OWNER_BULK_CONSENT_SYNC",
          },
          update: {
            memberId: m.id,
            transactionalStatus: ConsentStatus.OPTED_IN,
            promotionalStatus: ConsentStatus.OPTED_IN,
            optInAt: now,
            optInSource: "OWNER_BULK_CONSENT_SYNC",
          },
        });
        updatedCount += 1;
      })
    );
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_MEMBER_CONSENTS_SYNCED",
    targetType: "WhatsAppConsent",
    targetId: caller.organizationId,
    metadata: { updatedCount, skippedOptOutCount },
    ipAddress,
  });

  const summary = await getWhatsAppConsentSummary(caller.organizationId, caller);
  return { updatedCount, skippedOptOutCount, summary };
}

export async function assertWhatsAppCompliancePolicy(params: {
  organizationId: string;
  phone: string;
  messageType: WhatsAppMessageType;
  category?: WhatsAppTemplateCategory;
  approvalStatus?: WhatsAppTemplateStatus;
}) {
  const normalized = normalizePhone(params.phone);
  const consent = await prisma.whatsAppConsent.findUnique({
    where: {
      organizationId_phone: {
        organizationId: params.organizationId,
        phone: normalized,
      },
    },
  });

  if (consent?.optedOut || consent?.transactionalStatus === "OPTED_OUT") {
    throw new AppError("Recipient has opted out of WhatsApp messages", 403);
  }
  if (!consent || consent.transactionalStatus !== ConsentStatus.OPTED_IN) {
    throw new AppError("WhatsApp messages require recorded customer opt-in consent", 403);
  }

  if (params.messageType === "TEMPLATE") {
    if (params.approvalStatus !== "APPROVED") {
      throw new AppError(
        `Template is not approved by Meta (current status: ${params.approvalStatus ?? "UNKNOWN"})`,
        400
      );
    }
    if (params.category === "MARKETING") {
      if (consent?.promotionalStatus !== "OPTED_IN") {
        throw new AppError(
          "Marketing WhatsApp templates require explicit promotional opt-in consent",
          403
        );
      }
    }
    return;
  }

  // Free-form TEXT / IMAGE / DOCUMENT requires active 24-hour customer service window
  const windowLimitMs = 24 * 60 * 60 * 1000;
  if (!consent?.lastInboundAt || Date.now() - consent.lastInboundAt.getTime() > windowLimitMs) {
    throw new AppError(
      "Free-form messages require an inbound reply within the last 24 hours; send an approved template instead",
      400
    );
  }
}

// -----------------------------------------------------------------------------
// TEMPLATES
// -----------------------------------------------------------------------------

export async function uploadWhatsAppOfferMedia(
  caller: AuthenticatedContext,
  input: UploadWhatsAppMediaInput,
  ipAddress?: string
) {
  const sender = await resolveWhatsAppSender(caller.organizationId);
  const provider = getWhatsAppProviderAdapter();
  if (!provider.uploadMedia) {
    throw new AppError("Active WhatsApp provider adapter does not support media upload", 400);
  }

  const strippedBase64 = input.dataBase64.replace(/^data:[^;]+;base64,/i, "").trim();
  const buffer = Buffer.from(strippedBase64, "base64");
  if (buffer.length === 0) {
    throw new AppError("Uploaded image file was empty", 400);
  }
  if (buffer.length > 5 * 1024 * 1024) {
    throw new AppError("Offer image must be under 5 MB", 400);
  }

  const { mediaId } = await provider.uploadMedia({
    phoneNumberId: sender.phoneNumberId,
    accessToken: sender.accessToken,
    buffer,
    mimeType: input.mimeType,
    fileName: input.fileName,
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_MEDIA_UPLOADED",
    targetType: "WhatsAppMedia",
    targetId: mediaId,
    metadata: { mimeType: input.mimeType, bytes: buffer.length, fileName: input.fileName },
    ipAddress,
  });

  return {
    mediaId,
    mediaUrl: `meta-media:${mediaId}`,
    mimeType: input.mimeType,
    bytes: buffer.length,
  };
}

export async function createWhatsAppTemplate(
  caller: AuthenticatedContext,
  input: CreateWhatsAppTemplateInput,
  ipAddress?: string
) {
  const conn = await prisma.whatsAppConnection.findUnique({
    where: { organizationId: caller.organizationId },
    select: { id: true, wabaId: true, encryptedAccessToken: true, status: true },
  });

  let metaTemplateId: string | null = null;
  let approvalStatus: WhatsAppTemplateStatus = WhatsAppTemplateStatus.DRAFT;

  if (input.submitToMeta) {
    const sender = await resolveWhatsAppSender(caller.organizationId);
    const provider = getWhatsAppProviderAdapter();
    if (provider.submitTemplate) {
      const normalizedHeaderType =
        input.headerType && input.headerType !== "NONE" ? input.headerType : null;
      const submitted = await provider.submitTemplate({
        wabaId: sender.wabaId,
        accessToken: sender.accessToken,
        name: input.name,
        category: input.category,
        language: input.language,
        headerType: normalizedHeaderType,
        bodyText: input.bodyText,
        headerText: normalizedHeaderType === "TEXT" ? (input.headerText ?? null) : null,
        footerText: input.footerText ?? null,
        sampleValues: Object.values(input.sampleValuesJson ?? {}),
      });
      metaTemplateId = submitted.metaTemplateId;
      approvalStatus = submitted.status === "APPROVED" ? "APPROVED" : "PENDING";
    }
  }

  const created = await prisma.whatsAppTemplate.create({
    data: {
      organizationId: caller.organizationId,
      connectionId: conn?.id ?? null,
      name: input.name,
      displayName: input.displayName,
      templateKey: input.templateKey ?? null,
      category: input.category,
      language: input.language,
      headerType: input.headerType && input.headerType !== "NONE" ? input.headerType : null,
      headerText: input.headerText ?? null,
      bodyText: input.bodyText,
      footerText: input.footerText ?? null,
      variables: input.variables,
      sampleValuesJson: input.sampleValuesJson,
      metaTemplateId,
      approvalStatus,
      createdByUserId: caller.userId,
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_TEMPLATE_CREATED",
    targetType: "WhatsAppTemplate",
    targetId: created.id,
    metadata: { name: created.name, category: created.category, approvalStatus: created.approvalStatus },
    ipAddress,
  });

  return created;
}

export async function listWhatsAppTemplates(
  caller: AuthenticatedContext,
  query: ListWhatsAppTemplatesQuery
) {
  await seedDefaultWhatsAppTemplatesForOrg(caller.organizationId);
  return prisma.whatsAppTemplate.findMany({
    where: {
      organizationId: caller.organizationId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.approvalStatus ? { approvalStatus: query.approvalStatus } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: "insensitive" } },
              { displayName: { contains: query.q, mode: "insensitive" } },
              { bodyText: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
  });
}

export async function getWhatsAppTemplateById(caller: AuthenticatedContext, templateId: string) {
  const tpl = await prisma.whatsAppTemplate.findFirst({
    where: { id: templateId, organizationId: caller.organizationId },
  });
  if (!tpl) throw new AppError("WhatsApp template not found", 404);
  return tpl;
}

export async function updateWhatsAppTemplate(
  caller: AuthenticatedContext,
  templateId: string,
  input: UpdateWhatsAppTemplateInput
) {
  const existing = await getWhatsAppTemplateById(caller, templateId);
  // Editing content invalidates prior approval until re-synced from Meta
  const resetToDraft =
    input.bodyText !== undefined || input.headerText !== undefined || input.category !== undefined;

  return prisma.whatsAppTemplate.update({
    where: { id: existing.id },
    data: {
      ...(input.displayName !== undefined ? { displayName: input.displayName } : {}),
      ...(input.category !== undefined ? { category: input.category } : {}),
      ...(input.headerText !== undefined ? { headerText: input.headerText } : {}),
      ...(input.bodyText !== undefined ? { bodyText: input.bodyText } : {}),
      ...(input.footerText !== undefined ? { footerText: input.footerText } : {}),
      ...(input.variables !== undefined ? { variables: input.variables } : {}),
      ...(input.sampleValuesJson !== undefined ? { sampleValuesJson: input.sampleValuesJson } : {}),
      ...(resetToDraft ? { approvalStatus: WhatsAppTemplateStatus.DRAFT } : {}),
    },
  });
}

export async function syncWhatsAppTemplatesFromProvider(
  caller: AuthenticatedContext,
  ipAddress?: string
) {
  const sender = await resolveWhatsAppSender(caller.organizationId);
  const provider = getWhatsAppProviderAdapter();
  const remoteTemplates = await provider.fetchTemplates({
    wabaId: sender.wabaId,
    accessToken: sender.accessToken,
  });

  await seedDefaultWhatsAppTemplatesForOrg(caller.organizationId);

  const synced: string[] = [];
  const remoteNames = new Set(remoteTemplates.map((r) => r.name));
  const now = new Date();

  for (const r of remoteTemplates) {
    const exactMatch = await prisma.whatsAppTemplate.findUnique({
      where: {
        organizationId_name_language: {
          organizationId: caller.organizationId,
          name: r.name,
          language: r.language,
        },
      },
    });

    // If Meta template uses e.g. "en_US" / "en_GB" while seeded default row used "en",
    // update that seeded row in-place so existing Automation rule links immediately see APPROVED.
    const baseLang = r.language.split("_")[0]?.toLowerCase() ?? "en";
    const fallbackMatch = !exactMatch
      ? await prisma.whatsAppTemplate.findFirst({
          where: {
            organizationId: caller.organizationId,
            name: r.name,
            metaTemplateId: null,
            language: { startsWith: baseLang },
          },
          orderBy: { createdAt: "asc" },
        })
      : null;

    const target = exactMatch ?? fallbackMatch;
    const defaultSpec = DEFAULT_GYM_WHATSAPP_TEMPLATES.find((d) => d.name === r.name);
    const resolvedHeaderType = r.headerType ?? defaultSpec?.headerType ?? null;
    if (target) {
      await prisma.whatsAppTemplate.update({
        where: { id: target.id },
        data: {
          connectionId: sender.conn?.id ?? null,
          language: r.language,
          metaTemplateId: r.metaTemplateId,
          category: r.category,
          ...(resolvedHeaderType ? { headerType: resolvedHeaderType } : {}),
          approvalStatus: r.status,
          rejectionReason: r.rejectedReason ?? null,
          lastSyncedAt: now,
        },
      });
      synced.push(target.id);
    } else {
      const created = await prisma.whatsAppTemplate.create({
        data: {
          organizationId: caller.organizationId,
          connectionId: sender.conn?.id ?? null,
          name: r.name,
          displayName: defaultSpec?.displayName ?? r.name.replace(/_/g, " "),
          templateKey: defaultSpec?.templateKey ?? null,
          category: r.category,
          language: r.language,
          headerType: resolvedHeaderType,
          bodyText: defaultSpec?.bodyText ?? "Synced from Meta WhatsApp Business Manager",
          footerText: defaultSpec?.footerText ?? null,
          variables: defaultSpec ? [...defaultSpec.variables] : [],
          metaTemplateId: r.metaTemplateId,
          approvalStatus: r.status,
          rejectionReason: r.rejectedReason ?? null,
          lastSyncedAt: now,
        },
      });
      synced.push(created.id);
    }
  }

  // Auto-submit core automated schedule templates if they do not exist on Meta yet
  let submittedForApprovalCount = 0;
  if (provider.submitTemplate) {
    const coreScheduleTemplateNames = [
      "gym_renewal_reminder_7d",
      "gym_renewal_reminder_3d",
      "gym_membership_expiring_notice",
      "gym_membership_expired_notice",
      "gym_birthday_greeting",
      "gym_special_offer_promo",
    ];
    const sampleMap: Record<string, string[]> = {
      gym_renewal_reminder_7d: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
      gym_renewal_reminder_3d: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
      gym_membership_expiring_notice: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
      gym_membership_expired_notice: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
      gym_birthday_greeting: ["Aarav Sharma", "VYQORA Gym"],
      gym_special_offer_promo: [
        "Aarav Sharma",
        "VYQORA Gym",
        "Flat 20% off annual renewal this week!",
        "31 Dec 2026",
      ],
    };

    for (const tplName of coreScheduleTemplateNames) {
      if (remoteNames.has(tplName)) continue;
      const localTpl = await prisma.whatsAppTemplate.findFirst({
        where: {
          organizationId: caller.organizationId,
          name: tplName,
          approvalStatus: WhatsAppTemplateStatus.DRAFT,
          metaTemplateId: null,
        },
      });
      if (!localTpl) continue;
      try {
        const submitted = await provider.submitTemplate({
          wabaId: sender.wabaId,
          accessToken: sender.accessToken,
          name: localTpl.name,
          category: localTpl.category,
          language: localTpl.language,
          headerType: localTpl.headerType,
          bodyText: localTpl.bodyText,
          headerText: localTpl.headerText,
          footerText: localTpl.footerText,
          sampleValues: sampleMap[tplName],
        });
        await prisma.whatsAppTemplate.update({
          where: { id: localTpl.id },
          data: {
            connectionId: sender.conn?.id ?? null,
            metaTemplateId: submitted.metaTemplateId,
            approvalStatus:
              submitted.status === WhatsAppTemplateStatus.APPROVED
                ? WhatsAppTemplateStatus.APPROVED
                : WhatsAppTemplateStatus.PENDING,
            lastSyncedAt: now,
          },
        });
        submittedForApprovalCount += 1;
        synced.push(localTpl.id);
      } catch {
        // Non-fatal: continue syncing already-approved Meta templates cleanly
      }
    }
  }

  // Re-link any Automation rules still pointing to a DRAFT template if an APPROVED version now exists
  const approvedTemplates = await prisma.whatsAppTemplate.findMany({
    where: {
      organizationId: caller.organizationId,
      approvalStatus: WhatsAppTemplateStatus.APPROVED,
    },
    select: { id: true, name: true, templateKey: true },
  });
  if (approvedTemplates.length > 0) {
    const orgAutomations = await prisma.automation.findMany({
      where: { organizationId: caller.organizationId, deletedAt: null },
      include: { template: { select: { id: true, name: true, templateKey: true, approvalStatus: true } } },
    });
    for (const rule of orgAutomations) {
      if (!rule.template || rule.template.approvalStatus === WhatsAppTemplateStatus.APPROVED) continue;
      const better = approvedTemplates.find(
        (t) =>
          t.name === rule.template?.name ||
          (rule.template?.templateKey && t.templateKey === rule.template.templateKey)
      );
      if (better && better.id !== rule.templateId) {
        await prisma.automation.update({
          where: { id: rule.id },
          data: { templateId: better.id },
        });
      }
    }
  }

  if (sender.conn) {
    await prisma.whatsAppConnection.update({
      where: { id: sender.conn.id },
      data: { lastSyncedAt: now },
    });
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_TEMPLATES_SYNCED",
    targetType: sender.conn ? "WhatsAppConnection" : "Organization",
    targetId: sender.conn?.id ?? caller.organizationId,
    metadata: {
      syncedCount: synced.length,
      approvedCount: approvedTemplates.length,
      submittedForApprovalCount,
      mode: sender.isCentralized ? "CENTRALIZED" : "DEDICATED",
    },
    ipAddress,
  });

  return {
    syncedCount: synced.length,
    approvedCount: approvedTemplates.length,
    submittedForApprovalCount,
    templateIds: synced,
  };
}

function campaignBranchScope(caller: AuthenticatedContext, branchId?: string) {
  if (branchId) {
    if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
      throw new AppError("Forbidden: you do not have access to this branch", 403);
    }
    return { branchId };
  }
  return caller.allBranchesAccess ? {} : { branchId: { in: caller.branchIds } };
}

function campaignStatusCounts(
  messages: Array<{ status: WhatsAppMessageStatus; _count: { _all: number } }>
) {
  const counts: Record<string, number> = {};
  for (const row of messages) counts[row.status] = row._count._all;
  return {
    queued: (counts.QUEUED ?? 0) + (counts.SCHEDULED ?? 0) + (counts.SENDING ?? 0),
    sent: counts.SENT ?? 0,
    delivered: (counts.DELIVERED ?? 0) + (counts.READ ?? 0),
    read: counts.READ ?? 0,
    failed: counts.FAILED ?? 0,
  };
}

export async function createWhatsAppCampaign(
  caller: AuthenticatedContext,
  input: CreateWhatsAppCampaignInput,
  ipAddress?: string
) {
  if (input.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const existing = await prisma.whatsAppCampaign.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: caller.organizationId,
        idempotencyKey: input.idempotencyKey,
      },
    },
    include: { template: true },
  });
  if (existing) return { campaign: existing, idempotentReplay: true };

  const sender = await resolveWhatsAppSender(caller.organizationId);
  await assertWhatsAppMessagingAllowed(caller.organizationId);

  const template = await prisma.whatsAppTemplate.findFirst({
    where: {
      id: input.templateId,
      organizationId: caller.organizationId,
      approvalStatus: WhatsAppTemplateStatus.APPROVED,
    },
  });
  if (!template) {
    throw new AppError("Choose an approved WhatsApp template before sending", 400);
  }
  if (String(template.headerType ?? "").toUpperCase() === "IMAGE" && !input.mediaUrl) {
    throw new AppError("Upload or paste an offer image URL for this image-header template", 400);
  }

  const now = new Date();
  const renewalLimit = new Date(now.getTime() + input.renewalWithinDays * 86400000);
  const inactiveBefore = new Date(now.getTime() - input.inactiveDays * 86400000);
  const scope = campaignBranchScope(caller, input.branchId);
  let memberIds: string[];

  if (input.audienceType === "ALL_MEMBERS") {
    const members = await prisma.member.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        phone: { not: "" },
        ...scope,
      },
      select: { id: true },
    });
    memberIds = members.map((member) => member.id);
  } else if (input.audienceType === "SELECTED_MEMBERS") {
    const selected = await prisma.member.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        id: { in: input.memberIds },
        ...scope,
      },
      select: { id: true },
    });
    if (selected.length !== new Set(input.memberIds).size) {
      throw new AppError("One or more selected members are outside your organization or branch access", 404);
    }
    memberIds = selected.map((member) => member.id);
  } else if (input.audienceType === "EXPIRED_MEMBERSHIPS") {
    const memberships = await prisma.membership.findMany({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        OR: [{ status: "EXPIRED" }, { endDate: { lt: now }, status: { not: "CANCELLED" } }],
      },
      select: { memberId: true },
      distinct: ["memberId"],
    });
    memberIds = memberships.map((membership) => membership.memberId);
  } else if (input.audienceType === "UPCOMING_RENEWALS") {
    const memberships = await prisma.membership.findMany({
      where: {
        organizationId: caller.organizationId,
        ...scope,
        status: "ACTIVE",
        endDate: { gte: now, lte: renewalLimit },
      },
      select: { memberId: true },
      distinct: ["memberId"],
    });
    memberIds = memberships.map((membership) => membership.memberId);
  } else if (input.audienceType === "INACTIVE_MEMBERS") {
    const members = await prisma.member.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...scope,
        OR: [
          { status: "INACTIVE" },
          { lastVisitAt: { lte: inactiveBefore } },
          { lastVisitAt: null, joinDate: { lte: inactiveBefore } },
        ],
      },
      select: { id: true },
    });
    memberIds = members.map((member) => member.id);
  } else {
    const members = await prisma.member.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        status: "ACTIVE",
        ...scope,
      },
      select: { id: true },
    });
    memberIds = members.map((member) => member.id);
  }

  const members = await prisma.member.findMany({
    where: {
      organizationId: caller.organizationId,
      deletedAt: null,
      id: { in: memberIds },
      phone: { not: "" },
      ...scope,
    },
    include: {
      memberships: {
        where: { status: { in: ["ACTIVE", "EXPIRED"] } },
        orderBy: { endDate: "desc" },
        take: 1,
        include: { membershipPlan: { select: { name: true } } },
      },
    },
  });
  if (members.length === 0) throw new AppError("No matching members were found for this campaign", 400);

  const phoneNumbers = Array.from(new Set(members.map((member) => normalizePhone(member.phone))));
  if (input.autoOptInMembers && phoneNumbers.length > 0) {
    const existingConsents = await prisma.whatsAppConsent.findMany({
      where: { organizationId: caller.organizationId, phone: { in: phoneNumbers } },
      select: { phone: true, optedOut: true },
    });
    const optedOutPhones = new Set(
      existingConsents.filter((c) => c.optedOut).map((c) => c.phone)
    );
    const toOptIn = members.filter((m) => !optedOutPhones.has(normalizePhone(m.phone)));
    for (let i = 0; i < toOptIn.length; i += 20) {
      await Promise.all(
        toOptIn.slice(i, i + 20).map((m) => {
          const normalized = normalizePhone(m.phone);
          return prisma.whatsAppConsent.upsert({
            where: { organizationId_phone: { organizationId: caller.organizationId, phone: normalized } },
            create: {
              organizationId: caller.organizationId,
              memberId: m.id,
              phone: normalized,
              transactionalStatus: ConsentStatus.OPTED_IN,
              promotionalStatus: ConsentStatus.OPTED_IN,
              optedOut: false,
              optInAt: now,
              optInSource: "CAMPAIGN_BROADCAST_CONFIRMED",
            },
            update: {
              memberId: m.id,
              transactionalStatus: ConsentStatus.OPTED_IN,
              promotionalStatus: ConsentStatus.OPTED_IN,
              optInAt: now,
              optInSource: "CAMPAIGN_BROADCAST_CONFIRMED",
            },
          });
        })
      );
    }
  }

  const consents = await prisma.whatsAppConsent.findMany({
    where: { organizationId: caller.organizationId, phone: { in: phoneNumbers } },
    select: { phone: true, optedOut: true, transactionalStatus: true, promotionalStatus: true },
  });
  const consentByPhone = new Map(consents.map((consent) => [consent.phone, consent]));
  const eligibleMembers = members.filter((member) => {
    const consent = consentByPhone.get(normalizePhone(member.phone));
    if (!consent || consent.optedOut || consent.transactionalStatus !== ConsentStatus.OPTED_IN) return false;
    return template.category !== WhatsAppTemplateCategory.MARKETING ||
      consent.promotionalStatus === ConsentStatus.OPTED_IN;
  });
  if (eligibleMembers.length === 0) {
    throw new AppError(
      "No eligible opted-in members matched this audience. Confirm WhatsApp member consent before sending.",
      400
    );
  }

  const scheduledAt = input.scheduledFor ? new Date(input.scheduledFor) : now;
  const status: CampaignStatus = scheduledAt.getTime() > now.getTime() ? "SCHEDULED" : "RUNNING";
  let campaign;
  try {
    campaign = await prisma.whatsAppCampaign.create({
      data: {
        organizationId: caller.organizationId,
        connectionId: sender.conn?.id ?? null,
        templateId: template.id,
        branchId: input.branchId ?? null,
        name: input.name,
        description: input.description ?? null,
        audienceType: input.audienceType,
        audienceFilter: {
          renewalWithinDays: input.renewalWithinDays,
          inactiveDays: input.inactiveDays,
          branchId: input.branchId ?? null,
          mediaUrl: input.mediaUrl ?? null,
          offerDetails: input.offerDetails ?? null,
          offerValidTill: input.offerValidTill ?? null,
        },
        status,
        scheduledAt,
        audienceSize: eligibleMembers.length,
        idempotencyKey: input.idempotencyKey,
        createdByUserId: caller.userId,
      },
      include: { template: true },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const replay = await prisma.whatsAppCampaign.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: caller.organizationId,
            idempotencyKey: input.idempotencyKey,
          },
        },
        include: { template: true },
      });
      if (replay) return { campaign: replay, idempotentReplay: true };
    }
    throw error;
  }

  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: caller.organizationId },
    select: { name: true, phone: true, locale: true },
  });
  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentInboundRows = await prisma.whatsAppMessage.findMany({
    where: {
      organizationId: caller.organizationId,
      direction: WhatsAppMessageDirection.INBOUND,
      createdAt: { gte: twentyFourHoursAgo },
      OR: [
        { memberId: { in: eligibleMembers.map((m) => m.id) } },
        { recipientPhone: { in: eligibleMembers.map((m) => normalizePhone(m.phone)) } },
      ],
    },
    select: { memberId: true, recipientPhone: true },
  });
  const engagedMemberIds = new Set(recentInboundRows.map((r) => r.memberId).filter(Boolean));
  const engagedPhones = new Set(recentInboundRows.map((r) => normalizePhone(r.recipientPhone)));

  const queuedItems: Array<{ messageId: string; jobRecordId?: string }> = [];
  for (let offset = 0; offset < eligibleMembers.length; offset += 10) {
    const batch = eligibleMembers.slice(offset, offset + 10);
    const results = await Promise.all(batch.map(async (member) => {
      const membership = member.memberships[0];
      const firstName = member.firstName ?? member.fullName.split(/\s+/)[0] ?? member.fullName;
      const offerDetails = input.offerDetails ?? input.description ?? "Special member offer";
      const offerValidTill = input.offerValidTill ?? "this weekend";
      const values: Record<string, string> = {
        member_name: member.fullName,
        first_name: firstName,
        gym_name: organization.name,
        gym_phone: organization.phone,
        membership_plan: membership?.membershipPlan.name ?? "",
        expiry_date: membership?.endDate.toLocaleDateString(organization.locale) ?? "",
        offer_details: offerDetails,
        offer_valid_till: offerValidTill,
      };
      const hasOpenServiceWindow =
        Boolean(input.mediaUrl) &&
        (engagedMemberIds.has(member.id) || engagedPhones.has(normalizePhone(member.phone)));
      const result = await queueWhatsAppMessage(
        caller,
        hasOpenServiceWindow
          ? {
              memberId: member.id,
              branchId: member.branchId,
              messageType: "IMAGE",
              language: template.language || "en",
              templateParameters: [],
              mediaUrl: input.mediaUrl,
              mediaCaption: `Hi ${member.fullName}, special offer at ${organization.name}!\n\n${offerDetails}\n\nOffer valid till ${offerValidTill}. Reply or visit us today.`,
              scheduledFor: scheduledAt.toISOString(),
              idempotencyKey: `cmp:${campaign.id}:${member.id}`,
            }
          : {
              memberId: member.id,
              branchId: member.branchId,
              messageType: "TEMPLATE",
              templateId: template.id,
              language: template.language,
              templateParameters: template.variables.map((variable) => values[variable] ?? ""),
              ...(input.mediaUrl ? { mediaUrl: input.mediaUrl } : {}),
              ...(input.offerDetails ? { mediaCaption: input.offerDetails } : {}),
              scheduledFor: scheduledAt.toISOString(),
              idempotencyKey: `cmp:${campaign.id}:${member.id}`,
            },
        undefined,
        {
          campaignId: campaign.id,
          dedupKey: `wa-campaign:${campaign.id}:${member.id}`,
        }
      );
      return {
        messageId: result.message.id,
        jobRecordId: "job" in result ? result.job?.jobRecordId : undefined,
      };
    }));
    queuedItems.push(...results);
  }

  let sentCount = 0;
  let failedCount = 0;
  let firstError: string | null = null;
  if (status === "RUNNING" && process.env.DEDICATED_WORKER_ACTIVE !== "true" && queuedItems.length > 0) {
    for (const item of queuedItems) {
      try {
        const res = await processWhatsAppDeliveryJob(item.messageId, item.jobRecordId);
        const ok =
          res.status === "SENT" || res.status === "DELIVERED" || res.status === "READ";
        if (ok) {
          sentCount += 1;
        } else {
          failedCount += 1;
          if (!firstError && res.skippedReason) {
            firstError = res.skippedReason;
          }
        }
      } catch (err) {
        failedCount += 1;
        if (!firstError) {
          firstError = err instanceof Error ? err.message : "Delivery failed";
        }
      }
    }
    await prisma.whatsAppCampaign.update({
      where: { id: campaign.id },
      data: {
        status: sentCount > 0 ? "COMPLETED" : "FAILED",
      },
    }).catch(() => undefined);
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WHATSAPP_CAMPAIGN_QUEUED",
    targetType: "WhatsAppCampaign",
    targetId: campaign.id,
    metadata: {
      audienceSize: eligibleMembers.length,
      status,
      templateId: template.id,
      queuedCount: queuedItems.length,
      sentCount,
      failedCount,
      ...(firstError ? { firstError } : {}),
    },
    ipAddress,
  });

  return {
    campaign: { ...campaign, queuedCount: queuedItems.length },
    idempotentReplay: false,
    usage: {
      queued: Math.max(0, queuedItems.length - sentCount - failedCount),
      sent: sentCount,
      delivered: 0,
      read: 0,
      failed: failedCount,
      ...(firstError ? { firstError } : {}),
      estimatedMetaCost: null,
    },
  };
}

export async function retryFailedCampaignMessages(
  caller: AuthenticatedContext,
  campaignId: string,
  ipAddress?: string
) {
  const campaign = await prisma.whatsAppCampaign.findFirst({
    where: { id: campaignId, organizationId: caller.organizationId },
    include: { template: true },
  });
  if (!campaign) throw new AppError("WhatsApp campaign not found", 404);

  const allCampaignMessages = await prisma.whatsAppMessage.findMany({
    where: {
      organizationId: caller.organizationId,
      campaignId: campaign.id,
      direction: WhatsAppMessageDirection.OUTBOUND,
    },
    orderBy: { createdAt: "desc" },
  });

  const reachedPhones = new Set(
    allCampaignMessages
      .filter((m) => m.status === "SENT" || m.status === "DELIVERED" || m.status === "READ")
      .map((m) => normalizePhone(m.recipientPhone))
  );

  const failedMessages = allCampaignMessages.filter(
    (m) =>
      (m.status === "FAILED" || m.status === "QUEUED" || m.status === "CANCELLED") &&
      !reachedPhones.has(normalizePhone(m.recipientPhone))
  );

  // Deduplicate per phone in case retried multiple times before
  const seenPhones = new Set<string>();
  const targets = failedMessages.filter((m) => {
    const phone = normalizePhone(m.recipientPhone);
    if (seenPhones.has(phone)) return false;
    seenPhones.add(phone);
    return true;
  });

  if (targets.length === 0) {
    return {
      retriedCount: 0,
      sentCount: 0,
      failedCount: 0,
      firstError: null,
    };
  }

  const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recentInbound = await prisma.whatsAppMessage.findMany({
    where: {
      organizationId: caller.organizationId,
      direction: WhatsAppMessageDirection.INBOUND,
      createdAt: { gte: twentyFourHoursAgo },
    },
    select: { memberId: true, recipientPhone: true },
  });
  const engagedMemberIds = new Set(recentInbound.map((r) => r.memberId).filter(Boolean));
  const engagedPhones = new Set(recentInbound.map((r) => normalizePhone(r.recipientPhone)));
  const organization = await prisma.organization.findUniqueOrThrow({
    where: { id: caller.organizationId },
    select: { name: true },
  });

  const filterMeta = (campaign.audienceFilter as Record<string, unknown> | null) ?? {};
  const offerDetails = typeof filterMeta.offerDetails === "string" ? filterMeta.offerDetails : "";
  const offerValidTill =
    typeof filterMeta.offerValidTill === "string" ? filterMeta.offerValidTill : "this weekend";

  let sentCount = 0;
  let failedCount = 0;
  let firstError: string | null = null;
  const retryStamp = Date.now();

  for (const prevMsg of targets) {
    try {
      const phone = normalizePhone(prevMsg.recipientPhone);
      const hasOpenServiceWindow =
        Boolean(prevMsg.mediaUrl) &&
        ((prevMsg.memberId && engagedMemberIds.has(prevMsg.memberId)) || engagedPhones.has(phone));

      const paramsArray = Array.isArray(prevMsg.templateParamsJson)
        ? (prevMsg.templateParamsJson as Array<string | number>)
        : [];
      const memberName = String(paramsArray[0] ?? "Member");

      const queued = await queueWhatsAppMessage(
        caller,
        hasOpenServiceWindow && prevMsg.mediaUrl
          ? {
              memberId: prevMsg.memberId ?? undefined,
              recipientPhone: prevMsg.memberId ? undefined : phone,
              branchId: prevMsg.branchId ?? undefined,
              messageType: "IMAGE",
              language: campaign.template?.language ?? "en",
              templateParameters: [],
              mediaUrl: prevMsg.mediaUrl,
              mediaCaption: offerDetails
                ? `Hi ${memberName}, special offer at ${organization.name}!\n\n${offerDetails}\n\nOffer valid till ${offerValidTill}. Reply or visit us today.`
                : prevMsg.mediaCaption ?? prevMsg.textBody ?? "Special offer",
              idempotencyKey: `cmp-retry:${campaign.id}:${prevMsg.id}:${retryStamp}`,
            }
          : {
              memberId: prevMsg.memberId ?? undefined,
              recipientPhone: prevMsg.memberId ? undefined : phone,
              branchId: prevMsg.branchId ?? undefined,
              messageType:
                prevMsg.messageType === "TEXT" ||
                prevMsg.messageType === "IMAGE" ||
                prevMsg.messageType === "DOCUMENT"
                  ? prevMsg.messageType
                  : "TEMPLATE",
              templateId: prevMsg.templateId ?? undefined,
              templateName: prevMsg.templateName ?? undefined,
              language: campaign.template?.language ?? "en",
              templateParameters: paramsArray,
              ...(prevMsg.mediaUrl ? { mediaUrl: prevMsg.mediaUrl } : {}),
              ...(prevMsg.mediaCaption ? { mediaCaption: prevMsg.mediaCaption } : {}),
              textBody: prevMsg.textBody ?? undefined,
              idempotencyKey: `cmp-retry:${campaign.id}:${prevMsg.id}:${retryStamp}`,
            },
        ipAddress,
        {
          campaignId: campaign.id,
          dedupKey: `wa-campaign-retry:${campaign.id}:${phone}:${retryStamp}`,
        }
      );

      if (process.env.DEDICATED_WORKER_ACTIVE !== "true") {
        const res = await processWhatsAppDeliveryJob(
          queued.message.id,
          "job" in queued ? queued.job?.jobRecordId : undefined
        );
        const ok =
          res.status === "SENT" || res.status === "DELIVERED" || res.status === "READ";
        if (ok) sentCount += 1;
        else {
          failedCount += 1;
          if (!firstError && res.skippedReason) firstError = res.skippedReason;
        }
      } else {
        sentCount += 1;
      }
    } catch (err) {
      failedCount += 1;
      if (!firstError) {
        firstError = err instanceof Error ? err.message : "Retry failed";
      }
    }
  }

  await prisma.whatsAppCampaign.update({
    where: { id: campaign.id },
    data: {
      status: sentCount > 0 || reachedPhones.size > 0 ? "COMPLETED" : "FAILED",
    },
  }).catch(() => undefined);

  return {
    retriedCount: targets.length,
    sentCount,
    failedCount,
    firstError,
  };
}

export async function listWhatsAppCampaigns(
  caller: AuthenticatedContext,
  query: ListWhatsAppCampaignsQuery
) {
  const where: Prisma.WhatsAppCampaignWhereInput = {
    organizationId: caller.organizationId,
    ...(query.status ? { status: query.status } : {}),
    ...(caller.allBranchesAccess
      ? {}
      : {
          OR: [
            { branchId: { in: caller.branchIds } },
            { branchId: null, createdByUserId: caller.userId },
          ],
        }),
  };
  const [total, items] = await Promise.all([
    prisma.whatsAppCampaign.count({ where }),
    prisma.whatsAppCampaign.findMany({
      where,
      include: { template: { select: { id: true, name: true, displayName: true, category: true } } },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);
  const grouped = items.length
    ? await prisma.whatsAppMessage.groupBy({
        by: ["campaignId", "status"],
        where: {
          organizationId: caller.organizationId,
          campaignId: { in: items.map((item) => item.id) },
          direction: "OUTBOUND",
        },
        _count: { _all: true },
      })
    : [];
  return {
    items: items.map((campaign) => ({
      ...campaign,
      progress: campaignStatusCounts(
        grouped
          .filter((row) => row.campaignId === campaign.id)
          .map(({ status, _count }) => ({ status, _count }))
      ),
      estimatedMetaCost: null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

// -----------------------------------------------------------------------------
// MESSAGE QUEUING, DELIVERY & STATS
// -----------------------------------------------------------------------------

export async function queueWhatsAppMessage(
  caller: AuthenticatedContext,
  input: SendWhatsAppMessageInput,
  ipAddress?: string,
  internalContext?: {
    automationExecutionId?: string;
    campaignId?: string;
    dedupKey?: string;
  }
) {
  if (input.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  // Idempotency return if already created
  if (input.idempotencyKey) {
    const existing = await prisma.whatsAppMessage.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: caller.organizationId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (existing) {
      return { message: existing, idempotentReplay: true };
    }
  }

  // Active WhatsApp Business service (centralized VYQORA or dedicated) & sufficient wallet balance required
  const sender = await resolveWhatsAppSender(caller.organizationId);
  await assertWhatsAppMessagingAllowed(caller.organizationId);

  let recipientPhone = input.recipientPhone ? normalizePhone(input.recipientPhone) : "";
  let resolvedBranchId = input.branchId ?? null;

  if (input.memberId) {
    const member = await prisma.member.findFirst({
      where: { id: input.memberId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, branchId: true, phone: true },
    });
    if (!member) throw new AppError("Member not found in your organization", 404);
    if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
      throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
    }
    recipientPhone = recipientPhone || normalizePhone(member.phone);
    resolvedBranchId = resolvedBranchId ?? member.branchId;
  } else if (input.leadId) {
    const lead = await prisma.lead.findFirst({
      where: { id: input.leadId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true, branchId: true, phone: true },
    });
    if (!lead) throw new AppError("Lead not found in your organization", 404);
    if (!caller.allBranchesAccess && !caller.branchIds.includes(lead.branchId)) {
      throw new AppError("Forbidden: lead belongs to an unassigned branch", 403);
    }
    recipientPhone = recipientPhone || normalizePhone(lead.phone);
    resolvedBranchId = resolvedBranchId ?? lead.branchId;
  }

  let template = null;
  if (input.messageType === "TEMPLATE") {
    template = await prisma.whatsAppTemplate.findFirst({
      where: {
        organizationId: caller.organizationId,
        ...(input.templateId
          ? { id: input.templateId }
          : { name: input.templateName, language: input.language }),
      },
    });
    if (!template) throw new AppError("WhatsApp template not found in your organization", 404);
  }

  await assertWhatsAppCompliancePolicy({
    organizationId: caller.organizationId,
    phone: recipientPhone,
    messageType: input.messageType,
    category: template?.category,
    approvalStatus: template?.approvalStatus,
  });

  const scheduledFor = input.scheduledFor ? new Date(input.scheduledFor) : new Date();
  const delayMs = Math.max(0, scheduledFor.getTime() - Date.now());
  const initialStatus: WhatsAppMessageStatus =
    delayMs > 0 ? WhatsAppMessageStatus.SCHEDULED : WhatsAppMessageStatus.QUEUED;
  const messageId = crypto.randomUUID();
  let message: Awaited<ReturnType<typeof prisma.whatsAppMessage.create>>;
  let job: Awaited<ReturnType<typeof enqueueBackgroundJob>>;
  try {
    message = await prisma.whatsAppMessage.create({
      data: {
        id: messageId,
        organizationId: caller.organizationId,
        branchId: resolvedBranchId,
        connectionId: sender.conn?.id ?? null,
        campaignId: internalContext?.campaignId ?? null,
        templateId: template?.id ?? null,
        automationExecutionId: internalContext?.automationExecutionId ?? null,
        memberId: input.memberId ?? null,
        leadId: input.leadId ?? null,
        direction: WhatsAppMessageDirection.OUTBOUND,
        messageType: input.messageType,
        recipientPhone,
        senderPhone: sender.displayPhoneNumber,
        textBody: input.textBody ?? template?.bodyText ?? null,
        templateName: template?.name ?? null,
        templateParamsJson: input.templateParameters,
        mediaUrl: input.mediaUrl ?? null,
        mediaCaption: input.mediaCaption ?? null,
        idempotencyKey: input.idempotencyKey ?? null,
        dedupKey: internalContext?.dedupKey ?? null,
        status: initialStatus,
        scheduledFor,
        createdByUserId:
          caller.userId === "00000000-0000-0000-0000-000000000000" ? null : caller.userId,
      },
    });

    job = await enqueueBackgroundJob({
      queueName: QUEUE_NAMES.WHATSAPP_DELIVERY,
      jobName: "deliver-whatsapp-message",
      organizationId: caller.organizationId,
      dedupKey: internalContext?.dedupKey ?? `wa-msg:${message.id}`,
      payload: {
        organizationId: caller.organizationId,
        whatsappMessageId: message.id,
      },
      delayMs,
      maxAttempts: 4,
      backoffDelayMs: 60000,
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const replay = await prisma.whatsAppMessage.findFirst({
        where: {
          organizationId: caller.organizationId,
          OR: [
            ...(input.idempotencyKey ? [{ idempotencyKey: input.idempotencyKey }] : []),
            ...(internalContext?.dedupKey ? [{ dedupKey: internalContext.dedupKey }] : []),
          ],
        },
      });
      if (replay) return { message: replay, idempotentReplay: true };
    }
    throw err;
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId:
      caller.userId === "00000000-0000-0000-0000-000000000000" ? null : caller.userId,
    action: "WHATSAPP_MESSAGE_QUEUED",
    targetType: "WhatsAppMessage",
    targetId: message.id,
    metadata: {
      messageType: message.messageType,
      status: message.status,
      jobRecordId: job.jobRecordId,
    },
    ipAddress,
  });

  return { message, job, idempotentReplay: false };
}

/**
 * Worker processor executing outbound WhatsApp Cloud API delivery safely with retry tracking.
 */
export async function processWhatsAppDeliveryJob(
  whatsappMessageId: string,
  jobRecordId?: string
): Promise<{ status: WhatsAppMessageStatus; metaMessageId?: string; skippedReason?: string }> {
  if (jobRecordId) {
    await markJobProcessing(jobRecordId).catch(() => undefined);
  }

  const msg = await prisma.whatsAppMessage.findUnique({
    where: { id: whatsappMessageId },
    include: {
      template: true,
    },
  });
  if (!msg) {
    if (jobRecordId) await markJobCompleted(jobRecordId, { skipped: "Message not found" });
    return { status: WhatsAppMessageStatus.CANCELLED, skippedReason: "MESSAGE_NOT_FOUND" };
  }
  if (msg.status === "SENT" || msg.status === "DELIVERED" || msg.status === "READ" || msg.status === "CANCELLED") {
    if (jobRecordId) await markJobCompleted(jobRecordId, { alreadyProcessed: msg.status });
    return { status: msg.status, metaMessageId: msg.metaMessageId ?? undefined };
  }

  let providerDelivered = false;
  try {
    // Re-check policy at execution time (handles opt-outs occurring while queued/delayed)
    await assertWhatsAppCompliancePolicy({
      organizationId: msg.organizationId,
      phone: msg.recipientPhone,
      messageType: msg.messageType,
      category: msg.template?.category,
      approvalStatus: msg.template?.approvalStatus,
    });

    const sender = await resolveWhatsAppSender(msg.organizationId);
    const provider = getWhatsAppProviderAdapter();

    const claim = await prisma.whatsAppMessage.updateMany({
      where: {
        id: msg.id,
        status: { in: [WhatsAppMessageStatus.QUEUED, WhatsAppMessageStatus.SCHEDULED] },
      },
      data: { status: WhatsAppMessageStatus.SENDING, attempts: { increment: 1 } },
    });
    if (claim.count === 0) {
      if (jobRecordId) await markJobCompleted(jobRecordId, { alreadyClaimed: msg.status });
      return { status: msg.status, metaMessageId: msg.metaMessageId ?? undefined };
    }

    await authorizeAndDebitWhatsAppMessage({
      organizationId: msg.organizationId,
      whatsappMessageId: msg.id,
      category: msg.template?.category ?? "UTILITY",
      wabaId: sender.wabaId,
      phoneNumberId: sender.phoneNumberId,
    });

    const paramsArray = Array.isArray(msg.templateParamsJson)
      ? (msg.templateParamsJson as Array<string | number>)
      : [];

    const result = await provider.sendMessage({
      phoneNumberId: sender.phoneNumberId,
      accessToken: sender.accessToken,
      toPhone: msg.recipientPhone,
      messageType:
        msg.messageType === "AUDIO" || msg.messageType === "VIDEO"
          ? "DOCUMENT"
          : msg.messageType,
      textBody: msg.textBody ?? undefined,
      templateName: msg.templateName ?? msg.template?.name ?? undefined,
      languageCode: msg.template?.language ?? "en",
      templateHeaderType: msg.template?.headerType ?? null,
      templateParameters: paramsArray,
      mediaUrl: msg.mediaUrl ?? undefined,
      mediaCaption: msg.mediaCaption ?? undefined,
    });
    providerDelivered = true;

    await prisma.whatsAppMessage.update({
      where: { id: msg.id },
      data: {
        status: WhatsAppMessageStatus.SENT,
        metaMessageId: result.metaMessageId,
        sentAt: new Date(),
        errorCode: null,
        errorMessage: null,
        providerResponseJson: result.rawResponse as Prisma.InputJsonValue,
      },
    });

    await prisma.whatsAppUsageLedger.updateMany({
      where: { whatsappMessageId: msg.id },
      data: { metaMessageId: result.metaMessageId, deliveryStatus: WhatsAppMessageStatus.SENT },
    });

    if (jobRecordId) {
      await markJobCompleted(jobRecordId, { metaMessageId: result.metaMessageId });
    }

    return { status: WhatsAppMessageStatus.SENT, metaMessageId: result.metaMessageId };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Delivery failed";
    if (providerDelivered) {
      if (jobRecordId) await markJobFailedOrRetry(jobRecordId, errMsg);
      throw err;
    }

    // Refund wallet deduction cleanly if Meta Graph API did not accept the message
    await refundWhatsAppMessageCharge({
      organizationId: msg.organizationId,
      whatsappMessageId: msg.id,
      reason: `Delivery refunded: ${errMsg.slice(0, 120)}`,
    }).catch(() => undefined);

    // Policy / billing errors (402 insufficient credits, 403 opt-out/suspended, 400 unapproved) should cancel rather than endlessly retry
    const isPolicyRejection =
      err instanceof AppError &&
      (err.statusCode === 402 || err.statusCode === 403 || err.statusCode === 400);

    if (isPolicyRejection) {
      await prisma.whatsAppMessage.update({
        where: { id: msg.id },
        data: {
          status: WhatsAppMessageStatus.CANCELLED,
          failedAt: new Date(),
          errorCode: err.statusCode === 402 ? "INSUFFICIENT_CREDITS" : "POLICY_REJECTED",
          errorMessage: errMsg.slice(0, 500),
        },
      });
      if (jobRecordId) {
        await markJobCompleted(jobRecordId, { skippedReason: errMsg });
      }
      return { status: WhatsAppMessageStatus.CANCELLED, skippedReason: errMsg };
    }

    const updatedRetry = jobRecordId
      ? await markJobFailedOrRetry(jobRecordId, errMsg)
      : { willRetry: msg.attempts + 1 < msg.maxAttempts, nextRetryAt: null };

    await prisma.whatsAppMessage.update({
      where: { id: msg.id },
      data: {
        status: updatedRetry.willRetry ? WhatsAppMessageStatus.QUEUED : WhatsAppMessageStatus.FAILED,
        failedAt: updatedRetry.willRetry ? null : new Date(),
        errorCode: "PROVIDER_ERROR",
        errorMessage: errMsg.slice(0, 500),
      },
    });

    throw err;
  }
}

export async function listWhatsAppMessages(
  caller: AuthenticatedContext,
  query: ListWhatsAppMessagesQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const where: Prisma.WhatsAppMessageWhereInput = {
    organizationId: caller.organizationId,
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { OR: [{ branchId: { in: caller.branchIds } }, { branchId: null }] }),
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.leadId ? { leadId: query.leadId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.direction ? { direction: query.direction } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.whatsAppMessage.count({ where }),
    prisma.whatsAppMessage.findMany({
      where,
      include: {
        template: { select: { id: true, name: true, displayName: true, category: true } },
        member: { select: { id: true, fullName: true, memberCode: true } },
        lead: { select: { id: true, fullName: true, leadNumber: true } },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getWhatsAppMessageById(caller: AuthenticatedContext, messageId: string) {
  const msg = await prisma.whatsAppMessage.findFirst({
    where: { id: messageId, organizationId: caller.organizationId },
    include: {
      template: { select: { id: true, name: true, displayName: true, category: true } },
      member: { select: { id: true, fullName: true, memberCode: true } },
      lead: { select: { id: true, fullName: true, leadNumber: true } },
    },
  });
  if (!msg) throw new AppError("WhatsApp message not found", 404);
  if (
    msg.branchId &&
    !caller.allBranchesAccess &&
    !caller.branchIds.includes(msg.branchId)
  ) {
    throw new AppError("Forbidden: message belongs to an unassigned branch", 403);
  }
  return msg;
}

export async function getWhatsAppMessageStats(
  caller: AuthenticatedContext,
  branchId?: string
) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchFilter: Prisma.WhatsAppMessageWhereInput = branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { OR: [{ branchId: { in: caller.branchIds } }, { branchId: null }] };

  const baseWhere: Prisma.WhatsAppMessageWhereInput = {
    organizationId: caller.organizationId,
    direction: "OUTBOUND",
    ...branchFilter,
  };

  const [grouped, optedOutCount] = await Promise.all([
    prisma.whatsAppMessage.groupBy({
      by: ["status"],
      where: baseWhere,
      _count: { _all: true },
    }),
    prisma.whatsAppConsent.count({
      where: { organizationId: caller.organizationId, optedOut: true },
    }),
  ]);

  const counts: Record<string, number> = {};
  let totalOutbound = 0;
  for (const g of grouped) {
    counts[g.status] = g._count._all;
    totalOutbound += g._count._all;
  }

  return {
    totalOutbound,
    sent: counts.SENT ?? 0,
    delivered: (counts.DELIVERED ?? 0) + (counts.READ ?? 0),
    read: counts.READ ?? 0,
    failed: counts.FAILED ?? 0,
    pending: (counts.QUEUED ?? 0) + (counts.SCHEDULED ?? 0) + (counts.SENDING ?? 0),
    cancelled: counts.CANCELLED ?? 0,
    optedOutContacts: optedOutCount,
  };
}

// -----------------------------------------------------------------------------
// META CLOUD API WEBHOOKS (VERIFICATION, SIGNATURE & IDEMPOTENT PROCESSING)
// -----------------------------------------------------------------------------

function readHubQueryParam(
  query: Record<string, unknown>,
  key: "mode" | "verify_token" | "challenge"
): string {
  const dotted = query[`hub.${key}`];
  const nestedHub =
    query.hub && typeof query.hub === "object"
      ? (query.hub as Record<string, unknown>)[key]
      : undefined;
  const raw = dotted !== undefined ? dotted : nestedHub;
  if (Array.isArray(raw)) {
    return typeof raw[0] === "string" ? raw[0] : String(raw[0] ?? "");
  }
  return typeof raw === "string" ? raw : raw !== undefined && raw !== null ? String(raw) : "";
}

export function verifyWhatsAppWebhookChallenge(query: Record<string, unknown>): string {
  const mode = readHubQueryParam(query, "mode").trim();
  const token = readHubQueryParam(query, "verify_token").trim();
  const challenge = readHubQueryParam(query, "challenge");

  const configuredToken =
    process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ||
    env.WHATSAPP_WEBHOOK_VERIFY_TOKEN?.trim() ||
    env.META_WEBHOOK_VERIFY_TOKEN?.trim() ||
    "";

  if (mode !== "subscribe" || !configuredToken) {
    throw new AppError("Webhook verification failed", 403);
  }

  const expected = Buffer.from(configuredToken, "utf8");
  const actual = Buffer.from(token, "utf8");
  if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) {
    throw new AppError("Invalid webhook verify token", 403);
  }

  return challenge;
}

export async function processMetaWhatsAppWebhook(params: {
  rawBody: Buffer | undefined;
  signatureHeader: string | undefined;
  payload: Record<string, unknown>;
}) {
  if (!env.META_APP_SECRET) {
    throw new AppError("META_APP_SECRET is not configured for webhook verification", 500);
  }
  if (!verifyMetaWebhookSignature(params.rawBody, params.signatureHeader, env.META_APP_SECRET)) {
    throw new AppError("Invalid webhook signature", 401);
  }

  const eventKey = crypto
    .createHash("sha256")
    .update(params.rawBody ?? Buffer.from(JSON.stringify(params.payload)))
    .digest("hex");

  const existingEvent = await prisma.whatsAppWebhookEvent.findUnique({
    where: { eventKey },
  });
  if (existingEvent) {
    return { received: true, deduplicated: true, eventId: existingEvent.id };
  }

  const entries = Array.isArray(params.payload.entry)
    ? (params.payload.entry as Array<Record<string, unknown>>)
    : [];

  let firstOrgId: string | null = null;
  let firstPhoneNumberId: string | null = null;
  let firstWabaId: string | null = null;
  let firstMetaMessageId: string | null = null;
  const tenantConnections = new Map<string, { phoneNumberId: string | null; wabaId: string | null }>();
  let processedStatuses = 0;
  let processedInbound = 0;

  for (const entry of entries) {
    const wabaId = typeof entry.id === "string" ? entry.id : null;
    if (!firstWabaId && wabaId) firstWabaId = wabaId;

    const changes = Array.isArray(entry.changes)
      ? (entry.changes as Array<Record<string, unknown>>)
      : [];

    for (const change of changes) {
      const value = (change.value as Record<string, unknown> | undefined) ?? {};
      const metadata = (value.metadata as Record<string, unknown> | undefined) ?? {};
      const phoneNumberId =
        typeof metadata.phone_number_id === "string" ? metadata.phone_number_id : null;
      if (!firstPhoneNumberId && phoneNumberId) firstPhoneNumberId = phoneNumberId;

      const conn = phoneNumberId || wabaId
        ? await prisma.whatsAppConnection.findFirst({
            where: {
              ...(phoneNumberId ? { phoneNumberId } : {}),
              ...(wabaId ? { wabaId } : {}),
              status: { not: "DISCONNECTED" },
            },
          })
        : null;
      if (conn) {
        firstOrgId ??= conn.organizationId;
        tenantConnections.set(conn.organizationId, { phoneNumberId, wabaId });
      }

      // 1. Delivery Status Updates
      const statuses = Array.isArray(value.statuses)
        ? (value.statuses as Array<Record<string, unknown>>)
        : [];
      for (const st of statuses) {
        const metaMsgId = typeof st.id === "string" ? st.id : null;
        if (!metaMsgId) continue;
        if (!firstMetaMessageId) firstMetaMessageId = metaMsgId;

        const statusStr = String(st.status ?? "").toLowerCase();
        const now = new Date();
        const errArr = Array.isArray(st.errors) ? (st.errors as Array<Record<string, unknown>>) : [];
        const errCode = errArr[0]?.code ? String(errArr[0].code) : null;
        const errMsg = typeof errArr[0]?.title === "string" ? errArr[0].title : null;

        const targetStatus: WhatsAppMessageStatus | null =
          statusStr === "sent"
            ? "SENT"
            : statusStr === "delivered"
              ? "DELIVERED"
              : statusStr === "read"
                ? "READ"
                : statusStr === "failed"
                  ? "FAILED"
                  : null;

        if (targetStatus) {
          const pricing =
            (st.pricing as { billable?: boolean; pricing_model?: string; category?: string } | undefined) ??
            null;

          if (conn) {
            await prisma.whatsAppMessage.updateMany({
              where: {
                organizationId: conn.organizationId,
                metaMessageId: metaMsgId,
              },
              data: {
                status: targetStatus,
                ...(targetStatus === "SENT" ? { sentAt: now } : {}),
                ...(targetStatus === "DELIVERED" ? { deliveredAt: now } : {}),
                ...(targetStatus === "READ" ? { deliveredAt: now, readAt: now } : {}),
                ...(targetStatus === "FAILED"
                  ? { failedAt: now, errorCode: errCode, errorMessage: errMsg }
                  : {}),
              },
            });
            await reconcileMetaUsageFromWebhook({
              organizationId: conn.organizationId,
              metaMessageId: metaMsgId,
              status: targetStatus,
              pricing,
            }).catch(() => undefined);
            processedStatuses += 1;
          } else {
            // Centralized VYQORA sender mode: route webhook status by metaMessageId to owning gym
            const matchedMsgs = await prisma.whatsAppMessage.findMany({
              where: { metaMessageId: metaMsgId },
              select: { id: true, organizationId: true },
            });
            for (const matched of matchedMsgs) {
              firstOrgId ??= matched.organizationId;
              tenantConnections.set(matched.organizationId, { phoneNumberId, wabaId });
              await prisma.whatsAppMessage.update({
                where: { id: matched.id },
                data: {
                  status: targetStatus,
                  ...(targetStatus === "SENT" ? { sentAt: now } : {}),
                  ...(targetStatus === "DELIVERED" ? { deliveredAt: now } : {}),
                  ...(targetStatus === "READ" ? { deliveredAt: now, readAt: now } : {}),
                  ...(targetStatus === "FAILED"
                    ? { failedAt: now, errorCode: errCode, errorMessage: errMsg }
                    : {}),
                },
              });
              await reconcileMetaUsageFromWebhook({
                organizationId: matched.organizationId,
                metaMessageId: metaMsgId,
                status: targetStatus,
                pricing,
              }).catch(() => undefined);
              processedStatuses += 1;
            }
          }
        }
      }

      // 2. Inbound Messages (opens 24h window & handles STOP opt-out requests)
      const inboundMessages = Array.isArray(value.messages)
        ? (value.messages as Array<Record<string, unknown>>)
        : [];
      for (const inMsg of inboundMessages) {
        const metaMsgId = typeof inMsg.id === "string" ? inMsg.id : null;
        if (!firstMetaMessageId && metaMsgId) firstMetaMessageId = metaMsgId;
        const fromRaw = typeof inMsg.from === "string" ? inMsg.from : "";
        const fromPhone = fromRaw ? normalizePhone(fromRaw) : "";
        const textObj = (inMsg.text as Record<string, unknown> | undefined) ?? {};
        const bodyText = typeof textObj.body === "string" ? textObj.body.trim() : "";

        if (fromPhone) {
          const isStop = /^(stop|unsubscribe|opt\s*out|cancel)$/i.test(bodyText);
          const now = new Date();
          let targetOrgIds: string[] = [];

          if (conn) {
            targetOrgIds = [conn.organizationId];
          } else {
            const [consentRows, memberRows] = await Promise.all([
              prisma.whatsAppConsent.findMany({
                where: { phone: fromPhone },
                select: { organizationId: true },
                take: 25,
              }),
              prisma.member.findMany({
                where: { phone: fromPhone, deletedAt: null },
                select: { organizationId: true },
                take: 25,
              }),
            ]);
            targetOrgIds = Array.from(
              new Set([
                ...consentRows.map((r) => r.organizationId),
                ...memberRows.map((r) => r.organizationId),
              ])
            );
          }

          for (const targetOrgId of targetOrgIds) {
            firstOrgId ??= targetOrgId;
            tenantConnections.set(targetOrgId, { phoneNumberId, wabaId });

            await prisma.whatsAppConsent.upsert({
              where: {
                organizationId_phone: {
                  organizationId: targetOrgId,
                  phone: fromPhone,
                },
              },
              create: {
                organizationId: targetOrgId,
                phone: fromPhone,
                transactionalStatus: isStop ? ConsentStatus.OPTED_OUT : ConsentStatus.OPTED_IN,
                promotionalStatus: isStop ? ConsentStatus.OPTED_OUT : ConsentStatus.UNKNOWN,
                optedOut: isStop,
                optOutReason: isStop ? "Inbound STOP keyword via WhatsApp" : null,
                optOutAt: isStop ? now : null,
                lastInboundAt: now,
              },
              update: {
                lastInboundAt: now,
                ...(isStop
                  ? {
                      optedOut: true,
                      transactionalStatus: ConsentStatus.OPTED_OUT,
                      promotionalStatus: ConsentStatus.OPTED_OUT,
                      optOutReason: "Inbound STOP keyword via WhatsApp",
                      optOutAt: now,
                    }
                  : {}),
              },
            });

            if (metaMsgId) {
              await prisma.whatsAppMessage.upsert({
                where: {
                  organizationId_metaMessageId: {
                    organizationId: targetOrgId,
                    metaMessageId: metaMsgId,
                  },
                },
                update: {},
                create: {
                  organizationId: targetOrgId,
                  connectionId: conn?.id ?? null,
                  direction: WhatsAppMessageDirection.INBOUND,
                  messageType: WhatsAppMessageType.TEXT,
                  recipientPhone: conn?.displayPhoneNumber ?? "VYQORA Official WhatsApp",
                  senderPhone: fromPhone,
                  textBody: bodyText || "[Media/Interactive]",
                  metaMessageId: metaMsgId,
                  status: WhatsAppMessageStatus.DELIVERED,
                  deliveredAt: now,
                },
              });
            }

            processedInbound += 1;
          }
        }
      }
    }
  }

  const sanitizedPayload = {
    object: params.payload.object,
    entry: entries.map((entry) => ({
      id: entry.id,
      changes: (Array.isArray(entry.changes) ? entry.changes : []).map((change) => {
        const value = (change.value as Record<string, unknown> | undefined) ?? {};
        const metadata = (value.metadata as Record<string, unknown> | undefined) ?? {};
        return {
          field: change.field,
          value: {
            metadata: { phone_number_id: metadata.phone_number_id },
            statuses: (Array.isArray(value.statuses) ? value.statuses : []).map((item) => {
              const status = item as Record<string, unknown>;
              const errors = Array.isArray(status.errors) ? status.errors : [];
              return {
                id: status.id,
                status: status.status,
                timestamp: status.timestamp,
                errors: errors.map((error) => ({
                  code: (error as Record<string, unknown>).code,
                })),
              };
            }),
            messages: (Array.isArray(value.messages) ? value.messages : []).map((item) => {
              const message = item as Record<string, unknown>;
              return { id: message.id, type: message.type, timestamp: message.timestamp };
            }),
          },
        };
      }),
    })),
  } as Prisma.InputJsonValue;
  const eventType = entries.some((entry) =>
    (Array.isArray(entry.changes) ? entry.changes : []).some(
      (change) => (change as Record<string, unknown>).field === "account_update"
    )
  )
    ? "ACCOUNT_UPDATE"
    : processedInbound > 0
      ? "INBOUND_MESSAGE"
      : "MESSAGE_STATUS";

  let webhookEvent;
  try {
    webhookEvent = await prisma.whatsAppWebhookEvent.create({
      data: {
        organizationId: tenantConnections.size === 1 ? firstOrgId : null,
        eventKey,
        provider: "META_CLOUD",
        eventType,
        phoneNumberId: firstPhoneNumberId,
        wabaId: firstWabaId,
        metaMessageId: firstMetaMessageId,
        payloadJson: sanitizedPayload,
        processingStatus: "PROCESSED",
      },
    });
    if (tenantConnections.size > 1) {
      await prisma.whatsAppWebhookEvent.createMany({
        data: Array.from(tenantConnections, ([organizationId, identifiers]) => ({
          organizationId,
          eventKey: `${eventKey}:${organizationId}`,
          provider: "META_CLOUD",
          eventType,
          phoneNumberId: identifiers.phoneNumberId,
          wabaId: identifiers.wabaId,
          metaMessageId: firstMetaMessageId,
          payloadJson: sanitizedPayload,
          processingStatus: "PROCESSED",
        })),
        skipDuplicates: true,
      });
    }
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { received: true, deduplicated: true, eventId: null };
    }
    throw err;
  }

  return {
    received: true,
    deduplicated: false,
    eventId: webhookEvent.id,
    processedStatuses,
    processedInbound,
  };
}
