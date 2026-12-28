import { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError } from "../../utils/apiResponse";

type JsonRecord = Record<string, unknown>;

function asRecord(value: Prisma.JsonValue | null | undefined): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

export async function getOrganizationEntitlements(organizationId: string) {
  const subscription = await prisma.organizationSubscription.findFirst({
    where: { organizationId },
    select: {
      id: true,
      organizationId: true,
      subscriptionPlanId: true,
      status: true,
      cycle: true,
      currentPeriodStart: true,
      currentPeriodEnd: true,
      trialEnd: true,
      gracePeriodEnd: true,
      overrideLimits: true,
      subscriptionPlan: {
        select: {
          id: true,
          code: true,
          name: true,
          maxMembers: true,
          maxBranches: true,
          maxStaff: true,
          entitlements: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!subscription) {
    throw new AppError("This organization has no subscription or active trial", 402);
  }

  const now = new Date();
  const accessAllowed =
    (subscription.status === "ACTIVE" &&
      (!subscription.currentPeriodEnd || subscription.currentPeriodEnd > now)) ||
    (subscription.status === "TRIALING" &&
      Boolean(subscription.trialEnd && subscription.trialEnd > now)) ||
    (subscription.status === "GRACE" &&
      Boolean(subscription.gracePeriodEnd && subscription.gracePeriodEnd > now));

  if (!accessAllowed) {
    throw new AppError("Subscription is inactive. Choose a plan to restore access.", 402);
  }

  return {
    subscription,
    entitlements: {
      ...asRecord(subscription.subscriptionPlan.entitlements),
      ...asRecord(subscription.overrideLimits),
    },
  };
}

export function requireFeature(featureCode: string) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) throw new AppError("Authentication required", 401);

      const { entitlements } = await getOrganizationEntitlements(req.auth.organizationId);
      if (entitlements[featureCode] !== true) {
        throw new AppError(
          `This feature is not included in your plan. Upgrade to access ${featureCode}.`,
          403
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}

export function requireSubscriptionAccess() {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) throw new AppError("Authentication required", 401);
      await getOrganizationEntitlements(req.auth.organizationId);
      next();
    } catch (err) {
      next(err);
    }
  };
}

export async function assertOrganizationCapacity(
  tx: Prisma.TransactionClient,
  organizationId: string,
  limit: "maxMembers" | "maxBranches" | "maxStaff",
  additional = 1
) {
  const [organization] = await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id" FROM "organizations" WHERE "id" = ${organizationId}::uuid FOR UPDATE
  `;
  if (!organization) throw new AppError("Organization not found", 404);

  const subscription = await tx.organizationSubscription.findFirst({
    where: { organizationId },
    include: { subscriptionPlan: true },
    orderBy: { createdAt: "desc" },
  });
  if (!subscription) throw new AppError("This organization has no subscription or active trial", 402);

  const now = new Date();
  const accessAllowed =
    (subscription.status === "ACTIVE" && subscription.currentPeriodEnd > now) ||
    (subscription.status === "TRIALING" && Boolean(subscription.trialEnd && subscription.trialEnd > now)) ||
    (subscription.status === "GRACE" && Boolean(subscription.gracePeriodEnd && subscription.gracePeriodEnd > now));
  if (!accessAllowed) throw new AppError("Subscription is inactive. Choose a plan to restore access.", 402);

  const entitlements = {
    ...asRecord(subscription.subscriptionPlan.entitlements),
    ...asRecord(subscription.overrideLimits),
  };
  const override = asRecord(subscription.overrideLimits);
  const configuredLimit =
    typeof override[limit] === "number"
      ? override[limit]
      : typeof entitlements[limit] === "number"
        ? entitlements[limit]
        : subscription.subscriptionPlan[limit];

  if (configuredLimit < 0) return;

  const count =
    limit === "maxMembers"
      ? await tx.member.count({ where: { organizationId, deletedAt: null, status: "ACTIVE" } })
      : limit === "maxBranches"
        ? await tx.branch.count({ where: { organizationId, deletedAt: null } })
        : await tx.user.count({ where: { organizationId, deletedAt: null, status: "ACTIVE" } });

  if (count + additional > configuredLimit) {
    throw new AppError(
      `Your plan allows ${configuredLimit} ${limit.replace("max", "").toLowerCase()}. Upgrade your plan or contact support.`,
      403
    );
  }
}
