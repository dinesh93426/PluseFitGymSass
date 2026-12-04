import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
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
import { PhoneE164Schema, z } from '@fitledger/shared';
import { LeadActivityType, LeadPriority, MemberStatus } from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';

const CreateLeadSchema = z.object({
  branchId: z.string().min(1),
  fullName: z.string().trim().min(2).max(150),
  phone: PhoneE164Schema,
  email: z.string().email().optional(),
  sourceName: z.string().default('Walk-in'),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'HOT']).default('MEDIUM'),
  interestedPlanId: z.string().optional(),
  nextFollowUpAt: z.string().datetime().optional(),
  notes: z.string().max(400).optional(),
});

const UpdateLeadStageSchema = z.object({
  stageCode: z.string().min(1),
  lostReason: z.string().max(300).optional(),
});

const LogLeadActivitySchema = z.object({
  type: z.enum(['NOTE', 'CALL', 'WHATSAPP', 'EMAIL', 'VISIT', 'TRIAL_BOOKED', 'TRIAL_DONE']),
  summary: z.string().min(1).max(500),
  nextFollowUpAt: z.string().datetime().optional(),
});

const DEFAULT_STAGES = [
  { code: 'NEW', name: 'New', sortOrder: 1, isWon: false, isLost: false },
  { code: 'CONTACTED', name: 'Contacted', sortOrder: 2, isWon: false, isLost: false },
  { code: 'TRIAL_BOOKED', name: 'Trial Booked', sortOrder: 3, isWon: false, isLost: false },
  { code: 'TRIAL_DONE', name: 'Trial Done', sortOrder: 4, isWon: false, isLost: false },
  { code: 'NEGOTIATION', name: 'Negotiation', sortOrder: 5, isWon: false, isLost: false },
  { code: 'WON', name: 'Won', sortOrder: 6, isWon: true, isLost: false },
  { code: 'LOST', name: 'Lost', sortOrder: 7, isWon: false, isLost: true },
] as const;

@Injectable()
export class CrmService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async ensureStages(accountId: string) {
    const existing = await this.prisma.db.leadStage.findMany({
      where: { accountId },
      orderBy: { sortOrder: 'asc' },
    });
    if (existing.length > 0) return existing;

