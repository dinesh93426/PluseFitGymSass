import crypto from "node:crypto";
import {
  OrganizationStatus,
  PlatformAdminRole,
  Prisma,
  SubscriptionCycle,
  SubscriptionStatus,
  UserStatus,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError } from "../../utils/apiResponse";
import { PlatformAdminContext } from "../../middleware/tenantContext";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import { emailService } from "../../services/email.service";
import { getCreditAccountSummary } from "./credits.service";
import QRCode from "qrcode";

type AdminMeta = { ipAddress?: string };

async function writeAudit(
  tx: Prisma.TransactionClient,
  admin: PlatformAdminContext,
  params: {
    action: string;
    targetType: string;
    targetId?: string;
    metadata?: Prisma.InputJsonValue;
    ipAddress?: string;
  }
) {
  await tx.platformAuditLog.create({
    data: {
      actorUserId: admin.userId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      metadata: params.metadata,
      ipAddress: params.ipAddress?.slice(0, 64),
    },
  });
}

function mapCounts<T extends { organizationId: string; _count: { _all: number } }>(
  rows: T[]
) {
  return new Map(rows.map((row) => [row.organizationId, row._count._all]));
}

export async function getDashboardOverview() {
  const now = new Date();
  const in30Days = new Date(now.getTime() + 30 * 86400000);
  const since180Days = new Date(now.getTime() - 180 * 86400000);

  const [
    orgByStatus,
    subCountsByStatus,
    totalBranches,
    totalMembers,
    creditTotals,
    subscriptions,
    upcomingRenewals,
    monthlySignups,
  ] = await Promise.all([
    prisma.organization.groupBy({
      by: ["status"],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
    prisma.organizationSubscription.groupBy({
      by: ["status"],
      where: { status: { in: ["TRIALING", "EXPIRED"] } },
      _count: { _all: true },
    }),
    prisma.branch.count({ where: { deletedAt: null } }),
    prisma.member.count({ where: { deletedAt: null } }),
    prisma.organizationCreditAccount.aggregate({
      _sum: { totalAllocated: true, totalConsumed: true, balance: true },
    }),
    prisma.organizationSubscription.findMany({
      where: { status: { in: ["ACTIVE", "GRACE"] } },
      select: {
        cycle: true,
        subscriptionPlan: { select: { monthlyPriceInr: true, annualPriceInr: true } },
      },
    }),
    prisma.organizationSubscription.findMany({
      where: {
        status: { in: ["ACTIVE", "TRIALING", "GRACE"] },
        nextBillingAt: { gte: now, lte: in30Days },
      },
      select: {
        status: true,
        nextBillingAt: true,
        organization: { select: { id: true, name: true } },
        subscriptionPlan: { select: { name: true } },
      },
      orderBy: { nextBillingAt: "asc" },
      take: 10,
    }),
    prisma.$queryRaw<Array<{ month: string; count: bigint }>>`
      SELECT to_char(date_trunc('month', "createdAt"), 'YYYY-MM') AS month,
             COUNT(*)::bigint AS count
      FROM "organizations"
      WHERE "deletedAt" IS NULL AND "createdAt" >= ${since180Days}
      GROUP BY date_trunc('month', "createdAt")
      ORDER BY date_trunc('month', "createdAt") ASC
    `,
  ]);

  let totalOrganizations = 0;
  let activeOrganizations = 0;
  let suspendedOrganizations = 0;
  for (const row of orgByStatus) {
    totalOrganizations += row._count._all;
    if (row.status === "ACTIVE") activeOrganizations = row._count._all;
    if (row.status === "SUSPENDED") suspendedOrganizations = row._count._all;
  }

  let trialSubscriptions = 0;
  let expiredSubscriptions = 0;
  for (const row of subCountsByStatus) {
    if (row.status === "TRIALING") trialSubscriptions = row._count._all;
    if (row.status === "EXPIRED") expiredSubscriptions = row._count._all;
  }

  const mrrInr = subscriptions.reduce((sum, subscription) => {
    const monthlyPrice =
      subscription.cycle === "ANNUAL"
        ? Number(subscription.subscriptionPlan.annualPriceInr) / 12
        : Number(subscription.subscriptionPlan.monthlyPriceInr);
    return sum + monthlyPrice;
  }, 0);

  return {
    organizations: {
      total: totalOrganizations,
      active: activeOrganizations,
      suspended: suspendedOrganizations,
      trials: trialSubscriptions,
      expiredSubscriptions,
    },
    branches: { total: totalBranches },
    members: { total: totalMembers },
    credits: {
      allocated: creditTotals._sum.totalAllocated ?? 0,
      consumed: creditTotals._sum.totalConsumed ?? 0,
      available: creditTotals._sum.balance ?? 0,
    },
    revenue: {
      mrrInr: Math.round(mrrInr * 100) / 100,
      arrInr: Math.round(mrrInr * 1200) / 100,
    },
    upcomingRenewals: upcomingRenewals.map((subscription) => ({
      organizationId: subscription.organization.id,
      organizationName: subscription.organization.name,
      planName: subscription.subscriptionPlan.name,
      status: subscription.status,
      renewalAt: subscription.nextBillingAt,
    })),
    organizationGrowth: monthlySignups.map((row) => ({
      month: row.month,
      count: Number(row.count),
    })),
  };
}

export async function getMaintenanceSettings() {
  const setting = await prisma.platformSetting.findUnique({ where: { key: "maintenance_mode" } });
  const value =
    setting?.valueJson && typeof setting.valueJson === "object" && !Array.isArray(setting.valueJson)
      ? setting.valueJson
      : {};
  return {
    enabled: value.enabled === true,
    message:
      typeof value.message === "string"
        ? value.message
        : "VYQORA is undergoing scheduled maintenance. Please check back shortly.",
  };
}

export async function updateMaintenanceSettings(
  admin: PlatformAdminContext,
  input: { enabled: boolean; message: string },
  meta: AdminMeta
) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.platformSetting.upsert({
      where: { key: "maintenance_mode" },
      create: {
        key: "maintenance_mode",
        valueJson: input as Prisma.InputJsonValue,
        updatedByUserId: admin.userId,
      },
      update: {
        valueJson: input as Prisma.InputJsonValue,
        updatedByUserId: admin.userId,
      },
    });
    await writeAudit(tx, admin, {
      action: input.enabled ? "MAINTENANCE_MODE_ENABLED" : "MAINTENANCE_MODE_DISABLED",
      targetType: "PlatformSetting",
      targetId: "maintenance_mode",
      metadata: input,
      ipAddress: meta.ipAddress,
    });
    return updated.valueJson;
  });
}

