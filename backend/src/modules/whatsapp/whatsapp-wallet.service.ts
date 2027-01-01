import crypto from "node:crypto";
import {
  NotificationType,
  Prisma,
  WhatsAppMessageStatus,
  WhatsAppReconciliationStatus,
  WhatsAppWalletTransactionType,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { PlatformAdminContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { maskSecret } from "../../utils/encryption";
import { DEFAULT_GYM_WHATSAPP_TEMPLATES } from "./whatsapp.defaults";
import { getWhatsAppProviderAdapter } from "./whatsapp.provider";

const META_RATE_INR_BY_CATEGORY: Record<string, number> = {
  UTILITY: 0.14,
  AUTHENTICATION: 0.14,
  MARKETING: 0.88,
  SERVICE: 0,
};

export function estimateMetaCostInr(categoryRaw?: string | null): number {
  const cat = (categoryRaw ?? "UTILITY").toUpperCase();
  return META_RATE_INR_BY_CATEGORY[cat] ?? 0.14;
}

export function resolveCreditsForCategory(
  wallet: {
    utilityCostCredits: number;
    marketingCostCredits: number;
    authCostCredits: number;
  },
  categoryRaw?: string | null
): number {
  const cat = (categoryRaw ?? "UTILITY").toUpperCase();
  if (cat === "MARKETING") return Math.max(1, wallet.marketingCostCredits);
  if (cat === "AUTHENTICATION") return Math.max(1, wallet.authCostCredits);
  return Math.max(1, wallet.utilityCostCredits);
}

async function lockOrCreateWallet(tx: Prisma.TransactionClient, organizationId: string) {
  const wallet = await tx.whatsAppWallet.upsert({
    where: { organizationId },
    create: { organizationId },
    update: {},
  });
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "whatsapp_wallets"
    WHERE "id" = ${wallet.id}::uuid
    FOR UPDATE
  `;
  return tx.whatsAppWallet.findUniqueOrThrow({ where: { id: wallet.id } });
}

export async function getGymWhatsAppWalletSummary(organizationId: string) {
  const wallet = await prisma.whatsAppWallet.upsert({
    where: { organizationId },
    create: { organizationId },
    update: {},
  });

  const [recentTransactions, ledgerAgg, statusAgg] = await Promise.all([
    prisma.whatsAppWalletTransaction.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
    prisma.whatsAppUsageLedger.aggregate({
      where: { organizationId },
      _sum: { creditsCharged: true, metaEstimatedCostInr: true, metaActualCostInr: true },
      _count: { _all: true },
    }),
    prisma.whatsAppUsageLedger.groupBy({
      by: ["reconciliationStatus"],
      where: { organizationId },
      _count: { _all: true },
    }),
  ]);

  const reconciliationCounts: Record<string, number> = {};
  for (const row of statusAgg) {
    reconciliationCounts[row.reconciliationStatus] = row._count._all;
  }

  return {
    wallet: {
      id: wallet.id,
      organizationId: wallet.organizationId,
      balanceCredits: wallet.balanceCredits,
      totalCredited: wallet.totalCredited,
      totalDebited: wallet.totalDebited,
      totalMetaSpendInr: Number(wallet.totalMetaSpendInr),
      utilityCostCredits: wallet.utilityCostCredits,
      marketingCostCredits: wallet.marketingCostCredits,
      authCostCredits: wallet.authCostCredits,
      lowBalanceThreshold: wallet.lowBalanceThreshold,
      isLowBalance: wallet.balanceCredits <= wallet.lowBalanceThreshold,
      autoPaused: wallet.autoPaused,
      adminSuspended: wallet.adminSuspended,
      pauseReason: wallet.pauseReason,
      updatedAt: wallet.updatedAt,
    },
    reconciliation: {
      trackedMessages: ledgerAgg._count._all,
      totalCreditsCharged: ledgerAgg._sum.creditsCharged ?? 0,
      estimatedMetaSpendInr: Number(ledgerAgg._sum.metaEstimatedCostInr ?? 0),
      actualMetaSpendInr: Number(ledgerAgg._sum.metaActualCostInr ?? 0),
      matchedCount: reconciliationCounts.MATCHED ?? 0,
      pendingCount: reconciliationCounts.PENDING ?? 0,
      refundedCount: reconciliationCounts.REFUNDED ?? 0,
      failedCount: reconciliationCounts.FAILED ?? 0,
    },
    recentTransactions: recentTransactions.map((t) => ({
      ...t,
      metaCostInr: t.metaCostInr !== null ? Number(t.metaCostInr) : null,
    })),
  };
}

export async function listGymWhatsAppWalletTransactions(
  organizationId: string,
  query: { page: number; limit: number; type?: WhatsAppWalletTransactionType }
) {
  const where: Prisma.WhatsAppWalletTransactionWhereInput = {
    organizationId,
    ...(query.type ? { type: query.type } : {}),
  };
  const [total, items] = await Promise.all([
    prisma.whatsAppWalletTransaction.count({ where }),
    prisma.whatsAppWalletTransaction.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);
  return {
    items: items.map((t) => ({
      ...t,
      metaCostInr: t.metaCostInr !== null ? Number(t.metaCostInr) : null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

/**
 * Ensures sufficient credits & active messaging before dispatching to Meta Cloud API.
 * Strictly atomic with row-level lock to prevent negative wallet balances.
 */
export async function assertWhatsAppMessagingAllowed(organizationId: string) {
  const wallet = await prisma.whatsAppWallet.upsert({
    where: { organizationId },
    create: { organizationId },
    update: {},
  });
  if (wallet.adminSuspended) {
    throw new AppError(
      wallet.pauseReason || "WhatsApp automation is suspended by VYQORA administrator.",
      403
    );
  }
  if (wallet.balanceCredits <= 0 || wallet.autoPaused) {
    if (!wallet.autoPaused && wallet.balanceCredits <= 0) {
      await prisma.whatsAppWallet.update({
        where: { id: wallet.id },
        data: { autoPaused: true, pauseReason: "Insufficient WhatsApp credits" },
      });
      await prisma.whatsAppConnection.updateMany({
        where: { organizationId },
        data: { messagingPaused: true, pauseReason: "Insufficient WhatsApp credits", pausedAt: new Date() },
      });
    }
    throw new AppError(
      "Your WhatsApp credits have been exhausted. Contact VYQORA Admin to recharge.",
      402
    );
  }
  return wallet;
}

function isSerializationConflict(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const rec = err as { code?: unknown; message?: unknown; meta?: { code?: unknown; message?: unknown } };
  const code = String(rec.code ?? "");
  const metaCode = String(rec.meta?.code ?? "");
  const msg = String(rec.message ?? "") + " " + String(rec.meta?.message ?? "");
  return (
    code === "P2034" ||
    code === "40001" ||
    metaCode === "40001" ||
    msg.includes("40001") ||
    msg.toLowerCase().includes("could not serialize access due to concurrent update")
  );
}

async function withSerializableRetry<T>(fn: () => Promise<T>, maxAttempts = 5): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      if (!isSerializationConflict(err) || attempt >= maxAttempts) {
        throw err;
      }
      const jitterMs = 30 * attempt + Math.floor(Math.random() * 35);
      await new Promise((resolve) => setTimeout(resolve, jitterMs));
    }
  }
  throw lastError;
}

export async function authorizeAndDebitWhatsAppMessage(params: {
  organizationId: string;
  whatsappMessageId: string;
  category?: string | null;
  wabaId?: string | null;
  phoneNumberId?: string | null;
}): Promise<{ creditsCharged: number; metaEstimatedCostInr: number; newBalance: number }> {
  const category = (params.category ?? "UTILITY").toUpperCase();
  const metaEstimatedCostInr = estimateMetaCostInr(category);

  const outcome = await withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
      const wallet = await lockOrCreateWallet(tx, params.organizationId);

      if (wallet.adminSuspended) {
        throw new AppError(
          wallet.pauseReason || "WhatsApp automation is suspended by VYQORA administrator.",
          403
        );
      }

      const idempotencyKey = `wa-debit:${params.whatsappMessageId}`;
      const existingTxn = await tx.whatsAppWalletTransaction.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: params.organizationId,
            idempotencyKey,
          },
        },
      });
      if (existingTxn) {
        return {
          creditsCharged: existingTxn.amountCredits,
          metaEstimatedCostInr,
          newBalance: existingTxn.newBalance,
          lowBalanceTriggered: false,
          depletedTriggered: false,
        };
      }

      const costCredits = resolveCreditsForCategory(wallet, category);
      if (wallet.balanceCredits < costCredits) {
        await tx.whatsAppWallet.update({
          where: { id: wallet.id },
          data: {
            autoPaused: true,
            pauseReason: "Insufficient WhatsApp credits",
          },
        });
        await tx.whatsAppConnection.updateMany({
          where: { organizationId: params.organizationId },
          data: {
            messagingPaused: true,
            pauseReason: "Insufficient WhatsApp credits",
            pausedAt: new Date(),
          },
        });
        throw new AppError(
          "Your WhatsApp credits have been exhausted. Contact VYQORA Admin to recharge.",
          402
        );
      }

      const previousBalance = wallet.balanceCredits;
      const newBalance = previousBalance - costCredits;
      const now = new Date();
      const willAutoPause = newBalance <= 0;
      const shouldNotifyLow =
        newBalance <= wallet.lowBalanceThreshold &&
        (!wallet.lowBalanceNotifiedAt ||
          now.getTime() - wallet.lowBalanceNotifiedAt.getTime() > 24 * 60 * 60 * 1000);

      await tx.whatsAppWallet.update({
        where: { id: wallet.id },
        data: {
          balanceCredits: newBalance,
          totalDebited: { increment: costCredits },
          autoPaused: willAutoPause,
          pauseReason: willAutoPause ? "WhatsApp credit balance depleted" : null,
          ...(shouldNotifyLow ? { lowBalanceNotifiedAt: now } : {}),
        },
      });

      if (willAutoPause) {
        await tx.whatsAppConnection.updateMany({
          where: { organizationId: params.organizationId },
          data: {
            messagingPaused: true,
            pauseReason: "WhatsApp credit balance depleted",
            pausedAt: now,
          },
        });
      }

      await tx.whatsAppWalletTransaction.create({
        data: {
          walletId: wallet.id,
          organizationId: params.organizationId,
          whatsappMessageId: params.whatsappMessageId,
          type: WhatsAppWalletTransactionType.DEDUCTION,
          amountCredits: costCredits,
          previousBalance,
          newBalance,
          metaCostInr: new Prisma.Decimal(metaEstimatedCostInr),
          reason: `WhatsApp ${category} message charge`,
          idempotencyKey,
        },
      });

      await tx.whatsAppUsageLedger.upsert({
        where: { whatsappMessageId: params.whatsappMessageId },
        create: {
          organizationId: params.organizationId,
          walletId: wallet.id,
          whatsappMessageId: params.whatsappMessageId,
          wabaId: params.wabaId ?? null,
          phoneNumberId: params.phoneNumberId ?? null,
          category,
          creditsCharged: costCredits,
          metaEstimatedCostInr: new Prisma.Decimal(metaEstimatedCostInr),
          deliveryStatus: WhatsAppMessageStatus.SENDING,
          reconciliationStatus: WhatsAppReconciliationStatus.PENDING,
        },
        update: {
          creditsCharged: costCredits,
          category,
          metaEstimatedCostInr: new Prisma.Decimal(metaEstimatedCostInr),
        },
      });

      await tx.whatsAppMessage.update({
        where: { id: params.whatsappMessageId },
        data: {
          creditsCharged: costCredits,
          metaEstimatedCostInr: new Prisma.Decimal(metaEstimatedCostInr),
        },
      });

      return {
        creditsCharged: costCredits,
        metaEstimatedCostInr,
        newBalance,
        lowBalanceTriggered: shouldNotifyLow,
        depletedTriggered: willAutoPause,
      };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  )
  );

  if (outcome.lowBalanceTriggered || outcome.depletedTriggered) {
    await prisma.notification
      .create({
        data: {
          organizationId: params.organizationId,
          title: outcome.depletedTriggered
            ? "WhatsApp Messaging Paused — 0 Credits Remaining"
            : "Low WhatsApp Credit Balance",
          description: outcome.depletedTriggered
            ? "Your WhatsApp credits have been exhausted. Contact VYQORA Admin to recharge."
            : `Only ${outcome.newBalance} WhatsApp credits remain in your wallet. Contact VYQORA Admin to recharge soon.`,
          type: NotificationType.WARNING,
          href: "/whatsapp",
        },
      })
      .catch(() => undefined);
  }

  return outcome;
}

export async function refundWhatsAppMessageCharge(params: {
  organizationId: string;
  whatsappMessageId: string;
  reason: string;
}): Promise<{ refunded: boolean; creditsRefunded: number }> {
  const debitKey = `wa-debit:${params.whatsappMessageId}`;
  const refundKey = `wa-refund:${params.whatsappMessageId}`;

  return withSerializableRetry(() =>
    prisma.$transaction(
      async (tx) => {
      const existingRefund = await tx.whatsAppWalletTransaction.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: params.organizationId,
            idempotencyKey: refundKey,
          },
        },
      });
      if (existingRefund) {
        return { refunded: false, creditsRefunded: 0 };
      }

      const debitTxn = await tx.whatsAppWalletTransaction.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: params.organizationId,
            idempotencyKey: debitKey,
          },
        },
      });
      if (!debitTxn || debitTxn.amountCredits <= 0) {
        return { refunded: false, creditsRefunded: 0 };
      }

      const wallet = await lockOrCreateWallet(tx, params.organizationId);
      const previousBalance = wallet.balanceCredits;
      const newBalance = previousBalance + debitTxn.amountCredits;

      await tx.whatsAppWallet.update({
        where: { id: wallet.id },
        data: {
          balanceCredits: newBalance,
          totalDebited: Math.max(0, wallet.totalDebited - debitTxn.amountCredits),
          autoPaused: false,
          ...(wallet.adminSuspended ? {} : { pauseReason: null }),
        },
      });

      if (!wallet.adminSuspended) {
        await tx.whatsAppConnection.updateMany({
          where: { organizationId: params.organizationId },
          data: { messagingPaused: false, pauseReason: null },
        });
      }

      await tx.whatsAppWalletTransaction.create({
        data: {
          walletId: wallet.id,
          organizationId: params.organizationId,
          whatsappMessageId: params.whatsappMessageId,
          type: WhatsAppWalletTransactionType.REFUND,
          amountCredits: debitTxn.amountCredits,
          previousBalance,
          newBalance,
          reason: params.reason.slice(0, 300),
          idempotencyKey: refundKey,
        },
      });

      await tx.whatsAppUsageLedger.updateMany({
        where: { whatsappMessageId: params.whatsappMessageId },
        data: {
          deliveryStatus: WhatsAppMessageStatus.FAILED,
          reconciliationStatus: WhatsAppReconciliationStatus.REFUNDED,
          reconciledAt: new Date(),
        },
      });

      return { refunded: true, creditsRefunded: debitTxn.amountCredits };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  )
  );
}

export async function reconcileMetaUsageFromWebhook(params: {
  organizationId: string;
  metaMessageId: string;
  status: WhatsAppMessageStatus;
  pricing?: { billable?: boolean; pricing_model?: string; category?: string } | null;
}) {
  const msg = await prisma.whatsAppMessage.findFirst({
    where: {
      organizationId: params.organizationId,
      metaMessageId: params.metaMessageId,
    },
    select: {
      id: true,
      metaActualCostInr: true,
      metaEstimatedCostInr: true,
      reconciledAt: true,
    },
  });
  if (!msg) return;

  const billable =
    typeof params.pricing?.billable === "boolean" ? params.pricing.billable : params.status !== "FAILED";
  const category = params.pricing?.category?.toUpperCase() ?? null;
  const pricingModel = params.pricing?.pricing_model ?? null;
  const actualCost = billable ? estimateMetaCostInr(category ?? undefined) : 0;
  const now = new Date();

  await prisma.$transaction(async (tx) => {
    await tx.whatsAppMessage.update({
      where: { id: msg.id },
      data: {
        ...(category ? { metaPricingCategory: category } : {}),
        ...(pricingModel ? { metaPricingModel: pricingModel } : {}),
        metaBillable: billable,
        metaActualCostInr: new Prisma.Decimal(actualCost),
        reconciledAt: now,
      },
    });

    await tx.whatsAppUsageLedger.updateMany({
      where: { whatsappMessageId: msg.id },
      data: {
        metaMessageId: params.metaMessageId,
        deliveryStatus: params.status,
        ...(category ? { metaPricingCategory: category } : {}),
        ...(pricingModel ? { metaPricingModel: pricingModel } : {}),
        billable,
        metaActualCostInr: new Prisma.Decimal(actualCost),
        reconciliationStatus:
          params.status === "FAILED"
            ? WhatsAppReconciliationStatus.FAILED
            : WhatsAppReconciliationStatus.MATCHED,
        reconciledAt: now,
      },
    });

    if (!msg.reconciledAt && actualCost > 0) {
      await tx.whatsAppWallet.updateMany({
        where: { organizationId: params.organizationId },
        data: {
          totalMetaSpendInr: { increment: new Prisma.Decimal(actualCost) },
        },
      });
    }
  });

  if (params.status === "FAILED") {
    await refundWhatsAppMessageCharge({
      organizationId: params.organizationId,
      whatsappMessageId: msg.id,
      reason: "Meta webhook reported delivery failure (auto-refunded)",
    }).catch(() => undefined);
  }
}

// -----------------------------------------------------------------------------
// SUPER ADMIN PLATFORM-WIDE WHATSAPP DASHBOARD & BILLING CONTROLS
// -----------------------------------------------------------------------------

export async function adminGetWhatsAppOverview(query: { search?: string }) {
  const orgWhere: Prisma.OrganizationWhereInput = {
    deletedAt: null,
    ...(query.search
      ? {
          OR: [
            { name: { contains: query.search, mode: "insensitive" } },
            { email: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [orgs, connections, wallets, msgGroups, ledgerAgg] = await Promise.all([
    prisma.organization.findMany({
      where: orgWhere,
      select: { id: true, name: true, email: true, phone: true, status: true },
      orderBy: { createdAt: "desc" },
      take: 200,
    }),
    prisma.whatsAppConnection.findMany({
      select: {
        id: true,
        organizationId: true,
        onboardingMode: true,
        coexistenceEnabled: true,
        businessId: true,
        wabaId: true,
        phoneNumberId: true,
        displayPhoneNumber: true,
        verifiedBusinessName: true,
        phoneVerified: true,
        status: true,
        messagingPaused: true,
        pauseReason: true,
        lastConnectedAt: true,
      },
    }),
    prisma.whatsAppWallet.findMany(),
    prisma.whatsAppMessage.groupBy({
      by: ["organizationId", "status"],
      where: { direction: "OUTBOUND" },
      _count: { _all: true },
    }),
    prisma.whatsAppUsageLedger.groupBy({
      by: ["organizationId"],
      _sum: { metaEstimatedCostInr: true, metaActualCostInr: true, creditsCharged: true },
    }),
  ]);

  const connMap = new Map(connections.map((c) => [c.organizationId, c]));
  const walletMap = new Map(wallets.map((w) => [w.organizationId, w]));
  const ledgerMap = new Map(ledgerAgg.map((l) => [l.organizationId, l]));

  const msgMap = new Map<
    string,
    { total: number; successful: number; failed: number; queued: number }
  >();
  let totalMessagesSent = 0;
  let successfulMessages = 0;
  let failedMessages = 0;

  for (const g of msgGroups) {
    const entry = msgMap.get(g.organizationId) ?? { total: 0, successful: 0, failed: 0, queued: 0 };
    const cnt = g._count._all;
    entry.total += cnt;
    if (g.status === "SENT" || g.status === "DELIVERED" || g.status === "READ") {
      entry.successful += cnt;
      successfulMessages += cnt;
      totalMessagesSent += cnt;
    } else if (g.status === "FAILED") {
      entry.failed += cnt;
      failedMessages += cnt;
    } else if (g.status === "QUEUED" || g.status === "SCHEDULED" || g.status === "SENDING") {
      entry.queued += cnt;
    }
    msgMap.set(g.organizationId, entry);
  }

  let totalMetaExpenditureInr = 0;
  let totalCreditsCollected = 0;
  let totalCreditsConsumed = 0;
  for (const w of wallets) {
    totalCreditsCollected += w.totalCredited;
    totalCreditsConsumed += w.totalDebited;
    totalMetaExpenditureInr += Number(w.totalMetaSpendInr);
  }
  if (totalMetaExpenditureInr === 0) {
    for (const l of ledgerAgg) {
      totalMetaExpenditureInr += Number(
        l._sum.metaActualCostInr ?? l._sum.metaEstimatedCostInr ?? 0
      );
    }
  }

  const gyms = orgs.map((org) => {
    const conn = connMap.get(org.id) ?? null;
    const wallet = walletMap.get(org.id) ?? null;
    const stats = msgMap.get(org.id) ?? { total: 0, successful: 0, failed: 0, queued: 0 };
    const ledger = ledgerMap.get(org.id);
    const metaSpendInr = wallet
      ? Number(wallet.totalMetaSpendInr) ||
        Number(ledger?._sum.metaActualCostInr ?? ledger?._sum.metaEstimatedCostInr ?? 0)
      : 0;

    const centralizedConfigured = Boolean(
      env.WHATSAPP_ACCESS_TOKEN.trim() &&
        env.WHATSAPP_PHONE_NUMBER_ID.trim() &&
        env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim()
    );

    return {
      organizationId: org.id,
      organizationName: org.name,
      organizationStatus: org.status,
      ownerEmail: org.email,
      connection: conn,
      serviceMode: conn ? "DEDICATED" : centralizedConfigured ? "CENTRALIZED" : "UNCONFIGURED",
      walletBalance: wallet?.balanceCredits ?? 0,
      totalCredited: wallet?.totalCredited ?? 0,
      totalDebited: wallet?.totalDebited ?? 0,
      autoPaused: wallet?.autoPaused ?? false,
      adminSuspended: wallet?.adminSuspended ?? false,
      pauseReason: wallet?.pauseReason ?? conn?.pauseReason ?? null,
      lowBalanceThreshold: wallet?.lowBalanceThreshold ?? 25,
      messagesSent: stats.successful,
      successfulMessages: stats.successful,
      failedMessages: stats.failed,
      queuedMessages: stats.queued,
      metaExpenditureInr: Math.round(metaSpendInr * 10000) / 10000,
    };
  });

  const centralizedConfigured = Boolean(
    env.WHATSAPP_ACCESS_TOKEN.trim() &&
      env.WHATSAPP_PHONE_NUMBER_ID.trim() &&
      env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim()
  );

  return {
    centralizedConnection: {
      configured: centralizedConfigured,
      senderLabel: "VYQORA Official WhatsApp",
      wabaIdMasked: env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim()
        ? maskSecret(env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim())
        : null,
      phoneNumberIdMasked: env.WHATSAPP_PHONE_NUMBER_ID.trim()
        ? maskSecret(env.WHATSAPP_PHONE_NUMBER_ID.trim())
        : null,
      apiVersion: env.META_GRAPH_API_VERSION,
      webhookPath: "/api/whatsapp/webhook",
    },
    summary: {
      totalConnectedGyms: centralizedConfigured
        ? orgs.length
        : connections.filter((c) => c.status !== "DISCONNECTED").length,
      activeWhatsappNumbers:
        connections.filter((c) => c.status === "CONNECTED").length + (centralizedConfigured ? 1 : 0),
      totalMessagesSent,
      successfulMessages,
      failedMessages,
      totalMetaExpenditureInr: Math.round(totalMetaExpenditureInr * 10000) / 10000,
      totalCreditsCollected,
      totalCreditsConsumed,
    },
    gyms,
  };
}

export async function adminAdjustWhatsAppCredits(
  admin: PlatformAdminContext,
  organizationId: string,
  input: {
    action: "ADD" | "DEDUCT";
    creditKind?: "ALLOCATE" | "BONUS" | "DEDUCT";
    amountCredits: number;
    reason: string;
    idempotencyKey?: string;
  },
  meta?: { ipAddress?: string }
) {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!org) throw new AppError("Organization not found", 404);
  if (!Number.isSafeInteger(input.amountCredits) || input.amountCredits <= 0) {
    throw new AppError("Credit amount must be a positive integer", 400);
  }

  const idem =
    input.idempotencyKey ?? `admin-wa-${input.action.toLowerCase()}-${crypto.randomUUID()}`;

  const result = await prisma.$transaction(
    async (tx) => {
      const existing = await tx.whatsAppWalletTransaction.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey: idem,
          },
        },
      });
      if (existing) {
        const wallet = await lockOrCreateWallet(tx, organizationId);
        return { wallet, transaction: existing, idempotentReplay: true };
      }

      const wallet = await lockOrCreateWallet(tx, organizationId);
      const previousBalance = wallet.balanceCredits;
      let newBalance: number;

      if (input.action === "ADD") {
        newBalance = previousBalance + input.amountCredits;
      } else {
        if (previousBalance < input.amountCredits) {
          throw new AppError(
            `Cannot deduct ${input.amountCredits} credits; organization only has ${previousBalance} credits remaining.`,
            409
          );
        }
        newBalance = previousBalance - input.amountCredits;
      }

      const updatedWallet = await tx.whatsAppWallet.update({
        where: { id: wallet.id },
        data: {
          balanceCredits: newBalance,
          ...(input.action === "ADD"
            ? {
                totalCredited: { increment: input.amountCredits },
                autoPaused: newBalance <= 0,
                ...(newBalance > 0 && !wallet.adminSuspended ? { pauseReason: null } : {}),
              }
            : {
                autoPaused: newBalance <= 0,
                ...(newBalance <= 0 ? { pauseReason: "WhatsApp credits depleted after admin deduction" } : {}),
              }),
        },
      });

      if (input.action === "ADD" && newBalance > 0 && !wallet.adminSuspended) {
        await tx.whatsAppConnection.updateMany({
          where: { organizationId },
          data: { messagingPaused: false, pauseReason: null },
        });
      }

      const txnType =
        input.action === "DEDUCT"
          ? WhatsAppWalletTransactionType.ADMIN_DEDUCT
          : input.creditKind === "BONUS"
            ? WhatsAppWalletTransactionType.ADJUSTMENT
            : WhatsAppWalletTransactionType.TOPUP;
      const effectiveReason =
        input.creditKind === "BONUS" && !input.reason.toLowerCase().includes("bonus")
          ? `Bonus Credits: ${input.reason.trim()}`
          : input.reason.trim();

      const txn = await tx.whatsAppWalletTransaction.create({
        data: {
          walletId: wallet.id,
          organizationId,
          actorAdminId: admin.userId,
          type: txnType,
          amountCredits: input.amountCredits,
          previousBalance,
          newBalance,
          reason: effectiveReason,
          metadataJson: { creditKind: input.creditKind ?? (input.action === "ADD" ? "ALLOCATE" : "DEDUCT") },
          idempotencyKey: idem,
        },
      });

      await tx.platformAuditLog.create({
        data: {
          actorUserId: admin.userId,
          action: input.action === "ADD" ? "WHATSAPP_CREDITS_ADDED" : "WHATSAPP_CREDITS_DEDUCTED",
          targetType: "WhatsAppWallet",
          targetId: wallet.id,
          metadata: {
            organizationId,
            organizationName: org.name,
            amountCredits: input.amountCredits,
            previousBalance,
            newBalance,
            reason: input.reason.trim(),
          },
          ipAddress: meta?.ipAddress?.slice(0, 64),
        },
      });

      return { wallet: updatedWallet, transaction: txn, idempotentReplay: false };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
  );

  await recordAuditLog({
    organizationId,
    actorUserId: null,
    action: input.action === "ADD" ? "WHATSAPP_CREDITS_TOPUP" : "WHATSAPP_CREDITS_ADMIN_DEDUCT",
    targetType: "WhatsAppWallet",
    targetId: result.wallet.id,
    metadata: { amountCredits: input.amountCredits, reason: input.reason },
    ipAddress: meta?.ipAddress,
  }).catch(() => undefined);

  return {
    wallet: result.wallet,
    transaction: result.transaction,
    idempotentReplay: result.idempotentReplay,
  };
}

export async function adminToggleWhatsAppSuspension(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { suspended: boolean; reason: string },
  meta?: { ipAddress?: string }
) {
  const org = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    select: { id: true, name: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  const updated = await prisma.$transaction(async (tx) => {
    const wallet = await lockOrCreateWallet(tx, organizationId);
    const now = new Date();
    const nextWallet = await tx.whatsAppWallet.update({
      where: { id: wallet.id },
      data: {
        adminSuspended: input.suspended,
        pauseReason: input.suspended ? input.reason : wallet.balanceCredits <= 0 ? "Insufficient WhatsApp credits" : null,
        suspendedByAdminId: input.suspended ? admin.userId : null,
        suspendedAt: input.suspended ? now : null,
      },
    });

    await tx.whatsAppConnection.updateMany({
      where: { organizationId },
      data: {
        messagingPaused: input.suspended || wallet.balanceCredits <= 0,
        pauseReason: input.suspended ? input.reason : null,
        pausedByAdminId: input.suspended ? admin.userId : null,
        pausedAt: input.suspended ? now : null,
      },
    });

    await tx.platformAuditLog.create({
      data: {
        actorUserId: admin.userId,
        action: input.suspended ? "WHATSAPP_AUTOMATION_SUSPENDED" : "WHATSAPP_AUTOMATION_RESUMED",
        targetType: "WhatsAppWallet",
        targetId: wallet.id,
        metadata: {
          organizationId,
          organizationName: org.name,
          suspended: input.suspended,
          reason: input.reason,
        },
        ipAddress: meta?.ipAddress?.slice(0, 64),
      },
    });

    return nextWallet;
  });

  await prisma.notification
    .create({
      data: {
        organizationId,
        title: input.suspended ? "WhatsApp Automation Suspended" : "WhatsApp Automation Resumed",
        description: input.suspended
          ? `Platform administrator suspended WhatsApp automation: ${input.reason}`
          : "Platform administrator resumed WhatsApp automation for your gym.",
        type: input.suspended ? NotificationType.WARNING : NotificationType.SUCCESS,
        href: "/whatsapp",
      },
    })
    .catch(() => undefined);

  return updated;
}

export async function adminListWhatsAppMessages(query: {
  organizationId?: string;
  status?: WhatsAppMessageStatus;
  page: number;
  limit: number;
}) {
  const where: Prisma.WhatsAppMessageWhereInput = {
    ...(query.organizationId ? { organizationId: query.organizationId } : {}),
    ...(query.status ? { status: query.status } : {}),
  };

  const [total, items] = await Promise.all([
    prisma.whatsAppMessage.count({ where }),
    prisma.whatsAppMessage.findMany({
      where,
      select: {
        id: true,
        organizationId: true,
        direction: true,
        messageType: true,
        recipientPhone: true,
        senderPhone: true,
        templateName: true,
        status: true,
        creditsCharged: true,
        metaEstimatedCostInr: true,
        metaActualCostInr: true,
        metaBillable: true,
        errorCode: true,
        errorMessage: true,
        sentAt: true,
        deliveredAt: true,
        failedAt: true,
        createdAt: true,
        organization: { select: { id: true, name: true } },
        member: { select: { id: true, fullName: true, memberCode: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((m) => ({
      ...m,
      metaEstimatedCostInr: Number(m.metaEstimatedCostInr),
      metaActualCostInr: m.metaActualCostInr !== null ? Number(m.metaActualCostInr) : null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function adminListWhatsAppTransactions(query: {
  organizationId?: string;
  type?: WhatsAppWalletTransactionType;
  page: number;
  limit: number;
}) {
  const where: Prisma.WhatsAppWalletTransactionWhereInput = {
    ...(query.organizationId ? { organizationId: query.organizationId } : {}),
    ...(query.type ? { type: query.type } : {}),
  };

  const [total, items] = await Promise.all([
    prisma.whatsAppWalletTransaction.count({ where }),
    prisma.whatsAppWalletTransaction.findMany({
      where,
      include: {
        organization: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (query.page - 1) * query.limit,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((t) => ({
      ...t,
      metaCostInr: t.metaCostInr !== null ? Number(t.metaCostInr) : null,
    })),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function adminTestCentralizedWhatsApp(admin: PlatformAdminContext, ipAddress?: string) {
  const accessToken = env.WHATSAPP_ACCESS_TOKEN.trim();
  const phoneNumberId = env.WHATSAPP_PHONE_NUMBER_ID.trim();
  const wabaId = env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim();
  if (!accessToken || !phoneNumberId || !wabaId) {
    throw new AppError(
      "Centralized Meta credentials (WHATSAPP_ACCESS_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_BUSINESS_ACCOUNT_ID) are not configured on the backend",
      503
    );
  }

  const provider = getWhatsAppProviderAdapter();
  const result = await provider.testConnection({ phoneNumberId, accessToken });

  await prisma.platformAuditLog
    .create({
      data: {
        actorUserId: admin.userId,
        action: "CENTRALIZED_WHATSAPP_TESTED",
        targetType: "WhatsAppPlatformConnection",
        targetId: phoneNumberId,
        metadata: { ok: result.ok, verifiedName: result.verifiedName, qualityRating: result.qualityRating },
        ipAddress: ipAddress?.slice(0, 64),
      },
    })
    .catch(() => undefined);

  return {
    ok: result.ok,
    displayPhoneNumber: result.displayPhoneNumber,
    verifiedName: result.verifiedName,
    qualityRating: result.qualityRating ?? null,
    apiVersion: env.META_GRAPH_API_VERSION,
  };
}

export async function adminSyncCentralizedTemplatesAllGyms(admin: PlatformAdminContext, ipAddress?: string) {
  const accessToken = env.WHATSAPP_ACCESS_TOKEN.trim();
  const wabaId = env.WHATSAPP_BUSINESS_ACCOUNT_ID.trim();
  if (!accessToken || !wabaId) {
    throw new AppError("Centralized Meta credentials are not configured on the backend", 503);
  }

  const provider = getWhatsAppProviderAdapter();
  const remoteTemplates = await provider.fetchTemplates({ wabaId, accessToken });
  const orgs = await prisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true },
  });
  const orgIds = orgs.map((o) => o.id);

  if (orgIds.length > 0) {
    // Bulk seed default DRAFT templates for all gyms in one roundtrip
    await prisma.whatsAppTemplate.createMany({
      data: orgIds.flatMap((organizationId) =>
        DEFAULT_GYM_WHATSAPP_TEMPLATES.map((tpl) => ({
          organizationId,
          name: tpl.name,
          displayName: tpl.displayName,
          templateKey: tpl.templateKey,
          category: tpl.category,
          language: "en",
          headerType: tpl.headerType ?? null,
          bodyText: tpl.bodyText,
          footerText: tpl.footerText,
          variables: [...tpl.variables],
          sampleValuesJson: tpl.sampleValuesJson,
          approvalStatus: "DRAFT" as const,
          isDefault: true,
        }))
      ),
      skipDuplicates: true,
    });

    const syncedAt = new Date();
    const remoteNames = new Set(remoteTemplates.map((r) => r.name));
    for (const r of remoteTemplates) {
      const defaultSpec = DEFAULT_GYM_WHATSAPP_TEMPLATES.find((d) => d.name === r.name);
      const resolvedHeaderType = r.headerType ?? defaultSpec?.headerType ?? null;
      // Update any seeded "en" default row for the same template name if Meta dialect differs (e.g., en_US)
      await prisma.whatsAppTemplate.updateMany({
        where: {
          organizationId: { in: orgIds },
          name: r.name,
          metaTemplateId: null,
        },
        data: {
          language: r.language,
          metaTemplateId: r.metaTemplateId,
          category: r.category,
          ...(resolvedHeaderType ? { headerType: resolvedHeaderType } : {}),
          approvalStatus: r.status,
          rejectionReason: r.rejectedReason ?? null,
          lastSyncedAt: syncedAt,
        },
      });

      await prisma.whatsAppTemplate.createMany({
        data: orgIds.map((organizationId) => ({
          organizationId,
          name: r.name,
          displayName: defaultSpec?.displayName ?? r.name.replace(/_/g, " "),
          templateKey: defaultSpec?.templateKey ?? null,
          category: r.category,
          language: r.language,
          headerType: resolvedHeaderType,
          bodyText: defaultSpec?.bodyText ?? "Synced from VYQORA Centralized Meta WABA",
          footerText: defaultSpec?.footerText ?? null,
          variables: defaultSpec ? [...defaultSpec.variables] : [],
          metaTemplateId: r.metaTemplateId,
          approvalStatus: r.status,
          rejectionReason: r.rejectedReason ?? null,
          lastSyncedAt: syncedAt,
        })),
        skipDuplicates: true,
      });

      await prisma.whatsAppTemplate.updateMany({
        where: {
          organizationId: { in: orgIds },
          name: r.name,
          language: r.language,
        },
        data: {
          metaTemplateId: r.metaTemplateId,
          category: r.category,
          ...(resolvedHeaderType ? { headerType: resolvedHeaderType } : {}),
          approvalStatus: r.status,
          rejectionReason: r.rejectedReason ?? null,
          lastSyncedAt: syncedAt,
        },
      });
    }

    // Submit missing core schedule templates to Meta WABA if not yet created
    if (provider.submitTemplate) {
      const sampleMap: Record<string, string[]> = {
        gym_renewal_reminder_7d: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
        gym_renewal_reminder_3d: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
        gym_membership_expiring_notice: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
        gym_membership_expired_notice: ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026"],
        gym_birthday_greeting: ["Aarav Sharma", "VYQORA Gym"],
        gym_special_offer_promo: [
          "Aarav Sharma",
          "VYQORA Gym",
          "Flat 20% off annual membership renewal this week!",
          "31 Dec 2026",
        ],
      };
      for (const tpl of DEFAULT_GYM_WHATSAPP_TEMPLATES) {
        if (!sampleMap[tpl.name] || remoteNames.has(tpl.name)) continue;
        try {
          const submitted = await provider.submitTemplate({
            wabaId,
            accessToken,
            name: tpl.name,
            category: tpl.category,
            language: "en",
            headerType: tpl.headerType ?? null,
            bodyText: tpl.bodyText,
            footerText: tpl.footerText,
            sampleValues: sampleMap[tpl.name],
          });
          await prisma.whatsAppTemplate.updateMany({
            where: {
              organizationId: { in: orgIds },
              name: tpl.name,
              metaTemplateId: null,
            },
            data: {
              metaTemplateId: submitted.metaTemplateId,
              approvalStatus: submitted.status === "APPROVED" ? "APPROVED" : "PENDING",
              lastSyncedAt: syncedAt,
            },
          });
        } catch {
          // Non-fatal per template
        }
      }
    }
  }

  await prisma.platformAuditLog
    .create({
      data: {
        actorUserId: admin.userId,
        action: "CENTRALIZED_TEMPLATES_SYNCED",
        targetType: "WhatsAppTemplate",
        targetId: wabaId,
        metadata: { syncedOrganizations: orgs.length, remoteTemplateCount: remoteTemplates.length },
        ipAddress: ipAddress?.slice(0, 64),
      },
    })
    .catch(() => undefined);

  return { syncedOrganizations: orgs.length, remoteTemplateCount: remoteTemplates.length };
}
