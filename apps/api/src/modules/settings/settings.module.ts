import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  Param,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  SettingsNamespaceSchema,
  UpsertSettingsSchema,
  type SettingsNamespace,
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
export class SettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getNamespace(accountId: string, namespace: SettingsNamespace, branchId?: string) {
    const accountLevel = await this.prisma.db.settings.findFirst({
      where: { accountId, branchId: null, namespace },
    });
    const branchLevel = branchId
      ? await this.prisma.db.settings.findFirst({
          where: { accountId, branchId, namespace },
        })
      : null;

    const accountData = (accountLevel?.dataJson as Record<string, unknown> | undefined) ?? {};
    const branchData = (branchLevel?.dataJson as Record<string, unknown> | undefined) ?? {};

    return {
      namespace,
      branchId: branchId ?? null,
      accountData,
      branchData,
      effective: { ...accountData, ...branchData },
    };
  }

  async upsertNamespace(
    auth: AuthPrincipal,
    namespace: SettingsNamespace,
    branchId: string | null | undefined,
    data: Record<string, unknown>,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const targetBranchId = branchId ?? null;
    if (targetBranchId) {
      assertBranchAccess(auth, targetBranchId);
    }

    const existing = await this.prisma.db.settings.findFirst({
      where: {
        accountId: auth.accountId!,
        branchId: targetBranchId,
        namespace,
      },
    });

    const saved = existing
      ? await this.prisma.db.settings.update({
          where: { id: existing.id },
          data: { dataJson: data as object, updatedBy: auth.userId },
        })
      : await this.prisma.db.settings.create({
          data: {
            accountId: auth.accountId!,
            branchId: targetBranchId,
            namespace,
            dataJson: data as object,
            updatedBy: auth.userId,
          },
        });

    await this.auditService.log({
      accountId: auth.accountId,
      branchId: targetBranchId,
      actorUserId: auth.userId,
      action: 'settings.updated',
      entityType: 'Settings',
      entityId: saved.id,
      beforeJson: existing?.dataJson ?? null,
      afterJson: saved.dataJson,
      ...meta,
    });

    return saved;
  }
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  private parseNamespace(raw: string): SettingsNamespace {
    const parsed = SettingsNamespaceSchema.safeParse(raw);
    if (!parsed.success) {
      throw new BadRequestException(
        `Invalid settings namespace "${raw}". Allowed: billing, access, notifications, branding, policies`,
      );
    }
    return parsed.data;
  }

  @Get(':namespace')
  @Auth('account.settings.view')
  @ApiOperation({ summary: 'Get account or branch-merged settings for a namespace' })
  @ApiQuery({ name: 'branchId', required: false })
  getNamespace(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('namespace') namespace: string,
    @Query('branchId') branchId?: string,
  ) {
    const ns = this.parseNamespace(namespace);
    if (branchId) assertBranchAccess(auth, branchId);
    return this.settingsService.getNamespace(auth.accountId!, ns, branchId);
  }

  @Put(':namespace')
  @Auth('account.settings.update')
  @ApiOperation({ summary: 'Upsert account or branch-specific settings for a namespace (audited)' })
  upsertNamespace(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('namespace') namespace: string,
    @Body(new ZodValidationPipe(UpsertSettingsSchema))
    body: { branchId?: string | null; data: Record<string, unknown> },
    @Req() req: Request & { requestId?: string },
  ) {
    const ns = this.parseNamespace(namespace);
    return this.settingsService.upsertNamespace(
      auth,
      ns,
      body.branchId,
      body.data,
      extractRequestMeta(req),
    );
  }
}

@Module({
  controllers: [SettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}

