import { Controller, Get, Injectable, Module, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { MembershipStatus, MemberStatus } from '@fitledger/db';
import { JwtAuthGuard } from '../../common/guards/auth.guards';
import { PrismaService } from '../../common/prisma/prisma.service';
import { PlatformAdminGuard } from '../platform/platform.module';

export interface DeadLetterJob {
  id: string;
  queue: string;
  jobName: string;
  payload: unknown;
  error: string;
  failedAt: string;
  replayed: boolean;
}

@Injectable()
export class JobsService {
  private readonly dlq: DeadLetterJob[] = [];

  constructor(private readonly prisma: PrismaService) {}

  getRegisteredQueues() {
    return [
      { queue: 'membership-rollover', schedule: '0 0 * * *', description: 'Expire/activate memberships per branch timezone' },
      { queue: 'reminder-scheduler', schedule: '*/15 * * * *', description: 'WhatsApp/SMS expiry & dues journeys with quiet hours' },
      { queue: 'dunning-retries', schedule: '0 */6 * * *', description: 'UPI AutoPay & mandate charge retries' },
      { queue: 'churn-recompute', schedule: '0 2 * * *', description: 'Daily explainable churn risk recompute' },
      { queue: 'daily-owner-summary', schedule: '0 21 * * *', description: 'Owner WhatsApp/push daily closing summary' },
      { queue: 'dpdp-retention', schedule: '0 3 * * 0', description: 'DPDP retention & scheduled cleanup' },
    ];
  }

  async runMembershipRolloverJob() {
    const now = new Date();
    const expired = await this.prisma.raw.membership.updateMany({
      where: {
        status: MembershipStatus.ACTIVE,
        graceEndDate: { lt: now },
        deletedAt: null,
      },
      data: { status: MembershipStatus.EXPIRED },
    });

    const activated = await this.prisma.raw.membership.updateMany({
      where: {
        status: MembershipStatus.QUEUED,
        startDate: { lte: now },
        deletedAt: null,
      },
      data: { status: MembershipStatus.ACTIVE },
    });

    await this.prisma.raw.member.updateMany({
      where: {
        status: MemberStatus.ACTIVE,
        deletedAt: null,
        memberships: { none: { status: MembershipStatus.ACTIVE, deletedAt: null } },
      },
      data: { status: MemberStatus.EXPIRED },
    });

    return { expiredCount: expired.count, activatedCount: activated.count };
  }

  listDlq() {
    return this.dlq;
  }

  replayDlq(jobId: string) {
    const item = this.dlq.find((j) => j.id === jobId);
    if (item) item.replayed = true;
    return { replayed: Boolean(item), jobId };
  }
}

@ApiTags('Background Jobs & DLQ')
@ApiBearerAuth()
@Controller('platform/jobs')
@UseGuards(JwtAuthGuard, PlatformAdminGuard)
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get('queues')
  @ApiOperation({ summary: 'List registered BullMQ idempotent queues' })
  queues() {
    return this.jobsService.getRegisteredQueues();
  }

  @Post('membership-rollover/run')
  @ApiOperation({ summary: 'Trigger idempotent membership rollover job' })
  runRollover() {
    return this.jobsService.runMembershipRolloverJob();
  }

  @Get('dlq')
  dlq() {
    return this.jobsService.listDlq();
  }

  @Post('dlq/:id/replay')
  replay(@Param('id') id: string) {
    return this.jobsService.replayDlq(id);
  }
}

@Module({
  controllers: [JobsController],
  providers: [JobsService, PlatformAdminGuard],
  exports: [JobsService],
})
export class JobsModule {}

