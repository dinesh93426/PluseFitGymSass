import { createHmac, randomBytes } from 'node:crypto';
import {
  Body,
  CanActivate,
  Controller,
  Delete,
  ExecutionContext,
  ForbiddenException,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { PhoneE164Schema, z } from '@fitledger/shared';
import { LeadPriority } from '@fitledger/db';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { hashToken } from '../../common/security/crypto.util';

@Injectable()
export class ApiKeyGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context
      .switchToHttp()
      .getRequest<Request & { apiKeyContext?: { accountId: string; scopes: string[] } }>();
    const rawKey = req.headers['x-api-key'];
    if (!rawKey || typeof rawKey !== 'string') {
      throw new UnauthorizedException('Missing x-api-key header');
    }

    const keyHash = hashToken(rawKey.trim());
    const record = await this.prisma.raw.apiKey.findFirst({
      where: { keyHash, revokedAt: null },
    });
    if (!record) {
      throw new UnauthorizedException('Invalid or revoked API key');
    }

    await this.prisma.raw.apiKey.update({
      where: { id: record.id },
      data: { lastUsedAt: new Date() },
    });

    req.apiKeyContext = { accountId: record.accountId, scopes: record.scopes };
    return true;
  }
}

const CreateApiKeySchema = z.object({
  name: z.string().min(2).max(80),
  scopes: z.array(z.string()).default(['members:read', 'leads:write']),
});

const CreateWebhookSchema = z.object({
  url: z.string().url(),
  events: z.array(z.string()).min(1),
});

const PublicEnquirySchema = z.object({
  branchCode: z.string().optional(),
  fullName: z.string().min(2).max(150),
  phone: PhoneE164Schema,
  email: z.string().email().optional(),
  notes: z.string().max(400).optional(),
  sourceName: z.string().default('Website Widget'),
});

@Injectable()
export class PublicApiService {
  constructor(private readonly prisma: PrismaService) {}

  async createApiKey(auth: AuthPrincipal, input: z.infer<typeof CreateApiKeySchema>) {
    const rawKey = `flk_live_${randomBytes(24).toString('hex')}`;
    const record = await this.prisma.db.apiKey.create({
      data: {
        accountId: auth.accountId!,
        name: input.name,
        keyPrefix: rawKey.slice(0, 14),
        keyHash: hashToken(rawKey),
        scopes: input.scopes,
        createdBy: auth.userId,
      },
    });
    return {
      id: record.id,
      name: record.name,
      keyPrefix: record.keyPrefix,
      scopes: record.scopes,
      plainTextKeyOnce: rawKey,
    };
  }

