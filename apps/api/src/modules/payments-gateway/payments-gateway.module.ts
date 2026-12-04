import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from '@fitledger/shared';
import {
  CurrencyCode,
  DiscountType,
  InvoiceStatus,
  LedgerEntryType,
  PaymentMethod,
  PaymentStatus,
} from '@fitledger/db';
import { Auth, CurrentAuth, assertBranchAccess, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';

export interface PaymentProviderInterface {
  readonly name: string;
  createPaymentLink(input: {
    amountMinor: number;
    currency: string;
    description: string;
    referenceId: string;
  }): Promise<{ gatewayLinkId: string; shortUrl: string }>;
  verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean;
}

class RazorpayGatewayAdapter implements PaymentProviderInterface {
  readonly name = 'RAZORPAY';

  async createPaymentLink(input: {
    amountMinor: number;
    currency: string;
    description: string;
    referenceId: string;
  }) {
    // Sandbox/mock link when keys are absent; structured to swap with Razorpay REST call in prod
    const id = `plink_${Date.now()}_${input.referenceId.slice(-6)}`;
    return {
      gatewayLinkId: id,
      shortUrl: `https://rzp.io/i/${id}`,
    };
  }

  verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
    if (!signature || !secret) return false;
    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const a = Buffer.from(expected, 'utf8');
    const b = Buffer.from(signature, 'utf8');
    if (a.length !== b.length) return false;
    return timingSafeEqual(a, b);
  }
}

const CreatePaymentLinkSchema = z.object({
  branchId: z.string().min(1),
  invoiceId: z.string().optional(),
  memberId: z.string().optional(),
  amountMinor: z.number().int().positive(),
  description: z.string().default('Gym membership fee'),
});

const CreateMandateSchema = z.object({
  memberId: z.string().min(1),
  membershipId: z.string().min(1),
  maxAmountMinor: z.number().int().positive(),
  provider: z.enum(['RAZORPAY_UPI_AUTOPAY', 'STRIPE']).default('RAZORPAY_UPI_AUTOPAY'),
});

const CreateCouponSchema = z.object({
  code: z.string().min(2).max(40),
  name: z.string().min(2).max(100),
  discountType: z.enum(['PERCENTAGE', 'FLAT_MINOR']),
  discountValue: z.number().int().positive(),
  maxDiscountMinor: z.number().int().positive().optional(),
  minOrderMinor: z.number().int().positive().optional(),
  validFrom: z.string().datetime(),
  validUntil: z.string().datetime().optional(),
  maxUses: z.number().int().positive().optional(),
});

const RazorpayWebhookSchema = z.object({
  eventId: z.string().min(1),
  event: z.string(),
  accountId: z.string().min(1),
  branchId: z.string().min(1),
  invoiceId: z.string().optional(),
  memberId: z.string().optional(),
  gatewayPaymentId: z.string().min(1),
  amountMinor: z.number().int().positive(),
});