    await this.prisma.db.leadStage.createMany({
      data: DEFAULT_STAGES.map((s) => ({ accountId, ...s })),
    });
    return this.prisma.db.leadStage.findMany({
      where: { accountId },
      orderBy: { sortOrder: 'asc' },
    });
  }

  async listLeads(auth: AuthPrincipal, branchId?: string, stageCode?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    const stages = await this.ensureStages(auth.accountId!);
    const leads = await this.prisma.db.lead.findMany({
      where: {
        deletedAt: null,
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { branchId: { in: auth.branchIds } }),
        ...(branchId ? { branchId } : {}),
        ...(stageCode ? { stage: { code: stageCode } } : {}),
      },
      include: { stage: true, source: true, branch: { select: { id: true, code: true, name: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return { stages, items: leads };
  }

  async createLead(auth: AuthPrincipal, input: z.infer<typeof CreateLeadSchema>) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;
    const stages = await this.ensureStages(accountId);
    const newStage = stages[0]!;

    const source = await this.prisma.db.leadSource.upsert({
      where: { accountId_name: { accountId, name: input.sourceName } },
      update: {},
      create: { accountId, name: input.sourceName },
    });

    const lead = await this.prisma.db.lead.create({
      data: {
        accountId,
        branchId: input.branchId,
        fullName: input.fullName,
        phone: input.phone,
        email: input.email?.toLowerCase(),
        stageId: newStage.id,
        sourceId: source.id,
        assignedToUserId: auth.userId,
        priority: input.priority as LeadPriority,
        score: input.priority === 'HOT' ? 80 : 50,
        interestedPlanId: input.interestedPlanId,
        nextFollowUpAt: input.nextFollowUpAt ? new Date(input.nextFollowUpAt) : undefined,
        createdBy: auth.userId,
      },
      include: { stage: true, source: true },
    });

    if (input.notes) {
      await this.prisma.db.leadActivity.create({
        data: {
          accountId,
          leadId: lead.id,
          type: LeadActivityType.NOTE,
          summary: input.notes,
          createdBy: auth.userId,
        },
      });
    }

    return lead;
  }

  async moveStage(
    auth: AuthPrincipal,
    leadId: string,
    input: z.infer<typeof UpdateLeadStageSchema>,
  ) {
    const lead = await this.prisma.db.lead.findFirst({ where: { id: leadId, deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found');
    assertBranchAccess(auth, lead.branchId);

    const stage = await this.prisma.db.leadStage.findFirst({
      where: { code: input.stageCode },
    });
    if (!stage) throw new NotFoundException(`Lead stage "${input.stageCode}" not found`);

    const updated = await this.prisma.db.lead.update({
      where: { id: leadId },
      data: {
        stageId: stage.id,
        ...(input.lostReason ? { lostReason: input.lostReason } : {}),
      },
      include: { stage: true },
    });

    await this.prisma.db.leadActivity.create({
      data: {
        accountId: auth.accountId!,
        leadId,
        type: LeadActivityType.STAGE_CHANGE,
        summary: `Moved to ${stage.name}`,
        createdBy: auth.userId,
      },
    });

    return updated;
  }

  async logActivity(
    auth: AuthPrincipal,
    leadId: string,
    input: z.infer<typeof LogLeadActivitySchema>,
  ) {
    const lead = await this.prisma.db.lead.findFirst({ where: { id: leadId, deletedAt: null } });
    if (!lead) throw new NotFoundException('Lead not found');
    assertBranchAccess(auth, lead.branchId);

    const activity = await this.prisma.db.leadActivity.create({
      data: {
        accountId: auth.accountId!,
        leadId,
        type: input.type as LeadActivityType,
        summary: input.summary,
        createdBy: auth.userId,
      },
    });

    if (input.nextFollowUpAt) {
      await this.prisma.db.lead.update({
        where: { id: leadId },
        data: { nextFollowUpAt: new Date(input.nextFollowUpAt) },
      });
    }

    return activity;
  }

  async convertToMember(auth: AuthPrincipal, leadId: string, meta: RequestMeta) {
    const accountId = auth.accountId!;
    const lead = await this.prisma.db.lead.findFirst({
      where: { id: leadId, deletedAt: null },
      include: { source: true },
    });
    if (!lead) throw new NotFoundException('Lead not found');
    assertBranchAccess(auth, lead.branchId);
    if (lead.convertedMemberId) {
      throw new BadRequestException('Lead is already converted.');
    }

    const stages = await this.ensureStages(accountId);
    const wonStage = stages.find((s) => s.isWon);

    const result = await this.prisma.raw.$transaction(async (tx) => {
      const updatedBranch = await tx.branch.update({
        where: { id: lead.branchId },
        data: { memberCodeNextSeq: { increment: 1 } },
      });
      const memberCode = `${updatedBranch.memberCodePrefix}-${updatedBranch.memberCodeNextSeq - 1}`;

      const member = await tx.member.create({
        data: {
          accountId,
          branchId: lead.branchId,
          memberCode,
          fullName: lead.fullName,
          phone: lead.phone,
          email: lead.email,
          source: lead.source?.name ?? 'lead_conversion',
          status: MemberStatus.LEAD,
          qrSecret: randomBytes(16).toString('hex'),
          createdBy: auth.userId,
        },
      });

      const updatedLead = await tx.lead.update({
        where: { id: lead.id },
        data: {
          convertedMemberId: member.id,
          ...(wonStage ? { stageId: wonStage.id } : {}),
        },
      });

      return { lead: updatedLead, member };
    });

    await this.auditService.log({
      accountId,
      branchId: lead.branchId,
      actorUserId: auth.userId,
      action: 'lead.converted',
      entityType: 'Lead',
      entityId: lead.id,
      afterJson: { memberId: result.member.id },
      ...meta,
    });

    return result;
  }
}

@ApiTags('Leads & CRM')
@ApiBearerAuth()
@Controller('leads')
export class CrmController {
  constructor(private readonly crmService: CrmService) {}

  @Get()
  @Auth('lead.view')
  @ApiOperation({ summary: 'List leads and pipeline stages' })
  list(
    @CurrentAuth() auth: AuthPrincipal,
    @Query('branchId') branchId?: string,
    @Query('stageCode') stageCode?: string,
  ) {
    return this.crmService.listLeads(auth, branchId, stageCode);
  }

  @Post()
  @Auth('lead.manage')
  @ApiOperation({ summary: 'Capture a new lead' })
  create(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateLeadSchema)) body: z.infer<typeof CreateLeadSchema>,
  ) {
    return this.crmService.createLead(auth, body);
  }

  @Patch(':id/stage')
  @Auth('lead.manage')
  @ApiOperation({ summary: 'Move lead to another pipeline stage' })
  moveStage(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateLeadStageSchema)) body: z.infer<typeof UpdateLeadStageSchema>,
  ) {
    return this.crmService.moveStage(auth, id, body);
  }

  @Post(':id/activities')
  @Auth('lead.manage')
  @ApiOperation({ summary: 'Log call/visit/trial activity on a lead' })
  logActivity(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(LogLeadActivitySchema)) body: z.infer<typeof LogLeadActivitySchema>,
  ) {
    return this.crmService.logActivity(auth, id, body);
  }

  @Post(':id/convert')
  @Auth('lead.manage')
  @ApiOperation({ summary: 'One-click convert lead into a gym member' })
  convert(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.crmService.convertToMember(auth, id, extractRequestMeta(req));
  }
}

@Module({
  controllers: [CrmController],
  providers: [CrmService],
  exports: [CrmService],
})
export class CrmModule {}