  listApiKeys() {
    return this.prisma.db.apiKey.findMany({
      where: { revokedAt: null },
      select: { id: true, name: true, keyPrefix: true, scopes: true, lastUsedAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  revokeApiKey(id: string) {
    return this.prisma.db.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
  }

  createWebhook(auth: AuthPrincipal, input: z.infer<typeof CreateWebhookSchema>) {
    return this.prisma.db.webhookEndpoint.create({
      data: {
        accountId: auth.accountId!,
        url: input.url,
        secret: `whsec_${randomBytes(20).toString('hex')}`,
        events: input.events,
      },
    });
  }

  listWebhooks() {
    return this.prisma.db.webhookEndpoint.findMany({
      include: { deliveries: { orderBy: { createdAt: 'desc' }, take: 5 } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async dispatchTestWebhook(endpointId: string) {
    const endpoint = await this.prisma.db.webhookEndpoint.findFirst({ where: { id: endpointId } });
    if (!endpoint) throw new NotFoundException('Webhook endpoint not found');

    const payload = {
      event: endpoint.events[0] ?? 'webhook.test',
      accountId: endpoint.accountId,
      occurredAt: new Date().toISOString(),
    };
    const signature = createHmac('sha256', endpoint.secret)
      .update(JSON.stringify(payload))
      .digest('hex');

    return this.prisma.db.webhookDelivery.create({
      data: {
        accountId: endpoint.accountId,
        endpointId: endpoint.id,
        eventName: payload.event,
        payloadJson: { ...payload, signaturePreview: signature.slice(0, 16) } as object,
        statusCode: 200,
        attempts: 1,
        deliveredAt: new Date(),
      },
    });
  }

  async getWidgetConfig(accountSlug: string) {
    const account = await this.prisma.raw.account.findFirst({
      where: { slug: accountSlug, deletedAt: null },
      select: {
        id: true,
        slug: true,
        businessName: true,
        currency: true,
        brandColorHex: true,
        branches: {
          where: { isActive: true, deletedAt: null },
          select: { id: true, code: true, name: true, city: true },
        },
        plans: {
          where: { isActive: true, visibleOnline: true, deletedAt: null },
          select: { id: true, name: true, planType: true, priceMinor: true, durationMonths: true },
          orderBy: { sortOrder: 'asc' },
        },
      },
    });
    if (!account) throw new NotFoundException('Gym widget not found');
    return account;
  }

  async submitWidgetEnquiry(accountSlug: string, input: z.infer<typeof PublicEnquirySchema>) {
    const account = await this.prisma.raw.account.findFirst({
      where: { slug: accountSlug, deletedAt: null },
      include: { branches: { where: { isActive: true, deletedAt: null }, take: 5 } },
    });
    if (!account) throw new NotFoundException('Gym not found');
    const branch =
      account.branches.find((b) => b.code === input.branchCode) ?? account.branches[0];
    if (!branch) throw new NotFoundException('No active branch found');

    let stage = await this.prisma.raw.leadStage.findFirst({
      where: { accountId: account.id },
      orderBy: { sortOrder: 'asc' },
    });
    if (!stage) {
      stage = await this.prisma.raw.leadStage.create({
        data: { accountId: account.id, code: 'NEW', name: 'New', sortOrder: 1 },
      });
    }

    const source = await this.prisma.raw.leadSource.upsert({
      where: { accountId_name: { accountId: account.id, name: input.sourceName } },
      update: {},
      create: { accountId: account.id, name: input.sourceName },
    });

    return this.prisma.raw.lead.create({
      data: {
        accountId: account.id,
        branchId: branch.id,
        fullName: input.fullName,
        phone: input.phone,
        email: input.email?.toLowerCase(),
        stageId: stage.id,
        sourceId: source.id,
        priority: LeadPriority.HIGH,
      },
    });
  }
}

@ApiTags('Integrations (API Keys & Webhooks)')
@ApiBearerAuth()
@Controller('integrations')
export class IntegrationsController {
  constructor(private readonly service: PublicApiService) {}

  @Get('api-keys')
  @Auth('integration.manage')
  listKeys() {
    return this.service.listApiKeys();
  }

  @Post('api-keys')
  @Auth('integration.manage')
  createKey(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateApiKeySchema)) body: z.infer<typeof CreateApiKeySchema>,
  ) {
    return this.service.createApiKey(auth, body);
  }

  @Delete('api-keys/:id')
  @Auth('integration.manage')
  revokeKey(@Param('id') id: string) {
    return this.service.revokeApiKey(id);
  }

  @Get('webhooks')
  @Auth('integration.manage')
  listWebhooks() {
    return this.service.listWebhooks();
  }

  @Post('webhooks')
  @Auth('integration.manage')
  createWebhook(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateWebhookSchema)) body: z.infer<typeof CreateWebhookSchema>,
  ) {
    return this.service.createWebhook(auth, body);
  }

  @Post('webhooks/:id/test')
  @Auth('integration.manage')
  testWebhook(@Param('id') id: string) {
    return this.service.dispatchTestWebhook(id);
  }
}

@ApiTags('Public API & Zapier Triggers + Widgets')
@Controller('public')
export class PublicIntegrationsController {
  constructor(
    private readonly service: PublicApiService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('triggers/new-members')
  @UseGuards(ApiKeyGuard)
  @ApiHeader({ name: 'x-api-key', required: true })
  @ApiOperation({ summary: 'Zapier/Make polling trigger for newest members' })
  async zapierNewMembers(
    @Query('limit') limit = '25',
    @Req() req?: Request & { apiKeyContext?: { accountId: string; scopes: string[] } },
  ) {
    const ctx = req?.apiKeyContext;
    if (!ctx) return [];
    if (!ctx.scopes.includes('members:read')) throw new ForbiddenException('Missing members:read scope');
    return this.prisma.raw.member.findMany({
      where: { accountId: ctx.accountId, deletedAt: null },
      select: { id: true, memberCode: true, fullName: true, phone: true, status: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
      take: Math.min(Number(limit) || 25, 100),
    });
  }

  @Get('widgets/:accountSlug/config')
  @ApiOperation({ summary: 'Public embeddable pricing & branch config for gym website widgets' })
  widgetConfig(@Param('accountSlug') accountSlug: string) {
    return this.service.getWidgetConfig(accountSlug);
  }

  @Post('widgets/:accountSlug/enquiry')
  @ApiOperation({ summary: 'Public embeddable website enquiry form endpoint' })
  widgetEnquiry(
    @Param('accountSlug') accountSlug: string,
    @Body(new ZodValidationPipe(PublicEnquirySchema)) body: z.infer<typeof PublicEnquirySchema>,
  ) {
    return this.service.submitWidgetEnquiry(accountSlug, body);
  }
}

@Module({
  controllers: [IntegrationsController, PublicIntegrationsController],
  providers: [PublicApiService, ApiKeyGuard],
  exports: [PublicApiService],
})
export class PublicApiModule {}