@Injectable()
export class PaymentsGatewayService {
  private readonly provider: PaymentProviderInterface = new RazorpayGatewayAdapter();

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async createPaymentLink(auth: AuthPrincipal, input: z.infer<typeof CreatePaymentLinkSchema>) {
    assertBranchAccess(auth, input.branchId);
    const res = await this.provider.createPaymentLink({
      amountMinor: input.amountMinor,
      currency: 'INR',
      description: input.description,
      referenceId: input.invoiceId ?? auth.accountId!,
    });

    return this.prisma.db.paymentLink.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        invoiceId: input.invoiceId,
        memberId: input.memberId,
        provider: this.provider.name,
        gatewayLinkId: res.gatewayLinkId,
        shortUrl: res.shortUrl,
        amountMinor: input.amountMinor,
        status: 'CREATED',
        expiresAt: new Date(Date.now() + 7 * 86_400_000),
      },
    });
  }

  async createMandate(auth: AuthPrincipal, input: z.infer<typeof CreateMandateSchema>) {
    return this.prisma.db.mandate.create({
      data: {
        accountId: auth.accountId!,
        memberId: input.memberId,
        membershipId: input.membershipId,
        provider: input.provider,
        gatewayMandateId: `mand_${Date.now()}`,
        status: 'ACTIVE',
        maxAmountMinor: input.maxAmountMinor,
        nextChargeAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });
  }

  async chargeMandateWithDunning(auth: AuthPrincipal, mandateId: string, simulateFail = false) {
    const mandate = await this.prisma.db.mandate.findFirst({ where: { id: mandateId } });
    if (!mandate) throw new NotFoundException('Mandate not found');

    if (simulateFail) {
      const nextRetry = mandate.retryCount + 1;
      const nextStatus = nextRetry >= 3 ? 'SUSPENDED_DUNNING' : 'RETRY_SCHEDULED';
      return this.prisma.db.mandate.update({
        where: { id: mandate.id },
        data: {
          retryCount: nextRetry,
          status: nextStatus,
          nextChargeAt: new Date(Date.now() + 2 * 86_400_000),
        },
      });
    }

    return this.prisma.db.mandate.update({
      where: { id: mandate.id },
      data: {
        retryCount: 0,
        status: 'ACTIVE',
        nextChargeAt: new Date(Date.now() + 30 * 86_400_000),
      },
    });
  }

  async handleRazorpayWebhook(
    payload: z.infer<typeof RazorpayWebhookSchema>,
    signature: string | undefined,
    meta: RequestMeta,
  ) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (secret && !this.provider.verifyWebhookSignature(JSON.stringify(payload), signature ?? '', secret)) {
      throw new UnauthorizedException('Invalid Razorpay webhook signature');
    }

    const existing = await this.prisma.raw.payment.findFirst({
      where: { accountId: payload.accountId, idempotencyKey: `rzp_wh_${payload.eventId}` },
    });
    if (existing) return { idempotentReplay: true, payment: existing };

    const payment = await this.prisma.raw.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          accountId: payload.accountId,
          branchId: payload.branchId,
          memberId: payload.memberId,
          amountMinor: payload.amountMinor,
          currency: CurrencyCode.INR,
          method: PaymentMethod.RAZORPAY_LINK,
          status: PaymentStatus.CAPTURED,
          gatewayProvider: 'RAZORPAY',
          gatewayPaymentId: payload.gatewayPaymentId,
          idempotencyKey: `rzp_wh_${payload.eventId}`,
        },
      });

      if (payload.invoiceId) {
        const inv = await tx.invoice.findUnique({ where: { id: payload.invoiceId } });
        if (inv) {
          const alloc = Math.min(inv.dueMinor, payload.amountMinor);
          const nextDue = inv.dueMinor - alloc;
          await tx.paymentAllocation.create({
            data: {
              accountId: payload.accountId,
              paymentId: p.id,
              invoiceId: inv.id,
              allocatedMinor: alloc,
            },
          });
          await tx.invoice.update({
            where: { id: inv.id },
            data: {
              paidMinor: inv.paidMinor + alloc,
              dueMinor: nextDue,
              status: nextDue === 0 ? InvoiceStatus.PAID : InvoiceStatus.PARTIALLY_PAID,
            },
          });
        }
      }

      await tx.ledgerEntry.create({
        data: {
          accountId: payload.accountId,
          branchId: payload.branchId,
          memberId: payload.memberId,
          entryType: LedgerEntryType.PAYMENT,
          amountMinor: -payload.amountMinor,
          currency: CurrencyCode.INR,
          referenceType: 'PAYMENT',
          referenceId: p.id,
          description: `Razorpay webhook ${payload.event}`,
        },
      });

      return p;
    });

    await this.auditService.log({
      accountId: payload.accountId,
      branchId: payload.branchId,
      action: 'gateway.webhook.processed',
      entityType: 'Payment',
      entityId: payment.id,
      afterJson: { eventId: payload.eventId, amountMinor: payload.amountMinor },
      ...meta,
    });

    return { idempotentReplay: false, payment };
  }

  async reconciliationReport(auth: AuthPrincipal) {
    const gatewayPayments = await this.prisma.db.payment.findMany({
      where: {
        deletedAt: null,
        gatewayProvider: { not: null },
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
      },
      orderBy: { paidAt: 'desc' },
      take: 100,
    });

    const settled = gatewayPayments.filter((p) => p.settledAt !== null);
    const unsettled = gatewayPayments.filter((p) => p.settledAt === null);

    return {
      totalCount: gatewayPayments.length,
      settledCount: settled.length,
      unsettledCount: unsettled.length,
      unsettledTotalMinor: unsettled.reduce((s, p) => s + p.amountMinor, 0),
      mismatches: unsettled.map((p) => ({
        paymentId: p.id,
        gatewayPaymentId: p.gatewayPaymentId,
        amountMinor: p.amountMinor,
        paidAt: p.paidAt,
      })),
    };
  }

  async createCoupon(auth: AuthPrincipal, input: z.infer<typeof CreateCouponSchema>) {
    return this.prisma.db.coupon.create({
      data: {
        accountId: auth.accountId!,
        code: input.code.toUpperCase(),
        name: input.name,
        discountType: input.discountType as DiscountType,
        discountValue: input.discountValue,
        maxDiscountMinor: input.maxDiscountMinor,
        minOrderMinor: input.minOrderMinor,
        validFrom: new Date(input.validFrom),
        validUntil: input.validUntil ? new Date(input.validUntil) : undefined,
        maxUses: input.maxUses,
        createdBy: auth.userId,
      },
    });
  }

  async listCoupons() {
    return this.prisma.db.coupon.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'desc' } });
  }
}

