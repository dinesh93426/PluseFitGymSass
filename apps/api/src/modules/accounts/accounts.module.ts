import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Patch,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  UpdateAccountSchema,
  type UpdateAccountInput,
} from '@fitledger/shared';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta } from '../audit/audit.module';

@Injectable()
export class AccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getCurrent(accountId: string) {
    const account = await this.prisma.raw.account.findFirst({
      where: { id: accountId, deletedAt: null },
      include: {
        _count: {
          select: {
            branches: { where: { deletedAt: null } },
            members: { where: { deletedAt: null } },
            users: { where: { deletedAt: null } },
          },
        },
      },
    });
    if (!account) {
      throw new NotFoundException('Account not found');
    }
    return account;
  }

  async updateCurrent(
    accountId: string,
    input: UpdateAccountInput,
    actorUserId: string,
    meta: ReturnType<typeof extractRequestMeta>,
  ) {
    const before = await this.prisma.raw.account.findFirst({
      where: { id: accountId, deletedAt: null },
    });
    if (!before) {
      throw new NotFoundException('Account not found');
    }

    const updated = await this.prisma.raw.account.update({
      where: { id: accountId },
      data: {
        ...(input.businessName !== undefined ? { businessName: input.businessName } : {}),
        ...(input.legalName !== undefined ? { legalName: input.legalName } : {}),
        ...(input.ownerEmail !== undefined
          ? { ownerEmail: input.ownerEmail?.toLowerCase() ?? null }
          : {}),
        ...(input.defaultTimezone !== undefined ? { defaultTimezone: input.defaultTimezone } : {}),
        ...(input.defaultLocale !== undefined ? { defaultLocale: input.defaultLocale } : {}),
        ...(input.taxRegime !== undefined ? { taxRegime: input.taxRegime } : {}),
        ...(input.taxRegistrationNo !== undefined
          ? { taxRegistrationNo: input.taxRegistrationNo }
          : {}),
        ...(input.brandColorHex !== undefined ? { brandColorHex: input.brandColorHex } : {}),
        ...(input.isDemoMode !== undefined ? { isDemoMode: input.isDemoMode } : {}),
        ...(input.aiFeaturesEnabled !== undefined
          ? { aiFeaturesEnabled: input.aiFeaturesEnabled }
          : {}),
      },
    });

    await this.auditService.log({
      accountId,
      actorUserId,
      action: 'account.updated',
      entityType: 'Account',
      entityId: accountId,
      beforeJson: before,
      afterJson: updated,
      ...meta,
    });

    return updated;
  }

  async updateOnboarding(accountId: string, step: number, completed?: boolean) {
    return this.prisma.raw.account.update({
      where: { id: accountId },
      data: {
        onboardingStep: Math.max(0, Math.min(6, Number(step) || 0)),
        ...(completed !== undefined ? { onboardingCompleted: completed } : {}),
      },
    });
  }
}

@ApiTags('Accounts')
@ApiBearerAuth()
@Controller('accounts')
export class AccountsController {
  constructor(private readonly accountsService: AccountsService) {}

  @Get('current')
  @Auth('account.settings.view')
  @ApiOperation({ summary: 'Get current gym account profile and counts' })
  getCurrent(@CurrentAuth() auth: AuthPrincipal) {
    if (!auth.accountId) {
      throw new NotFoundException('No tenant account bound to this session');
    }
    return this.accountsService.getCurrent(auth.accountId);
  }

  @Patch('current')
  @Auth('account.settings.update')
  @ApiOperation({ summary: 'Update current gym account settings (audited)' })
  updateCurrent(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(UpdateAccountSchema)) body: UpdateAccountInput,
    @Req() req: Request & { requestId?: string },
  ) {
    if (!auth.accountId) {
      throw new NotFoundException('No tenant account bound to this session');
    }
    return this.accountsService.updateCurrent(
      auth.accountId,
      body,
      auth.userId,
      extractRequestMeta(req),
    );
  }

  @Patch('onboarding')
  @Auth('account.settings.update')
  @ApiOperation({ summary: 'Update onboarding wizard step progress' })
  async updateOnboarding(
    @CurrentAuth() auth: AuthPrincipal,
    @Body() body: { onboardingStep: number; onboardingCompleted?: boolean },
  ) {
    if (!auth.accountId) {
      throw new NotFoundException('No tenant account bound to this session');
    }
    return this.accountsService.updateOnboarding(
      auth.accountId,
      body.onboardingStep,
      body.onboardingCompleted,
    );
  }
}

@Module({
  controllers: [AccountsController],
  providers: [AccountsService],
  exports: [AccountsService],
})
export class AccountsModule {}

