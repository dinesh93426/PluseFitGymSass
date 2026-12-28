import { Prisma, SubscriptionCycle } from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { appCache, globalCacheKey } from "../../utils/cache";
import { allocateSubscriptionCredits } from "../platform-admin/credits.service";
import {
  cancelRecurringSubscription,
  createRecurringSubscription,
  resumeRecurringSubscription,
  scheduleRecurringPlanChange,
} from "./razorpay.provider";

const ACCESS_STATUSES = ["ACTIVE", "TRIALING", "GRACE"] as const;

function providerPlanId(providerPlanIds: Prisma.JsonValue, cycle: SubscriptionCycle) {
  if (!providerPlanIds || typeof providerPlanIds !== "object" || Array.isArray(providerPlanIds)) {
    return null;
  }
  const value = (providerPlanIds as Record<string, Prisma.JsonValue>)[cycle];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export async function listPublicPlans() {
  return appCache.getOrSet(globalCacheKey("plans", "public"), 120_000, () =>
    prisma.subscriptionPlan.findMany({
      where: { isActive: true, isPublic: true },
      orderBy: [{ sortOrder: "asc" }, { monthlyPriceInr: "asc" }],
      select: {
        id: true,
        code: true,
        name: true,
        description: true,
        monthlyPriceInr: true,
        annualPriceInr: true,
        currency: true,
        trialDays: true,
        trialEligible: true,
        maxBranches: true,
        maxMembers: true,
        maxStaff: true,
        maxWhatsappMessages: true,
        maxAiTokensPerMonth: true,
        storageGb: true,
        creditsIncluded: true,
        features: true,
        entitlements: true,
        isCustom: true,
      },
    })
  );
}

export async function getOrganizationBilling(organizationId: string) {
  const [organization, subscription, invoiceHistory, paymentHistory] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: organizationId },
      select: { id: true, name: true, email: true, gstin: true },
    }),
    prisma.organizationSubscription.findFirst({
      where: { organizationId },
      include: { subscriptionPlan: true },
      orderBy: { createdAt: "desc" },
    }),
    prisma.saaSInvoice.findMany({
      where: { organizationId },
      include: { subscriptionPlan: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    prisma.saaSPayment.findMany({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
  ]);
  if (!organization) throw new AppError("Organization not found", 404);

  const [members, branches, staff] = await Promise.all([
    prisma.member.count({ where: { organizationId, deletedAt: null, status: "ACTIVE" } }),
    prisma.branch.count({ where: { organizationId, deletedAt: null, status: "ACTIVE" } }),
    prisma.user.count({ where: { organizationId, deletedAt: null, status: "ACTIVE" } }),
  ]);

  return {
    organization,
    subscription,
    usage: { members, branches, staff },
    invoices: invoiceHistory,
    payments: paymentHistory,
  };
}

export async function createSubscriptionCheckout(params: {
  organizationId: string;
  userId: string;
  planId: string;
  cycle: SubscriptionCycle;
  billingName: string;
  billingEmail: string;
  ipAddress?: string;
}) {
  if (!env.isRazorpayConfigured) {
    throw new AppError(
      "Razorpay is not configured. Billing checkout is unavailable until VYQORA configures a payment provider.",
      503,
      [],
      "PAYMENT_PROVIDER_NOT_CONFIGURED"
    );
  }

  const [organization, plan, existing] = await Promise.all([
    prisma.organization.findUnique({
      where: { id: params.organizationId },
      select: { id: true, name: true },
    }),
    prisma.subscriptionPlan.findFirst({
      where: { id: params.planId, isActive: true, isCustom: false },
    }),
    prisma.organizationSubscription.findFirst({
      where: {
        organizationId: params.organizationId,
        status: { in: [...ACCESS_STATUSES, "UNPAID"] },
      },
      include: { subscriptionPlan: true },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  if (!organization || !plan) throw new AppError("Organization or plan not found", 404);

  if (existing?.status === "UNPAID" && existing.providerSubscriptionId) {
    if (
      existing.provider === "RAZORPAY" &&
      existing.subscriptionPlanId === plan.id &&
      existing.cycle === params.cycle
    ) {
      const metadata =
        existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
          ? (existing.metadata as Record<string, Prisma.JsonValue>)
          : {};
      return {
        subscription: existing,
        checkoutUrl: typeof metadata.checkoutUrl === "string" ? metadata.checkoutUrl : null,
        changeScheduledAt: null,
      };
    }
    throw new AppError(
      "A checkout is already pending for this organization. Complete it or contact VYQORA support before selecting another plan.",
      409,
      [],
      "SUBSCRIPTION_CHECKOUT_PENDING"
    );
  }

  const gatewayPlanId = providerPlanId(plan.providerPlanIds, params.cycle);
  if (!gatewayPlanId) {
    throw new AppError(
      `The ${plan.name} ${params.cycle.toLowerCase()} recurring plan is not configured in Razorpay.`,
      503,
      [],
      "PROVIDER_PLAN_NOT_CONFIGURED"
    );
  }

  const now = new Date();
  if (existing?.status === "ACTIVE") {
    if (existing.subscriptionPlanId === plan.id && existing.cycle === params.cycle) {
      throw new AppError("This plan and billing period are already active", 409);
    }
    if (existing.provider !== "RAZORPAY" || !existing.providerSubscriptionId) {
      throw new AppError(
        "This subscription cannot be changed online. Contact VYQORA support for assistance.",
        409
      );
    }

    const updatedProviderSubscription = await scheduleRecurringPlanChange({
      providerSubscriptionId: existing.providerSubscriptionId,
      planId: gatewayPlanId,
      scheduleAt: "cycle_end",
    });
    const previousMetadata =
      existing.metadata && typeof existing.metadata === "object" && !Array.isArray(existing.metadata)
        ? (existing.metadata as Record<string, Prisma.JsonValue>)
        : {};
    const updated = await prisma.organizationSubscription.update({
      where: { id: existing.id },
      data: {
        metadata: {
          ...previousMetadata,
          pendingPlanId: plan.id,
          pendingCycle: params.cycle,
          pendingChangeAt: existing.currentPeriodEnd.toISOString(),
        } as Prisma.InputJsonValue,
        providerStatus: updatedProviderSubscription.status,
      },
    });
    await recordAuditLog({
      organizationId: params.organizationId,
      actorUserId: params.userId,
      action: "SAAS_PLAN_CHANGE_SCHEDULED",
      targetType: "OrganizationSubscription",
      targetId: updated.id,
      metadata: {
        previousPlanId: existing.subscriptionPlanId,
        planId: plan.id,
        previousCycle: existing.cycle,
        cycle: params.cycle,
        effectiveAt: existing.currentPeriodEnd.toISOString(),
      },
      ipAddress: params.ipAddress,
    });
    return {
      subscription: updated,
      checkoutUrl: null,
      changeScheduledAt: existing.currentPeriodEnd,
    };
  }

  const checkout = await createRecurringSubscription({
    planId: gatewayPlanId,
    organizationId: organization.id,
    organizationName: organization.name,
    billingEmail: params.billingEmail,
    billingPeriodEnd:
      existing?.status === "TRIALING" && existing.trialEnd && existing.trialEnd > now
        ? existing.trialEnd
        : now,
  });

  const start = existing?.currentPeriodStart ?? now;
  const end = existing?.currentPeriodEnd ?? now;
  const subscription =
    existing ??
    (await prisma.organizationSubscription.create({
      data: {
        organizationId: params.organizationId,
        subscriptionPlanId: plan.id,
        cycle: params.cycle,
        status: "UNPAID",
        currentPeriodStart: start,
        currentPeriodEnd: end,
      },
    }));

  const updated = await prisma.organizationSubscription.update({
    where: { id: subscription.id },
    data: {
      subscriptionPlanId: plan.id,
      cycle: params.cycle,
      provider: "RAZORPAY",
      providerSubscriptionId: checkout.id,
      providerCustomerId: checkout.customer_id ?? undefined,
      providerStatus: checkout.status,
      billingName: params.billingName,
      billingEmail: params.billingEmail,
      metadata: { checkoutUrl: checkout.short_url ?? null },
      ...(subscription.status !== "TRIALING" ? { status: "UNPAID" } : {}),
    },
  });

  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.userId,
    action: "SAAS_CHECKOUT_CREATED",
    targetType: "OrganizationSubscription",
    targetId: updated.id,
    metadata: {
      planId: plan.id,
      cycle: params.cycle,
      providerSubscriptionId: checkout.id,
    },
    ipAddress: params.ipAddress,
  });

  return { subscription: updated, checkoutUrl: checkout.short_url ?? null, changeScheduledAt: null };
}

export async function cancelOrganizationSubscription(params: {
  organizationId: string;
  userId: string;
  reason?: string;
  ipAddress?: string;
}) {
  const subscription = await prisma.organizationSubscription.findFirst({
    where: { organizationId: params.organizationId, status: { in: [...ACCESS_STATUSES] } },
    orderBy: { createdAt: "desc" },
  });
  if (!subscription) throw new AppError("No active subscription was found", 404);

  if (subscription.provider === "RAZORPAY" && subscription.providerSubscriptionId) {
    await cancelRecurringSubscription(subscription.providerSubscriptionId);
  }

  const updated = await prisma.organizationSubscription.update({
    where: { id: subscription.id },
    data: {
      cancelAtPeriodEnd: true,
      cancellationReason: params.reason ?? null,
      cancelledAt: new Date(),
    },
  });
  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.userId,
    action: "SAAS_SUBSCRIPTION_CANCEL_SCHEDULED",
    targetType: "OrganizationSubscription",
    targetId: subscription.id,
    metadata: { reason: params.reason ?? null },
    ipAddress: params.ipAddress,
  });
  return updated;
}

export async function reactivateOrganizationSubscription(params: {
  organizationId: string;
  userId: string;
  ipAddress?: string;
}) {
  const subscription = await prisma.organizationSubscription.findFirst({
    where: {
      organizationId: params.organizationId,
      cancelAtPeriodEnd: true,
      currentPeriodEnd: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!subscription) throw new AppError("No eligible subscription can be reactivated", 409);

  if (subscription.provider === "RAZORPAY" && subscription.providerSubscriptionId) {
    if (subscription.providerStatus !== "paused") {
      throw new AppError(
        "Razorpay does not support reversing a scheduled cancellation. Contact VYQORA support before the period ends.",
        409,
        [],
        "PROVIDER_REACTIVATION_UNAVAILABLE"
      );
    }
    await resumeRecurringSubscription(subscription.providerSubscriptionId);
  }
  const updated = await prisma.organizationSubscription.update({
    where: { id: subscription.id },
    data: { cancelAtPeriodEnd: false, cancelledAt: null, cancellationReason: null },
  });
  await recordAuditLog({
    organizationId: params.organizationId,
    actorUserId: params.userId,
    action: "SAAS_SUBSCRIPTION_REACTIVATED",
    targetType: "OrganizationSubscription",
    targetId: subscription.id,
    ipAddress: params.ipAddress,
  });
  return updated;
}

export async function getPlatformSubscriptionSummary() {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 86400000);
  const [
    organizations,
    subscriptions,
    failedPayments,
    plans,
    branches,
    members,
    staff,
    activeUsers,
    dailyActiveOrganizations,
    monthlyActiveOrganizations,
    whatsappMessages,
    aiUsage,
    paidPayments,
    onboardingIncomplete,
    featureUsage,
  ] = await Promise.all([
    prisma.organization.count({ where: { deletedAt: null } }),
    prisma.organizationSubscription.findMany({
      where: { organization: { is: { deletedAt: null } } },
      orderBy: { createdAt: "desc" },
      include: { subscriptionPlan: true },
    }),
    prisma.saaSPayment.count({ where: { status: "FAILED" } }),
    prisma.subscriptionPlan.findMany({ where: { isActive: true } }),
    prisma.branch.count({ where: { deletedAt: null, organization: { is: { deletedAt: null } } } }),
    prisma.member.count({
      where: { deletedAt: null, status: "ACTIVE", organization: { is: { deletedAt: null } } },
    }),
    prisma.staff.count({ where: { isActive: true, organization: { is: { deletedAt: null } } } }),
    prisma.user.count({
      where: { status: "ACTIVE", deletedAt: null, organization: { is: { deletedAt: null } } },
    }),
    prisma.user.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        lastLoginAt: { gte: new Date(now.getTime() - 86400000) },
        organization: { is: { deletedAt: null } },
      },
      select: { organizationId: true },
      distinct: ["organizationId"],
    }),
    prisma.user.findMany({
      where: {
        deletedAt: null,
        status: "ACTIVE",
        lastLoginAt: { gte: thirtyDaysAgo },
        organization: { is: { deletedAt: null } },
      },
      select: { organizationId: true },
      distinct: ["organizationId"],
    }),
    prisma.whatsAppMessage.count({
      where: {
        createdAt: { gte: thirtyDaysAgo },
        organization: { is: { deletedAt: null } },
      },
    }),
    prisma.aIUsageLog.aggregate({
      where: {
        createdAt: { gte: thirtyDaysAgo },
        organization: { is: { deletedAt: null } },
      },
      _count: { _all: true },
      _sum: { totalTokens: true },
    }),
    prisma.saaSPayment.aggregate({
      where: { status: "PAID" },
      _count: { _all: true },
      _sum: { amountPaise: true },
    }),
    prisma.organization.count({
      where: { deletedAt: null, onboardingCompleted: false },
    }),
    prisma.saaSUsageLog.groupBy({
      by: ["featureCode"],
      where: {
        createdAt: { gte: thirtyDaysAgo },
        organization: { is: { deletedAt: null } },
      },
      _sum: { usageCount: true },
      orderBy: { _sum: { usageCount: "desc" } },
      take: 8,
    }),
  ]);
  const seenOrganizations = new Set<string>();
  const currentSubscriptions = subscriptions.filter((subscription) => {
    if (seenOrganizations.has(subscription.organizationId)) return false;
    seenOrganizations.add(subscription.organizationId);
    return true;
  });
  const active = currentSubscriptions.filter((s) => s.status === "ACTIVE" && s.currentPeriodEnd > now);
  const trials = currentSubscriptions.filter(
    (s) => s.status === "TRIALING" && (s.trialEnd ?? s.currentPeriodEnd) > now
  );
  const expired = currentSubscriptions.filter(
    (s) =>
      s.status === "EXPIRED" ||
      (s.status === "TRIALING" && (s.trialEnd ?? s.currentPeriodEnd) <= now) ||
      (s.status === "ACTIVE" && s.currentPeriodEnd <= now)
  );
  const cancelled = currentSubscriptions.filter((s) => s.status === "CANCELLED");
  const monthlyRevenueInr = active.reduce((sum, s) => {
    const price = Number(s.cycle === "ANNUAL" ? s.subscriptionPlan.annualPriceInr : s.subscriptionPlan.monthlyPriceInr);
    return sum + (s.cycle === "ANNUAL" ? price / 12 : price);
  }, 0);
  const activeLastMonth = active.filter((s) => s.createdAt < thirtyDaysAgo).length;
  const cancelledLastMonth = cancelled.filter(
    (s) => s.cancelledAt && s.cancelledAt >= thirtyDaysAgo
  ).length;

  return {
    registeredOrganizations: organizations,
    activeSubscriptions: active.length,
    trialOrganizations: trials.length,
    expiredSubscriptions: expired.length,
    cancelledSubscriptions: cancelled.length,
    mrrInr: Math.round(monthlyRevenueInr),
    arrInr: Math.round(monthlyRevenueInr * 12),
    failedPayments,
    collectedRevenueInr: Math.round((paidPayments._sum.amountPaise ?? 0) / 100),
    successfulPayments: paidPayments._count._all,
    churnRate: activeLastMonth + cancelledLastMonth
      ? Number((cancelledLastMonth / (activeLastMonth + cancelledLastMonth) * 100).toFixed(1))
      : 0,
    usage: {
      branches,
      activeMembers: members,
      activeStaff: staff,
      activeUserAccounts: activeUsers,
      dailyActiveOrganizations: dailyActiveOrganizations.length,
      monthlyActiveOrganizations: monthlyActiveOrganizations.length,
      whatsappMessagesLast30Days: whatsappMessages,
      aiRequestsLast30Days: aiUsage._count._all,
      aiTokensLast30Days: aiUsage._sum.totalTokens ?? 0,
      onboardingIncomplete,
      featureAdoption: featureUsage.map((entry) => ({
        featureCode: entry.featureCode,
        usageCount: entry._sum.usageCount ?? 0,
      })),
    },
    planDistribution: plans.map((plan) => ({
      planId: plan.id,
      planName: plan.name,
      organizations: currentSubscriptions.filter(
        (s) =>
          s.subscriptionPlanId === plan.id &&
          ((s.status === "ACTIVE" && s.currentPeriodEnd > now) ||
            (s.status === "TRIALING" && (s.trialEnd ?? s.currentPeriodEnd) > now) ||
            (s.status === "GRACE" && (s.gracePeriodEnd ?? s.currentPeriodEnd) > now))
      ).length,
    })),
  };
}

