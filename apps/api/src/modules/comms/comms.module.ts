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
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { CreditTransactionType, MessageChannel, MessageStatus } from '@fitledger/db';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface MessagingDispatchResult {
  providerMessageId: string;
  status: 'SENT' | 'FAILED';
  costMinor: number;
}

export interface MessagingProviderAdapter {
  readonly channel: MessageChannel;
  send(recipient: string, body: string): Promise<MessagingDispatchResult>;
}

class MockChannelAdapter implements MessagingProviderAdapter {
  constructor(
    public readonly channel: MessageChannel,
    private readonly unitCostMinor: number,
  ) {}

  async send(recipient: string, _body: string): Promise<MessagingDispatchResult> {
    return {
      providerMessageId: `mock_${this.channel.toLowerCase()}_${Date.now()}_${recipient.slice(-4)}`,
      status: 'SENT',
      costMinor: this.unitCostMinor,
    };
  }
}

const CreateTemplateSchema = z.object({
  name: z.string().min(2).max(80),
  channel: z.enum(['WHATSAPP', 'SMS', 'EMAIL', 'PUSH', 'IN_APP']).default('WHATSAPP'),
  locale: z.string().default('en'),
  category: z.enum(['UTILITY', 'MARKETING', 'AUTHENTICATION']).default('UTILITY'),
  subject: z.string().max(160).optional(),
  body: z.string().min(2).max(2000),
  variables: z.array(z.string()).default([]),
});

const SendMessageSchema = z.object({
  branchId: z.string().optional(),
  memberId: z.string().optional(),
  channel: z.enum(['WHATSAPP', 'SMS', 'EMAIL', 'PUSH', 'IN_APP']).default('WHATSAPP'),
  recipient: z.string().min(3),
  templateId: z.string().optional(),
  body: z.string().min(1).max(2000),
});

const CreateJourneySchema = z.object({
  branchId: z.string().optional(),
  name: z.string().min(2).max(120),
  trigger: z.string().min(2).max(60),
  templateId: z.string().min(1),
  delayHours: z.number().int().min(0).default(0),
  channel: z.enum(['WHATSAPP', 'SMS', 'EMAIL', 'PUSH', 'IN_APP']).default('WHATSAPP'),
});

const TopupWalletSchema = z.object({
  amountMinor: z.number().int().positive(),
  description: z.string().default('WhatsApp & SMS credit top-up'),
});

const InboxReplySchema = z.object({
  body: z.string().min(1).max(2000),
  direction: z.enum(['OUTBOUND', 'INTERNAL_NOTE']).default('OUTBOUND'),
});

