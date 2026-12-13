import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { emailService } from "../../services/email.service";
import { logger } from "../../utils/logger";

type NoticeKind =
  | "TRIAL_ENDING"
  | "TRIAL_EXPIRED"
  | "RENEWAL_UPCOMING"
  | "PAYMENT_SUCCEEDED"
  | "PAYMENT_FAILED"
  | "GRACE_PERIOD"
  | "SUBSCRIPTION_CANCELLED"
  | "SUBSCRIPTION_REACTIVATED";

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}

function noticeContent(kind: NoticeKind, planName: string, date?: Date) {
  const dateText = date
    ? date.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : "";
  const messages: Record<NoticeKind, { subject: string; body: string }> = {
    TRIAL_ENDING: {
      subject: "Your FitBoat trial is ending soon",
      body: `Your ${planName} trial ends on ${dateText}. Review your plan and billing details in FitBoat Subscription & Billing.`,
    },
    TRIAL_EXPIRED: {
      subject: "Your FitBoat trial has ended",
      body: `Your ${planName} trial has ended. Choose a subscription plan in FitBoat to restore access.`,
    },
    RENEWAL_UPCOMING: {
      subject: "Your FitBoat subscription renews soon",
      body: `Your ${planName} subscription is scheduled to renew on ${dateText}.`,
    },
    PAYMENT_SUCCEEDED: {
      subject: "FitBoat subscription payment received",
      body: `We verified your recurring payment for the ${planName} plan. Your FitBoat invoice is available in Subscription & Billing.`,
    },
    PAYMENT_FAILED: {
      subject: "FitBoat subscription payment failed",
      body: `We could not confirm your recurring payment for the ${planName} plan. Update your payment method with the provider to avoid interruption.`,
    },
    GRACE_PERIOD: {
      subject: "Your FitBoat grace period is ending",
      body: `Your ${planName} subscription is in its payment grace period through ${dateText}. Resolve the payment issue to avoid account suspension.`,
    },
    SUBSCRIPTION_CANCELLED: {
      subject: "Your FitBoat subscription was cancelled",
      body: `Your ${planName} subscription has been cancelled.`,
    },
    SUBSCRIPTION_REACTIVATED: {
      subject: "Your FitBoat subscription is active again",
      body: `Your ${planName} subscription has been reactivated.`,
    },
  };
  return messages[kind];
}

