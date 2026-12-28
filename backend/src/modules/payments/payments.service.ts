import { InvoiceStatus, PaymentMethod, PaymentStatus, Prisma, RefundStatus } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { safeEmitAutomationEvent } from "../automations/automations.service";
import { paiseToRupeeNumber, paiseToRupeeString, toPaise } from "../billing/gst.utils";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import { invalidateOrgAnalyticsCache } from "../../utils/cache";
import { resolveTrainerScopeId } from "../members/members.utils";
import { CreatePaymentInput, CreateRefundInput, ListPaymentsQuery } from "./payments.validation";

export const SETTLED_PAYMENT_STATUSES: PaymentStatus[] = [
  "SUCCESS",
  "PAID",
  "PARTIALLY_REFUNDED",
];

function serializePayment(
  p: Prisma.PaymentGetPayload<object> & {
    member?: { id: string; memberCode: string; fullName: string; phone: string };
    branch?: { id: string; code: string; name: string };
    allocations?: Array<{ id: string; invoiceId: string; allocatedAmountInr: Prisma.Decimal }>;
    refunds?: Array<Prisma.RefundGetPayload<object>>;
  }
) {
  return {
    id: p.id,
    organizationId: p.organizationId,
    branchId: p.branchId,
    branch: p.branch,
    memberId: p.memberId,
    member: p.member,
    membershipId: p.membershipId,
    invoiceId: p.invoiceId,
    receiptNo: p.receiptNo,
    amountInr: Number(p.amountInr),
    refundedAmountInr: Number(p.refundedAmountInr),
    netAmountInr: paiseToRupeeNumber(Math.max(0, toPaise(p.amountInr) - toPaise(p.refundedAmountInr))),
    gstAmountInr: Number(p.gstAmountInr),
    method: p.method,
    status: p.status,
    isVerifiedWebhook: p.isVerifiedWebhook,
    idempotencyKey: p.idempotencyKey,
    createdByUserId: p.createdByUserId,
    paidAt: p.paidAt,
    referenceId: p.referenceId,
    notes: p.notes,
    allocations: p.allocations?.map((a) => ({
      id: a.id,
      invoiceId: a.invoiceId,
      allocatedAmountInr: Number(a.allocatedAmountInr),
    })),
    refunds: p.refunds?.map((r) => ({
      id: r.id,
      refundNo: r.refundNo,
      amountInr: Number(r.amountInr),
      reason: r.reason,
      status: r.status,
      refundDate: r.refundDate,
      referenceId: r.referenceId,
    })),
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

/**
 * Recomputes an invoice's paid total, outstanding balance, and status strictly from DB PaymentAllocations & Payment/Refund state.
 */
export async function recalculateInvoiceBalanceTx(
  tx: Prisma.TransactionClient,
  invoiceId: string
) {
  const invoice = await tx.invoice.findUnique({
    where: { id: invoiceId },
    include: {
      allocations: {
        include: {
          payment: {
            select: { id: true, status: true, amountInr: true, refundedAmountInr: true },
          },
        },
      },
    },
  });

  if (!invoice || invoice.status === "VOID" || invoice.status === "DRAFT") {
    return invoice;
  }

  let effectivePaidPaise = 0;
  for (const alloc of invoice.allocations) {
    const payStatus = alloc.payment.status;
    if (payStatus !== "SUCCESS" && payStatus !== "PAID" && payStatus !== "PARTIALLY_REFUNDED") {
      continue;
    }
    const allocPaise = toPaise(alloc.allocatedAmountInr);
    const payTotalPaise = toPaise(alloc.payment.amountInr);
    const refundedPaise = toPaise(alloc.payment.refundedAmountInr);
    const netRemainingRatioPaise = Math.max(0, payTotalPaise - refundedPaise);
    effectivePaidPaise += Math.min(allocPaise, netRemainingRatioPaise);
  }

  const invoiceTotalPaise = toPaise(invoice.totalInr);
  const balanceDuePaise = Math.max(0, invoiceTotalPaise - effectivePaidPaise);
  const now = new Date();

  let nextStatus: InvoiceStatus;
  if (effectivePaidPaise >= invoiceTotalPaise && invoiceTotalPaise > 0) {
    nextStatus = InvoiceStatus.PAID;
  } else if (effectivePaidPaise > 0) {
    nextStatus = InvoiceStatus.PARTIALLY_PAID;
  } else {
    nextStatus = invoice.dueDate < now ? InvoiceStatus.OVERDUE : InvoiceStatus.ISSUED;
  }

  return tx.invoice.update({
    where: { id: invoice.id },
    data: {
      amountPaidInr: paiseToRupeeString(effectivePaidPaise),
      balanceDueInr: paiseToRupeeString(balanceDuePaise),
      status: nextStatus,
    },
  });
}

export async function createPayment(
  caller: AuthenticatedContext,
  input: CreatePaymentInput,
  headerIdempotencyKey?: string,
  ipAddress?: string
) {
  const idempotencyKey = input.idempotencyKey ?? headerIdempotencyKey;

  const includeSpec = {
    member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
    branch: { select: { id: true, code: true, name: true } },
    allocations: true,
    refunds: true,
  } as const;

  if (idempotencyKey) {
    const replay = await prisma.payment.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: caller.organizationId,
          idempotencyKey,
        },
      },
      include: includeSpec,
    });
    if (replay) {
      return { idempotentReplay: true, payment: serializePayment(replay) };
    }
  }

  const [org, member] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: caller.organizationId, deletedAt: null },
      include: { taxSettings: true },
    }),
    prisma.member.findFirst({
      where: {
        id: input.memberId,
        organizationId: caller.organizationId,
        deletedAt: null,
        status: { not: "ARCHIVED" },
      },
    }),
  ]);

  if (!org) throw new AppError("Organization not found", 404);
  if (!member) throw new AppError("Member not found in your organization", 404);

  const branchId = input.branchId ?? member.branchId;
  if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  if (input.membershipId) {
    const ms = await prisma.membership.findFirst({
      where: { id: input.membershipId, organizationId: caller.organizationId, memberId: member.id },
      select: { id: true },
    });
    if (!ms) throw new AppError("Membership not found for this member", 404);
  }

  // SECURITY RULE: Never trust frontend to mark ONLINE / RAZORPAY payments as SUCCESS.
  // Online gateway confirmation must happen through a verified payment gateway webhook.
  const isOnlineGatewayMethod =
    input.method === PaymentMethod.ONLINE || input.method === PaymentMethod.RAZORPAY;
  const resolvedStatus: PaymentStatus = isOnlineGatewayMethod
    ? input.status === "FAILED"
      ? PaymentStatus.FAILED
      : PaymentStatus.PENDING
    : (input.status as PaymentStatus);

  const paymentAmountPaise = toPaise(input.amountInr);
  if (paymentAmountPaise <= 0) {
    throw new AppError("Payment amount must be positive", 400);
  }

  const requestedAllocations: Array<{ invoiceId: string; amountPaise: number }> = input.allocations?.length
    ? input.allocations.map((a) => ({ invoiceId: a.invoiceId, amountPaise: toPaise(a.amountInr) }))
    : input.invoiceId
      ? [{ invoiceId: input.invoiceId, amountPaise: paymentAmountPaise }]
      : [];

  const totalAllocatedPaise = requestedAllocations.reduce((sum, a) => sum + a.amountPaise, 0);
  if (totalAllocatedPaise > paymentAmountPaise) {
    throw new AppError("Total invoice allocations cannot exceed total payment amount", 400);
  }

  const allowOverpayment = org.taxSettings?.allowOverpaymentAdvance ?? false;
  const receiptPrefix = org.taxSettings?.receiptPrefix ?? "RCP";
  const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();

  try {
    const created = await prisma.$transaction(
      async (tx) => {
        if (idempotencyKey) {
          const replayTx = await tx.payment.findUnique({
            where: {
              organizationId_idempotencyKey: {
                organizationId: caller.organizationId,
                idempotencyKey,
              },
            },
            include: includeSpec,
          });
          if (replayTx) return { replay: true, payment: replayTx };
        }

        // Verify referenced invoices and prevent accidental overpayment
        const lockedInvoiceIds = [...new Set(requestedAllocations.map((a) => a.invoiceId))].sort();
        const invoiceMap = new Map<
          string,
          { id: string; invoiceNo: string; balanceDuePaise: number; taxRatioBps: number }
        >();

        for (const invId of lockedInvoiceIds) {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"inv-pay:" + invId}))`;
          const inv = await tx.invoice.findFirst({
            where: { id: invId, organizationId: caller.organizationId, memberId: member.id },
          });
          if (!inv) {
            throw new AppError("Referenced invoice not found for this member", 404);
          }
          if (inv.status === "DRAFT" || inv.status === "VOID") {
            throw new AppError(`Cannot allocate payments to a ${inv.status} invoice`, 400);
          }
          const totalPaise = toPaise(inv.totalInr);
          const paidPaise = toPaise(inv.amountPaidInr);
          const remainingDuePaise = Math.max(0, totalPaise - paidPaise);
          const taxTotalPaise = toPaise(inv.taxTotalInr);
          const taxRatioBps = totalPaise > 0 ? Math.round((taxTotalPaise * 10000) / totalPaise) : 0;

          invoiceMap.set(invId, {
            id: inv.id,
            invoiceNo: inv.invoiceNo,
            balanceDuePaise: remainingDuePaise,
            taxRatioBps,
          });
        }

        let proportionalGstPaise = 0;
        for (const alloc of requestedAllocations) {
          const info = invoiceMap.get(alloc.invoiceId)!;
          if (!allowOverpayment && alloc.amountPaise > info.balanceDuePaise) {
            throw new AppError(
              `Payment amount (${paiseToRupeeString(alloc.amountPaise)}) exceeds remaining balance (${paiseToRupeeString(info.balanceDuePaise)}) on invoice ${info.invoiceNo}`,
              400
            );
          }
          proportionalGstPaise += Math.round((alloc.amountPaise * info.taxRatioBps) / 10000);
        }

        const receiptNo = await generateNextDocumentNumber(tx, {
          organizationId: caller.organizationId,
          prefix: receiptPrefix,
          date: paidAt,
        });

        const payment = await tx.payment.create({
          data: {
            organizationId: caller.organizationId,
            branchId,
            memberId: member.id,
            membershipId: input.membershipId ?? null,
            invoiceId: requestedAllocations[0]?.invoiceId ?? input.invoiceId ?? null,
            receiptNo,
            amountInr: paiseToRupeeString(paymentAmountPaise),
            gstAmountInr: paiseToRupeeString(proportionalGstPaise),
            method: input.method,
            status: resolvedStatus,
            isVerifiedWebhook: false,
            idempotencyKey: idempotencyKey ?? null,
            createdByUserId: caller.userId,
            paidAt,
            referenceId: input.referenceId ?? null,
            notes: input.notes ?? null,
          },
        });

        // Only settled SUCCESS payments create ledger allocations & reduce invoice balance
        if (resolvedStatus === "SUCCESS" && requestedAllocations.length > 0) {
          for (const alloc of requestedAllocations) {
            await tx.paymentAllocation.create({
              data: {
                organizationId: caller.organizationId,
                paymentId: payment.id,
                invoiceId: alloc.invoiceId,
                memberId: member.id,
                allocatedAmountInr: paiseToRupeeString(alloc.amountPaise),
                allocatedAt: paidAt,
                createdByUserId: caller.userId,
              },
            });
            await recalculateInvoiceBalanceTx(tx, alloc.invoiceId);
          }
        }

        await tx.memberActivity.create({
          data: {
            organizationId: caller.organizationId,
            branchId,
            memberId: member.id,
            actorUserId: caller.userId,
            type: resolvedStatus === "SUCCESS" ? "PAYMENT_RECEIVED" : "PAYMENT_RECORDED",
            title: `Payment ${receiptNo} (${resolvedStatus})`,
            description: `INR ${paiseToRupeeString(paymentAmountPaise)} via ${input.method}${isOnlineGatewayMethod ? " (awaiting webhook verification)" : ""}`,
            metadata: { paymentId: payment.id, method: input.method, status: resolvedStatus },
          },
        });

        const hydrated = await tx.payment.findUniqueOrThrow({
          where: { id: payment.id },
          include: includeSpec,
        });
        return { replay: false, payment: hydrated };
      },
      { timeout: 45000, maxWait: 20000 }
    );

    if (!created.replay) {
      await recordAuditLog({
        organizationId: caller.organizationId,
        actorUserId: caller.userId,
        action: "PAYMENT_CREATED",
        targetType: "Payment",
        targetId: created.payment.id,
        metadata: {
          receiptNo: created.payment.receiptNo,
          amountInr: paiseToRupeeNumber(paymentAmountPaise),
          method: input.method,
          status: resolvedStatus,
        },
        ipAddress,
      });

      if (resolvedStatus === "SUCCESS") {
        await safeEmitAutomationEvent({
          organizationId: caller.organizationId,
          branchId: created.payment.branchId,
          triggerEvent: "PAYMENT_SUCCESS",
          memberId: created.payment.memberId,
          membershipId: created.payment.membershipId,
          paymentId: created.payment.id,
          dedupKeySuffix: created.payment.id,
        });
      }
    }

    invalidateOrgAnalyticsCache(caller.organizationId);

    return {
      idempotentReplay: created.replay,
      pendingGatewayVerification: isOnlineGatewayMethod && resolvedStatus === "PENDING",
      payment: serializePayment(created.payment),
    };
  } catch (err) {
    if (
      idempotencyKey &&
      err instanceof Prisma.PrismaClientKnownRequestError &&
      err.code === "P2002"
    ) {
      const replay = await prisma.payment.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId: caller.organizationId,
            idempotencyKey,
          },
        },
        include: includeSpec,
      });
      if (replay) {
        return {
          idempotentReplay: true,
          pendingGatewayVerification: false,
          payment: serializePayment(replay),
        };
      }
    }
    throw err;
  }
}

export async function listPayments(caller: AuthenticatedContext, query: ListPaymentsQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);

  const where: Prisma.PaymentWhereInput = {
    organizationId: caller.organizationId,
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
    ...(query.membershipId ? { membershipId: query.membershipId } : {}),
    ...(query.method ? { method: query.method } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { member: { assignedTrainerId: trainerScopeId } } : {}),
  };

  if (query.dateFrom || query.dateTo) {
    where.paidAt = {
      ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
      ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
    };
  }

  if (query.q) {
    where.OR = [
      { receiptNo: { contains: query.q, mode: "insensitive" } },
      { referenceId: { contains: query.q, mode: "insensitive" } },
      { member: { fullName: { contains: query.q, mode: "insensitive" } } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
        branch: { select: { id: true, code: true, name: true } },
        allocations: true,
        refunds: true,
      },
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializePayment),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getPaymentById(caller: AuthenticatedContext, paymentId: string) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const payment = await prisma.payment.findFirst({
    where: { id: paymentId, organizationId: caller.organizationId },
    include: {
      member: {
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          phone: true,
          assignedTrainerId: true,
        },
      },
      branch: { select: { id: true, code: true, name: true } },
      allocations: true,
      refunds: { orderBy: { refundDate: "desc" } },
    },
  });

  if (!payment) throw new AppError("Payment not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(payment.branchId)) {
    throw new AppError("Forbidden: payment belongs to an unassigned branch", 403);
  }
  if (trainerScopeId && payment.member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member payment", 403);
  }

  return serializePayment(payment);
}

export async function getPaymentStats(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branchFilter: Prisma.PaymentWhereInput = {
    organizationId: caller.organizationId,
    ...(branchId
      ? { branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
  };

  const [settledAgg, pendingCount, failedCount, refundAgg, methodGroups, dueAgg] = await Promise.all([
    prisma.payment.aggregate({
      where: { ...branchFilter, status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED", "REFUNDED"] } },
      _sum: { amountInr: true },
      _count: { _all: true },
    }),
    prisma.payment.count({ where: { ...branchFilter, status: "PENDING" } }),
    prisma.payment.count({ where: { ...branchFilter, status: "FAILED" } }),
    prisma.refund.aggregate({
      where: {
        organizationId: caller.organizationId,
        status: "PROCESSED",
        ...(branchId ? { branchId } : caller.allBranchesAccess ? {} : { branchId: { in: caller.branchIds } }),
      },
      _sum: { amountInr: true },
      _count: { _all: true },
    }),
    prisma.payment.groupBy({
      by: ["method"],
      where: { ...branchFilter, status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED"] } },
      _sum: { amountInr: true, refundedAmountInr: true },
      _count: { _all: true },
    }),
    prisma.invoice.aggregate({
      where: {
        organizationId: caller.organizationId,
        ...(branchId ? { branchId } : caller.allBranchesAccess ? {} : { branchId: { in: caller.branchIds } }),
        status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] },
      },
      _sum: { balanceDueInr: true },
    }),
  ]);

  const grossSettledPaise = toPaise(settledAgg._sum.amountInr ?? 0);
  const refundedPaise = toPaise(refundAgg._sum.amountInr ?? 0);

  return {
    totalCollectedInr: paiseToRupeeNumber(grossSettledPaise),
    totalRefundedInr: paiseToRupeeNumber(refundedPaise),
    netRevenueInr: paiseToRupeeNumber(Math.max(0, grossSettledPaise - refundedPaise)),
    settledCount: settledAgg._count._all,
    pendingCount,
    failedCount,
    refundCount: refundAgg._count._all,
    outstandingDuesInr: paiseToRupeeNumber(toPaise(dueAgg._sum.balanceDueInr ?? 0)),
    byMethod: methodGroups.map((m) => {
      const gross = toPaise(m._sum.amountInr ?? 0);
      const ref = toPaise(m._sum.refundedAmountInr ?? 0);
      return {
        method: m.method,
        count: m._count._all,
        grossInr: paiseToRupeeNumber(gross),
        netInr: paiseToRupeeNumber(Math.max(0, gross - ref)),
      };
    }),
  };
}

export async function createRefund(
  caller: AuthenticatedContext,
  paymentId: string,
  input: CreateRefundInput,
  headerIdempotencyKey?: string,
  ipAddress?: string
) {
  const idempotencyKey = input.idempotencyKey ?? headerIdempotencyKey;

  if (idempotencyKey) {
    const existingRefund = await prisma.refund.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: caller.organizationId,
          idempotencyKey,
        },
      },
    });
    if (existingRefund) {
      const pay = await getPaymentById(caller, existingRefund.paymentId);
      return { idempotentReplay: true, refund: existingRefund, payment: pay };
    }
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    include: { taxSettings: true },
  });
  const refundPrefix = org?.taxSettings?.refundPrefix ?? "RFN";
  const refundPaise = toPaise(input.amountInr);
  const refundDate = input.refundDate ? new Date(input.refundDate) : new Date();

  const result = await prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"pay-ref:" + paymentId}))`;

      const payment = await tx.payment.findFirst({
        where: { id: paymentId, organizationId: caller.organizationId },
        include: { allocations: true },
      });
      if (!payment) {
        throw new AppError("Payment not found in your organization", 404);
      }
      if (!caller.allBranchesAccess && !caller.branchIds.includes(payment.branchId)) {
        throw new AppError("Forbidden: you do not have access to this payment's branch", 403);
      }

      if (
        payment.status !== "SUCCESS" &&
        payment.status !== "PAID" &&
        payment.status !== "PARTIALLY_REFUNDED"
      ) {
        throw new AppError(`Cannot refund a payment with status ${payment.status}`, 400);
      }

      const originalPaise = toPaise(payment.amountInr);
      const alreadyRefundedPaise = toPaise(payment.refundedAmountInr);
      const refundablePaise = originalPaise - alreadyRefundedPaise;
      if (refundPaise > refundablePaise) {
        throw new AppError(
          `Refund amount (${paiseToRupeeString(refundPaise)}) exceeds remaining refundable amount (${paiseToRupeeString(refundablePaise)})`,
          400
        );
      }

      const refundNo = await generateNextDocumentNumber(tx, {
        organizationId: caller.organizationId,
        prefix: refundPrefix,
        date: refundDate,
      });

      const newRefundedTotalPaise = alreadyRefundedPaise + refundPaise;
      const nextPayStatus: PaymentStatus =
        newRefundedTotalPaise >= originalPaise
          ? PaymentStatus.REFUNDED
          : PaymentStatus.PARTIALLY_REFUNDED;

      const refund = await tx.refund.create({
        data: {
          organizationId: caller.organizationId,
          branchId: payment.branchId,
          paymentId: payment.id,
          memberId: payment.memberId,
          refundNo,
          amountInr: paiseToRupeeString(refundPaise),
          reason: input.reason,
          status: RefundStatus.PROCESSED,
          refundDate,
          referenceId: input.referenceId ?? null,
          idempotencyKey: idempotencyKey ?? null,
          createdByUserId: caller.userId,
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          refundedAmountInr: paiseToRupeeString(newRefundedTotalPaise),
          status: nextPayStatus,
        },
      });

      // Recompute linked invoice balances cleanly without deleting PaymentAllocations
      for (const alloc of payment.allocations) {
        await recalculateInvoiceBalanceTx(tx, alloc.invoiceId);
      }

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: payment.branchId,
          memberId: payment.memberId,
          actorUserId: caller.userId,
          type: "PAYMENT_REFUNDED",
          title: `Refund ${refundNo} (${nextPayStatus})`,
          description: `Refunded INR ${paiseToRupeeString(refundPaise)} against ${payment.receiptNo}. Reason: ${input.reason}`,
          metadata: { refundId: refund.id, paymentId: payment.id, refundAmountInr: paiseToRupeeNumber(refundPaise) },
        },
      });

      const updatedPayment = await tx.payment.findUniqueOrThrow({
        where: { id: payment.id },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true } },
          branch: { select: { id: true, code: true, name: true } },
          allocations: true,
          refunds: { orderBy: { refundDate: "desc" } },
        },
      });

      return { refund, updatedPayment };
    },
    { timeout: 45000, maxWait: 20000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "PAYMENT_REFUNDED",
    targetType: "Refund",
    targetId: result.refund.id,
    metadata: {
      refundNo: result.refund.refundNo,
      paymentId,
      amountInr: paiseToRupeeNumber(refundPaise),
    },
    ipAddress,
  });

  invalidateOrgAnalyticsCache(caller.organizationId);

  return {
    idempotentReplay: false,
    refund: {
      ...result.refund,
      amountInr: Number(result.refund.amountInr),
    },
    payment: serializePayment(result.updatedPayment),
  };
}

