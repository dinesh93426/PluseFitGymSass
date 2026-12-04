import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import {
  CloseCashRegisterSchema,
  CollectDuesSchema,
  CreateExpenseSchema,
  CreateInvoiceAndCollectSchema,
  CURRENCIES,
  OpenCashRegisterSchema,
  PromiseToPaySchema,
  RefundPaymentSchema,
  WriteOffInvoiceSchema,
  type CloseCashRegisterInput,
  type CollectDuesInput,
  type CreateExpenseInput,
  type CreateInvoiceAndCollectInput,
  type OpenCashRegisterInput,
  type RefundPaymentInput,
  type SupportedCurrency,
} from '@fitledger/shared';
import {
  ApprovalStatus,
  CashRegisterEntryType,
  CashRegisterStatus,
  CurrencyCode,
  InvoiceStatus,
  LedgerEntryType,
  PaymentMethod,
  PaymentStatus,
} from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { getFinancialYearLabel } from '../../common/time/branch-time.util';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';
import { renderInvoicePdfBuffer } from './pdf-generator.util';
import { computeInvoiceTaxTotals, escapeCsvCell } from './tax-invoice.util';

@Injectable()
export class BillingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createInvoiceAndCollect(
    auth: AuthPrincipal,
    input: CreateInvoiceAndCollectInput,
    idempotencyKey: string | undefined,
    meta: RequestMeta,
  ) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    if (idempotencyKey) {
      const existingPayment = await this.prisma.db.payment.findFirst({
        where: { idempotencyKey },
        include: { allocations: { include: { invoice: { include: { items: true } } } } },
      });
      if (existingPayment) {
        const linkedInvoice = existingPayment.allocations[0]?.invoice ?? null;
        return { idempotentReplay: true, invoice: linkedInvoice, payments: [existingPayment] };
      }
    }

    const [account, branch, member] = await Promise.all([
      this.prisma.raw.account.findUniqueOrThrow({ where: { id: accountId } }),
      this.prisma.db.branch.findFirst({ where: { id: input.branchId, deletedAt: null } }),
      input.memberId
        ? this.prisma.db.member.findFirst({ where: { id: input.memberId, deletedAt: null } })
        : Promise.resolve(null),
    ]);
    if (!branch) throw new NotFoundException('Branch not found');
    if (input.memberId && !member) throw new NotFoundException('Member not found');

    // Optional coupon lookup
    let couponDiscountMinor = 0;
    let couponId: string | null = null;
    if (input.couponCode) {
      const coupon = await this.prisma.db.coupon.findFirst({
        where: {
          code: input.couponCode.trim().toUpperCase(),
          isActive: true,
          deletedAt: null,
          validFrom: { lte: new Date() },
          OR: [{ validUntil: null }, { validUntil: { gte: new Date() } }],
        },
      });
      if (!coupon) throw new BadRequestException('Invalid or expired coupon code.');
      if (coupon.maxUses !== null && coupon.usedCount >= coupon.maxUses) {
        throw new BadRequestException('Coupon usage limit reached.');
      }
      const rawSub = input.items.reduce((sum, i) => sum + i.unitMinor * i.quantity, 0);
      if (coupon.minOrderMinor && rawSub < coupon.minOrderMinor) {
        throw new BadRequestException('Order total does not meet minimum coupon threshold.');
      }
      couponDiscountMinor =
        coupon.discountType === 'PERCENTAGE'
          ? Math.round((rawSub * coupon.discountValue) / 10000)
          : coupon.discountValue;
      if (coupon.maxDiscountMinor) {
        couponDiscountMinor = Math.min(couponDiscountMinor, coupon.maxDiscountMinor);
      }
      couponId = coupon.id;
    }

    const currencyMeta = CURRENCIES[account.currency as SupportedCurrency];
    const totals = computeInvoiceTaxTotals(input.items, {
      taxRegime: account.taxRegime,
      branchStateCode: branch.stateCode,
      placeOfSupply: input.placeOfSupply,
      invoiceDiscountMinor: input.discountMinor + couponDiscountMinor,
      roundToNearestMajorUnit: account.countryCode === 'IN',
      minorUnitFactor: currencyMeta.minorUnitFactor,
    });

    const fyStartMonth = account.countryCode === 'IN' ? 4 : 1;
    const now = new Date();
    const financialYear = getFinancialYearLabel(now, fyStartMonth, branch.timezone);

    const result = await this.prisma.raw.$transaction(async (tx) => {
      // Sequential gap-free per-branch/FY invoice numbering
      const seq = await tx.invoiceSequence.upsert({
        where: {
          branchId_financialYear_prefix: {
            branchId: branch.id,
            financialYear,
            prefix: branch.invoicePrefix,
          },
        },
        update: { lastNumber: { increment: 1 } },
        create: {
          accountId,
          branchId: branch.id,
          financialYear,
          prefix: branch.invoicePrefix,
          lastNumber: 1,
        },
      });
      const invoiceNumber = `${branch.invoicePrefix}/${financialYear}/${String(seq.lastNumber).padStart(5, '0')}`;

      const creditUsedMinor =
        input.applyMemberCredit && member && member.creditBalanceMinor > 0
          ? Math.min(member.creditBalanceMinor, totals.totalMinor)
          : 0;

      const totalCollected = input.payments.reduce((s, p) => s + p.amountMinor, 0);
      const effectivePaid = Math.min(totals.totalMinor, creditUsedMinor + totalCollected);
      const dueMinor = Math.max(0, totals.totalMinor - effectivePaid);
      const overpaymentMinor = Math.max(0, creditUsedMinor + totalCollected - totals.totalMinor);

      const status =
        dueMinor === 0
          ? InvoiceStatus.PAID
          : effectivePaid > 0
            ? InvoiceStatus.PARTIALLY_PAID
            : InvoiceStatus.ISSUED;

      const invoice = await tx.invoice.create({
        data: {
          accountId,
          branchId: branch.id,
          memberId: member?.id,
          invoiceNumber,
          financialYear,
          currency: account.currency as CurrencyCode,
          taxRegime: account.taxRegime,
          placeOfSupply: input.placeOfSupply,
          subtotalMinor: totals.subtotalMinor,
          discountMinor: totals.discountMinor,
          taxableMinor: totals.taxableMinor,
          cgstMinor: totals.cgstMinor,
          sgstMinor: totals.sgstMinor,
          igstMinor: totals.igstMinor,
          vatMinor: totals.vatMinor,
          roundOffMinor: totals.roundOffMinor,
          totalMinor: totals.totalMinor,
          paidMinor: effectivePaid,
          dueMinor,
          status,
          issuedAt: now,
          dueDate: input.dueDate ? new Date(input.dueDate) : undefined,
          notes: input.notes,
          createdBy: auth.userId,
          items: {
            create: input.items.map((item, idx) => ({
              accountId,
              itemType: item.itemType,
              referenceId: item.referenceId,
              description: item.description,
              hsnSac: item.hsnSac,
              quantity: item.quantity,
              unitMinor: item.unitMinor,
              discountMinor: item.discountMinor,
              taxRateBps: item.taxRateBps,
              taxMinor: totals.lineResults[idx]?.taxMinor ?? 0,
              totalMinor: totals.lineResults[idx]?.totalMinor ?? item.unitMinor * item.quantity,
            })),
          },
        },
        include: { items: true },
      });

      // Immutable LedgerEntry for invoice charge
      await tx.ledgerEntry.create({
        data: {
          accountId,
          branchId: branch.id,
          memberId: member?.id,
          entryType: LedgerEntryType.CHARGE,
          amountMinor: totals.totalMinor,
          currency: account.currency as CurrencyCode,
          referenceType: 'INVOICE',
          referenceId: invoice.id,
          description: `Invoice ${invoiceNumber}`,
          createdBy: auth.userId,
        },
      });

      if (couponId && member) {
        await tx.coupon.update({
          where: { id: couponId },
          data: { usedCount: { increment: 1 } },
        });
        await tx.couponRedemption.create({
          data: {
            accountId,
            couponId,
            memberId: member.id,
            invoiceId: invoice.id,
            discountMinor: couponDiscountMinor,
          },
        });
      }

      if (creditUsedMinor > 0 && member) {
        await tx.member.update({
          where: { id: member.id },
          data: { creditBalanceMinor: { decrement: creditUsedMinor } },
        });
        await tx.ledgerEntry.create({
          data: {
            accountId,
            branchId: branch.id,
            memberId: member.id,
            entryType: LedgerEntryType.ADVANCE_CREDIT,
            amountMinor: -creditUsedMinor,
            currency: account.currency as CurrencyCode,
            referenceType: 'INVOICE',
            referenceId: invoice.id,
            description: `Applied member credit balance to ${invoiceNumber}`,
            createdBy: auth.userId,
          },
        });
      }

      const openRegister = await tx.cashRegister.findFirst({
        where: { accountId, branchId: branch.id, status: CashRegisterStatus.OPEN },
        orderBy: { openedAt: 'desc' },
      });

      const createdPayments = [];
      let remainingToAllocate = Math.max(0, totals.totalMinor - creditUsedMinor);

      for (let i = 0; i < input.payments.length; i++) {
        const line = input.payments[i]!;
        const lineIdemKey = idempotencyKey ? `${idempotencyKey}:${i}` : undefined;
        const payment = await tx.payment.create({
          data: {
            accountId,
            branchId: branch.id,
            memberId: member?.id,
            amountMinor: line.amountMinor,
            currency: account.currency as CurrencyCode,
            method: line.method as PaymentMethod,
            status: PaymentStatus.CAPTURED,
            referenceNumber: line.referenceNumber,
            idempotencyKey: lineIdemKey,
            collectedByUserId: auth.userId,
            notes: line.notes,
            createdBy: auth.userId,
          },
        });

        const alloc = Math.min(line.amountMinor, remainingToAllocate);
        remainingToAllocate -= alloc;

        if (alloc > 0) {
          await tx.paymentAllocation.create({
            data: {
              accountId,
              paymentId: payment.id,
              invoiceId: invoice.id,
              allocatedMinor: alloc,
            },
          });
        }

        await tx.ledgerEntry.create({
          data: {
            accountId,
            branchId: branch.id,
            memberId: member?.id,
            entryType: LedgerEntryType.PAYMENT,
            amountMinor: -line.amountMinor,
            currency: account.currency as CurrencyCode,
            referenceType: 'PAYMENT',
            referenceId: payment.id,
            description: `Payment (${line.method}) for ${invoiceNumber}`,
            createdBy: auth.userId,
          },
        });

        if (line.method === 'CASH' && openRegister) {
          await tx.cashRegisterEntry.create({
            data: {
              accountId,
              cashRegisterId: openRegister.id,
              entryType: CashRegisterEntryType.COLLECTION,
              amountMinor: line.amountMinor,
              referenceId: payment.id,
              notes: invoiceNumber,
              createdBy: auth.userId,
            },
          });
        }

        createdPayments.push(payment);
      }

      if (overpaymentMinor > 0 && member) {
        await tx.member.update({
          where: { id: member.id },
          data: { creditBalanceMinor: { increment: overpaymentMinor } },
        });
      }

      return { invoice, payments: createdPayments };
    });

    await this.auditService.log({
      accountId,
      branchId: branch.id,
      actorUserId: auth.userId,
      action: 'invoice.created',
      entityType: 'Invoice',
      entityId: result.invoice.id,
      afterJson: {
        invoiceNumber: result.invoice.invoiceNumber,
        totalMinor: result.invoice.totalMinor,
        paidMinor: result.invoice.paidMinor,
        dueMinor: result.invoice.dueMinor,
      },
      ...meta,
    });

    return { idempotentReplay: false, ...result };
  }

  async collectDues(
    auth: AuthPrincipal,
    input: CollectDuesInput,
    idempotencyKey: string | undefined,
    meta: RequestMeta,
  ) {
    const accountId = auth.accountId!;
    const invoice = await this.prisma.db.invoice.findFirst({
      where: { id: input.invoiceId, deletedAt: null },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    assertBranchAccess(auth, invoice.branchId);
    if (invoice.dueMinor <= 0) {
      throw new BadRequestException('Invoice has no remaining dues.');
    }

    const totalPay = input.payments.reduce((s, p) => s + p.amountMinor, 0);
    const applied = Math.min(invoice.dueMinor, totalPay);
    const nextDue = invoice.dueMinor - applied;
    const nextPaid = invoice.paidMinor + applied;
    const nextStatus = nextDue === 0 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID;

    const updated = await this.prisma.raw.$transaction(async (tx) => {
      const inv = await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidMinor: nextPaid, dueMinor: nextDue, status: nextStatus },
      });

      const payments = [];
      for (let i = 0; i < input.payments.length; i++) {
        const line = input.payments[i]!;
        const p = await tx.payment.create({
          data: {
            accountId,
            branchId: invoice.branchId,
            memberId: invoice.memberId,
            amountMinor: line.amountMinor,
            currency: invoice.currency,
            method: line.method as PaymentMethod,
            status: PaymentStatus.CAPTURED,
            referenceNumber: line.referenceNumber,
            idempotencyKey: idempotencyKey ? `${idempotencyKey}:${i}` : undefined,
            collectedByUserId: auth.userId,
            createdBy: auth.userId,
          },
        });
        await tx.paymentAllocation.create({
          data: {
            accountId,
            paymentId: p.id,
            invoiceId: invoice.id,
            allocatedMinor: Math.min(line.amountMinor, applied),
          },
        });
        await tx.ledgerEntry.create({
          data: {
            accountId,
            branchId: invoice.branchId,
            memberId: invoice.memberId,
            entryType: LedgerEntryType.PAYMENT,
            amountMinor: -line.amountMinor,
            currency: invoice.currency,
            referenceType: 'PAYMENT',
            referenceId: p.id,
            description: `Due collection for ${invoice.invoiceNumber}`,
            createdBy: auth.userId,
          },
        });
        payments.push(p);
      }

      if (totalPay > invoice.dueMinor && invoice.memberId) {
        await tx.member.update({
          where: { id: invoice.memberId },
          data: { creditBalanceMinor: { increment: totalPay - invoice.dueMinor } },
        });
      }

      return { invoice: inv, payments };
    });

    await this.auditService.log({
      accountId,
      branchId: invoice.branchId,
      actorUserId: auth.userId,
      action: 'invoice.dues.collected',
      entityType: 'Invoice',
      entityId: invoice.id,
      afterJson: { totalPay, nextDue, nextStatus },
      ...meta,
    });

    return updated;
  }

  async listInvoices(auth: AuthPrincipal, branchId?: string, status?: InvoiceStatus) {
    if (branchId) assertBranchAccess(auth, branchId);
    return this.prisma.db.invoice.findMany({
      where: {
        deletedAt: null,
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        member: { select: { id: true, fullName: true, memberCode: true, phone: true } },
        branch: { select: { id: true, code: true, name: true } },
        items: true,
      },
      orderBy: { issuedAt: 'desc' },
      take: 100,
    });
  }

  async getDuesWithAging(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    const dues = await this.prisma.db.invoice.findMany({
      where: {
        deletedAt: null,
        dueMinor: { gt: 0 },
        status: { in: [InvoiceStatus.ISSUED, InvoiceStatus.PARTIALLY_PAID, InvoiceStatus.OVERDUE] },
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
      },
      include: {
        member: { select: { id: true, fullName: true, phone: true, memberCode: true } },
        branch: { select: { id: true, code: true, name: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    const now = Date.now();
    const buckets = { current: 0, days1to7: 0, days8to30: 0, days31to60: 0, days60Plus: 0 };

    const items = dues.map((inv) => {
      const refDate = (inv.dueDate ?? inv.issuedAt).getTime();
      const overdueDays = Math.max(0, Math.floor((now - refDate) / 86_400_000));
      if (overdueDays === 0) buckets.current += inv.dueMinor;
      else if (overdueDays <= 7) buckets.days1to7 += inv.dueMinor;
      else if (overdueDays <= 30) buckets.days8to30 += inv.dueMinor;
      else if (overdueDays <= 60) buckets.days31to60 += inv.dueMinor;
      else buckets.days60Plus += inv.dueMinor;
      return { ...inv, overdueDays };
    });

    return { buckets, items };
  }

  async setPromiseToPay(
    auth: AuthPrincipal,
    invoiceId: string,
    promiseToPayAt: string,
    notes?: string,
  ) {
    const invoice = await this.prisma.db.invoice.findFirst({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    assertBranchAccess(auth, invoice.branchId);

    return this.prisma.db.invoice.update({
      where: { id: invoiceId },
      data: {
        promiseToPayAt: new Date(promiseToPayAt),
        ...(notes ? { notes } : {}),
      },
    });
  }

  async writeOffInvoice(
    auth: AuthPrincipal,
    invoiceId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const invoice = await this.prisma.db.invoice.findFirst({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundException('Invoice not found');
    assertBranchAccess(auth, invoice.branchId);
    if (invoice.dueMinor <= 0) throw new BadRequestException('No open balance to write off.');

    const writeOffMinor = invoice.dueMinor;
    await this.prisma.raw.$transaction(async (tx) => {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: { dueMinor: 0, status: InvoiceStatus.VOID, notes: `Write-off: ${reason}` },
      });
      await tx.ledgerEntry.create({
        data: {
          accountId: auth.accountId!,
          branchId: invoice.branchId,
          memberId: invoice.memberId,
          entryType: LedgerEntryType.WRITE_OFF,
          amountMinor: -writeOffMinor,
          currency: invoice.currency,
          referenceType: 'INVOICE',
          referenceId: invoice.id,
          description: `Write-off ${invoice.invoiceNumber}: ${reason}`,
          createdBy: auth.userId,
        },
      });
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: invoice.branchId,
      actorUserId: auth.userId,
      action: 'invoice.written_off',
      entityType: 'Invoice',
      entityId: invoiceId,
      afterJson: { writeOffMinor, reason },
      ...meta,
    });

    return { writtenOff: true, writeOffMinor };
  }

  async refundPayment(
    auth: AuthPrincipal,
    paymentId: string,
    input: RefundPaymentInput,
    meta: RequestMeta,
  ) {
    const payment = await this.prisma.db.payment.findFirst({
      where: { id: paymentId, deletedAt: null },
      include: { refunds: true, allocations: true },
    });
    if (!payment) throw new NotFoundException('Payment not found');
    assertBranchAccess(auth, payment.branchId);

    const alreadyRefunded = payment.refunds.reduce((s, r) => s + r.amountMinor, 0);
    if (alreadyRefunded + input.amountMinor > payment.amountMinor) {
      throw new BadRequestException('Refund amount exceeds remaining refundable payment amount.');
    }

    const isFull = alreadyRefunded + input.amountMinor === payment.amountMinor;
    const refund = await this.prisma.raw.$transaction(async (tx) => {
      const created = await tx.refund.create({
        data: {
          accountId: auth.accountId!,
          branchId: payment.branchId,
          paymentId: payment.id,
          amountMinor: input.amountMinor,
          reason: input.reason,
          status: ApprovalStatus.APPROVED,
          approvedBy: auth.userId,
          createdBy: auth.userId,
        },
      });

      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: isFull ? PaymentStatus.REFUNDED : PaymentStatus.PARTIALLY_REFUNDED,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          accountId: auth.accountId!,
          branchId: payment.branchId,
          memberId: payment.memberId,
          entryType: LedgerEntryType.REFUND,
          amountMinor: input.amountMinor,
          currency: payment.currency,
          referenceType: 'REFUND',
          referenceId: created.id,
          description: `Refund: ${input.reason}`,
          createdBy: auth.userId,
        },
      });

      const targetInvoiceId = input.invoiceId ?? payment.allocations[0]?.invoiceId;
      if (input.issueCreditNote && targetInvoiceId) {
        const cnCount = await tx.creditNote.count({ where: { branchId: payment.branchId } });
        await tx.creditNote.create({
          data: {
            accountId: auth.accountId!,
            branchId: payment.branchId,
            invoiceId: targetInvoiceId,
            creditNoteNumber: `CN/${new Date().getUTCFullYear()}/${String(cnCount + 1).padStart(5, '0')}`,
            amountMinor: input.amountMinor,
            reason: input.reason,
            createdBy: auth.userId,
          },
        });
      }

      return created;
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: payment.branchId,
      actorUserId: auth.userId,
      action: 'payment.refunded',
      entityType: 'Refund',
      entityId: refund.id,
      afterJson: { paymentId, amountMinor: input.amountMinor, reason: input.reason },
      ...meta,
    });

    return refund;
  }

  async generateInvoicePdf(auth: AuthPrincipal, invoiceId: string, duplicateCopy = false) {
    const invoice = await this.prisma.db.invoice.findFirst({
      where: { id: invoiceId, deletedAt: null },
      include: {
        account: true,
        branch: true,
        member: true,
        items: true,
      },
    });
    if (!invoice) throw new NotFoundException('Invoice not found');
    assertBranchAccess(auth, invoice.branchId);

    const currencyMeta = CURRENCIES[invoice.currency as SupportedCurrency];
    return {
      invoiceNumber: invoice.invoiceNumber,
      buffer: renderInvoicePdfBuffer({
        businessName: invoice.account.businessName,
        taxRegistrationNo: invoice.branch.taxRegistrationNo ?? invoice.account.taxRegistrationNo,
        branchName: invoice.branch.name,
        invoiceNumber: invoice.invoiceNumber,
        issuedAtIso: invoice.issuedAt.toISOString(),
        memberName: invoice.member?.fullName ?? 'Walk-in Customer',
        memberCode: invoice.member?.memberCode,
        currency: invoice.currency,
        minorUnitFactor: currencyMeta.minorUnitFactor,
        taxRegime: invoice.taxRegime,
        items: invoice.items,
        subtotalMinor: invoice.subtotalMinor,
        discountMinor: invoice.discountMinor,
        taxableMinor: invoice.taxableMinor,
        cgstMinor: invoice.cgstMinor,
        sgstMinor: invoice.sgstMinor,
        igstMinor: invoice.igstMinor,
        vatMinor: invoice.vatMinor,
        totalMinor: invoice.totalMinor,
        paidMinor: invoice.paidMinor,
        dueMinor: invoice.dueMinor,
        duplicateCopy,
      }),
    };
  }

  async openCashRegister(
    auth: AuthPrincipal,
    input: OpenCashRegisterInput,
    meta: RequestMeta,
  ) {
    assertBranchAccess(auth, input.branchId);
    const existing = await this.prisma.db.cashRegister.findFirst({
      where: { branchId: input.branchId, status: CashRegisterStatus.OPEN },
    });
    if (existing) {
      throw new BadRequestException('A cash register shift is already open for this branch.');
    }

    const reg = await this.prisma.db.cashRegister.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        openedByUserId: auth.userId,
        openingBalanceMinor: input.openingBalanceMinor,
        notes: input.notes,
        entries: {
          create: {
            accountId: auth.accountId!,
            entryType: CashRegisterEntryType.OPENING_FLOAT,
            amountMinor: input.openingBalanceMinor,
            createdBy: auth.userId,
          },
        },
      },
      include: { entries: true },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: input.branchId,
      actorUserId: auth.userId,
      action: 'cash_register.opened',
      entityType: 'CashRegister',
      entityId: reg.id,
      afterJson: { openingBalanceMinor: input.openingBalanceMinor },
      ...meta,
    });

    return reg;
  }

  async closeCashRegister(
    auth: AuthPrincipal,
    registerId: string,
    input: CloseCashRegisterInput,
    meta: RequestMeta,
  ) {
    const reg = await this.prisma.db.cashRegister.findFirst({
      where: { id: registerId },
      include: { entries: true },
    });
    if (!reg) throw new NotFoundException('Cash register not found');
    assertBranchAccess(auth, reg.branchId);
    if (reg.status !== CashRegisterStatus.OPEN) {
      throw new BadRequestException('Cash register is already closed.');
    }

    const expectedClosingMinor = reg.entries.reduce((sum, e) => {
      if (e.entryType === CashRegisterEntryType.EXPENSE_PAYOUT || e.entryType === CashRegisterEntryType.CASH_DROP) {
        return sum - e.amountMinor;
      }
      if (e.entryType === CashRegisterEntryType.CLOSING_COUNT) return sum;
      return sum + e.amountMinor;
    }, 0);

    const varianceMinor = input.actualClosingMinor - expectedClosingMinor;

    const closed = await this.prisma.db.cashRegister.update({
      where: { id: reg.id },
      data: {
        status: CashRegisterStatus.CLOSED,
        closedByUserId: auth.userId,
        closedAt: new Date(),
        expectedClosingMinor,
        actualClosingMinor: input.actualClosingMinor,
        varianceMinor,
        notes: input.notes ?? reg.notes,
      },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: reg.branchId,
      actorUserId: auth.userId,
      action: 'cash_register.closed',
      entityType: 'CashRegister',
      entityId: reg.id,
      afterJson: { expectedClosingMinor, actualClosingMinor: input.actualClosingMinor, varianceMinor },
      ...meta,
    });

    return closed;
  }

  async createExpense(auth: AuthPrincipal, input: CreateExpenseInput, meta: RequestMeta) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    const category = await this.prisma.db.expenseCategory.upsert({
      where: { accountId_name: { accountId, name: input.categoryName } },
      update: {},
      create: { accountId, name: input.categoryName },
    });

    let vendorId: string | undefined;
    if (input.vendorName) {
      const existingVendor = await this.prisma.db.vendor.findFirst({
        where: { name: input.vendorName, deletedAt: null },
      });
      const vendor =
        existingVendor ??
        (await this.prisma.db.vendor.create({ data: { accountId, name: input.vendorName } }));
      vendorId = vendor.id;
    }

    const expense = await this.prisma.db.expense.create({
      data: {
        accountId,
        branchId: input.branchId,
        categoryId: category.id,
        vendorId,
        title: input.title,
        amountMinor: input.amountMinor,
        taxMinor: input.taxMinor,
        paymentMethod: input.paymentMethod as PaymentMethod,
        expenseDate: new Date(input.expenseDate),
        isRecurring: input.isRecurring,
        notes: input.notes,
        createdBy: auth.userId,
      },
      include: { category: true, vendor: true },
    });

    await this.auditService.log({
      accountId,
      branchId: input.branchId,
      actorUserId: auth.userId,
      action: 'expense.created',
      entityType: 'Expense',
      entityId: expense.id,
      afterJson: { title: expense.title, amountMinor: expense.amountMinor },
      ...meta,
    });

    return expense;
  }

  async listExpenses(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    return this.prisma.db.expense.findMany({
      where: {
        deletedAt: null,
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
      },
      include: { category: true, vendor: true, branch: { select: { id: true, code: true, name: true } } },
      orderBy: { expenseDate: 'desc' },
      take: 100,
    });
  }

  async exportGstr1Csv(auth: AuthPrincipal): Promise<string> {
    const invoices = await this.listInvoices(auth);
    const lines = [
      'InvoiceNumber,Date,Customer,PlaceOfSupply,TaxableMinor,CGSTMinor,SGSTMinor,IGSTMinor,VATMinor,TotalMinor,Status',
    ];
    for (const inv of invoices) {
      lines.push(
        [
          inv.invoiceNumber,
          inv.issuedAt.toISOString().slice(0, 10),
          inv.member?.fullName ?? 'Walk-in',
          inv.placeOfSupply ?? '',
          inv.taxableMinor,
          inv.cgstMinor,
          inv.sgstMinor,
          inv.igstMinor,
          inv.vatMinor,
          inv.totalMinor,
          inv.status,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    return lines.join('\n');
  }

  async exportTallyXml(auth: AuthPrincipal): Promise<string> {
    const invoices = await this.listInvoices(auth);
    const vouchers = invoices
      .map(
        (inv) =>
          `    <TALLYMESSAGE><VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>${inv.issuedAt.toISOString().slice(0, 10).replace(/-/g, '')}</DATE><VOUCHERNUMBER>${inv.invoiceNumber}</VOUCHERNUMBER><PARTYLEDGERNAME>${inv.member?.fullName ?? 'Cash'}</PARTYLEDGERNAME><AMOUNT>${(inv.totalMinor / 100).toFixed(2)}</AMOUNT></VOUCHER></TALLYMESSAGE>`,
      )
      .join('\n');

    return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE>\n  <BODY>\n${vouchers}\n  </BODY>\n</ENVELOPE>\n`;
  }
}

@ApiTags('Billing & Finance')
@ApiBearerAuth()
@Controller('billing')
export class BillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('invoices')
  @Auth('invoice.view')
  @ApiOperation({ summary: 'List GST/VAT invoices' })
  listInvoices(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.billingService.listInvoices(auth, branchId);
  }

  @Post('invoices')
  @Auth('payment.collect')
  @ApiHeader({ name: 'idempotency-key', required: false })
  @ApiOperation({ summary: 'Create GST/VAT invoice and collect full/partial/split payment' })
  createAndCollect(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateInvoiceAndCollectSchema)) body: CreateInvoiceAndCollectInput,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.createInvoiceAndCollect(
      auth,
      body,
      idempotencyKey,
      extractRequestMeta(req),
    );
  }

  @Get('invoices/:id/pdf')
  @Auth('invoice.view')
  @ApiOperation({ summary: 'Download GST/VAT tax invoice PDF' })
  async downloadPdf(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Query('duplicate') duplicate: string | undefined,
    @Res() res: Response,
  ) {
    const { invoiceNumber, buffer } = await this.billingService.generateInvoicePdf(
      auth,
      id,
      duplicate === 'true',
    );
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '_')}.pdf"`,
    );
    res.send(buffer);
  }

  @Get('dues')
  @Auth('payment.view')
  @ApiOperation({ summary: 'Get unpaid/partial dues list with aging buckets' })
  dues(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.billingService.getDuesWithAging(auth, branchId);
  }

  @Post('dues/collect')
  @Auth('payment.collect')
  @ApiHeader({ name: 'idempotency-key', required: false })
  @ApiOperation({ summary: 'Collect partial or full payment against an existing due invoice' })
  collectDues(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CollectDuesSchema)) body: CollectDuesInput,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.collectDues(auth, body, idempotencyKey, extractRequestMeta(req));
  }

  @Patch('invoices/:id/promise-to-pay')
  @Auth('payment.view')
  @ApiOperation({ summary: 'Set promise-to-pay date on an overdue invoice' })
  promiseToPay(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(PromiseToPaySchema))
    body: { promiseToPayAt: string; notes?: string },
  ) {
    return this.billingService.setPromiseToPay(auth, id, body.promiseToPayAt, body.notes);
  }

  @Post('invoices/:id/write-off')
  @Auth('payment.writeoff')
  @ApiOperation({ summary: 'Write off remaining invoice dues (audited)' })
  writeOff(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(WriteOffInvoiceSchema)) body: { reason: string },
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.writeOffInvoice(auth, id, body.reason, extractRequestMeta(req));
  }

  @Post('payments/:paymentId/refund')
  @Auth('payment.refund')
  @ApiOperation({ summary: 'Issue full or partial refund + optional credit note (audited)' })
  refund(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('paymentId') paymentId: string,
    @Body(new ZodValidationPipe(RefundPaymentSchema)) body: RefundPaymentInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.refundPayment(auth, paymentId, body, extractRequestMeta(req));
  }

  @Post('cash-registers/open')
  @Auth('cash_register.manage')
  @ApiOperation({ summary: 'Open daily cash register shift' })
  openRegister(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(OpenCashRegisterSchema)) body: OpenCashRegisterInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.openCashRegister(auth, body, extractRequestMeta(req));
  }

  @Post('cash-registers/:id/close')
  @Auth('cash_register.manage')
  @ApiOperation({ summary: 'Close daily cash register shift and compute variance' })
  closeRegister(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CloseCashRegisterSchema)) body: CloseCashRegisterInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.closeCashRegister(auth, id, body, extractRequestMeta(req));
  }

  @Get('expenses')
  @Auth('expense.view')
  @ApiOperation({ summary: 'List branch expenses' })
  listExpenses(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.billingService.listExpenses(auth, branchId);
  }

  @Post('expenses')
  @Auth('expense.manage')
  @ApiOperation({ summary: 'Record a branch expense' })
  createExpense(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateExpenseSchema)) body: CreateExpenseInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.billingService.createExpense(auth, body, extractRequestMeta(req));
  }

  @Get('exports/gstr1.csv')
  @Auth('report.finance.export')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Export GSTR-1 / Zoho-compatible sales register CSV' })
  exportGstr1(@CurrentAuth() auth: AuthPrincipal) {
    return this.billingService.exportGstr1Csv(auth);
  }

  @Get('exports/tally.xml')
  @Auth('report.finance.export')
  @Header('Content-Type', 'application/xml; charset=utf-8')
  @ApiOperation({ summary: 'Export Tally sales vouchers XML' })
  exportTally(@CurrentAuth() auth: AuthPrincipal) {
    return this.billingService.exportTallyXml(auth);
  }
}

@Module({
  controllers: [BillingController],
  providers: [BillingService],
  exports: [BillingService],
})
export class BillingModule {}

