import {
  Body,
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
  CreatePlanSchema,
  UpdatePlanSchema,
  type CreatePlanInput,
  type UpdatePlanInput,
} from '@fitledger/shared';
import { type Gender, type PlanType } from '@fitledger/db';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';

@Injectable()
export class PlansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(branchId?: string, activeOnly = true) {
    return this.prisma.db.plan.findMany({
      where: {
        deletedAt: null,
        ...(activeOnly ? { isActive: true } : {}),
        ...(branchId
          ? {
              OR: [
                { planBranches: { none: {} } },
                { planBranches: { some: { branchId } } },
              ],
            }
          : {}),
      },
      include: {
        planBranches: { include: { branch: { select: { id: true, code: true, name: true } } } },
      },
      orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }],
    });
  }

  async create(auth: AuthPrincipal, input: CreatePlanInput, meta: RequestMeta) {
    const accountId = auth.accountId!;
    const plan = await this.prisma.db.plan.create({
      data: {
        accountId,
        name: input.name,
        description: input.description,
        planType: input.planType as PlanType,
        priceMinor: input.priceMinor,
        admissionFeeMinor: input.admissionFeeMinor,
        taxInclusive: input.taxInclusive,
        taxRateBps: input.taxRateBps,
        hsnSac: input.hsnSac,
        durationDays: input.durationDays,
        durationMonths: input.durationMonths,
        totalVisits: input.totalVisits,
        totalSessions: input.totalSessions,
        graceDays: input.graceDays,
        maxFreezes: input.maxFreezes,
        maxFreezeDays: input.maxFreezeDays,
        autoRenew: input.autoRenew,
        allowedTimeSlots: input.allowedTimeSlots as object | undefined,
        genderRestriction: input.genderRestriction as Gender | undefined,
        minAge: input.minAge,
        maxAge: input.maxAge,
        visibleOnline: input.visibleOnline,
        sortOrder: input.sortOrder,
        createdBy: auth.userId,
      },
    });

    if (input.branchIds && input.branchIds.length > 0) {
      await this.prisma.db.planBranch.createMany({
        data: input.branchIds.map((branchId) => ({
          accountId,
          planId: plan.id,
          branchId,
        })),
      });
    }

    await this.auditService.log({
      accountId,
      actorUserId: auth.userId,
      action: 'plan.created',
      entityType: 'Plan',
      entityId: plan.id,
      afterJson: plan,
      ...meta,
    });

    return plan;
  }

  async update(auth: AuthPrincipal, id: string, input: UpdatePlanInput, meta: RequestMeta) {
    const before = await this.prisma.db.plan.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Plan not found');

    const updated = await this.prisma.db.plan.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.priceMinor !== undefined ? { priceMinor: input.priceMinor } : {}),
        ...(input.admissionFeeMinor !== undefined
          ? { admissionFeeMinor: input.admissionFeeMinor }
          : {}),
        ...(input.taxInclusive !== undefined ? { taxInclusive: input.taxInclusive } : {}),
        ...(input.taxRateBps !== undefined ? { taxRateBps: input.taxRateBps } : {}),
        ...(input.hsnSac !== undefined ? { hsnSac: input.hsnSac } : {}),
        ...(input.durationDays !== undefined ? { durationDays: input.durationDays } : {}),
        ...(input.durationMonths !== undefined ? { durationMonths: input.durationMonths } : {}),
        ...(input.totalVisits !== undefined ? { totalVisits: input.totalVisits } : {}),
        ...(input.totalSessions !== undefined ? { totalSessions: input.totalSessions } : {}),
        ...(input.graceDays !== undefined ? { graceDays: input.graceDays } : {}),
        ...(input.maxFreezes !== undefined ? { maxFreezes: input.maxFreezes } : {}),
        ...(input.maxFreezeDays !== undefined ? { maxFreezeDays: input.maxFreezeDays } : {}),
        ...(input.visibleOnline !== undefined ? { visibleOnline: input.visibleOnline } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    if (input.branchIds !== undefined) {
      await this.prisma.db.planBranch.deleteMany({ where: { planId: id } });
      if (input.branchIds.length > 0) {
        await this.prisma.db.planBranch.createMany({
          data: input.branchIds.map((branchId) => ({
            accountId: auth.accountId!,
            planId: id,
            branchId,
          })),
        });
      }
    }

    await this.auditService.log({
      accountId: auth.accountId,
      actorUserId: auth.userId,
      action: 'plan.updated',
      entityType: 'Plan',
      entityId: id,
      beforeJson: before,
      afterJson: updated,
      ...meta,
    });

    return updated;
  }

  async archive(auth: AuthPrincipal, id: string, meta: RequestMeta) {
    const before = await this.prisma.db.plan.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw new NotFoundException('Plan not found');

    await this.prisma.db.plan.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      actorUserId: auth.userId,
      action: 'plan.archived',
      entityType: 'Plan',
      entityId: id,
      ...meta,
    });

    return { archived: true, id };
  }
}

@ApiTags('Plans')
@ApiBearerAuth()
@Controller('plans')
export class PlansController {
  constructor(private readonly plansService: PlansService) {}

  @Get()
  @Auth('plan.view')
  @ApiOperation({ summary: 'List membership plans' })
  list(@Query('branchId') branchId?: string, @Query('includeInactive') includeInactive?: string) {
    return this.plansService.list(branchId, includeInactive !== 'true');
  }

  @Post()
  @Auth('plan.manage')
  @ApiOperation({ summary: 'Create a membership plan' })
  create(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreatePlanSchema)) body: CreatePlanInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.plansService.create(auth, body, extractRequestMeta(req));
  }

  @Patch(':id')
  @Auth('plan.manage')
  @ApiOperation({ summary: 'Update a membership plan' })
  update(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdatePlanSchema)) body: UpdatePlanInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.plansService.update(auth, id, body, extractRequestMeta(req));
  }

  @Delete(':id')
  @Auth('plan.manage')
  @ApiOperation({ summary: 'Archive a membership plan' })
  archive(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.plansService.archive(auth, id, extractRequestMeta(req));
  }
}

@Module({
  controllers: [PlansController],
  providers: [PlansService],
  exports: [PlansService],
})
export class PlansModule {}