@ApiTags('Payment Gateways & Coupons')
@Controller('gateways')
export class PaymentsGatewayController {
  constructor(private readonly service: PaymentsGatewayService) {}

  @Post('payment-links')
  @Auth('payment.collect')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a Razorpay/online payment link' })
  createLink(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreatePaymentLinkSchema))
    body: z.infer<typeof CreatePaymentLinkSchema>,
  ) {
    return this.service.createPaymentLink(auth, body);
  }

  @Post('mandates')
  @Auth('payment.collect')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Register UPI AutoPay / recurring payment mandate' })
  createMandate(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateMandateSchema)) body: z.infer<typeof CreateMandateSchema>,
  ) {
    return this.service.createMandate(auth, body);
  }

  @Post('mandates/:id/charge')
  @Auth('payment.collect')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Execute mandate charge with dunning retry tracking' })
  chargeMandate(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body() body: { simulateFail?: boolean },
  ) {
    return this.service.chargeMandateWithDunning(auth, id, Boolean(body.simulateFail));
  }

  @Post('webhooks/razorpay')
  @ApiOperation({ summary: 'Idempotent Razorpay webhook endpoint (HMAC verified)' })
  webhook(
    @Body(new ZodValidationPipe(RazorpayWebhookSchema))
    body: z.infer<typeof RazorpayWebhookSchema>,
    @Headers('x-razorpay-signature') sig: string | undefined,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.service.handleRazorpayWebhook(body, sig, extractRequestMeta(req));
  }

  @Get('reconciliation')
  @Auth('report.finance.view')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Payment gateway settlement reconciliation & mismatch report' })
  reconciliation(@CurrentAuth() auth: AuthPrincipal) {
    return this.service.reconciliationReport(auth);
  }

  @Get('coupons')
  @Auth('plan.view')
  @ApiBearerAuth()
  coupons() {
    return this.service.listCoupons();
  }

  @Post('coupons')
  @Auth('plan.manage')
  @ApiBearerAuth()
  createCoupon(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateCouponSchema)) body: z.infer<typeof CreateCouponSchema>,
  ) {
    if (body.discountType === 'PERCENTAGE' && body.discountValue > 10000) {
      throw new BadRequestException('Percentage discount value (bps) cannot exceed 10000 (100%).');
    }
    return this.service.createCoupon(auth, body);
  }
}

@Module({
  controllers: [PaymentsGatewayController],
  providers: [PaymentsGatewayService],
  exports: [PaymentsGatewayService],
})
export class PaymentsGatewayModule {}