const CreateCampaignSchema = z.object({
  branchId: z.string().optional(),
  name: z.string().min(2).max(120),
  channel: z.enum(['WHATSAPP', 'SMS', 'EMAIL', 'PUSH']).default('WHATSAPP'),
  templateId: z.string().optional(),
  statusFilter: z.enum(['ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'LEAD']).optional(),
  body: z.string().min(1).max(2000),
});

@Injectable()
export class CommsService {
  private readonly adapters: Record<MessageChannel, MessagingProviderAdapter> = {
    WHATSAPP: new MockChannelAdapter(MessageChannel.WHATSAPP, 80),
    SMS: new MockChannelAdapter(MessageChannel.SMS, 25),
    EMAIL: new MockChannelAdapter(MessageChannel.EMAIL, 5),
    PUSH: new MockChannelAdapter(MessageChannel.PUSH, 0),
    IN_APP: new MockChannelAdapter(MessageChannel.IN_APP, 0),
  };

  constructor(private readonly prisma: PrismaService) {}

  async listTemplates() {
    return this.prisma.db.messageTemplate.findMany({
      where: { deletedAt: null },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createTemplate(auth: AuthPrincipal, input: z.infer<typeof CreateTemplateSchema>) {
    return this.prisma.db.messageTemplate.create({
      data: {
        accountId: auth.accountId!,
        name: input.name,
        channel: input.channel as MessageChannel,
        locale: input.locale,
        category: input.category,
        approvalStatus: process.env.WHATSAPP_PROVIDER === 'mock' ? 'APPROVED' : 'PENDING',
        subject: input.subject,
        body: input.body,
        variables: input.variables,
      },
    });
  }

  async sendMessage(
    auth: AuthPrincipal,
    input: z.infer<typeof SendMessageSchema>,
    idempotencyKey?: string,
  ) {
    const accountId = auth.accountId!;
    if (idempotencyKey) {
      const existing = await this.prisma.db.messageLog.findFirst({
        where: { idempotencyKey },
      });
      if (existing) return { idempotentReplay: true, log: existing };
    }

    const channel = input.channel as MessageChannel;
    if (input.memberId && (channel === 'WHATSAPP' || channel === 'SMS')) {
      const optOut = await this.prisma.db.memberConsent.findFirst({
        where: { memberId: input.memberId, purpose: 'WHATSAPP', granted: false },
        orderBy: { grantedAt: 'desc' },
      });
      if (optOut) {
        const optOutLog = await this.prisma.db.messageLog.create({
          data: {
            accountId,
            branchId: input.branchId,
            memberId: input.memberId,
            channel,
            recipient: input.recipient,
            templateId: input.templateId,
            bodyPreview: input.body.slice(0, 140),
            status: MessageStatus.OPTED_OUT,
            idempotencyKey,
          },
        });
        return { idempotentReplay: false, log: optOutLog };
      }
    }

    const dispatch = await this.adapters[channel].send(input.recipient, input.body);

    const log = await this.prisma.raw.$transaction(async (tx) => {
      if (dispatch.costMinor > 0) {
        const wallet = await tx.creditWallet.upsert({
          where: { accountId },
          update: { balanceMinor: { decrement: dispatch.costMinor } },
          create: { accountId, balanceMinor: -dispatch.costMinor },
        });
        await tx.creditTransaction.create({
          data: {
            accountId,
            walletId: wallet.id,
            type:
              channel === MessageChannel.WHATSAPP
                ? CreditTransactionType.DEBIT_WHATSAPP
                : channel === MessageChannel.SMS
                  ? CreditTransactionType.DEBIT_SMS
                  : CreditTransactionType.DEBIT_EMAIL,
            amountMinor: -dispatch.costMinor,
            description: `${channel} message to ${input.recipient}`,
            createdBy: auth.userId,
          },
        });
      }

      return tx.messageLog.create({
        data: {
          accountId,
          branchId: input.branchId,
          memberId: input.memberId,
          channel,
          recipient: input.recipient,
          templateId: input.templateId,
          bodyPreview: input.body.slice(0, 140),
          status: dispatch.status === 'SENT' ? MessageStatus.SENT : MessageStatus.FAILED,
          providerMessageId: dispatch.providerMessageId,
          idempotencyKey,
          costMinor: dispatch.costMinor,
          sentAt: new Date(),
        },
      });
    });

    return { idempotentReplay: false, log };
  }

  async createJourney(auth: AuthPrincipal, input: z.infer<typeof CreateJourneySchema>) {
    return this.prisma.db.journey.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        name: input.name,
        trigger: input.trigger,
        isEnabled: true,
        steps: {
          create: {
            accountId: auth.accountId!,
            stepOrder: 1,
            delayHours: input.delayHours,
            channel: input.channel as MessageChannel,
            templateId: input.templateId,
          },
        },
      },
      include: { steps: true },
    });
  }

  async listJourneys() {
    return this.prisma.db.journey.findMany({
      include: { steps: { include: { template: true } } },
      orderBy: { createdAt: 'desc' },
    });
  }

  async toggleJourney(id: string, isEnabled: boolean) {
    return this.prisma.db.journey.update({ where: { id }, data: { isEnabled } });
  }

  async launchCampaign(auth: AuthPrincipal, input: z.infer<typeof CreateCampaignSchema>) {
    const members = await this.prisma.db.member.findMany({
      where: {
        deletedAt: null,
        ...(input.branchId ? { branchId: input.branchId } : {}),
        ...(input.statusFilter ? { status: input.statusFilter } : {}),
      },
      take: 200,
    });

    const campaign = await this.prisma.db.campaign.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        name: input.name,
        channel: input.channel as MessageChannel,
        templateId: input.templateId,
        status: 'COMPLETED',
        totalTargeted: members.length,
        createdBy: auth.userId,
        recipients: {
          create: members.map((m, idx) => ({
            accountId: auth.accountId!,
            memberId: m.id,
            variant: idx % 2 === 0 ? 'A' : 'B',
            status: MessageStatus.SENT,
            sentAt: new Date(),
          })),
        },
      },
    });

    for (const m of members) {
      await this.sendMessage(
        auth,
        {
          branchId: m.branchId,
          memberId: m.id,
          channel: input.channel,
          recipient: m.phone,
          templateId: input.templateId,
          body: input.body.replace(/\{\{name\}\}/gi, m.fullName),
        },
        `camp_${campaign.id}_${m.id}`,
      );
    }

    return campaign;
  }

  async getWallet(accountId: string) {
    const wallet = await this.prisma.db.creditWallet.findFirst({
      where: { accountId },
      include: { transactions: { orderBy: { createdAt: 'desc' }, take: 30 } },
    });
    if (!wallet) throw new NotFoundException('Wallet not found');
    return {
      ...wallet,
      isLowBalance: wallet.balanceMinor < wallet.lowBalanceThreshold,
    };
  }

  async topupWallet(auth: AuthPrincipal, input: z.infer<typeof TopupWalletSchema>) {
    const accountId = auth.accountId!;
    const wallet = await this.prisma.raw.creditWallet.upsert({
      where: { accountId },
      update: { balanceMinor: { increment: input.amountMinor } },
      create: { accountId, balanceMinor: input.amountMinor },
    });
    await this.prisma.db.creditTransaction.create({
      data: {
        accountId,
        walletId: wallet.id,
        type: CreditTransactionType.TOPUP,
        amountMinor: input.amountMinor,
        description: input.description,
        createdBy: auth.userId,
      },
    });
    return wallet;
  }

  async listInbox() {
    return this.prisma.db.conversation.findMany({
      include: {
        member: { select: { id: true, fullName: true, memberCode: true } },
        messages: { orderBy: { createdAt: 'desc' }, take: 5 },
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 50,
    });
  }

  async replyConversation(
    auth: AuthPrincipal,
    conversationId: string,
    input: z.infer<typeof InboxReplySchema>,
  ) {
    const conv = await this.prisma.db.conversation.findFirst({ where: { id: conversationId } });
    if (!conv) throw new NotFoundException('Conversation not found');

    if (input.direction === 'OUTBOUND') {
      await this.adapters[conv.channel].send(conv.externalPhone, input.body);
    }

    const msg = await this.prisma.db.conversationMessage.create({
      data: {
        accountId: auth.accountId!,
        conversationId: conv.id,
        direction: input.direction,
        senderUserId: auth.userId,
        body: input.body,
      },
    });

    await this.prisma.db.conversation.update({
      where: { id: conv.id },
      data: { lastMessageAt: new Date(), assignedToUserId: auth.userId },
    });

    return msg;
  }

  async listLogs() {
    return this.prisma.db.messageLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}

@ApiTags('Communications')
@ApiBearerAuth()
@Controller('comms')
export class CommsController {
  constructor(private readonly commsService: CommsService) {}

  @Get('templates')
  @Auth('comms.inbox.view')
  listTemplates() {
    return this.commsService.listTemplates();
  }

  @Post('templates')
  @Auth('comms.campaign.manage')
  createTemplate(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateTemplateSchema)) body: z.infer<typeof CreateTemplateSchema>,
  ) {
    return this.commsService.createTemplate(auth, body);
  }

  @Post('send')
  @Auth('comms.send')
  @ApiHeader({ name: 'idempotency-key', required: false })
  send(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(SendMessageSchema)) body: z.infer<typeof SendMessageSchema>,
    @Headers('idempotency-key') idempotencyKey?: string,
  ) {
    return this.commsService.sendMessage(auth, body, idempotencyKey);
  }

  @Get('journeys')
  @Auth('comms.campaign.manage')
  journeys() {
    return this.commsService.listJourneys();
  }

  @Post('journeys')
  @Auth('comms.campaign.manage')
  createJourney(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateJourneySchema)) body: z.infer<typeof CreateJourneySchema>,
  ) {
    return this.commsService.createJourney(auth, body);
  }

  @Patch('journeys/:id')
  @Auth('comms.campaign.manage')
  toggleJourney(@Param('id') id: string, @Body() body: { isEnabled: boolean }) {
    if (typeof body.isEnabled !== 'boolean') throw new BadRequestException('isEnabled boolean required');
    return this.commsService.toggleJourney(id, body.isEnabled);
  }

  @Post('campaigns')
  @Auth('comms.campaign.manage')
  launchCampaign(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateCampaignSchema)) body: z.infer<typeof CreateCampaignSchema>,
  ) {
    return this.commsService.launchCampaign(auth, body);
  }

  @Get('wallet')
  @Auth('comms.inbox.view')
  wallet(@CurrentAuth() auth: AuthPrincipal) {
    return this.commsService.getWallet(auth.accountId!);
  }

  @Post('wallet/topup')
  @Auth('comms.campaign.manage')
  topup(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(TopupWalletSchema)) body: z.infer<typeof TopupWalletSchema>,
  ) {
    return this.commsService.topupWallet(auth, body);
  }

  @Get('inbox')
  @Auth('comms.inbox.view')
  inbox() {
    return this.commsService.listInbox();
  }

  @Post('inbox/:conversationId/reply')
  @Auth('comms.send')
  reply(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('conversationId') conversationId: string,
    @Body(new ZodValidationPipe(InboxReplySchema)) body: z.infer<typeof InboxReplySchema>,
  ) {
    return this.commsService.replyConversation(auth, conversationId, body);
  }

  @Get('logs')
  @Auth('comms.inbox.view')
  logs(@Query('limit') _limit?: string) {
    return this.commsService.listLogs();
  }
}

@Module({
  controllers: [CommsController],
  providers: [CommsService],
  exports: [CommsService],
})
export class CommsModule {}

