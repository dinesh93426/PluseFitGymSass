import { Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { getZonedDateParts, zonedStartOfDayUtc } from "../memberships/membership.utils";
import { BillingQuery, UpdateTaxSettingsInput } from "./billing.validation";
import { paiseToRupeeNumber, toPaise } from "./gst.utils";
import { SETTLED_PAYMENT_STATUSES } from "../payments/payments.service";

const ALL_REVENUE_ELIGIBLE_STATUSES = [...SETTLED_PAYMENT_STATUSES, "REFUNDED" as const];

function buildScope(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  return branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };
}

function buildDateFilter(dateFrom?: string, dateTo?: string) {
  if (!dateFrom && !dateTo) return undefined;
  return {
    ...(dateFrom ? { gte: new Date(dateFrom) } : {}),
    ...(dateTo ? { lte: new Date(dateTo) } : {}),
  };
}

export async function getTaxSettings(caller: AuthenticatedContext) {
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    include: { taxSettings: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  if (org.taxSettings) {
    return {
      ...org.taxSettings,
      gstEnabled: false,
      defaultTaxRatePct: 0,
    };
  }

  return {
    organizationId: org.id,
    gstEnabled: false,
    gstin: org.gstin,
    legalName: org.legalName,
    state: org.state,
    defaultTaxRatePct: 0,
    defaultTaxMode: "EXCLUSIVE" as const,
    allowOverpaymentAdvance: false,
    invoicePrefix: "INV",
    receiptPrefix: "RCP",
    refundPrefix: "RFN",
  };
}

export async function updateTaxSettings(
  caller: AuthenticatedContext,
  input: UpdateTaxSettingsInput,
  ipAddress?: string
) {
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { id: true, legalName: true, gstin: true, state: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  const settings = await prisma.organizationTaxSettings.upsert({
    where: { organizationId: org.id },
    update: {
      ...(input.gstEnabled !== undefined ? { gstEnabled: input.gstEnabled } : {}),
      ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
      ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
      ...(input.state !== undefined ? { state: input.state } : {}),
      ...(input.defaultTaxRatePct !== undefined
        ? { defaultTaxRatePct: input.defaultTaxRatePct }
        : {}),
      ...(input.defaultTaxMode !== undefined ? { defaultTaxMode: input.defaultTaxMode } : {}),
      ...(input.allowOverpaymentAdvance !== undefined
        ? { allowOverpaymentAdvance: input.allowOverpaymentAdvance }
        : {}),
      ...(input.invoicePrefix !== undefined ? { invoicePrefix: input.invoicePrefix } : {}),
      ...(input.receiptPrefix !== undefined ? { receiptPrefix: input.receiptPrefix } : {}),
      ...(input.refundPrefix !== undefined ? { refundPrefix: input.refundPrefix } : {}),
    },
    create: {
      organizationId: org.id,
      gstEnabled: input.gstEnabled ?? true,
      gstin: input.gstin !== undefined ? input.gstin : org.gstin,
      legalName: input.legalName !== undefined ? input.legalName : org.legalName,
      state: input.state !== undefined ? input.state : org.state,
      defaultTaxRatePct: input.defaultTaxRatePct ?? 18,
      defaultTaxMode: input.defaultTaxMode ?? "EXCLUSIVE",
      allowOverpaymentAdvance: input.allowOverpaymentAdvance ?? false,
      invoicePrefix: input.invoicePrefix ?? "INV",
      receiptPrefix: input.receiptPrefix ?? "RCP",
      refundPrefix: input.refundPrefix ?? "RFN",
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "TAX_SETTINGS_UPDATED",
    targetType: "OrganizationTaxSettings",
    targetId: settings.id,
    metadata: { updatedFields: Object.keys(input) },
    ipAddress,
  });

  return {
    ...settings,
    defaultTaxRatePct: Number(settings.defaultTaxRatePct),
  };
}

export async function getBillingDashboard(caller: AuthenticatedContext, query: BillingQuery) {
  const branchScope = buildScope(caller, query.branchId);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const todayParts = getZonedDateParts(now, tz);
  const todayStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
  const monthStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, 1, tz);

  const paidRangeFilter = buildDateFilter(query.dateFrom, query.dateTo);
  const basePaymentWhere: Prisma.PaymentWhereInput = {
    organizationId: caller.organizationId,
    ...branchScope,
    status: { in: ALL_REVENUE_ELIGIBLE_STATUSES },
    ...(paidRangeFilter ? { paidAt: paidRangeFilter } : {}),
  };

  const branchSqlFilter = query.branchId
    ? Prisma.sql`AND "branchId" = ${query.branchId}::uuid`
    : caller.allBranchesAccess
      ? Prisma.empty
      : caller.branchIds.length > 0
        ? Prisma.sql`AND "branchId" = ANY(${caller.branchIds}::uuid[])`
        : Prisma.sql`AND FALSE`;

  const dateFromSql = query.dateFrom ? Prisma.sql`AND "paidAt" >= ${new Date(query.dateFrom)}` : Prisma.empty;
  const dateToSql = query.dateTo ? Prisma.sql`AND "paidAt" <= ${new Date(query.dateTo)}` : Prisma.empty;
  const eligibleStatusList = [...ALL_REVENUE_ELIGIBLE_STATUSES];

  const [
    paymentWindowAggs,
    refundAgg,
    invoiceDuesAggs,
    uninvoicedUnpaidMemberships,
    methodGroups,
    branchGroups,
    branches,
    monthlyTrendRows,
    recentPayments,
  ] = await Promise.all([
    prisma.$queryRaw<
      Array<{
        todayGrossPaise: bigint;
        todayRefundedPaise: bigint;
        monthGrossPaise: bigint;
        monthRefundedPaise: bigint;
        rangeGrossPaise: bigint;
        rangeRefundedPaise: bigint;
      }>
    >`
      SELECT
        COALESCE(ROUND(SUM("amountInr") FILTER (WHERE "paidAt" >= ${todayStart}) * 100), 0)::bigint AS "todayGrossPaise",
        COALESCE(ROUND(SUM("refundedAmountInr") FILTER (WHERE "paidAt" >= ${todayStart}) * 100), 0)::bigint AS "todayRefundedPaise",
        COALESCE(ROUND(SUM("amountInr") FILTER (WHERE "paidAt" >= ${monthStart}) * 100), 0)::bigint AS "monthGrossPaise",
        COALESCE(ROUND(SUM("refundedAmountInr") FILTER (WHERE "paidAt" >= ${monthStart}) * 100), 0)::bigint AS "monthRefundedPaise",
        COALESCE(ROUND(SUM("amountInr") FILTER (WHERE 1=1 ${dateFromSql} ${dateToSql}) * 100), 0)::bigint AS "rangeGrossPaise",
        COALESCE(ROUND(SUM("refundedAmountInr") FILTER (WHERE 1=1 ${dateFromSql} ${dateToSql}) * 100), 0)::bigint AS "rangeRefundedPaise"
      FROM "payments"
      WHERE "organizationId" = ${caller.organizationId}::uuid
        ${branchSqlFilter}
        AND "status"::text = ANY(${eligibleStatusList}::text[])
    `,
    prisma.refund.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...branchScope,
        status: "PROCESSED",
        ...(paidRangeFilter ? { refundDate: paidRangeFilter } : {}),
      },
      _sum: { amountInr: true },
      _count: { _all: true },
    }),
    prisma.$queryRaw<
      Array<{
        duesPaise: bigint;
        duesCount: bigint;
        overduePaise: bigint;
        overdueCount: bigint;
      }>
    >`
      SELECT
        COALESCE(ROUND(SUM("balanceDueInr") * 100), 0)::bigint AS "duesPaise",
        COUNT(*)::bigint AS "duesCount",
        COALESCE(ROUND(SUM("balanceDueInr") FILTER (WHERE "dueDate" < ${now}) * 100), 0)::bigint AS "overduePaise",
        COUNT(*) FILTER (WHERE "dueDate" < ${now})::bigint AS "overdueCount"
      FROM "invoices"
      WHERE "organizationId" = ${caller.organizationId}::uuid
        ${branchSqlFilter}
        AND "status"::text IN ('ISSUED', 'PARTIALLY_PAID', 'PENDING', 'OVERDUE')
        AND "balanceDueInr" > 0
    `,
    prisma.membership.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchScope,
        status: { in: ["ACTIVE", "PENDING_PAYMENT", "FROZEN"] },
        paymentStatus: { in: ["PENDING", "PARTIALLY_PAID", "OVERDUE"] },
        invoices: {
          none: {
            status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE", "PAID"] },
          },
        },
      },
      select: {
        id: true,
        finalAmountInr: true,
        paymentStatus: true,
        endDate: true,
        payments: {
          where: { status: { in: ALL_REVENUE_ELIGIBLE_STATUSES } },
          select: { amountInr: true, refundedAmountInr: true },
        },
      },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: basePaymentWhere,
      _sum: { amountInr: true, refundedAmountInr: true },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["branchId"],
      where: basePaymentWhere,
      _sum: { amountInr: true, refundedAmountInr: true },
      _count: { _all: true },
    }),
    prisma.branch.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...(caller.allBranchesAccess ? {} : { id: { in: caller.branchIds } }),
      },
      select: { id: true, code: true, name: true },
    }),
    prisma.$queryRaw<
      Array<{
        month: string;
        count: bigint;
        grossPaise: bigint;
        refundedPaise: bigint;
      }>
    >`
      SELECT
        to_char(date_trunc('month', ("paidAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), 'YYYY-MM') AS "month",
        COUNT(*)::bigint AS "count",
        COALESCE(ROUND(SUM("amountInr") * 100), 0)::bigint AS "grossPaise",
        COALESCE(ROUND(SUM("refundedAmountInr") * 100), 0)::bigint AS "refundedPaise"
      FROM "payments"
      WHERE "organizationId" = ${caller.organizationId}::uuid
        ${branchSqlFilter}
        AND "status"::text = ANY(${eligibleStatusList}::text[])
        ${dateFromSql}
        ${dateToSql}
      GROUP BY 1
      ORDER BY 1 ASC
    `,
    prisma.payment.findMany({
      where: {
        organizationId: caller.organizationId,
        ...branchScope,
        ...(paidRangeFilter ? { paidAt: paidRangeFilter } : {}),
      },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        branch: { select: { id: true, name: true } },
      },
      orderBy: { paidAt: "desc" },
      take: 10,
    }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const pw = paymentWindowAggs[0];
  const invDues = invoiceDuesAggs[0];

  const netCollected = (gross?: Prisma.Decimal | null, ref?: Prisma.Decimal | null) =>
    paiseToRupeeNumber(Math.max(0, toPaise(gross ?? 0) - toPaise(ref ?? 0)));

  let extraMembershipDuesPaise = 0;
  let extraMembershipDuesCount = 0;
  let extraOverdueMembershipPaise = 0;
  let extraOverdueMembershipCount = 0;
  for (const ms of uninvoicedUnpaidMemberships) {
    const settledPaise = ms.payments.reduce(
      (sum, p) => sum + Math.max(0, toPaise(p.amountInr) - toPaise(p.refundedAmountInr)),
      0
    );
    const remainingPaise = Math.max(0, toPaise(ms.finalAmountInr) - settledPaise);
    if (remainingPaise > 0) {
      extraMembershipDuesPaise += remainingPaise;
      extraMembershipDuesCount += 1;
      if (ms.paymentStatus === "OVERDUE" || ms.endDate < now) {
        extraOverdueMembershipPaise += remainingPaise;
        extraOverdueMembershipCount += 1;
      }
    }
  }

  return {
    timezone: tz,
    todayRevenueInr: paiseToRupeeNumber(
      Math.max(0, Number(pw?.todayGrossPaise ?? 0) - Number(pw?.todayRefundedPaise ?? 0))
    ),
    monthRevenueInr: paiseToRupeeNumber(
      Math.max(0, Number(pw?.monthGrossPaise ?? 0) - Number(pw?.monthRefundedPaise ?? 0))
    ),
    totalCollectedPaymentsInr: paiseToRupeeNumber(Number(pw?.rangeGrossPaise ?? 0)),
    netCollectedInr: paiseToRupeeNumber(
      Math.max(0, Number(pw?.rangeGrossPaise ?? 0) - Number(pw?.rangeRefundedPaise ?? 0))
    ),
    outstandingDuesInr: paiseToRupeeNumber(
      Number(invDues?.duesPaise ?? 0) + extraMembershipDuesPaise
    ),
    outstandingInvoiceCount: Number(invDues?.duesCount ?? 0) + extraMembershipDuesCount,
    overduePaymentsInr: paiseToRupeeNumber(
      Number(invDues?.overduePaise ?? 0) + extraOverdueMembershipPaise
    ),
    overdueInvoiceCount: Number(invDues?.overdueCount ?? 0) + extraOverdueMembershipCount,
    refundTotalsInr: paiseToRupeeNumber(toPaise(refundAgg._sum.amountInr ?? 0)),
    refundCount: refundAgg._count._all,
    paymentMethodBreakdown: methodGroups.map((m) => ({
      method: m.method,
      count: m._count._all,
      grossInr: paiseToRupeeNumber(toPaise(m._sum.amountInr ?? 0)),
      refundedInr: paiseToRupeeNumber(toPaise(m._sum.refundedAmountInr ?? 0)),
      netInr: netCollected(m._sum.amountInr, m._sum.refundedAmountInr),
    })),
    monthlyRevenueTrends: monthlyTrendRows.map((row) => {
      const gross = Number(row.grossPaise);
      const refunded = Number(row.refundedPaise);
      return {
        month: row.month,
        count: Number(row.count),
        grossRevenueInr: paiseToRupeeNumber(gross),
        refundedInr: paiseToRupeeNumber(refunded),
        netRevenueInr: paiseToRupeeNumber(Math.max(0, gross - refunded)),
      };
    }),
    branchWiseRevenue: branchGroups.map((g) => ({
      branchId: g.branchId,
      branchCode: branchMap.get(g.branchId)?.code ?? "",
      branchName: branchMap.get(g.branchId)?.name ?? "Unknown",
      transactionCount: g._count._all,
      grossRevenueInr: paiseToRupeeNumber(toPaise(g._sum.amountInr ?? 0)),
      netRevenueInr: netCollected(g._sum.amountInr, g._sum.refundedAmountInr),
    })),
    recentTransactions: recentPayments.map((p) => ({
      id: p.id,
      receiptNo: p.receiptNo,
      member: p.member,
      branch: p.branch,
      amountInr: Number(p.amountInr),
      refundedAmountInr: Number(p.refundedAmountInr),
      method: p.method,
      status: p.status,
      paidAt: p.paidAt,
    })),
  };
}