export async function sendSubscriptionNotice(params: {
  subscriptionId: string;
  kind: NoticeKind;
  uniqueKey: string;
  effectiveAt?: Date;
}) {
  const subscription = await prisma.organizationSubscription.findUnique({
    where: { id: params.subscriptionId },
    include: {
      organization: { select: { id: true, name: true, email: true } },
      subscriptionPlan: { select: { name: true } },
    },
  });
  if (!subscription) return false;
  const email = subscription.billingEmail || subscription.organization.email;
  const notice = noticeContent(params.kind, subscription.subscriptionPlan.name, params.effectiveAt);
  const organizationName = escapeHtml(subscription.organization.name);
  const body = escapeHtml(notice.body);
  const eventId = `${subscription.id}:${params.kind}:${params.uniqueKey}`;

  const existing = await prisma.subscriptionWebhookEvent.findUnique({
    where: { provider_eventId: { provider: "SYSTEM", eventId } },
  });
  if (existing?.processedAt) return true;
  if (existing && Date.now() - existing.createdAt.getTime() < 5 * 60 * 1000) return false;
  if (!existing) {
    try {
      await prisma.subscriptionWebhookEvent.create({
        data: {
          provider: "SYSTEM",
          eventId,
          eventType: params.kind,
          payloadHash: eventId,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return false;
      throw error;
    }
  }

  const result = await emailService.sendTransactionalEmail({
    to: email,
    subject: notice.subject,
    kind: "SYSTEM_NOTIFICATION",
    organizationId: subscription.organizationId,
    text: `Hello ${subscription.organization.name},\n\n${notice.body}\n\nSign in to FitBoat to manage your subscription.`,
    html: `<p>Hello ${organizationName},</p><p>${body}</p><p>Sign in to FitBoat to manage your subscription.</p>`,
  });
  if (!result.delivered) {
    logger.warn("Subscription lifecycle email was not delivered", {
      kind: params.kind,
      organizationId: subscription.organizationId,
      error: result.error,
    });
    return false;
  }

  await prisma.subscriptionWebhookEvent.update({
    where: { provider_eventId: { provider: "SYSTEM", eventId } },
    data: { processedAt: new Date(), result: { status: "sent", messageId: result.messageId ?? null } },
  });
  return true;
}

export async function runSubscriptionLifecycleSweep() {
  const now = new Date();
  const soon = new Date(now.getTime() + 3 * 86400000);
  let processed = 0;

  const trials = await prisma.organizationSubscription.findMany({
    where: { status: "TRIALING", trialEnd: { not: null, lte: soon } },
    select: { id: true, trialEnd: true, status: true },
  });
  for (const subscription of trials) {
    if (!subscription.trialEnd) continue;
    if (subscription.trialEnd <= now) {
      await prisma.organizationSubscription.updateMany({
        where: { id: subscription.id, status: "TRIALING", trialEnd: { lte: now } },
        data: { status: "EXPIRED" },
      });
      await sendSubscriptionNotice({
        subscriptionId: subscription.id,
        kind: "TRIAL_EXPIRED",
        uniqueKey: subscription.trialEnd.toISOString(),
      });
    } else {
      await sendSubscriptionNotice({
        subscriptionId: subscription.id,
        kind: "TRIAL_ENDING",
        uniqueKey: subscription.trialEnd.toISOString(),
        effectiveAt: subscription.trialEnd,
      });
    }
    processed += 1;
  }

  const recentPayments = await prisma.saaSPayment.findMany({
    where: {
      createdAt: { gte: new Date(now.getTime() - 7 * 86400000) },
      status: { in: ["PAID", "FAILED"] },
    },
    select: { id: true, subscriptionId: true, status: true },
  });
  for (const payment of recentPayments) {
    await sendSubscriptionNotice({
      subscriptionId: payment.subscriptionId,
      kind: payment.status === "PAID" ? "PAYMENT_SUCCEEDED" : "PAYMENT_FAILED",
      uniqueKey: payment.id,
    });
    processed += 1;
  }

  const recentlyCancelled = await prisma.organizationSubscription.findMany({
    where: {
      status: "CANCELLED",
      cancelledAt: { gte: new Date(now.getTime() - 7 * 86400000) },
    },
    select: { id: true, cancelledAt: true },
  });
  for (const subscription of recentlyCancelled) {
    await sendSubscriptionNotice({
      subscriptionId: subscription.id,
      kind: "SUBSCRIPTION_CANCELLED",
      uniqueKey: subscription.cancelledAt?.toISOString() ?? subscription.id,
    });
    processed += 1;
  }

  const renewals = await prisma.organizationSubscription.findMany({
    where: { status: "ACTIVE", nextBillingAt: { gte: now, lte: soon } },
    select: { id: true, nextBillingAt: true },
  });
  for (const subscription of renewals) {
    if (!subscription.nextBillingAt) continue;
    await sendSubscriptionNotice({
      subscriptionId: subscription.id,
      kind: "RENEWAL_UPCOMING",
      uniqueKey: subscription.nextBillingAt.toISOString(),
      effectiveAt: subscription.nextBillingAt,
    });
    processed += 1;
  }

  const failedRenewals = await prisma.organizationSubscription.findMany({
    where: {
      status: "ACTIVE",
      nextBillingAt: { lte: now },
      provider: { not: "NONE" },
    },
    select: { id: true, nextBillingAt: true },
  });
  for (const subscription of failedRenewals) {
    const gracePeriodEnd = new Date(now.getTime() + env.SAAS_GRACE_PERIOD_DAYS * 86400000);
    const updated = await prisma.organizationSubscription.updateMany({
      where: { id: subscription.id, status: "ACTIVE", nextBillingAt: { lte: now } },
      data: { status: "GRACE", gracePeriodEnd },
    });
    if (updated.count) {
      await sendSubscriptionNotice({
        subscriptionId: subscription.id,
        kind: "PAYMENT_FAILED",
        uniqueKey: subscription.nextBillingAt?.toISOString() ?? now.toISOString(),
      });
    }
    processed += updated.count;
  }

  const gracePeriods = await prisma.organizationSubscription.findMany({
    where: { status: "GRACE", gracePeriodEnd: { not: null } },
    select: { id: true, organizationId: true, gracePeriodEnd: true, status: true },
  });
  for (const subscription of gracePeriods) {
    if (!subscription.gracePeriodEnd) continue;
    if (subscription.gracePeriodEnd > now && subscription.gracePeriodEnd <= soon) {
      await sendSubscriptionNotice({
        subscriptionId: subscription.id,
        kind: "GRACE_PERIOD",
        uniqueKey: subscription.gracePeriodEnd.toISOString(),
        effectiveAt: subscription.gracePeriodEnd,
      });
    } else if (subscription.gracePeriodEnd <= now) {
      await prisma.$transaction(async (tx) => {
        await tx.organizationSubscription.updateMany({
          where: { id: subscription.id, status: "GRACE" },
          data: { status: "SUSPENDED" },
        });
        await tx.organization.updateMany({
          where: { id: subscription.organizationId, status: { not: "SUSPENDED" } },
          data: { status: "SUSPENDED" },
        });
        await tx.session.updateMany({
          where: { organizationId: subscription.organizationId, revokedAt: null },
          data: { revokedAt: now },
        });
      });
    }
    processed += 1;
  }

  const cancellations = await prisma.organizationSubscription.findMany({
    where: { cancelAtPeriodEnd: true, currentPeriodEnd: { lte: now }, status: { in: ["ACTIVE", "GRACE"] } },
    select: { id: true, currentPeriodEnd: true },
  });
  for (const subscription of cancellations) {
    const updated = await prisma.organizationSubscription.updateMany({
      where: { id: subscription.id, cancelAtPeriodEnd: true, status: { in: ["ACTIVE", "GRACE"] } },
      data: { status: "CANCELLED", cancelAtPeriodEnd: false, cancelledAt: now },
    });
    if (updated.count) {
      await sendSubscriptionNotice({
        subscriptionId: subscription.id,
        kind: "SUBSCRIPTION_CANCELLED",
        uniqueKey: subscription.currentPeriodEnd.toISOString(),
      });
    }
    processed += updated.count;
  }

  return { processed };
}