export async function getMemberBalance(caller: AuthenticatedContext, memberId: string) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const member = await prisma.member.findFirst({
    where: { id: memberId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, memberCode: true, fullName: true, branchId: true, assignedTrainerId: true },
  });

  if (!member) throw new AppError("Member not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }
  if (trainerScopeId && member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member balance", 403);
  }

  const now = new Date();
  const [invoicedAgg, unpaidInvoices, paymentAgg, refundAgg, recentPayments, recentRefunds] =
    await Promise.all([
      prisma.invoice.aggregate({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: { notIn: ["DRAFT", "VOID"] },
        },
        _sum: { totalInr: true, amountPaidInr: true, balanceDueInr: true },
      }),
      prisma.invoice.aggregate({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] },
          dueDate: { lt: now },
          balanceDueInr: { gt: 0 },
        },
        _sum: { balanceDueInr: true },
      }),
      prisma.payment.aggregate({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: { in: ["SUCCESS", "PAID", "PARTIALLY_REFUNDED", "REFUNDED"] },
        },
        _sum: { amountInr: true },
      }),
      prisma.refund.aggregate({
        where: {
          organizationId: caller.organizationId,
          memberId: member.id,
          status: "PROCESSED",
        },
        _sum: { amountInr: true },
      }),
      prisma.payment.findMany({
        where: { organizationId: caller.organizationId, memberId: member.id },
        orderBy: { paidAt: "desc" },
        take: 10,
      }),
      prisma.refund.findMany({
        where: { organizationId: caller.organizationId, memberId: member.id },
        orderBy: { refundDate: "desc" },
        take: 5,
      }),
    ]);

  const totalInvoicedPaise = toPaise(invoicedAgg._sum.totalInr ?? 0);
  const totalSettledPaise = toPaise(paymentAgg._sum.amountInr ?? 0);
  const totalRefundedPaise = toPaise(refundAgg._sum.amountInr ?? 0);
  const netPaidPaise = Math.max(0, totalSettledPaise - totalRefundedPaise);
  const outstandingBalancePaise = toPaise(invoicedAgg._sum.balanceDueInr ?? 0);
  const overdueAmountPaise = toPaise(unpaidInvoices._sum.balanceDueInr ?? 0);

  return {
    member,
    totalInvoicedInr: paiseToRupeeNumber(totalInvoicedPaise),
    totalPaidInr: paiseToRupeeNumber(netPaidPaise),
    outstandingBalanceInr: paiseToRupeeNumber(outstandingBalancePaise),
    overdueAmountInr: paiseToRupeeNumber(overdueAmountPaise),
    recentTransactions: [
      ...recentPayments.map((p) => ({
        kind: "PAYMENT" as const,
        id: p.id,
        referenceNo: p.receiptNo,
        amountInr: Number(p.amountInr),
        method: p.method,
        status: p.status,
        date: p.paidAt,
      })),
      ...recentRefunds.map((r) => ({
        kind: "REFUND" as const,
        id: r.id,
        referenceNo: r.refundNo,
        amountInr: Number(r.amountInr),
        method: "REFUND",
        status: r.status,
        date: r.refundDate,
      })),
    ].sort((a, b) => b.date.getTime() - a.date.getTime()).slice(0, 10),
  };
}