export async function getTimeBucketCollectionReport(
  caller: AuthenticatedContext,
  granularity: "daily" | "weekly" | "monthly",
  query: BillingQuery
) {
  const branchScope = buildScope(caller, query.branchId);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  const payments = await prisma.payment.findMany({
    where: {
      organizationId: caller.organizationId,
      ...branchScope,
      status: { in: ALL_REVENUE_ELIGIBLE_STATUSES },
      ...(query.method ? { method: query.method } : {}),
      ...(dateFilter ? { paidAt: dateFilter } : {}),
    },
    orderBy: { paidAt: "desc" },
    select: {
      id: true,
      amountInr: true,
      refundedAmountInr: true,
      gstAmountInr: true,
      paidAt: true,
    },
  });

  const buckets = new Map<
    string,
    { grossPaise: number; refundedPaise: number; gstPaise: number; count: number }
  >();

  for (const p of payments) {
    const parts = getZonedDateParts(p.paidAt, tz);
    let key: string;
    if (granularity === "daily") {
      key = `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
    } else if (granularity === "weekly") {
      const utcDay = new Date(Date.UTC(parts.year, parts.month - 1, parts.day));
      const dayNum = utcDay.getUTCDay() || 7;
      utcDay.setUTCDate(utcDay.getUTCDate() - dayNum + 1);
      key = `${utcDay.getUTCFullYear()}-${String(utcDay.getUTCMonth() + 1).padStart(2, "0")}-${String(utcDay.getUTCDate()).padStart(2, "0")}`;
    } else {
      key = `${parts.year}-${String(parts.month).padStart(2, "0")}`;
    }

    const curr = buckets.get(key) ?? { grossPaise: 0, refundedPaise: 0, gstPaise: 0, count: 0 };
    curr.grossPaise += toPaise(p.amountInr);
    curr.refundedPaise += toPaise(p.refundedAmountInr);
    curr.gstPaise += toPaise(p.gstAmountInr);
    curr.count += 1;
    buckets.set(key, curr);
  }

  const allRows = Array.from(buckets.entries())
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([period, v]) => ({
      period,
      transactionCount: v.count,
      grossAmountInr: paiseToRupeeNumber(v.grossPaise),
      refundedAmountInr: paiseToRupeeNumber(v.refundedPaise),
      gstAmountInr: paiseToRupeeNumber(v.gstPaise),
      netRevenueInr: paiseToRupeeNumber(Math.max(0, v.grossPaise - v.refundedPaise)),
    }));

  const skip = (query.page - 1) * query.limit;
  const paged = allRows.slice(skip, skip + query.limit);

  return {
    items: paged,
    summary: {
      totalPeriods: allRows.length,
      totalTransactions: payments.length,
      totalNetRevenueInr: paiseToRupeeNumber(
        allRows.reduce((s, r) => s + toPaise(r.netRevenueInr), 0)
      ),
    },
    pagination: {
      page: query.page,
      limit: query.limit,
      total: allRows.length,
      totalPages: Math.max(1, Math.ceil(allRows.length / query.limit)),
    },
  };
}

export async function getDuesReport(
  caller: AuthenticatedContext,
  overdueOnly: boolean,
  query: BillingQuery
) {
  const branchScope = buildScope(caller, query.branchId);
  const now = new Date();
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  const where: Prisma.InvoiceWhereInput = {
    organizationId: caller.organizationId,
    ...branchScope,
    status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] },
    balanceDueInr: { gt: 0 },
    ...(overdueOnly ? { dueDate: { lt: now } } : {}),
    ...(dateFilter ? { dueDate: dateFilter } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, agg, items] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.aggregate({
      where,
      _sum: { totalInr: true, amountPaidInr: true, balanceDueInr: true },
    }),
    prisma.invoice.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { dueDate: "asc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((inv) => {
      const diffMs = now.getTime() - inv.dueDate.getTime();
      const daysOverdue = diffMs > 0 ? Math.floor(diffMs / (24 * 60 * 60 * 1000)) : 0;
      return {
        invoiceId: inv.id,
        invoiceNo: inv.invoiceNo,
        member: inv.member,
        branch: inv.branch,
        issueDate: inv.issueDate,
        dueDate: inv.dueDate,
        daysOverdue,
        totalInr: Number(inv.totalInr),
        amountPaidInr: Number(inv.amountPaidInr),
        balanceDueInr: Number(inv.balanceDueInr),
        status: inv.status,
      };
    }),
    summary: {
      totalInvoicedInr: paiseToRupeeNumber(toPaise(agg._sum.totalInr ?? 0)),
      totalPaidInr: paiseToRupeeNumber(toPaise(agg._sum.amountPaidInr ?? 0)),
      totalOutstandingInr: paiseToRupeeNumber(toPaise(agg._sum.balanceDueInr ?? 0)),
    },
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getRefundReport(caller: AuthenticatedContext, query: BillingQuery) {
  const branchScope = buildScope(caller, query.branchId);
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  const where: Prisma.RefundWhereInput = {
    organizationId: caller.organizationId,
    ...branchScope,
    ...(dateFilter ? { refundDate: dateFilter } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, agg, items] = await Promise.all([
    prisma.refund.count({ where }),
    prisma.refund.aggregate({
      where: { ...where, status: "PROCESSED" },
      _sum: { amountInr: true },
    }),
    prisma.refund.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        branch: { select: { id: true, code: true, name: true } },
        payment: { select: { id: true, receiptNo: true, method: true, amountInr: true } },
      },
      orderBy: { refundDate: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((r) => ({
      id: r.id,
      refundNo: r.refundNo,
      amountInr: Number(r.amountInr),
      reason: r.reason,
      status: r.status,
      refundDate: r.refundDate,
      referenceId: r.referenceId,
      member: r.member,
      branch: r.branch,
      payment: r.payment,
    })),
    summary: {
      totalRefunds: total,
      totalRefundedInr: paiseToRupeeNumber(toPaise(agg._sum.amountInr ?? 0)),
    },
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPaymentMethodReport(caller: AuthenticatedContext, query: BillingQuery) {
  const branchScope = buildScope(caller, query.branchId);
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  const groups = await prisma.payment.groupBy({
    by: ["method"],
    where: {
      organizationId: caller.organizationId,
      ...branchScope,
      status: { in: ALL_REVENUE_ELIGIBLE_STATUSES },
      ...(dateFilter ? { paidAt: dateFilter } : {}),
    },
    _sum: { amountInr: true, refundedAmountInr: true },
    _count: { _all: true },
  });

  return {
    items: groups.map((g) => {
      const gross = toPaise(g._sum.amountInr ?? 0);
      const ref = toPaise(g._sum.refundedAmountInr ?? 0);
      return {
        method: g.method,
        transactionCount: g._count._all,
        grossCollectedInr: paiseToRupeeNumber(gross),
        refundedInr: paiseToRupeeNumber(ref),
        netRevenueInr: paiseToRupeeNumber(Math.max(0, gross - ref)),
      };
    }),
  };
}

export async function getBranchRevenueReport(caller: AuthenticatedContext, query: BillingQuery) {
  const branchScope = buildScope(caller, query.branchId);
  const dateFilter = buildDateFilter(query.dateFrom, query.dateTo);

  const [groups, branches] = await Promise.all([
    prisma.payment.groupBy({
      by: ["branchId"],
      where: {
        organizationId: caller.organizationId,
        ...branchScope,
        status: { in: ALL_REVENUE_ELIGIBLE_STATUSES },
        ...(dateFilter ? { paidAt: dateFilter } : {}),
      },
      _sum: { amountInr: true, refundedAmountInr: true, gstAmountInr: true },
      _count: { _all: true },
    }),
    prisma.branch.findMany({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        ...(caller.allBranchesAccess ? {} : { id: { in: caller.branchIds } }),
      },
      select: { id: true, code: true, name: true, city: true },
    }),
  ]);

  const branchMap = new Map(branches.map((b) => [b.id, b]));
  const items = groups.map((g) => {
    const gross = toPaise(g._sum.amountInr ?? 0);
    const ref = toPaise(g._sum.refundedAmountInr ?? 0);
    const gst = toPaise(g._sum.gstAmountInr ?? 0);
    return {
      branchId: g.branchId,
      branchCode: branchMap.get(g.branchId)?.code ?? "",
      branchName: branchMap.get(g.branchId)?.name ?? "Unknown",
      city: branchMap.get(g.branchId)?.city ?? "",
      transactionCount: g._count._all,
      grossRevenueInr: paiseToRupeeNumber(gross),
      refundedInr: paiseToRupeeNumber(ref),
      gstCollectedInr: paiseToRupeeNumber(gst),
      netRevenueInr: paiseToRupeeNumber(Math.max(0, gross - ref)),
    };
  });

  const skip = (query.page - 1) * query.limit;
  return {
    items: items.slice(skip, skip + query.limit),
    pagination: {
      page: query.page,
      limit: query.limit,
      total: items.length,
      totalPages: Math.max(1, Math.ceil(items.length / query.limit)),
    },
  };
}