export async function getRevenueOverview() {
  const now = new Date();
  const periodStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11, 1));
  const [collectionTotals, collectionMonths, failedPayments, subscriptions] = await Promise.all([
    prisma.saaSInvoice.aggregate({
      where: { status: "PAID", paidAt: { gte: periodStart, lte: now } },
      _sum: { totalPaise: true },
      _count: { _all: true },
    }),
    prisma.$queryRaw<Array<{ month: string; totalPaise: bigint; invoices: bigint }>>`
      SELECT to_char(date_trunc('month', "paidAt"), 'YYYY-MM') AS month,
             COALESCE(SUM("totalPaise"), 0)::bigint AS "totalPaise",
             COUNT(*)::bigint AS invoices
      FROM "saas_invoices"
      WHERE "status" = 'PAID' AND "paidAt" >= ${periodStart} AND "paidAt" <= ${now}
      GROUP BY date_trunc('month', "paidAt")
      ORDER BY date_trunc('month', "paidAt") ASC
    `,
    prisma.saaSPayment.count({ where: { status: "FAILED", createdAt: { gte: periodStart, lte: now } } }),
    prisma.organizationSubscription.findMany({
      where: { status: { in: ["ACTIVE", "GRACE"] } },
      include: { subscriptionPlan: { select: { monthlyPriceInr: true, annualPriceInr: true } } },
    }),
  ]);
  const mrrInr = subscriptions.reduce((sum, subscription) => {
    const monthlyPrice =
      subscription.cycle === "ANNUAL"
        ? Number(subscription.subscriptionPlan.annualPriceInr) / 12
        : Number(subscription.subscriptionPlan.monthlyPriceInr);
    return sum + monthlyPrice;
  }, 0);
  const monthly = new Map<string, { totalPaise: number; invoices: number }>();
  for (let offset = 0; offset < 12; offset += 1) {
    const monthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 11 + offset, 1));
    monthly.set(monthDate.toISOString().slice(0, 7), { totalPaise: 0, invoices: 0 });
  }
  for (const monthGroup of collectionMonths) {
    const month = monthGroup.month;
    const item = monthly.get(month);
    if (!item) continue;
    item.totalPaise = Number(monthGroup.totalPaise);
    item.invoices = Number(monthGroup.invoices);
  }
  return {
    mrrInr: Math.round(mrrInr * 100) / 100,
    arrInr: Math.round(mrrInr * 1200) / 100,
    activeSubscriptions: subscriptions.length,
    paidInvoices: collectionTotals._count._all,
    failedPayments,
    collectedPaise: collectionTotals._sum.totalPaise ?? 0,
    monthlyCollections: Array.from(monthly, ([month, values]) => ({ month, ...values })),
  };
}

