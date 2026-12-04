import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CancelMembershipSchema,
  CreateMembershipSchema,
  ExtendMembershipSchema,
  FreezeMembershipSchema,
  RenewMembershipSchema,
  UpgradeMembershipSchema,
  type CancelMembershipInput,
  type CreateMembershipInput,
  type ExtendMembershipInput,
  type FreezeMembershipInput,
  type RenewMembershipInput,
  type UpgradeMembershipInput,
} from '@fitledger/shared';
import { MemberStatus, MembershipEventType, MembershipStatus } from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { addDaysInBranchTz } from '../../common/time/branch-time.util';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';
import {
  calculateElapsedFreezeDays,
  calculateGraceEndDate,
  calculatePlanEndDate,
  calculateProratedCreditMinor,
  calculateRenewalStart,
} from './membership-math.util';

@Injectable()
export class MembershipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private async syncMemberStatus(accountId: string, memberId: string) {
    const active = await this.prisma.db.membership.findFirst({
      where: { memberId, deletedAt: null, status: MembershipStatus.ACTIVE },
      orderBy: { endDate: 'desc' },
    });
    if (active) {
      const sevenDaysOut = addDaysInBranchTz(new Date(), 7, 'UTC');
      const nextStatus =
        active.endDate && active.endDate <= sevenDaysOut
          ? MemberStatus.EXPIRING_SOON
          : MemberStatus.ACTIVE;
      await this.prisma.db.member.update({ where: { id: memberId }, data: { status: nextStatus } });
      return nextStatus;
    }

    const frozen = await this.prisma.db.membership.findFirst({
      where: { memberId, deletedAt: null, status: MembershipStatus.FROZEN },
    });
    if (frozen) {
      await this.prisma.db.member.update({
        where: { id: memberId },
        data: { status: MemberStatus.FROZEN },
      });
      return MemberStatus.FROZEN;
    }

    const expired = await this.prisma.db.membership.findFirst({
      where: { memberId, deletedAt: null, status: MembershipStatus.EXPIRED },
    });
    if (expired) {
      await this.prisma.db.member.update({
        where: { id: memberId },
        data: { status: MemberStatus.EXPIRED },
      });
      return MemberStatus.EXPIRED;
    }