export async function processRazorpayWebhook(params: {
  eventId: string;
  signature: string;
  rawBody: Buffer;
}) {
  const { verifyRazorpayWebhookSignature } = await import("./razorpay.provider.js");
  if (!verifyRazorpayWebhookSignature(params.rawBody, params.signature)) {
    throw new AppError("Invalid Razorpay webhook signature", 401, [], "INVALID_WEBHOOK_SIGNATURE");
  }

  let event: {
    event?: string;
    payload?: {
      subscription?: { entity?: Record<string, unknown> };
      payment?: { entity?: Record<string, unknown> };
    };
  };
  try {
    event = JSON.parse(params.rawBody.toString("utf8")) as typeof event;
  } catch {
    throw new AppError("Malformed Razorpay webhook payload", 400);
  }
  if (!event.event) throw new AppError("Razorpay webhook event type is missing", 400);

  const subEntity = event.payload?.subscription?.entity ?? {};
  const paymentEntity = event.payload?.payment?.entity ?? {};
  const providerSubscriptionId =
    (typeof subEntity.id === "string" ? subEntity.id : null) ??
    (typeof paymentEntity.subscription_id === "string" ? paymentEntity.subscription_id : null);
  if (!providerSubscriptionId) {
    return { duplicate: false, ignored: true, reason: "No subscription reference in event" };
  }

  const eventHash = (await import("node:crypto")).createHash("sha256").update(params.rawBody).digest("hex");
  try {
    await prisma.$transaction(async (tx) => {
      const subscription = await tx.organizationSubscription.findFirst({
        where: { provider: "RAZORPAY", providerSubscriptionId },
        include: { subscriptionPlan: true },
      });
      if (!subscription) throw new AppError("Subscription reference not found", 404);

      await tx.subscriptionWebhookEvent.create({
        data: {
          provider: "RAZORPAY",
          eventId: params.eventId,
          eventType: event.event!,
          payloadHash: eventHash,
        },
      });

      const periodStart =
        typeof subEntity.current_start === "number" ? new Date(subEntity.current_start * 1000) : new Date();
      const periodEnd =
        typeof subEntity.current_end === "number"
          ? new Date(subEntity.current_end * 1000)
          : subscription.currentPeriodEnd;

      if (event.event === "subscription.activated") {
        await tx.organizationSubscription.update({
          where: { id: subscription.id },
          data: {
            providerStatus: typeof subEntity.status === "string" ? subEntity.status : "authenticated",
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
          },
        });
      } else if (event.event === "subscription.resumed") {
        await tx.organizationSubscription.update({
          where: { id: subscription.id },
          data: {
            status: subscription.currentPeriodEnd > new Date() ? "ACTIVE" : "UNPAID",
            providerStatus: typeof subEntity.status === "string" ? subEntity.status : "active",
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
            nextBillingAt: periodEnd,
          },
        });
      } else if (event.event === "subscription.charged") {
        const captured =
          paymentEntity.status === "captured" || paymentEntity.captured === true;
        if (captured) {
          const subscriptionMetadata =
            subscription.metadata &&
            typeof subscription.metadata === "object" &&
            !Array.isArray(subscription.metadata)
              ? (subscription.metadata as Record<string, Prisma.JsonValue>)
              : {};
          const pendingPlanId =
            typeof subscriptionMetadata.pendingPlanId === "string"
              ? subscriptionMetadata.pendingPlanId
              : null;
          const pendingCycle =
            subscriptionMetadata.pendingCycle === "MONTHLY" ||
            subscriptionMetadata.pendingCycle === "ANNUAL"
              ? subscriptionMetadata.pendingCycle
              : null;
          const remainingMetadata = { ...subscriptionMetadata };
          delete remainingMetadata.pendingPlanId;
          delete remainingMetadata.pendingCycle;
          delete remainingMetadata.pendingChangeAt;
          const amount = typeof paymentEntity.amount === "number" ? paymentEntity.amount : 0;
          const invoice = await tx.saaSInvoice.create({
            data: {
              organizationId: subscription.organizationId,
              subscriptionId: subscription.id,
              subscriptionPlanId: pendingPlanId ?? subscription.subscriptionPlanId,
              invoiceNumber: `FB-${Date.now()}-${params.eventId.replace(/[^a-zA-Z0-9]/g, "").slice(-8)}`,
              status: "PAID",
              subtotalPaise: amount,
              totalPaise: amount,
              periodStart,
              periodEnd,
              paidAt: new Date(),
              provider: "RAZORPAY",
              providerPaymentId: typeof paymentEntity.id === "string" ? paymentEntity.id : null,
            },
          });
          await tx.saaSPayment.create({
            data: {
              organizationId: subscription.organizationId,
              subscriptionId: subscription.id,
              invoiceId: invoice.id,
              provider: "RAZORPAY",
              providerPaymentId: typeof paymentEntity.id === "string" ? paymentEntity.id : null,
              providerEventId: params.eventId,
              amountPaise: amount,
              status: "PAID",
              method: typeof paymentEntity.method === "string" ? paymentEntity.method : null,
              paidAt: new Date(),
            },
          });
          const effectivePlan = pendingPlanId
            ? await tx.subscriptionPlan.findUnique({
                where: { id: pendingPlanId },
                select: { name: true, creditsIncluded: true },
              })
            : subscription.subscriptionPlan;
          if (!effectivePlan) {
            throw new AppError("Scheduled subscription plan is no longer available", 409);
          }
          const paymentReference =
            typeof paymentEntity.id === "string" ? paymentEntity.id : params.eventId;
          await allocateSubscriptionCredits(tx, {
            organizationId: subscription.organizationId,
            amount: effectivePlan.creditsIncluded,
            idempotencyKey: `saas-cycle:${subscription.id}:${paymentReference}`,
            reason: `${effectivePlan.name} plan credits for paid subscription cycle`,
            expiresAt: periodEnd > new Date() ? periodEnd : null,
          });
          await tx.organizationSubscription.update({
            where: { id: subscription.id },
            data: {
              ...(pendingPlanId ? { subscriptionPlanId: pendingPlanId } : {}),
              ...(pendingCycle ? { cycle: pendingCycle } : {}),
              status: "ACTIVE",
              providerStatus: typeof subEntity.status === "string" ? subEntity.status : "active",
              currentPeriodStart: periodStart,
              currentPeriodEnd: periodEnd,
              nextBillingAt: periodEnd,
              metadata: remainingMetadata as Prisma.InputJsonValue,
            },
          });
        }
      } else if (event.event === "payment.failed" || event.event === "subscription.halted") {
        const gracePeriodEnd = new Date(Date.now() + env.SAAS_GRACE_PERIOD_DAYS * 86400000);
        if (event.event === "payment.failed") {
          await tx.saaSPayment.create({
            data: {
              organizationId: subscription.organizationId,
              subscriptionId: subscription.id,
              provider: "RAZORPAY",
              providerPaymentId: typeof paymentEntity.id === "string" ? paymentEntity.id : null,
              providerEventId: params.eventId,
              amountPaise: typeof paymentEntity.amount === "number" ? paymentEntity.amount : 0,
              status: "FAILED",
              failureCode: typeof paymentEntity.error_code === "string" ? paymentEntity.error_code : null,
              failureReason: typeof paymentEntity.error_description === "string" ? paymentEntity.error_description : null,
            },
          });
        }
        await tx.organizationSubscription.update({
          where: { id: subscription.id },
          data: { status: "GRACE", gracePeriodEnd, providerStatus: "halted" },
        });
      } else if (event.event === "subscription.cancelled") {
        await tx.organizationSubscription.update({
          where: { id: subscription.id },
          data: {
            status: "CANCELLED",
            cancelledAt: new Date(),
            cancelAtPeriodEnd: false,
            providerStatus: typeof subEntity.status === "string" ? subEntity.status : "cancelled",
          },
        });
      }

      await tx.subscriptionWebhookEvent.update({
        where: { provider_eventId: { provider: "RAZORPAY", eventId: params.eventId } },
        data: { processedAt: new Date(), result: { status: "processed" } },
      });
    });
    return { duplicate: false, ignored: false };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { duplicate: true, ignored: false };
    }
    throw error;
  }
}
