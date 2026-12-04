import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  AddMemberNoteSchema,
  CreateMemberSchema,
  MemberSearchQuerySchema,
  MergeMembersSchema,
  RecordConsentSchema,
  TransferMemberSchema,
  UpdateMemberSchema,
  type CreateMemberInput,
  type MemberSearchQuery,
  type UpdateMemberInput,
} from '@fitledger/shared';
import { MemberStatus, type Gender } from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { encryptField } from '../../common/security/crypto.util';
import { addDaysInBranchTz } from '../../common/time/branch-time.util';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';

@Injectable()
export class MembersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async search(auth: AuthPrincipal, query: MemberSearchQuery) {
    if (query.branchId) {
      assertBranchAccess(auth, query.branchId);
    }

    const where: Record<string, unknown> = {
      deletedAt: null,
      ...(auth.allBranches || auth.isPlatformAdmin
        ? {}
        : { branchId: { in: auth.branchIds } }),
    };

    if (query.branchId) where.branchId = query.branchId;
    if (query.status) where.status = query.status;
    if (query.trainerId) where.primaryTrainerId = query.trainerId;
    if (query.tagId) {
      where.tagAssignments = { some: { tagId: query.tagId } };
    }
    if (query.q && query.q.trim()) {
      const q = query.q.trim();
      where.OR = [
        { fullName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q } },
        { memberCode: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (query.expiringWithinDays !== undefined) {
      const now = new Date();
      const until = addDaysInBranchTz(now, query.expiringWithinDays, 'UTC');
      where.memberships = {
        some: {
          status: 'ACTIVE',
          endDate: { gte: now, lte: until },
        },
      };
    } else if (query.planId) {
      where.memberships = {
        some: {
          planId: query.planId,
          status: { in: ['ACTIVE', 'FROZEN', 'QUEUED'] },
        },
      };
    }
    if (query.absentDays !== undefined) {
      const cutoff = addDaysInBranchTz(new Date(), -query.absentDays, 'UTC');
      where.OR = [{ lastVisitAt: null }, { lastVisitAt: { lt: cutoff } }];
    }
    if (query.hasDues) {
      where.invoices = {
        some: { dueMinor: { gt: 0 }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } },
      };
    }

    const take = Math.min(Math.max(query.limit ?? 25, 1), 100);
    const rows = await this.prisma.db.member.findMany({
      where,
      include: {
        homeBranch: { select: { id: true, code: true, name: true } },
        memberships: {
          where: { deletedAt: null, status: { in: ['ACTIVE', 'FROZEN', 'QUEUED'] } },
          include: { plan: { select: { id: true, name: true, planType: true } } },
          orderBy: { endDate: 'desc' },
          take: 2,
        },
        tagAssignments: { include: { tag: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const filteredRows =
      query.birthdayMonth !== undefined
        ? rows.filter(
            (m) => m.dateOfBirth && m.dateOfBirth.getUTCMonth() + 1 === query.birthdayMonth,
          )
        : rows;

    const hasMore = filteredRows.length > take;
    const items = hasMore ? filteredRows.slice(0, take) : filteredRows;
    const nextCursor = hasMore ? (items[items.length - 1]?.id ?? null) : null;

    return { items, nextCursor };
  }

  async getById(auth: AuthPrincipal, id: string) {
    const member = await this.prisma.db.member.findFirst({
      where: { id, deletedAt: null },
      include: {
        homeBranch: true,
        consents: { orderBy: { grantedAt: 'desc' } },
        notes: { where: { deletedAt: null }, orderBy: { createdAt: 'desc' }, take: 20 },
        tagAssignments: { include: { tag: true } },
        memberships: {
          where: { deletedAt: null },
          include: { plan: true },
          orderBy: { createdAt: 'desc' },
        },
        invoices: {
          where: { deletedAt: null },
          orderBy: { issuedAt: 'desc' },
          take: 20,
        },
      },
    });
    if (!member) {
      throw new NotFoundException('Member not found');
    }
    assertBranchAccess(auth, member.branchId);
    return member;
  }

  async create(auth: AuthPrincipal, input: CreateMemberInput, meta: RequestMeta) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    const existingPhone = await this.prisma.db.member.findFirst({
      where: { phone: input.phone, deletedAt: null },
    });
    if (existingPhone) {
      throw new ConflictException(`A member with phone ${input.phone} already exists.`);
    }

    const branch = await this.prisma.db.branch.findFirst({
      where: { id: input.branchId, deletedAt: null },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found');
    }

    const member = await this.prisma.raw.$transaction(async (tx) => {
      const updatedBranch = await tx.branch.update({
        where: { id: branch.id },
        data: { memberCodeNextSeq: { increment: 1 } },
      });
      const seq = updatedBranch.memberCodeNextSeq - 1;
      const memberCode = `${updatedBranch.memberCodePrefix}-${seq}`;

      const created = await tx.member.create({
        data: {
          accountId,
          branchId: branch.id,
          memberCode,
          fullName: input.fullName,
          phone: input.phone,
          alternatePhone: input.alternatePhone,
          email: input.email?.toLowerCase(),
          gender: input.gender as Gender | undefined,
          dateOfBirth: input.dateOfBirth ? new Date(input.dateOfBirth) : undefined,
          address: input.address,
          emergencyName: input.emergencyName,
          emergencyPhone: input.emergencyPhone,
          occupation: input.occupation,
          idProofType: input.idProofType,
          idProofEncrypted: input.idProofNumber ? encryptField(input.idProofNumber) : undefined,
          bloodGroup: input.bloodGroup,
          medicalNotesEnc: input.medicalNotes ? encryptField(input.medicalNotes) : undefined,
          source: input.source,
          referredByMemberId: input.referredByMemberId,
          primaryTrainerId: input.primaryTrainerId,
          status: MemberStatus.LEAD,
          customFieldsJson: (input.customFields ?? {}) as object,
          qrSecret: randomBytes(16).toString('hex'),
          createdBy: auth.userId,
        },
      });

      if (input.consents && input.consents.length > 0) {
        await tx.memberConsent.createMany({
          data: input.consents.map((c) => ({
            accountId,
            memberId: created.id,
            purpose: c.purpose,
            granted: c.granted,
            version: c.version,
            ipAddress: meta.ipAddress,
            source: 'WEB',
            createdBy: auth.userId,
          })),
        });
      }

      if (input.tagIds && input.tagIds.length > 0) {
        await tx.memberTagAssignment.createMany({
          data: input.tagIds.map((tagId) => ({
            accountId,
            memberId: created.id,
            tagId,
            createdBy: auth.userId,
          })),
        });
      }

      return created;
    });

    await this.auditService.log({
      accountId,
      branchId: member.branchId,
      actorUserId: auth.userId,
      action: 'member.created',
      entityType: 'Member',
      entityId: member.id,
      afterJson: {
        memberCode: member.memberCode,
        fullName: member.fullName,
        phone: member.phone,
      },
      ...meta,
    });

    return member;
  }

  async update(auth: AuthPrincipal, id: string, input: UpdateMemberInput, meta: RequestMeta) {
    const before = await this.getById(auth, id);
    const updated = await this.prisma.db.member.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.alternatePhone !== undefined ? { alternatePhone: input.alternatePhone } : {}),
        ...(input.email !== undefined ? { email: input.email.toLowerCase() } : {}),
        ...(input.gender !== undefined ? { gender: input.gender as Gender } : {}),
        ...(input.dateOfBirth !== undefined ? { dateOfBirth: new Date(input.dateOfBirth) } : {}),
        ...(input.address !== undefined ? { address: input.address } : {}),
        ...(input.emergencyName !== undefined ? { emergencyName: input.emergencyName } : {}),
        ...(input.emergencyPhone !== undefined ? { emergencyPhone: input.emergencyPhone } : {}),
        ...(input.occupation !== undefined ? { occupation: input.occupation } : {}),
        ...(input.bloodGroup !== undefined ? { bloodGroup: input.bloodGroup } : {}),
        ...(input.idProofNumber !== undefined
          ? { idProofEncrypted: encryptField(input.idProofNumber) }
          : {}),
        ...(input.medicalNotes !== undefined
          ? { medicalNotesEnc: encryptField(input.medicalNotes) }
          : {}),
        ...(input.primaryTrainerId !== undefined
          ? { primaryTrainerId: input.primaryTrainerId }
          : {}),
        ...(input.status !== undefined ? { status: input.status as MemberStatus } : {}),
      },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: before.branchId,
      actorUserId: auth.userId,
      action: 'member.updated',
      entityType: 'Member',
      entityId: id,
      beforeJson: { fullName: before.fullName, phone: before.phone, status: before.status },
      afterJson: { fullName: updated.fullName, phone: updated.phone, status: updated.status },
      ...meta,
    });

    return updated;
  }

  async softDelete(auth: AuthPrincipal, id: string, meta: RequestMeta) {
    const before = await this.getById(auth, id);
    await this.prisma.db.member.update({
      where: { id },
      data: { deletedAt: new Date(), status: MemberStatus.CANCELLED },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: before.branchId,
      actorUserId: auth.userId,
      action: 'member.deleted',
      entityType: 'Member',
      entityId: id,
      ...meta,
    });

    return { deleted: true, id };
  }

  async recordConsent(
    auth: AuthPrincipal,
    memberId: string,
    body: { purpose: string; granted: boolean; version: string; source: string },
    meta: RequestMeta,
  ) {
    const member = await this.getById(auth, memberId);
    const consent = await this.prisma.db.memberConsent.create({
      data: {
        accountId: auth.accountId!,
        memberId: member.id,
        purpose: body.purpose,
        granted: body.granted,
        version: body.version,
        source: body.source,
        ipAddress: meta.ipAddress,
        revokedAt: body.granted ? null : new Date(),
        createdBy: auth.userId,
      },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: member.branchId,
      actorUserId: auth.userId,
      action: 'member.consent.recorded',
      entityType: 'MemberConsent',
      entityId: consent.id,
      afterJson: body,
      ...meta,
    });

    return consent;
  }

  async addNote(
    auth: AuthPrincipal,
    memberId: string,
    body: { body: string; isPinned: boolean },
  ) {
    const member = await this.getById(auth, memberId);
    return this.prisma.db.memberNote.create({
      data: {
        accountId: auth.accountId!,
        memberId: member.id,
        body: body.body,
        isPinned: body.isPinned,
        createdBy: auth.userId,
      },
    });
  }

  async transferBranch(
    auth: AuthPrincipal,
    memberId: string,
    targetBranchId: string,
    reason: string | undefined,
    meta: RequestMeta,
  ) {
    const member = await this.getById(auth, memberId);
    assertBranchAccess(auth, targetBranchId);

    const targetBranch = await this.prisma.db.branch.findFirst({
      where: { id: targetBranchId, deletedAt: null },
    });
    if (!targetBranch) throw new NotFoundException('Target branch not found');

    const updated = await this.prisma.db.member.update({
      where: { id: member.id },
      data: { branchId: targetBranchId },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: targetBranchId,
      actorUserId: auth.userId,
      action: 'member.transferred',
      entityType: 'Member',
      entityId: member.id,
      beforeJson: { branchId: member.branchId },
      afterJson: { branchId: targetBranchId, reason },
      ...meta,
    });

    return updated;
  }

  async mergeDuplicates(
    auth: AuthPrincipal,
    primaryMemberId: string,
    duplicateMemberId: string,
    meta: RequestMeta,
  ) {
    if (primaryMemberId === duplicateMemberId) {
      throw new BadRequestException('Cannot merge a member with itself');
    }
    const primary = await this.getById(auth, primaryMemberId);
    const duplicate = await this.getById(auth, duplicateMemberId);

    await this.prisma.raw.$transaction(async (tx) => {
      await tx.membership.updateMany({
        where: { accountId: auth.accountId!, memberId: duplicate.id },
        data: { memberId: primary.id },
      });
      await tx.invoice.updateMany({
        where: { accountId: auth.accountId!, memberId: duplicate.id },
        data: { memberId: primary.id },
      });
      await tx.payment.updateMany({
        where: { accountId: auth.accountId!, memberId: duplicate.id },
        data: { memberId: primary.id },
      });
      await tx.attendance.updateMany({
        where: { accountId: auth.accountId!, memberId: duplicate.id },
        data: { memberId: primary.id },
      });
      await tx.memberNote.updateMany({
        where: { accountId: auth.accountId!, memberId: duplicate.id },
        data: { memberId: primary.id },
      });
      await tx.member.update({
        where: { id: primary.id },
        data: { creditBalanceMinor: { increment: duplicate.creditBalanceMinor } },
      });
      await tx.member.update({
        where: { id: duplicate.id },
        data: {
          deletedAt: new Date(),
          status: MemberStatus.CANCELLED,
          phone: `${duplicate.phone}_merged_${duplicate.id.slice(-4)}`,
        },
      });
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: primary.branchId,
      actorUserId: auth.userId,
      action: 'member.merged',
      entityType: 'Member',
      entityId: primary.id,
      beforeJson: { primaryMemberId, duplicateMemberId },
      afterJson: { mergedInto: primary.id },
      ...meta,
    });

    return { merged: true, primaryMemberId: primary.id };
  }

  async getTimeline(auth: AuthPrincipal, memberId: string) {
    const member = await this.getById(auth, memberId);
    const [events, payments, attendances, notes, messages] = await Promise.all([
      this.prisma.db.membershipEvent.findMany({
        where: { membership: { memberId: member.id } },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.db.payment.findMany({
        where: { memberId: member.id, deletedAt: null },
        orderBy: { paidAt: 'desc' },
        take: 25,
      }),
      this.prisma.db.attendance.findMany({
        where: { memberId: member.id },
        orderBy: { checkInAt: 'desc' },
        take: 25,
      }),
      this.prisma.db.memberNote.findMany({
        where: { memberId: member.id, deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
      this.prisma.db.messageLog.findMany({
        where: { memberId: member.id },
        orderBy: { createdAt: 'desc' },
        take: 25,
      }),
    ]);

    const timeline = [
      ...events.map((e) => ({
        id: `me_${e.id}`,
        kind: 'MEMBERSHIP_EVENT',
        title: e.eventType,
        summary: e.reason ?? e.eventType,
        occurredAt: e.createdAt.toISOString(),
      })),
      ...payments.map((p) => ({
        id: `pay_${p.id}`,
        kind: 'PAYMENT',
        title: `Payment (${p.method})`,
        summary: `Amount minor: ${p.amountMinor} (${p.status})`,
        occurredAt: p.paidAt.toISOString(),
      })),
      ...attendances.map((a) => ({
        id: `att_${a.id}`,
        kind: 'ATTENDANCE',
        title: `Check-in (${a.method})`,
        summary: a.decision,
        occurredAt: a.checkInAt.toISOString(),
      })),
      ...notes.map((n) => ({
        id: `note_${n.id}`,
        kind: 'NOTE',
        title: 'Staff Note',
        summary: n.body,
        occurredAt: n.createdAt.toISOString(),
      })),
      ...messages.map((m) => ({
        id: `msg_${m.id}`,
        kind: 'MESSAGE',
        title: `${m.channel} (${m.status})`,
        summary: m.bodyPreview ?? '',
        occurredAt: m.createdAt.toISOString(),
      })),
    ].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

    return { memberId: member.id, items: timeline };
  }
}

@ApiTags('Members')
@ApiBearerAuth()
@Controller('members')
export class MembersController {
  constructor(private readonly membersService: MembersService) {}

  @Get()
  @Auth('member.view')
  @ApiOperation({ summary: 'Search & filter members with cursor pagination' })
  search(
    @CurrentAuth() auth: AuthPrincipal,
    @Query(new ZodValidationPipe(MemberSearchQuerySchema)) query: MemberSearchQuery,
  ) {
    return this.membersService.search(auth, query);
  }

  @Get(':id')
  @Auth('member.view')
  @ApiOperation({ summary: 'Get member profile, consents, memberships, and recent invoices' })
  getOne(@CurrentAuth() auth: AuthPrincipal, @Param('id') id: string) {
    return this.membersService.getById(auth, id);
  }

  @Get(':id/timeline')
  @Auth('member.view')
  @ApiOperation({ summary: 'Get unified member activity timeline' })
  timeline(@CurrentAuth() auth: AuthPrincipal, @Param('id') id: string) {
    return this.membersService.getTimeline(auth, id);
  }

  @Post()
  @Auth('member.create')
  @ApiOperation({ summary: 'Create a new gym member (auto memberCode + encrypted PII)' })
  create(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateMemberSchema)) body: CreateMemberInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membersService.create(auth, body, extractRequestMeta(req));
  }

  @Patch(':id')
  @Auth('member.update')
  @ApiOperation({ summary: 'Update member profile (audited)' })
  update(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateMemberSchema)) body: UpdateMemberInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membersService.update(auth, id, body, extractRequestMeta(req));
  }

  @Delete(':id')
  @Auth('member.delete')
  @ApiOperation({ summary: 'Soft-delete a member (audited)' })
  remove(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membersService.softDelete(auth, id, extractRequestMeta(req));
  }

  @Post(':id/consents')
  @Auth('member.update')
  @ApiOperation({ summary: 'Record DPDP explicit consent for a member' })
  recordConsent(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(RecordConsentSchema))
    body: { purpose: string; granted: boolean; version: string; source: string },
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membersService.recordConsent(auth, id, body, extractRequestMeta(req));
  }

  @Post(':id/notes')
  @Auth('member.update')
  @ApiOperation({ summary: 'Add a staff note to a member profile' })
  addNote(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(AddMemberNoteSchema)) body: { body: string; isPinned: boolean },
  ) {
    return this.membersService.addNote(auth, id, body);
  }

  @Post(':id/transfer')
  @Auth('member.transfer')
  @ApiOperation({ summary: 'Transfer member home branch' })
  transfer(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(TransferMemberSchema))
    body: { targetBranchId: string; reason?: string },
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membersService.transferBranch(
      auth,
      id,
      body.targetBranchId,
      body.reason,
      extractRequestMeta(req),
    );
  }

  @Post('merge')
  @Auth('member.merge')
  @ApiOperation({ summary: 'Merge duplicate member record into primary member' })
  merge(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(MergeMembersSchema))
    body: { primaryMemberId: string; duplicateMemberId: string },
    @Req() req: Request & { requestId?: string },
  ) {
    return this.membersService.mergeDuplicates(
      auth,
      body.primaryMemberId,
      body.duplicateMemberId,
      extractRequestMeta(req),
    );
  }
}

@Module({
  controllers: [MembersController],
  providers: [MembersService],
  exports: [MembersService],
})
export class MembersModule {}