    await this.prisma.db.member.update({
      where: { id: memberId },
      data: { status: MemberStatus.CANCELLED },
    });
    return MemberStatus.CANCELLED;
  }

  async list(auth: AuthPrincipal, memberId?: string, status?: MembershipStatus) {
    return this.prisma.db.membership.findMany({
      where: {
        deletedAt: null,
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(memberId ? { memberId } : {}),
        ...(status ? { status } : {}),
      },
      include: {
        plan: { select: { id: true, name: true, planType: true, priceMinor: true } },
        member: { select: { id: true, fullName: true, memberCode: true, phone: true } },
        branch: { select: { id: true, code: true, name: true, timezone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async create(auth: AuthPrincipal, input: CreateMembershipInput, meta: RequestMeta) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    const [branch, member, plan] = await Promise.all([
      this.prisma.db.branch.findFirst({ where: { id: input.branchId, deletedAt: null } }),
      this.prisma.db.member.findFirst({ where: { id: input.memberId, deletedAt: null } }),
      this.prisma.db.plan.findFirst({ where: { id: input.planId, deletedAt: null } }),
    ]);

    if (!branch) throw new NotFoundException('Branch not found');
    if (!member) throw new NotFoundException('Member not found');
    if (!plan) throw new NotFoundException('Plan not found');

    let startDate = input.startDate ? new Date(input.startDate) : new Date();
    let status: MembershipStatus = MembershipStatus.ACTIVE;

    if (input.queueIfActive) {
      const current = await this.prisma.db.membership.findFirst({
        where: {
          memberId: member.id,
          planId: plan.id,
          status: MembershipStatus.ACTIVE,
          deletedAt: null,
        },
        orderBy: { endDate: 'desc' },
      });
      if (current?.endDate && current.endDate > startDate) {
        startDate = addDaysInBranchTz(current.endDate, 1, branch.timezone);
        status = MembershipStatus.QUEUED;
      }
    }

    const endDate = calculatePlanEndDate(startDate, plan, branch.timezone);
    const graceEndDate = calculateGraceEndDate(endDate, plan.graceDays, branch.timezone);

    const membership = await this.prisma.db.membership.create({
      data: {
        accountId,
        branchId: branch.id,
        memberId: member.id,
        planId: plan.id,
        status,
        startDate,
        endDate,
        graceEndDate,
        remainingVisits: plan.totalVisits,
        remainingSessions: plan.totalSessions,
        allowedBranchIds: input.allowedBranchIds ?? [branch.id],
        isComplimentary: input.isComplimentary,
        autoRenew: plan.autoRenew,
        soldByStaffId: auth.userId,
        trainerId: input.trainerId,
        createdBy: auth.userId,
      },
      include: { plan: true, branch: true, member: true },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId,
        membershipId: membership.id,
        eventType: MembershipEventType.CREATED,
        afterJson: { status, startDate, endDate, planId: plan.id },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(accountId, member.id);

    await this.auditService.log({
      accountId,
      branchId: branch.id,
      actorUserId: auth.userId,
      action: 'membership.created',
      entityType: 'Membership',
      entityId: membership.id,
      afterJson: { memberId: member.id, planId: plan.id, status, startDate, endDate },
      ...meta,
    });

    return membership;
  }

  async renew(auth: AuthPrincipal, input: RenewMembershipInput, meta: RequestMeta) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    const [branch, member, plan] = await Promise.all([
      this.prisma.db.branch.findFirst({ where: { id: input.branchId, deletedAt: null } }),
      this.prisma.db.member.findFirst({ where: { id: input.memberId, deletedAt: null } }),
      this.prisma.db.plan.findFirst({ where: { id: input.planId, deletedAt: null } }),
    ]);

    if (!branch || !member || !plan) {
      throw new NotFoundException('Branch, member, or plan not found');
    }

    const latest = await this.prisma.db.membership.findFirst({
      where: {
        memberId: member.id,
        deletedAt: null,
        status: { in: [MembershipStatus.ACTIVE, MembershipStatus.EXPIRED] },
      },
      orderBy: { endDate: 'desc' },
    });

    const now = new Date();
    const startDate = calculateRenewalStart(
      latest?.endDate ?? null,
      now,
      input.gapMode,
      branch.timezone,
    );
    const endDate = calculatePlanEndDate(startDate, plan, branch.timezone);
    const graceEndDate = calculateGraceEndDate(endDate, plan.graceDays, branch.timezone);
    const status = startDate > now ? MembershipStatus.QUEUED : MembershipStatus.ACTIVE;

    const renewed = await this.prisma.db.membership.create({
      data: {
        accountId,
        branchId: branch.id,
        memberId: member.id,
        planId: plan.id,
        status,
        startDate,
        endDate,
        graceEndDate,
        remainingVisits: plan.totalVisits,
        remainingSessions: plan.totalSessions,
        allowedBranchIds: [branch.id],
        autoRenew: plan.autoRenew,
        soldByStaffId: auth.userId,
        trainerId: input.trainerId,
        createdBy: auth.userId,
      },
      include: { plan: true, branch: true, member: true },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId,
        membershipId: renewed.id,
        eventType: MembershipEventType.RENEWED,
        beforeJson: latest ? { previousMembershipId: latest.id, endDate: latest.endDate } : undefined,
        afterJson: { startDate, endDate, status, gapMode: input.gapMode },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(accountId, member.id);

    await this.auditService.log({
      accountId,
      branchId: branch.id,
      actorUserId: auth.userId,
      action: 'membership.renewed',
      entityType: 'Membership',
      entityId: renewed.id,
      afterJson: { memberId: member.id, planId: plan.id, startDate, endDate },
      ...meta,
    });

    return renewed;
  }

  async freeze(
    auth: AuthPrincipal,
    id: string,
    input: FreezeMembershipInput,
    meta: RequestMeta,
  ) {
    const membership = await this.prisma.db.membership.findFirst({
      where: { id, deletedAt: null },
      include: { plan: true },
    });
    if (!membership) throw new NotFoundException('Membership not found');
    assertBranchAccess(auth, membership.branchId);

    if (membership.status !== MembershipStatus.ACTIVE) {
      throw new BadRequestException('Only ACTIVE memberships can be frozen.');
    }
    if (membership.plan.maxFreezes > 0 && membership.freezeCount >= membership.plan.maxFreezes) {
      throw new BadRequestException(
        `Maximum freezes (${membership.plan.maxFreezes}) reached for this plan.`,
      );
    }

    const frozenUntil = new Date(input.frozenUntil);
    const updated = await this.prisma.db.membership.update({
      where: { id },
      data: {
        status: MembershipStatus.FROZEN,
        frozenUntil,
        freezeCount: { increment: 1 },
      },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId: auth.accountId!,
        membershipId: id,
        eventType: MembershipEventType.FROZEN,
        reason: input.reason,
        beforeJson: { status: membership.status, endDate: membership.endDate },
        afterJson: { status: MembershipStatus.FROZEN, frozenUntil },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(auth.accountId!, membership.memberId);

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: membership.branchId,
      actorUserId: auth.userId,
      action: 'membership.frozen',
      entityType: 'Membership',
      entityId: id,
      afterJson: { frozenUntil, reason: input.reason },
      ...meta,
    });

    return updated;
  }

  async unfreeze(auth: AuthPrincipal, id: string, meta: RequestMeta) {
    const membership = await this.prisma.db.membership.findFirst({
      where: { id, deletedAt: null },
      include: { branch: true },
    });
    if (!membership) throw new NotFoundException('Membership not found');
    assertBranchAccess(auth, membership.branchId);

    if (membership.status !== MembershipStatus.FROZEN) {
      throw new BadRequestException('Membership is not frozen.');
    }

    const freezeEvent = await this.prisma.db.membershipEvent.findFirst({
      where: { membershipId: id, eventType: MembershipEventType.FROZEN },
      orderBy: { createdAt: 'desc' },
    });

    const now = new Date();
    const elapsedDays = freezeEvent ? calculateElapsedFreezeDays(freezeEvent.createdAt, now) : 0;
    const nextEndDate = membership.endDate
      ? addDaysInBranchTz(membership.endDate, elapsedDays, membership.branch.timezone)
      : null;
    const nextGraceEndDate = membership.graceEndDate
      ? addDaysInBranchTz(membership.graceEndDate, elapsedDays, membership.branch.timezone)
      : null;

    const updated = await this.prisma.db.membership.update({
      where: { id },
      data: {
        status: MembershipStatus.ACTIVE,
        frozenUntil: null,
        endDate: nextEndDate,
        graceEndDate: nextGraceEndDate,
        totalFrozenDays: { increment: elapsedDays },
      },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId: auth.accountId!,
        membershipId: id,
        eventType: MembershipEventType.UNFROZEN,
        beforeJson: { endDate: membership.endDate },
        afterJson: { endDate: nextEndDate, elapsedDays },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(auth.accountId!, membership.memberId);

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: membership.branchId,
      actorUserId: auth.userId,
      action: 'membership.unfrozen',
      entityType: 'Membership',
      entityId: id,
      afterJson: { elapsedDays, nextEndDate },
      ...meta,
    });

    return updated;
  }

  async extend(
    auth: AuthPrincipal,
    id: string,
    input: ExtendMembershipInput,
    meta: RequestMeta,
  ) {
    const membership = await this.prisma.db.membership.findFirst({
      where: { id, deletedAt: null },
      include: { branch: true },
    });
    if (!membership) throw new NotFoundException('Membership not found');
    assertBranchAccess(auth, membership.branchId);

    const baseEnd = membership.endDate ?? new Date();
    const nextEndDate = addDaysInBranchTz(baseEnd, input.extraDays, membership.branch.timezone);
    const nextGraceEndDate = membership.graceEndDate
      ? addDaysInBranchTz(membership.graceEndDate, input.extraDays, membership.branch.timezone)
      : nextEndDate;

    const updated = await this.prisma.db.membership.update({
      where: { id },
      data: {
        endDate: nextEndDate,
        graceEndDate: nextGraceEndDate,
        status:
          membership.status === MembershipStatus.EXPIRED && nextEndDate > new Date()
            ? MembershipStatus.ACTIVE
            : membership.status,
      },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId: auth.accountId!,
        membershipId: id,
        eventType: MembershipEventType.EXTENDED,
        reason: input.reason,
        beforeJson: { endDate: membership.endDate },
        afterJson: { endDate: nextEndDate, extraDays: input.extraDays },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(auth.accountId!, membership.memberId);

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: membership.branchId,
      actorUserId: auth.userId,
      action: 'membership.extended',
      entityType: 'Membership',
      entityId: id,
      afterJson: { extraDays: input.extraDays, reason: input.reason },
      ...meta,
    });

    return updated;
  }

  async upgrade(
    auth: AuthPrincipal,
    id: string,
    input: UpgradeMembershipInput,
    meta: RequestMeta,
  ) {
    const current = await this.prisma.db.membership.findFirst({
      where: { id, deletedAt: null },
      include: { plan: true, branch: true },
    });
    if (!current) throw new NotFoundException('Membership not found');
    assertBranchAccess(auth, current.branchId);

    const newPlan = await this.prisma.db.plan.findFirst({
      where: { id: input.newPlanId, deletedAt: null },
    });
    if (!newPlan) throw new NotFoundException('Target plan not found');

    const now = new Date();
    const proratedCreditMinor = calculateProratedCreditMinor(
      current.plan.priceMinor,
      current.startDate,
      current.endDate,
      now,
    );

    const isUpgrade = newPlan.priceMinor >= current.plan.priceMinor;
    const endDate = calculatePlanEndDate(now, newPlan, current.branch.timezone);
    const graceEndDate = calculateGraceEndDate(endDate, newPlan.graceDays, current.branch.timezone);

    await this.prisma.db.membership.update({
      where: { id: current.id },
      data: { status: MembershipStatus.CANCELLED },
    });

    const replacement = await this.prisma.db.membership.create({
      data: {
        accountId: auth.accountId!,
        branchId: current.branchId,
        memberId: current.memberId,
        planId: newPlan.id,
        status: MembershipStatus.ACTIVE,
        startDate: now,
        endDate,
        graceEndDate,
        remainingVisits: newPlan.totalVisits,
        remainingSessions: newPlan.totalSessions,
        allowedBranchIds: current.allowedBranchIds,
        soldByStaffId: auth.userId,
        createdBy: auth.userId,
      },
      include: { plan: true },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId: auth.accountId!,
        membershipId: replacement.id,
        eventType: isUpgrade ? MembershipEventType.UPGRADED : MembershipEventType.DOWNGRADED,
        reason: input.reason,
        beforeJson: { oldMembershipId: current.id, oldPlanId: current.planId },
        afterJson: { newPlanId: newPlan.id, proratedCreditMinor },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(auth.accountId!, current.memberId);

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: current.branchId,
      actorUserId: auth.userId,
      action: isUpgrade ? 'membership.upgraded' : 'membership.downgraded',
      entityType: 'Membership',
      entityId: replacement.id,
      afterJson: { oldPlanId: current.planId, newPlanId: newPlan.id, proratedCreditMinor },
      ...meta,
    });

    return {
      membership: replacement,
      proratedCreditMinor,
      netPayableMinor: Math.max(0, newPlan.priceMinor - proratedCreditMinor),
    };
  }

  async cancel(
    auth: AuthPrincipal,
    id: string,
    input: CancelMembershipInput,
    meta: RequestMeta,
  ) {
    const current = await this.prisma.db.membership.findFirst({
      where: { id, deletedAt: null },
    });
    if (!current) throw new NotFoundException('Membership not found');
    assertBranchAccess(auth, current.branchId);

    const updated = await this.prisma.db.membership.update({
      where: { id },
      data: { status: MembershipStatus.CANCELLED },
    });

    await this.prisma.db.membershipEvent.create({
      data: {
        accountId: auth.accountId!,
        membershipId: id,
        eventType: MembershipEventType.CANCELLED,
        reason: input.reason,
        beforeJson: { status: current.status },
        afterJson: { status: MembershipStatus.CANCELLED, refundMinor: input.refundMinor },
        createdBy: auth.userId,
      },
    });

    await this.syncMemberStatus(auth.accountId!, current.memberId);

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: current.branchId,
      actorUserId: auth.userId,
      action: 'membership.cancelled',
      entityType: 'Membership',
      entityId: id,
      afterJson: { reason: input.reason, refundMinor: input.refundMinor },
      ...meta,
    });

    return updated;
  }
}

@ApiTags('Memberships')
@ApiBearerAuth()
@Controller('memberships')
export class MembershipsController {
  constructor(private readonly membershipsService: MembershipsService) {}

  @Get()
  @Auth('member.view')
  @ApiOperation({ summary: 'List memberships' })
  list(
    @CurrentAuth() auth: AuthPrincipal,
    @Query('memberId') memberId?: string,
    @Query('status') status?: MembershipStatus,
  ) {
    return this.membershipsService.list(auth, memberId, status);
  }

  @Post()
  @Auth('membership.create')
  @ApiOperation({ summary: 'Assign a new or queued membership' })
  create(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateMembershipSchema)) body: CreateMembershipInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.create(auth, body, extractRequestMeta(req));
  }

  @Post('renew')
  @Auth('membership.renew')
  @ApiOperation({ summary: 'Renew a member plan with seamless/gap handling' })
  renew(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(RenewMembershipSchema)) body: RenewMembershipInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.renew(auth, body, extractRequestMeta(req));
  }

  @Post(':id/freeze')
  @Auth('membership.freeze')
  @ApiOperation({ summary: 'Freeze an active membership' })
  freeze(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(FreezeMembershipSchema)) body: FreezeMembershipInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.freeze(auth, id, body, extractRequestMeta(req));
  }

  @Post(':id/unfreeze')
  @Auth('membership.freeze')
  @ApiOperation({ summary: 'Unfreeze a membership early and extend expiry by elapsed frozen days' })
  unfreeze(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.unfreeze(auth, id, extractRequestMeta(req));
  }

  @Post(':id/extend')
  @Auth('membership.extend')
  @ApiOperation({ summary: 'Extend membership expiry with free days and audit reason' })
  extend(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ExtendMembershipSchema)) body: ExtendMembershipInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.extend(auth, id, body, extractRequestMeta(req));
  }

  @Post(':id/upgrade')
  @Auth('membership.upgrade')
  @ApiOperation({ summary: 'Upgrade or downgrade membership with prorated credit calculation' })
  upgrade(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpgradeMembershipSchema)) body: UpgradeMembershipInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.upgrade(auth, id, body, extractRequestMeta(req));
  }

  @Post(':id/cancel')
  @Auth('membership.cancel')
  @ApiOperation({ summary: 'Cancel membership' })
  cancel(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(CancelMembershipSchema)) body: CancelMembershipInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membershipsService.cancel(auth, id, body, extractRequestMeta(req));
  }
}

@Module({
  controllers: [MembershipsController],
  providers: [MembershipsService],
  exports: [MembershipsService],
})
export class MembershipsModule {}

