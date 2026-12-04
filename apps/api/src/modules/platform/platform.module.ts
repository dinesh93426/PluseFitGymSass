import { randomBytes } from 'node:crypto';
import {
  Body,
  CanActivate,
  Controller,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { z } from '@fitledger/shared';
import {
  AccountStatus,
  SubscriptionInterval,
  TicketPriority,
  TicketStatus,
} from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  JwtAuthGuard,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { hashToken } from '../../common/security/crypto.util';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & { auth?: AuthPrincipal }>();
    if (!req.auth?.isPlatformAdmin) {
      throw new ForbiddenException('Platform Super-Admin access required.');
    }
    return true;
  }
}

const UpsertSubscriptionSchema = z.object({
  saasPlanId: z.string().min(1),
  interval: z.enum(['MONTHLY', 'SEMI_ANNUAL', 'ANNUAL']).default('MONTHLY'),
  branchCount: z.number().int().min(1).default(1),
  status: z
    .enum(['TRIALING', 'ACTIVE', 'PAST_DUE', 'READ_ONLY', 'SUSPENDED', 'CANCELLED'])
    .default('ACTIVE'),
});

const UpsertFeatureFlagSchema = z.object({
  accountId: z.string().optional().nullable(),
  key: z.string().min(2).max(80),
  isEnabled: z.boolean(),
  payload: z.record(z.unknown()).optional(),
});

const ImpersonateSchema = z.object({
  reason: z.string().trim().min(5).max(300),
});

const CreateTicketSchema = z.object({
  subject: z.string().min(3).max(160),
  description: z.string().min(5).max(2000),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
});

const UpdateTicketSchema = z.object({
  status: z.enum(['OPEN', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'RESOLVED', 'CLOSED']),
});

