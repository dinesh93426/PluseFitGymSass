import {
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
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  CreateBranchSchema,
  UpdateBranchSchema,
  type CreateBranchInput,
  type UpdateBranchInput,
} from '@fitledger/shared';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta } from '../audit/audit.module';

@Injectable()
export class BranchesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async list(auth: AuthPrincipal) {
    return this.prisma.db.branch.findMany({
      where: {
        deletedAt: null,
        ...(auth.allBranches || auth.isPlatformAdmin ? {} : { id: { in: auth.branchIds } }),
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  async getById(auth: AuthPrincipal, id: string) {
    assertBranchAccess(auth, id);
    const branch = await this.prisma.db.branch.findFirst({
      where: { id, deletedAt: null },
    });
    if (!branch) {
      throw new NotFoundException('Branch not found');
    }
    return branch;
  }

  async create(
    auth: AuthPrincipal,
    input: CreateBranchInput,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const normalizedCode = input.code.toUpperCase();
    const existing = await this.prisma.db.branch.findFirst({
      where: { code: normalizedCode, deletedAt: null },
    });
    if (existing) {
      throw new ConflictException(`Branch code "${normalizedCode}" already exists.`);
    }

    const branch = await this.prisma.db.branch.create({
      data: {
        accountId: auth.accountId!,
        code: normalizedCode,
        name: input.name,
        phone: input.phone,
        email: input.email,
        addressLine1: input.addressLine1,
        city: input.city,
        state: input.state,
        stateCode: input.stateCode,
        postalCode: input.postalCode,
        countryCode: input.countryCode.toUpperCase(),
        timezone: input.timezone,
        taxRegistrationNo: input.taxRegistrationNo,
        invoicePrefix: input.invoicePrefix.toUpperCase(),
        memberCodePrefix: input.memberCodePrefix.toUpperCase(),
        maxCapacity: input.maxCapacity,
        createdBy: auth.userId,
      },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: branch.id,
      actorUserId: auth.userId,
      action: 'branch.created',
      entityType: 'Branch',
      entityId: branch.id,
      afterJson: branch,
      ...meta,
    });

    return branch;
  }

  async update(
    auth: AuthPrincipal,
    id: string,
    input: UpdateBranchInput,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const before = await this.getById(auth, id);
    const updated = await this.prisma.db.branch.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
        ...(input.email !== undefined ? { email: input.email } : {}),
        ...(input.addressLine1 !== undefined ? { addressLine1: input.addressLine1 } : {}),
        ...(input.city !== undefined ? { city: input.city } : {}),
        ...(input.state !== undefined ? { state: input.state } : {}),
        ...(input.stateCode !== undefined ? { stateCode: input.stateCode } : {}),
        ...(input.postalCode !== undefined ? { postalCode: input.postalCode } : {}),
        ...(input.countryCode !== undefined
          ? { countryCode: input.countryCode.toUpperCase() }
          : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(input.taxRegistrationNo !== undefined
          ? { taxRegistrationNo: input.taxRegistrationNo }
          : {}),
        ...(input.invoicePrefix !== undefined
          ? { invoicePrefix: input.invoicePrefix.toUpperCase() }
          : {}),
        ...(input.memberCodePrefix !== undefined
          ? { memberCodePrefix: input.memberCodePrefix.toUpperCase() }
          : {}),
        ...(input.maxCapacity !== undefined ? { maxCapacity: input.maxCapacity } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: id,
      actorUserId: auth.userId,
      action: 'branch.updated',
      entityType: 'Branch',
      entityId: id,
      beforeJson: before,
      afterJson: updated,
      ...meta,
    });

    return updated;
  }

  async archive(
    auth: AuthPrincipal,
    id: string,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const before = await this.getById(auth, id);
    const archived = await this.prisma.db.branch.update({
      where: { id },
      data: { isActive: false, deletedAt: new Date() },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: id,
      actorUserId: auth.userId,
      action: 'branch.archived',
      entityType: 'Branch',
      entityId: id,
      beforeJson: before,
      afterJson: archived,
      ...meta,
    });

    return { archived: true, id };
  }
}

@ApiTags('Branches')
@ApiBearerAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branchesService: BranchesService) {}

  @Get()
  @Auth('branch.view')
  @ApiOperation({ summary: 'List branches visible to current user (owners see all; staff see assigned)' })
  list(@CurrentAuth() auth: AuthPrincipal) {
    return this.branchesService.list(auth);
  }

  @Get(':id')
  @Auth('branch.view')
  @ApiOperation({ summary: 'Get branch details' })
  getOne(@CurrentAuth() auth: AuthPrincipal, @Param('id') id: string) {
    return this.branchesService.getById(auth, id);
  }

  @Post()
  @Auth('branch.create')
  @ApiOperation({ summary: 'Create a new gym branch' })
  create(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateBranchSchema)) body: CreateBranchInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.branchesService.create(auth, body, extractRequestMeta(req));
  }

  @Patch(':id')
  @Auth('branch.update')
  @ApiOperation({ summary: 'Update a branch (audited)' })
  update(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateBranchSchema)) body: UpdateBranchInput,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.branchesService.update(auth, id, body, extractRequestMeta(req));
  }

  @Delete(':id')
  @Auth('branch.archive')
  @ApiOperation({ summary: 'Soft-archive a branch (audited)' })
  archive(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.branchesService.archive(auth, id, extractRequestMeta(req));
  }
}

@Module({
  controllers: [BranchesController],
  providers: [BranchesService],
  exports: [BranchesService],
})
export class BranchesModule {}