export async function listOrganizations(params: {
  page: number;
  limit: number;
  search?: string;
  status?: OrganizationStatus;
}) {
  const where: Prisma.OrganizationWhereInput = {
    deletedAt: null,
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" } },
            { slug: { contains: params.search, mode: "insensitive" } },
            { email: { contains: params.search, mode: "insensitive" } },
            { phone: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
    ...(params.status ? { status: params.status } : {}),
  };

  const [total, organizations] = await Promise.all([
    prisma.organization.count({ where }),
    prisma.organization.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        city: true,
        state: true,
        status: true,
        createdAt: true,
      },
    }),
  ]);

  const organizationIds = organizations.map((organization) => organization.id);
  if (!organizationIds.length) {
    return { items: [], pagination: { page: params.page, limit: params.limit, total, totalPages: 0 } };
  }

  const [branchCounts, memberCounts, owners, subscriptions, creditAccounts] = await Promise.all([
    prisma.branch.groupBy({
      by: ["organizationId"],
      where: { organizationId: { in: organizationIds }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.member.groupBy({
      by: ["organizationId"],
      where: { organizationId: { in: organizationIds }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.user.findMany({
      where: {
        organizationId: { in: organizationIds },
        deletedAt: null,
        userRoles: { some: { role: { slug: "GYM_OWNER" } } },
      },
      select: { organizationId: true, fullName: true, email: true, phone: true },
      orderBy: { createdAt: "asc" },
    }),
    prisma.organizationSubscription.findMany({
      where: { organizationId: { in: organizationIds } },
      include: { subscriptionPlan: { select: { name: true, code: true } } },
      orderBy: { createdAt: "desc" },
    }),
    prisma.organizationCreditAccount.findMany({
      where: { organizationId: { in: organizationIds } },
      select: { organizationId: true, balance: true, totalAllocated: true, totalConsumed: true },
    }),
  ]);

  const branchCountMap = mapCounts(branchCounts);
  const memberCountMap = mapCounts(memberCounts);
  const ownerMap = new Map<string, (typeof owners)[number]>();
  for (const owner of owners) {
    if (owner.organizationId && !ownerMap.has(owner.organizationId)) {
      ownerMap.set(owner.organizationId, owner);
    }
  }
  const subscriptionMap = new Map<string, (typeof subscriptions)[number]>();
  for (const subscription of subscriptions) {
    if (!subscriptionMap.has(subscription.organizationId)) {
      subscriptionMap.set(subscription.organizationId, subscription);
    }
  }
  const creditMap = new Map(creditAccounts.map((account) => [account.organizationId, account]));

  return {
    items: organizations.map((organization) => {
      const owner = ownerMap.get(organization.id);
      const subscription = subscriptionMap.get(organization.id);
      return {
        ...organization,
        owner: owner ? { fullName: owner.fullName, email: owner.email, phone: owner.phone } : null,
        branchCount: branchCountMap.get(organization.id) ?? 0,
        memberCount: memberCountMap.get(organization.id) ?? 0,
        subscription: subscription
          ? {
              planName: subscription.subscriptionPlan.name,
              planCode: subscription.subscriptionPlan.code,
              status: subscription.status,
              cycle: subscription.cycle,
              renewalAt: subscription.nextBillingAt,
            }
          : null,
        credits: creditMap.get(organization.id) ?? {
          balance: 0,
          totalAllocated: 0,
          totalConsumed: 0,
        },
      };
    }),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.ceil(total / params.limit),
    },
  };
}

export async function getOrganizationDetail(organizationId: string) {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId, deletedAt: null },
    include: {
      branches: { where: { deletedAt: null }, orderBy: { createdAt: "asc" } },
      users: {
        where: { deletedAt: null },
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          alternatePhone: true,
          emailVerifiedAt: true,
          status: true,
          createdAt: true,
          role: { select: { name: true, slug: true } },
          userRoles: { select: { role: { select: { name: true, slug: true } } } },
        },
        orderBy: { createdAt: "asc" },
      },
      subscriptions: {
        include: { subscriptionPlan: true },
        orderBy: { createdAt: "desc" },
      },
    },
  });
  if (!organization) throw new AppError("Gym organization not found", 404);

  const [branchCounts, memberCount, staffCount, creditSummary, recentActivity, invoices, payments] =
    await Promise.all([
      prisma.member.groupBy({
        by: ["branchId"],
        where: { organizationId, deletedAt: null },
        _count: { _all: true },
      }),
      prisma.member.count({ where: { organizationId, deletedAt: null } }),
      prisma.user.count({
        where: {
          organizationId,
          deletedAt: null,
          userRoles: { none: { role: { slug: "GYM_OWNER" } } },
        },
      }),
      getCreditAccountSummary(organizationId),
      prisma.auditLog.findMany({
        where: { organizationId },
        select: { id: true, actorUserId: true, action: true, targetType: true, targetId: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.saaSInvoice.findMany({
        where: { organizationId },
        select: { id: true, invoiceNumber: true, status: true, totalPaise: true, currency: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
      prisma.saaSPayment.findMany({
        where: { organizationId },
        select: { id: true, providerPaymentId: true, amountPaise: true, currency: true, status: true, paidAt: true, createdAt: true },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ]);

  const branchMemberCount = new Map(branchCounts.map((row) => [row.branchId, row._count._all]));
  const latestSubscription = organization.subscriptions[0] ?? null;
  const branches = organization.branches.map((branch) => ({
    ...branch,
    memberCount: branchMemberCount.get(branch.id) ?? 0,
  }));
  const staffAccounts = organization.users.map((user) => ({
    ...user,
    roles: [
      ...(user.role ? [user.role] : []),
      ...user.userRoles.map((item) => item.role),
    ],
  }));
  const ownerAccount = staffAccounts.find((user) =>
    user.roles.some((role) => role.slug === SYSTEM_ROLE_SLUGS.GYM_OWNER)
  );

  return {
    organization: {
      id: organization.id,
      name: organization.name,
      legalName: organization.legalName,
      businessType: organization.businessType,
      slug: organization.slug,
      email: organization.email,
      phone: organization.phone,
      alternatePhone: organization.alternatePhone,
      website: organization.website,
      address: organization.address,
      city: organization.city,
      state: organization.state,
      country: organization.country,
      postalCode: organization.postalCode,
      gstin: organization.gstin,
      businessDescription: organization.tagline,
      logoUrl: organization.logoUrl,
      status: organization.status,
      suspendedReason: organization.suspendedReason,
      suspendedAt: organization.suspendedAt,
      createdAt: organization.createdAt,
      onboardingCompleted: organization.onboardingCompleted,
    },
    owner: ownerAccount
      ? {
          id: ownerAccount.id,
          fullName: ownerAccount.fullName,
          email: ownerAccount.email,
          phone: ownerAccount.phone,
          alternatePhone: ownerAccount.alternatePhone,
          emailVerifiedAt: ownerAccount.emailVerifiedAt,
        }
      : null,
    branches,
    staffAccounts,
    memberCount,
    staffCount,
    subscription: latestSubscription,
    subscriptionHistory: organization.subscriptions,
    credits: creditSummary,
    activity: recentActivity,
    invoices,
    paymentHistory: payments,
  };
}

export async function changeOrganizationStatus(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { status: OrganizationStatus; reason: string },
  meta: AdminMeta
) {
  const updated = await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!organization) throw new AppError("Gym organization not found", 404);

    const result = await tx.organization.update({
      where: { id: organization.id },
      data: {
        status: input.status,
        suspendedAt: input.status === "SUSPENDED" ? new Date() : null,
        suspendedReason: input.status === "SUSPENDED" ? input.reason : null,
      },
      select: { id: true, status: true, suspendedAt: true, suspendedReason: true },
    });
    await writeAudit(tx, admin, {
      action: input.status === "SUSPENDED" ? "ORGANIZATION_SUSPENDED" : "ORGANIZATION_REACTIVATED",
      targetType: "Organization",
      targetId: organization.id,
      metadata: { previousStatus: organization.status, nextStatus: input.status, reason: input.reason },
      ipAddress: meta.ipAddress,
    });
    return result;
  });
  return updated;
}

export async function listBranches(params: {
  page: number;
  limit: number;
  search?: string;
  organizationId?: string;
}) {
  const where: Prisma.BranchWhereInput = {
    deletedAt: null,
    ...(params.organizationId ? { organizationId: params.organizationId } : {}),
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" } },
            { city: { contains: params.search, mode: "insensitive" } },
            { code: { contains: params.search, mode: "insensitive" } },
            { organization: { name: { contains: params.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
  const [total, branches] = await Promise.all([
    prisma.branch.count({ where }),
    prisma.branch.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      include: {
        organization: {
          select: {
            id: true,
            name: true,
            subscriptions: {
            include: {
              subscriptionPlan: { select: { maxBranches: true } },
            },
              orderBy: { createdAt: "desc" },
              take: 1,
            },
          },
        },
        _count: { select: { members: true } },
      },
    }),
  ]);
  const organizationIds = Array.from(new Set(branches.map((branch) => branch.organizationId)));
  const [organizationBranchCounts, branchMemberCounts, subscriptions] = await Promise.all([
    prisma.branch.groupBy({
      by: ["organizationId"],
      where: { organizationId: { in: organizationIds }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.member.groupBy({
      by: ["branchId"],
      where: { organizationId: { in: organizationIds }, deletedAt: null },
      _count: { _all: true },
    }),
    prisma.organizationSubscription.findMany({
      where: { organizationId: { in: organizationIds } },
      include: { subscriptionPlan: { select: { maxBranches: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);
  const branchCountMap = mapCounts(organizationBranchCounts);
  const memberCountMap = new Map(branchMemberCounts.map((row) => [row.branchId, row._count._all]));
  const subscriptionMap = new Map<string, (typeof subscriptions)[number]>();
  for (const subscription of subscriptions) {
    if (!subscriptionMap.has(subscription.organizationId)) {
      subscriptionMap.set(subscription.organizationId, subscription);
    }
  }

  return {
    items: branches.map((branch) => {
      const subscription = subscriptionMap.get(branch.organizationId);
      const overrides =
        subscription?.overrideLimits && typeof subscription.overrideLimits === "object"
          ? (subscription.overrideLimits as Record<string, unknown>)
          : {};
      const overrideLimit = overrides.maxBranches;
      return {
        id: branch.id,
        organizationId: branch.organizationId,
        organizationName: branch.organization.name,
        name: branch.name,
        code: branch.code,
        city: branch.city,
        address: branch.address,
        manager: branch.managerName,
        status: branch.status,
        memberCount: memberCountMap.get(branch.id) ?? 0,
        branchCount: branchCountMap.get(branch.organizationId) ?? 0,
        branchLimit:
          typeof overrideLimit === "number"
            ? overrideLimit
            : subscription?.subscriptionPlan.maxBranches ?? null,
      };
    }),
    pagination: {
      page: params.page,
      limit: params.limit,
      total,
      totalPages: Math.ceil(total / params.limit),
    },
  };
}

export async function updateOrganizationBranchLimit(
  admin: PlatformAdminContext,
  organizationId: string,
  maxBranches: number,
  reason: string,
  meta: AdminMeta
) {
  if (!Number.isSafeInteger(maxBranches) || maxBranches < -1) {
    throw new AppError("Branch limit must be a non-negative integer or -1 for unlimited", 400);
  }

  return prisma.$transaction(async (tx) => {
    const subscription = await tx.organizationSubscription.findFirst({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    });
    if (!subscription) throw new AppError("Organization has no subscription to override", 404);

    const current =
      subscription.overrideLimits && typeof subscription.overrideLimits === "object"
        ? (subscription.overrideLimits as Record<string, unknown>)
        : {};
    const updated = await tx.organizationSubscription.update({
      where: { id: subscription.id },
      data: { overrideLimits: { ...current, maxBranches } },
      select: { id: true, overrideLimits: true },
    });
    await writeAudit(tx, admin, {
      action: "ORGANIZATION_BRANCH_LIMIT_UPDATED",
      targetType: "OrganizationSubscription",
      targetId: subscription.id,
      metadata: { maxBranches, reason },
      ipAddress: meta.ipAddress,
    });
    return updated;
  });
}

export async function listSubscriptions(params: {
  page: number;
  limit: number;
  search?: string;
  status?: SubscriptionStatus;
}) {
  const where: Prisma.OrganizationSubscriptionWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.search
      ? {
          organization: {
            name: { contains: params.search, mode: "insensitive" },
          },
        }
      : {}),
  };
  const [total, items] = await Promise.all([
    prisma.organizationSubscription.count({ where }),
    prisma.organizationSubscription.findMany({
      where,
      include: {
        organization: { select: { id: true, name: true, status: true, email: true } },
        subscriptionPlan: { select: { id: true, code: true, name: true, monthlyPriceInr: true, annualPriceInr: true } },
      },
      orderBy: { updatedAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
  ]);
  return {
    items,
    pagination: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) },
  };
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character]!;
  });
}

export async function sendSubscriptionPaymentReminder(
  admin: PlatformAdminContext,
  organizationId: string,
  input: {
    note: string;
    subject?: string;
    templateType?: "PAYMENT_REMINDER" | "RENEWAL" | "OFFER" | "TRIAL_ENDING" | "CUSTOM";
  },
  meta: AdminMeta
) {
  const { note, subject, templateType = "PAYMENT_REMINDER" } = input;
  const subscription = await prisma.organizationSubscription.findFirst({
    where: { organizationId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      status: true,
      cycle: true,
      billingEmail: true,
      metadata: true,
      organization: { select: { name: true, email: true } },
      subscriptionPlan: { select: { name: true } },
    },
  });
  if (!subscription) throw new AppError("Organization subscription not found", 404);

  const recipientEmail = subscription.billingEmail?.trim() || subscription.organization.email?.trim();
  if (!recipientEmail) {
    throw new AppError("No billing email is set for this organization", 409);
  }

  const metadata =
    subscription.metadata &&
    typeof subscription.metadata === "object" &&
    !Array.isArray(subscription.metadata)
      ? (subscription.metadata as Record<string, Prisma.JsonValue>)
      : {};
  const checkoutUrlValue = metadata.checkoutUrl;

  let trustedPaymentUrl: string | null = null;
  if (typeof checkoutUrlValue === "string") {
    try {
      const checkoutUrl = new URL(checkoutUrlValue);
      const hostname = checkoutUrl.hostname.toLowerCase();
      if (
        checkoutUrl.protocol === "https:" &&
        !checkoutUrl.username &&
        !checkoutUrl.password &&
        !checkoutUrl.port &&
        (hostname === "rzp.io" || hostname === "razorpay.com" || hostname.endsWith(".razorpay.com"))
      ) {
        trustedPaymentUrl = checkoutUrl.toString();
      }
    } catch {
      trustedPaymentUrl = null;
    }
  }

  const attachments: Array<{
    filename: string;
    content: string;
    contentType: string;
    contentId?: string;
  }> = [];

  if (trustedPaymentUrl && subscription.status === "UNPAID") {
    const qrCode = await QRCode.toBuffer(trustedPaymentUrl, { type: "png", width: 320, margin: 1 });
    attachments.push({
      filename: "subscription-payment-qr.png",
      content: qrCode.toString("base64"),
      contentType: "image/png",
      contentId: "payment-reminder-qr",
    });
  }

  const defaultSubject =
    templateType === "OFFER"
      ? `Special VYQORA offer for ${subscription.organization.name}`
      : templateType === "RENEWAL"
        ? `VYQORA subscription renewal reminder: ${subscription.organization.name}`
        : templateType === "TRIAL_ENDING"
          ? `Your VYQORA trial is ending soon — ${subscription.organization.name}`
          : `Payment reminder: ${subscription.organization.name} subscription`;

  const resolvedSubject = subject?.trim() || defaultSubject;
  const safeOrganizationName = escapeHtml(subscription.organization.name);
  const safePlanName = escapeHtml(subscription.subscriptionPlan.name);
  const safeNoteHtml = escapeHtml(note).replace(/\n/g, "<br/>");

  const hourBucket = new Date().toISOString().slice(0, 13);
  const contentHash = crypto
    .createHash("sha256")
    .update(`${resolvedSubject}|${note}`)
    .digest("hex")
    .slice(0, 12);
  const dedupeKey = `admin-reminder:${organizationId}:${templateType}:${contentHash}:${hourBucket}`;

  const result = await emailService.sendTransactionalEmail({
    to: recipientEmail,
    subject: resolvedSubject,
    kind: "PAYMENT_REMINDER",
    organizationId,
    dedupeKey,
    text: [
      `Hello ${subscription.organization.name},`,
      `Plan: ${subscription.subscriptionPlan.name} (${subscription.cycle.toLowerCase()})`,
      "",
      note,
      ...(trustedPaymentUrl ? ["", `Pay securely: ${trustedPaymentUrl}`] : []),
      "",
      "— VYQORA Team",
    ].join("\n"),
    html: [
      `<div style="font-family:Inter,Arial,sans-serif;max-width:600px;margin:0 auto;padding:24px;background:#F4F5E9;color:#202C2B;">`,
      `<div style="background:#14161A;color:#F6F4EF;padding:16px 20px;border-radius:12px 12px 0 0;font-weight:700;font-size:18px;">VY<span style="color:#12A05C;">QORA</span></div>`,
      `<div style="background:#FFFFFF;padding:24px;border:1px solid #E4EAE5;border-top:0;border-radius:0 0 12px 12px;">`,
      `<p style="margin:0 0 12px;">Hello <strong>${safeOrganizationName}</strong>,</p>`,
      `<p style="margin:0 0 16px;font-size:13px;color:#84918D;">Plan: ${safePlanName} · ${escapeHtml(subscription.cycle)} · Status: ${escapeHtml(subscription.status)}</p>`,
      `<div style="margin:0 0 18px;line-height:1.6;">${safeNoteHtml}</div>`,
      ...(trustedPaymentUrl
        ? [
            `<p style="margin:0 0 12px;"><a href="${escapeHtml(trustedPaymentUrl)}" style="display:inline-block;background:#075B55;color:#FFFFFF;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;">Open secure checkout</a></p>`,
            ...(attachments.length
              ? [
                  `<p style="margin:12px 0 6px;font-size:12px;color:#84918D;">Or scan this QR code to pay:</p>`,
                  `<p><img src="cid:payment-reminder-qr" alt="QR code for secure subscription checkout" width="220" height="220"></p>`,
                ]
              : []),
          ]
        : []),
      `<p style="margin:20px 0 0;font-size:12px;color:#84918D;">— VYQORA Platform Team</p>`,
      `</div></div>`,
    ].join(""),
    ...(attachments.length ? { attachments } : {}),
  });
  if (!result.delivered) {
    throw new AppError(result.error ?? "Email could not be delivered via Gmail SMTP", 502);
  }

  await prisma.$transaction((tx) =>
    writeAudit(tx, admin, {
      action: "SUBSCRIPTION_PAYMENT_REMINDER_SENT",
      targetType: "OrganizationSubscription",
      targetId: subscription.id,
      metadata: { recipientEmail, templateType, subject: resolvedSubject, note },
      ipAddress: meta.ipAddress,
    })
  );

  return {
    subscriptionId: subscription.id,
    recipientEmail,
    delivered: true,
    messageId: result.messageId ?? null,
    attachedQr: attachments.length > 0,
  };
}

export async function adjustSubscription(
  admin: PlatformAdminContext,
  organizationId: string,
  input: {
    action: "CHANGE_PLAN" | "EXTEND" | "GRANT_TRIAL" | "SUSPEND" | "REACTIVATE";
    planId?: string;
    cycle?: SubscriptionCycle;
    days?: number;
    reason: string;
  },
  meta: AdminMeta
) {
  return prisma.$transaction(async (tx) => {
    const subscription = await tx.organizationSubscription.findFirst({
      where: { organizationId },
      orderBy: { createdAt: "desc" },
    });
    if (!subscription) throw new AppError("Organization has no subscription", 404);

    let update: Prisma.OrganizationSubscriptionUpdateInput = {};
    switch (input.action) {
      case "CHANGE_PLAN": {
        if (!input.planId || !input.cycle) throw new AppError("Plan and billing cycle are required", 400);
        const plan = await tx.subscriptionPlan.findFirst({
          where: { id: input.planId, isActive: true },
          select: { id: true },
        });
        if (!plan) throw new AppError("Active subscription plan not found", 404);
        update = { subscriptionPlan: { connect: { id: plan.id } }, cycle: input.cycle };
        break;
      }
      case "EXTEND": {
        if (!input.days || !Number.isSafeInteger(input.days) || input.days < 1 || input.days > 3650) {
          throw new AppError("Extension must be between 1 and 3650 days", 400);
        }
        if (subscription.status === "CANCELLED" || subscription.status === "SUSPENDED") {
          throw new AppError("Cancelled or suspended subscriptions cannot be extended", 409);
        }
        const periodEnd = new Date(subscription.currentPeriodEnd.getTime() + input.days * 86400000);
        update = { currentPeriodEnd: periodEnd, nextBillingAt: periodEnd };
        break;
      }
      case "GRANT_TRIAL": {
        if (!input.days || !Number.isSafeInteger(input.days) || input.days < 1 || input.days > 365) {
          throw new AppError("Trial access must be between 1 and 365 days", 400);
        }
        const now = new Date();
        const trialEnd = new Date(now.getTime() + input.days * 86400000);
        update = {
          status: "TRIALING",
          trialStart: now,
          trialEnd,
          currentPeriodStart: now,
          currentPeriodEnd: trialEnd,
          nextBillingAt: trialEnd,
          promotionalAccessReason: input.reason,
        };
        break;
      }
      case "SUSPEND":
        if (subscription.status === "SUSPENDED") throw new AppError("Subscription is already suspended", 409);
        update = {
          status: "SUSPENDED",
          metadata: {
            ...(subscription.metadata && typeof subscription.metadata === "object"
              ? (subscription.metadata as Record<string, unknown>)
              : {}),
            platformAdminPreviousStatus: subscription.status,
          },
        };
        break;
      case "REACTIVATE": {
        if (subscription.status !== "SUSPENDED") {
          throw new AppError("Only suspended subscriptions can be reactivated", 409);
        }
        const metadata =
          subscription.metadata &&
          typeof subscription.metadata === "object" &&
          !Array.isArray(subscription.metadata)
            ? (subscription.metadata as Prisma.JsonObject)
            : {};
        const previousStatus = metadata.platformAdminPreviousStatus;
        const safeStatus: SubscriptionStatus =
          previousStatus === "ACTIVE" ||
          previousStatus === "TRIALING" ||
          previousStatus === "GRACE" ||
          previousStatus === "PAST_DUE" ||
          previousStatus === "UNPAID" ||
          previousStatus === "EXPIRED" ||
          previousStatus === "CANCELLED"
            ? previousStatus
            : "UNPAID";
        const restMetadata = { ...metadata };
        delete restMetadata.platformAdminPreviousStatus;
        update = { status: safeStatus, metadata: restMetadata as Prisma.InputJsonValue };
        break;
      }
    }

    const updated = await tx.organizationSubscription.update({
      where: { id: subscription.id },
      data: update,
      include: { subscriptionPlan: true, organization: { select: { id: true, name: true } } },
    });
    await writeAudit(tx, admin, {
      action: `SUBSCRIPTION_${input.action}`,
      targetType: "OrganizationSubscription",
      targetId: subscription.id,
      metadata: { reason: input.reason, action: input.action, previousStatus: subscription.status },
      ipAddress: meta.ipAddress,
    });
    return updated;
  });
}

export async function listPlans() {
  return prisma.subscriptionPlan.findMany({
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
}

export interface AdminPlanInput {
  code: string;
  name: string;
  category?: string;
  description?: string;
  monthlyPriceInr: number;
  annualPriceInr: number;
  currency: string;
  trialDays: number;
  trialEligible: boolean;
  maxBranches: number;
  maxMembers: number;
  maxStaff: number;
  maxWhatsappMessages: number;
  maxAiTokensPerMonth: number;
  storageGb: number;
  creditsIncluded: number;
  features: string[];
  entitlements: Record<string, boolean | number | string>;
  providerPlanIds: Record<string, string>;
  sortOrder: number;
  isPublic: boolean;
  isCustom: boolean;
  isActive: boolean;
}

function toPlanData(input: Partial<AdminPlanInput>): Prisma.SubscriptionPlanUncheckedUpdateInput {
  const data: Prisma.SubscriptionPlanUncheckedUpdateInput = {};
  if (input.code !== undefined) data.code = input.code;
  if (input.name !== undefined) data.name = input.name;
  if (input.category !== undefined) data.category = input.category;
  if (input.description !== undefined) data.description = input.description;
  if (input.monthlyPriceInr !== undefined) data.monthlyPriceInr = new Prisma.Decimal(input.monthlyPriceInr);
  if (input.annualPriceInr !== undefined) data.annualPriceInr = new Prisma.Decimal(input.annualPriceInr);
  if (input.currency !== undefined) data.currency = input.currency;
  if (input.trialDays !== undefined) data.trialDays = input.trialDays;
  if (input.trialEligible !== undefined) data.trialEligible = input.trialEligible;
  if (input.maxBranches !== undefined) data.maxBranches = input.maxBranches;
  if (input.maxMembers !== undefined) data.maxMembers = input.maxMembers;
  if (input.maxStaff !== undefined) data.maxStaff = input.maxStaff;
  if (input.maxWhatsappMessages !== undefined) data.maxWhatsappMessages = input.maxWhatsappMessages;
  if (input.maxAiTokensPerMonth !== undefined) data.maxAiTokensPerMonth = input.maxAiTokensPerMonth;
  if (input.storageGb !== undefined) data.storageGb = input.storageGb;
  if (input.creditsIncluded !== undefined) data.creditsIncluded = input.creditsIncluded;
  if (input.features !== undefined) data.features = input.features as Prisma.InputJsonValue;
  if (input.entitlements !== undefined) data.entitlements = input.entitlements as Prisma.InputJsonValue;
  if (input.providerPlanIds !== undefined) data.providerPlanIds = input.providerPlanIds as Prisma.InputJsonValue;
  if (input.sortOrder !== undefined) data.sortOrder = input.sortOrder;
  if (input.isPublic !== undefined) data.isPublic = input.isPublic;
  if (input.isCustom !== undefined) data.isCustom = input.isCustom;
  if (input.isActive !== undefined) data.isActive = input.isActive;
  return data;
}

export async function createPlan(
  admin: PlatformAdminContext,
  input: AdminPlanInput,
  meta: AdminMeta
) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.subscriptionPlan.create({
      data: {
        code: input.code,
        name: input.name,
        category: input.category,
        description: input.description,
        monthlyPriceInr: new Prisma.Decimal(input.monthlyPriceInr),
        annualPriceInr: new Prisma.Decimal(input.annualPriceInr),
        currency: input.currency,
        trialDays: input.trialDays,
        trialEligible: input.trialEligible,
        maxBranches: input.maxBranches,
        maxMembers: input.maxMembers,
        maxStaff: input.maxStaff,
        maxWhatsappMessages: input.maxWhatsappMessages,
        maxAiTokensPerMonth: input.maxAiTokensPerMonth,
        storageGb: input.storageGb,
        creditsIncluded: input.creditsIncluded,
        features: input.features as Prisma.InputJsonValue,
        entitlements: input.entitlements as Prisma.InputJsonValue,
        providerPlanIds: input.providerPlanIds as Prisma.InputJsonValue,
        sortOrder: input.sortOrder,
        isPublic: input.isPublic,
        isCustom: input.isCustom,
        isActive: input.isActive,
      },
    });
    await writeAudit(tx, admin, {
      action: "SUBSCRIPTION_PLAN_CREATED",
      targetType: "SubscriptionPlan",
      targetId: plan.id,
      metadata: { code: plan.code, name: plan.name },
      ipAddress: meta.ipAddress,
    });
    return plan;
  });
}

export async function updatePlan(
  admin: PlatformAdminContext,
  planId: string,
  input: Partial<AdminPlanInput>,
  meta: AdminMeta
) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new AppError("Subscription plan not found", 404);
    const updated = await tx.subscriptionPlan.update({
      where: { id: planId },
      data: toPlanData(input),
    });
    await writeAudit(tx, admin, {
      action: "SUBSCRIPTION_PLAN_UPDATED",
      targetType: "SubscriptionPlan",
      targetId: planId,
      metadata: { fields: Object.keys(input) },
      ipAddress: meta.ipAddress,
    });
    return updated;
  });
}

export async function deleteOrArchivePlan(
  admin: PlatformAdminContext,
  planId: string,
  meta: AdminMeta
) {
  return prisma.$transaction(async (tx) => {
    const plan = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!plan) throw new AppError("Subscription plan not found", 404);
    const [subscriptionCount, invoiceCount] = await Promise.all([
      tx.organizationSubscription.count({ where: { subscriptionPlanId: planId } }),
      tx.saaSInvoice.count({ where: { subscriptionPlanId: planId } }),
    ]);

    if (subscriptionCount > 0 || invoiceCount > 0) {
      const archived = await tx.subscriptionPlan.update({
        where: { id: planId },
        data: { isActive: false, isPublic: false },
      });
      await writeAudit(tx, admin, {
        action: "SUBSCRIPTION_PLAN_ARCHIVED",
        targetType: "SubscriptionPlan",
        targetId: planId,
        metadata: { subscriptionCount, invoiceCount },
        ipAddress: meta.ipAddress,
      });
      return { action: "ARCHIVED" as const, plan: archived, subscriptionCount, invoiceCount };
    }

    await tx.subscriptionPlan.delete({ where: { id: planId } });
    await writeAudit(tx, admin, {
      action: "SUBSCRIPTION_PLAN_DELETED",
      targetType: "SubscriptionPlan",
      targetId: planId,
      metadata: { code: plan.code, name: plan.name },
      ipAddress: meta.ipAddress,
    });
    return { action: "DELETED" as const, planId, subscriptionCount, invoiceCount };
  });
}

export async function duplicatePlan(
  admin: PlatformAdminContext,
  planId: string,
  input: { code?: string; name?: string },
  meta: AdminMeta
) {
  return prisma.$transaction(async (tx) => {
    const source = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
    if (!source) throw new AppError("Subscription plan not found", 404);
    let code = input.code?.toUpperCase();
    if (!code) {
      const base = `${source.code}-COPY`.slice(0, 40);
      code = base;
      let suffix = 2;
      while (await tx.subscriptionPlan.findUnique({ where: { code }, select: { id: true } })) {
        const tail = `-${suffix}`;
        code = `${base.slice(0, 40 - tail.length)}${tail}`;
        suffix += 1;
      }
    } else if (await tx.subscriptionPlan.findUnique({ where: { code }, select: { id: true } })) {
      throw new AppError("A plan already uses this code", 409);
    }
    const duplicate = await tx.subscriptionPlan.create({
      data: {
        code,
        name: input.name?.trim() || `${source.name} copy`,
        category: source.category,
        description: source.description,
        monthlyPriceInr: source.monthlyPriceInr,
        annualPriceInr: source.annualPriceInr,
        currency: source.currency,
        billingCycleDefault: source.billingCycleDefault,
        trialDays: source.trialDays,
        trialEligible: source.trialEligible,
        maxBranches: source.maxBranches,
        maxMembers: source.maxMembers,
        maxStaff: source.maxStaff,
        maxWhatsappMessages: source.maxWhatsappMessages,
        maxAiTokensPerMonth: source.maxAiTokensPerMonth,
        storageGb: source.storageGb,
        creditsIncluded: source.creditsIncluded,
        features: source.features as Prisma.InputJsonValue,
        entitlements: source.entitlements as Prisma.InputJsonValue,
        providerPlanIds: source.providerPlanIds as Prisma.InputJsonValue,
        sortOrder: source.sortOrder,
        isPublic: false,
        isCustom: source.isCustom,
        isActive: false,
      },
    });
    await writeAudit(tx, admin, {
      action: "SUBSCRIPTION_PLAN_DUPLICATED",
      targetType: "SubscriptionPlan",
      targetId: duplicate.id,
      metadata: { sourcePlanId: source.id, code: duplicate.code },
      ipAddress: meta.ipAddress,
    });
    return duplicate;
  });
}

export async function listPlatformAdminUsers() {
  const users = await prisma.user.findMany({
    where: { organizationId: null, platformAdminGrant: { isNot: null } },
    include: { platformAdminGrant: true },
    orderBy: { createdAt: "asc" },
  });
  return users.map((user) => ({
    id: user.id,
    fullName: user.fullName,
    email: user.email,
    status: user.status,
    role: user.platformAdminGrant?.role,
    mustChangePassword: user.platformAdminGrant?.mustChangePassword,
    revokedAt: user.platformAdminGrant?.revokedAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
  }));
}

export async function createPlatformAdminUser(
  admin: PlatformAdminContext,
  input: { fullName: string; email: string; password: string; role: PlatformAdminRole },
  meta: AdminMeta
) {
  const existing = await prisma.user.findUnique({ where: { email: input.email }, select: { id: true } });
  if (existing) throw new AppError("A user with this email already exists", 409);
  const { hashPassword } = await import("../../utils/crypto.js");
  const passwordHash = await hashPassword(input.password);

  return prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        fullName: input.fullName,
        email: input.email,
        passwordHash,
        status: UserStatus.ACTIVE,
        emailVerifiedAt: new Date(),
        organizationId: null,
        platformAdminGrant: {
          create: {
            role: input.role,
            mustChangePassword: true,
            grantedByUserId: admin.userId,
          },
        },
      },
      include: { platformAdminGrant: true },
    });
    await writeAudit(tx, admin, {
      action: "PLATFORM_ADMIN_USER_CREATED",
      targetType: "User",
      targetId: user.id,
      metadata: { role: input.role },
      ipAddress: meta.ipAddress,
    });
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.platformAdminGrant?.role,
      mustChangePassword: user.platformAdminGrant?.mustChangePassword,
    };
  });
}

export async function updatePlatformAdminUser(
  admin: PlatformAdminContext,
  userId: string,
  input: { role?: PlatformAdminRole; status?: UserStatus },
  meta: AdminMeta
) {
  if (userId === admin.userId && (input.role || input.status === "INACTIVE")) {
    throw new AppError("You cannot change your own platform admin role or deactivate your account", 403);
  }

  return prisma.$transaction(async (tx) => {
    const target = await tx.user.findFirst({
      where: { id: userId, organizationId: null, platformAdminGrant: { isNot: null } },
      include: { platformAdminGrant: true },
    });
    if (!target?.platformAdminGrant) throw new AppError("Platform admin user not found", 404);

    const nextRole = input.role ?? target.platformAdminGrant.role;
    const nextStatus = input.status ?? target.status;
    if (
      target.platformAdminGrant.role === "SUPER_ADMIN" &&
      (nextRole !== "SUPER_ADMIN" || nextStatus !== "ACTIVE")
    ) {
      const activeSuperAdmins = await tx.platformAdminGrant.count({
        where: { role: "SUPER_ADMIN", revokedAt: null, user: { status: "ACTIVE", deletedAt: null } },
      });
      if (activeSuperAdmins <= 1) {
        throw new AppError("At least one active SUPER_ADMIN account must remain", 409);
      }
    }

    const updated = await tx.user.update({
      where: { id: target.id },
      data: {
        status: input.status,
        platformAdminGrant: {
          update: {
            role: input.role,
            ...(input.role && input.role !== target.platformAdminGrant.role
              ? { mustChangePassword: true }
              : {}),
          },
        },
      },
      include: { platformAdminGrant: true },
    });
    if (input.status === "INACTIVE") {
      await tx.platformAdminSession.updateMany({
        where: { userId: target.id, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await writeAudit(tx, admin, {
      action: "PLATFORM_ADMIN_USER_UPDATED",
      targetType: "User",
      targetId: target.id,
      metadata: { role: updated.platformAdminGrant?.role, status: updated.status },
      ipAddress: meta.ipAddress,
    });
    return {
      id: updated.id,
      fullName: updated.fullName,
      email: updated.email,
      role: updated.platformAdminGrant?.role,
      status: updated.status,
      mustChangePassword: updated.platformAdminGrant?.mustChangePassword,
    };
  });
}

export async function listPlatformAuditLogs(params: {
  page: number;
  limit: number;
  action?: string;
  from?: Date;
  to?: Date;
}) {
  const where: Prisma.PlatformAuditLogWhereInput = {
    ...(params.action ? { action: { contains: params.action, mode: "insensitive" } } : {}),
    ...(params.from || params.to
      ? { createdAt: { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } }
      : {}),
  };
  const [total, items] = await Promise.all([
    prisma.platformAuditLog.count({ where }),
    prisma.platformAuditLog.findMany({
      where,
      include: { actor: { select: { id: true, fullName: true, email: true } } },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
  ]);
  return {
    items,
    pagination: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) },
  };
}