@Injectable()
export class PlatformService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async listSaasPlans() {
    return this.prisma.raw.saasPlan.findMany({
      where: { deletedAt: null },
      include: { entitlements: true },
      orderBy: { priceMinor: 'asc' },
    });
  }

  async listTenants(q?: string) {
    return this.prisma.raw.account.findMany({
      where: {
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { businessName: { contains: q, mode: 'insensitive' } },
                { slug: { contains: q, mode: 'insensitive' } },
                { ownerPhone: { contains: q } },
              ],
            }
          : {}),
      },
      include: {
        subscriptions: {
          include: { saasPlan: true },
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        _count: { select: { branches: true, members: true, invoices: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async getPlatformAnalytics() {
    const [accounts, subs, openTickets] = await Promise.all([
      this.prisma.raw.account.findMany({ where: { deletedAt: null } }),
      this.prisma.raw.accountSubscription.findMany({
        where: { status: { in: ['ACTIVE', 'TRIALING'] } },
        include: { saasPlan: true },
      }),
      this.prisma.raw.supportTicket.count({ where: { status: { in: ['OPEN', 'IN_PROGRESS'] } } }),
    ]);

    let mrrMinor = 0;
    for (const sub of subs) {
      if (sub.status !== 'ACTIVE') continue;
      const base = sub.saasPlan.priceMinor + Math.max(0, sub.branchCount - 1) * sub.saasPlan.perBranchPriceMinor;
      const monthly =
        sub.interval === 'ANNUAL'
          ? Math.round(base / 12)
          : sub.interval === 'SEMI_ANNUAL'
            ? Math.round(base / 6)
            : base;
      mrrMinor += monthly;
    }

    return {
      totalTenants: accounts.length,
      activeTenants: accounts.filter((a) => a.status === 'ACTIVE').length,
      trialingTenants: accounts.filter((a) => a.status === 'TRIALING').length,
      suspendedTenants: accounts.filter((a) => a.status === 'SUSPENDED').length,
      mrrMinor,
      arrMinor: mrrMinor * 12,
      openTickets,
    };
  }

  async setTenantSubscription(
    auth: AuthPrincipal,
    accountId: string,
    input: z.infer<typeof UpsertSubscriptionSchema>,
    meta: RequestMeta,
  ) {
    const account = await this.prisma.raw.account.findUnique({ where: { id: accountId } });
    if (!account) throw new NotFoundException('Account not found');
    const plan = await this.prisma.raw.saasPlan.findUnique({ where: { id: input.saasPlanId } });
    if (!plan) throw new NotFoundException('SaaS Plan not found');

    const now = new Date();
    const months = input.interval === 'ANNUAL' ? 12 : input.interval === 'SEMI_ANNUAL' ? 6 : 1;
    const periodEnd = new Date(now.getTime() + months * 30 * 86_400_000);

    const sub = await this.prisma.raw.accountSubscription.create({
      data: {
        accountId,
        saasPlanId: plan.id,
        status: input.status as AccountStatus,
        interval: input.interval as SubscriptionInterval,
        branchCount: input.branchCount,
        currentPeriodStart: now,
        currentPeriodEnd: periodEnd,
        createdBy: auth.userId,
      },
    });

    await this.prisma.raw.account.update({
      where: { id: accountId },
      data: { status: input.status as AccountStatus },
    });

    const amountMinor =
      plan.priceMinor + Math.max(0, input.branchCount - 1) * plan.perBranchPriceMinor;
    await this.prisma.raw.saasInvoice.create({
      data: {
        accountId,
        subscriptionId: sub.id,
        invoiceNumber: `SAAS-${Date.now()}`,
        currency: plan.currency,
        subtotalMinor: amountMinor,
        taxMinor: Math.round(amountMinor * 0.18),
        totalMinor: amountMinor + Math.round(amountMinor * 0.18),
        dueDate: now,
        paidAt: input.status === 'ACTIVE' ? now : null,
      },
    });

    await this.auditService.log({
      accountId,
      actorUserId: auth.userId,
      action: 'platform.subscription.updated',
      entityType: 'AccountSubscription',
      entityId: sub.id,
      afterJson: input,
      ...meta,
    });

    return sub;
  }

  async listFeatureFlags(accountId?: string) {
    return this.prisma.raw.featureFlag.findMany({
      where: accountId ? { OR: [{ accountId: null }, { accountId }] } : {},
      orderBy: { key: 'asc' },
    });
  }

  async upsertFeatureFlag(
    auth: AuthPrincipal,
    input: z.infer<typeof UpsertFeatureFlagSchema>,
    meta: RequestMeta,
  ) {
    const existing = await this.prisma.raw.featureFlag.findFirst({
      where: { accountId: input.accountId ?? null, key: input.key },
    });
    const flag = existing
      ? await this.prisma.raw.featureFlag.update({
          where: { id: existing.id },
          data: { isEnabled: input.isEnabled, payload: (input.payload ?? {}) as object },
        })
      : await this.prisma.raw.featureFlag.create({
          data: {
            accountId: input.accountId ?? null,
            key: input.key,
            isEnabled: input.isEnabled,
            payload: (input.payload ?? {}) as object,
            createdBy: auth.userId,
          },
        });

    await this.auditService.log({
      accountId: input.accountId ?? null,
      actorUserId: auth.userId,
      action: 'platform.feature_flag.updated',
      entityType: 'FeatureFlag',
      entityId: flag.id,
      afterJson: input,
      ...meta,
    });

    return flag;
  }

  async impersonateOwner(
    auth: AuthPrincipal,
    accountId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    const account = await this.prisma.raw.account.findUnique({ where: { id: accountId } });
    if (!account) throw new NotFoundException('Account not found');

    const ownerUser = await this.prisma.raw.user.findFirst({
      where: { accountId, phone: account.ownerPhone, deletedAt: null },
    });
    if (!ownerUser) throw new NotFoundException('Account owner user not found');

    const rawSecret = randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    const session = await this.prisma.raw.session.create({
      data: {
        accountId,
        userId: ownerUser.id,
        refreshTokenHash: hashToken(rawSecret),
        deviceName: 'Platform Impersonation',
        impersonatedBy: auth.userId,
        expiresAt,
      },
    });

    const accessToken = jwt.sign(
      { sub: ownerUser.id, sid: session.id, aid: accountId, adm: false, imp: auth.userId },
      process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-in-production-min-32-chars',
      { expiresIn: '30m' },
    );

    await this.auditService.log({
      accountId,
      actorUserId: auth.userId,
      action: 'platform.impersonation.started',
      entityType: 'Session',
      entityId: session.id,
      afterJson: { reason, impersonatedUserId: ownerUser.id },
      ...meta,
    });

    return { accessToken, expiresAt: expiresAt.toISOString(), accountSlug: account.slug };
  }

  async dpdpExportMember(memberId: string) {
    const member = await this.prisma.raw.member.findUnique({
      where: { id: memberId },
      include: {
        consents: true,
        memberships: true,
        invoices: { include: { items: true } },
        attendances: true,
        bodyMeasurements: true,
        waiverSignatures: true,
      },
    });
    if (!member) throw new NotFoundException('Member not found');
    return { exportedAt: new Date().toISOString(), dataSubject: member };
  }

  async dpdpAnonymizeMember(auth: AuthPrincipal, memberId: string, meta: RequestMeta) {
    const member = await this.prisma.raw.member.findUnique({ where: { id: memberId } });
    if (!member) throw new NotFoundException('Member not found');

    await this.prisma.raw.member.update({
      where: { id: memberId },
      data: {
        fullName: `Anonymized Member ${member.memberCode}`,
        phone: `anon_${member.id.slice(-8)}`,
        alternatePhone: null,
        email: null,
        address: null,
        emergencyName: null,
        emergencyPhone: null,
        idProofEncrypted: null,
        medicalNotesEnc: null,
        photoUrl: null,
        deletedAt: new Date(),
        status: 'CANCELLED',
      },
    });

    await this.auditService.log({
      accountId: member.accountId,
      branchId: member.branchId,
      actorUserId: auth.userId,
      action: 'dpdp.member.anonymized',
      entityType: 'Member',
      entityId: member.id,
      ...meta,
    });

    return { anonymized: true, memberId };
  }

  async createTicket(auth: AuthPrincipal, input: z.infer<typeof CreateTicketSchema>) {
    return this.prisma.raw.supportTicket.create({
      data: {
        accountId: auth.accountId!,
        subject: input.subject,
        description: input.description,
        priority: input.priority as TicketPriority,
        createdBy: auth.userId,
      },
    });
  }

  async listTickets(auth: AuthPrincipal) {
    return this.prisma.raw.supportTicket.findMany({
      where: auth.isPlatformAdmin ? {} : { accountId: auth.accountId! },
      include: { account: { select: { businessName: true, slug: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async updateTicketStatus(id: string, status: TicketStatus) {
    return this.prisma.raw.supportTicket.update({
      where: { id },
      data: { status, ...(status === 'RESOLVED' ? { resolvedAt: new Date() } : {}) },
    });
  }

  getHelpCenter() {
    return {
      guides: [
        { id: 'quick-renew', title: '20-Second Reception Renewal & GST Invoice', category: 'Billing' },
        { id: 'whatsapp-setup', title: 'Connecting WhatsApp Business Cloud API', category: 'Messaging' },
        { id: 'kiosk-checkin', title: 'Setting Up QR & Biometric Kiosk Check-in', category: 'Access' },
      ],
      changelog: [
        { version: '1.0.0', date: '2026-12-04', notes: 'Complete M0-M13 multi-tenant India + GCC Gym SaaS launch.' },
      ],
    };
  }
}

@ApiTags('Platform Super-Admin & DPDP')
@ApiBearerAuth()
@Controller('platform')
export class PlatformController {
  constructor(private readonly service: PlatformService) {}

  @Get('saas-plans')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  saasPlans() {
    return this.service.listSaasPlans();
  }

  @Get('tenants')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  tenants(@Query('q') q?: string) {
    return this.service.listTenants(q);
  }

  @Get('analytics')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  analytics() {
    return this.service.getPlatformAnalytics();
  }

  @Post('tenants/:accountId/subscription')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  setSubscription(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('accountId') accountId: string,
    @Body(new ZodValidationPipe(UpsertSubscriptionSchema))
    body: z.infer<typeof UpsertSubscriptionSchema>,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.service.setTenantSubscription(auth, accountId, body, extractRequestMeta(req));
  }

  @Get('feature-flags')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  flags(@Query('accountId') accountId?: string) {
    return this.service.listFeatureFlags(accountId);
  }

  @Put('feature-flags')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  upsertFlag(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(UpsertFeatureFlagSchema))
    body: z.infer<typeof UpsertFeatureFlagSchema>,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.service.upsertFeatureFlag(auth, body, extractRequestMeta(req));
  }

  @Post('tenants/:accountId/impersonate')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  @ApiOperation({ summary: 'Impersonate tenant owner with mandatory reason & immutable audit trail' })
  impersonate(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('accountId') accountId: string,
    @Body(new ZodValidationPipe(ImpersonateSchema)) body: { reason: string },
    @Req() req: Request & { requestId?: string },
  ) {
    return this.service.impersonateOwner(auth, accountId, body.reason, extractRequestMeta(req));
  }

  @Get('dpdp/export/:memberId')
  @Auth('member.export')
  dpdpExport(@Param('memberId') memberId: string) {
    return this.service.dpdpExportMember(memberId);
  }

  @Post('dpdp/anonymize/:memberId')
  @Auth('member.delete')
  dpdpAnonymize(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('memberId') memberId: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.service.dpdpAnonymizeMember(auth, memberId, extractRequestMeta(req));
  }

  @Get('tickets')
  @Auth()
  tickets(@CurrentAuth() auth: AuthPrincipal) {
    return this.service.listTickets(auth);
  }

  @Post('tickets')
  @Auth()
  createTicket(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateTicketSchema)) body: z.infer<typeof CreateTicketSchema>,
  ) {
    return this.service.createTicket(auth, body);
  }

  @Patch('tickets/:id')
  @UseGuards(JwtAuthGuard, PlatformAdminGuard)
  updateTicket(
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateTicketSchema)) body: { status: TicketStatus },
  ) {
    return this.service.updateTicketStatus(id, body.status);
  }

  @Get('help')
  @ApiOperation({ summary: 'In-app help centre guides & changelog' })
  help() {
    return this.service.getHelpCenter();
  }
}

@Module({
  controllers: [PlatformController],
  providers: [PlatformService, PlatformAdminGuard],
  exports: [PlatformService],
})
export class PlatformModule {}

