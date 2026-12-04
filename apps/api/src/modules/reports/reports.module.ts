import { Body, Controller, Get, Injectable, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { Auth, CurrentAuth, assertBranchAccess, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  addDaysInBranchTz,
  getBranchDayBoundsUtc,
  getZonedParts,
} from '../../common/time/branch-time.util';

const SaveReportSchema = z.object({
  name: z.string().min(2).max(120),
  config: z.record(z.unknown()),
  scheduleCron: z.string().optional(),
});

@Injectable()
export class ReportsService {
  constructor(private readonly prisma: PrismaService) {}

  async getDashboard(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    const branchScope = branchId
      ? { branchId }
      : auth.allBranches || auth.isPlatformAdmin
        ? {}
        : { branchId: { in: auth.branchIds } };

    const refBranch = branchId
      ? await this.prisma.db.branch.findFirst({ where: { id: branchId } })
      : await this.prisma.db.branch.findFirst({ where: { deletedAt: null } });
    const tz = refBranch?.timezone ?? 'Asia/Kolkata';
    const { startUtc, endUtc } = getBranchDayBoundsUtc(new Date(), tz);
    const next7Days = addDaysInBranchTz(new Date(), 7, tz);

    const [
      todayPayments,
      newMembersToday,
      renewalsToday,
      expiringSoonCount,
      duesAgg,
      checkInsToday,
      liveOccupancy,
      activeMembers,
      expiredMembers,
      openLeads,
    ] = await Promise.all([
      this.prisma.db.payment.findMany({
        where: { ...branchScope, deletedAt: null, status: 'CAPTURED', paidAt: { gte: startUtc, lte: endUtc } },
      }),
      this.prisma.db.member.count({
        where: { ...branchScope, deletedAt: null, createdAt: { gte: startUtc, lte: endUtc } },
      }),
      this.prisma.db.membershipEvent.count({
        where: { eventType: 'RENEWED', createdAt: { gte: startUtc, lte: endUtc } },
      }),
      this.prisma.db.membership.count({
        where: {
          ...branchScope,
          deletedAt: null,
          status: 'ACTIVE',
          endDate: { gte: startUtc, lte: next7Days },
        },
      }),
      this.prisma.db.invoice.aggregate({
        where: {
          ...branchScope,
          deletedAt: null,
          dueMinor: { gt: 0 },
          status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
        },
        _sum: { dueMinor: true },
      }),
      this.prisma.db.attendance.count({
        where: {
          ...branchScope,
          checkInAt: { gte: startUtc, lte: endUtc },
          decision: { in: ['ALLOWED', 'OVERRIDDEN'] },
        },
      }),
      this.prisma.db.attendance.count({
        where: {
          ...branchScope,
          checkInAt: { gte: startUtc, lte: endUtc },
          checkOutAt: null,
          decision: { in: ['ALLOWED', 'OVERRIDDEN'] },
        },
      }),
      this.prisma.db.member.count({
        where: { ...branchScope, deletedAt: null, status: { in: ['ACTIVE', 'EXPIRING_SOON'] } },
      }),
      this.prisma.db.member.count({
        where: { ...branchScope, deletedAt: null, status: 'EXPIRED' },
      }),
      this.prisma.db.lead.count({
        where: { ...branchScope, deletedAt: null, stage: { isWon: false, isLost: false } },
      }),
    ]);

    const todayCollectionMinor = todayPayments.reduce((s, p) => s + p.amountMinor, 0);
    const cashCollectionMinor = todayPayments
      .filter((p) => p.method === 'CASH')
      .reduce((s, p) => s + p.amountMinor, 0);
    const digitalCollectionMinor = todayCollectionMinor - cashCollectionMinor;

    return {
      timezone: tz,
      todayCollectionMinor,
      cashCollectionMinor,
      digitalCollectionMinor,
      newMembersToday,
      renewalsToday,
      expiringSoonCount,
      totalDuesMinor: duesAgg._sum.dueMinor ?? 0,
      checkInsToday,
      liveOccupancy,
      activeMembers,
      expiredMembers,
      openLeads,
      ownerSummaryText: `Today: ${todayPayments.length} payments (${todayCollectionMinor} minor), ${checkInsToday} check-ins, ${newMembersToday} joins, ${renewalsToday} renewals, ${expiringSoonCount} expiring in 7d.`,
    };
  }

  async getRevenueAndPnl(auth: AuthPrincipal, branchId?: string, days = 30) {
    if (branchId) assertBranchAccess(auth, branchId);
    const since = addDaysInBranchTz(new Date(), -days, 'UTC');
    const branchScope = branchId
      ? { branchId }
      : auth.allBranches || auth.isPlatformAdmin
        ? {}
        : { branchId: { in: auth.branchIds } };

    const [payments, expenses] = await Promise.all([
      this.prisma.db.payment.findMany({
        where: { ...branchScope, deletedAt: null, status: 'CAPTURED', paidAt: { gte: since } },
      }),
      this.prisma.db.expense.findMany({
        where: { ...branchScope, deletedAt: null, expenseDate: { gte: since } },
      }),
    ]);

    const byMethod: Record<string, number> = {};
    for (const p of payments) {
      byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amountMinor;
    }

    const totalRevenueMinor = payments.reduce((s, p) => s + p.amountMinor, 0);
    const totalExpensesMinor = expenses.reduce((s, e) => s + e.amountMinor, 0);

    return {
      periodDays: days,
      totalRevenueMinor,
      totalExpensesMinor,
      netProfitMinor: totalRevenueMinor - totalExpensesMinor,
      byPaymentMethod: byMethod,
    };
  }

  async getAttendanceHeatmap(auth: AuthPrincipal, branchId?: string, days = 30) {
    if (branchId) assertBranchAccess(auth, branchId);
    const since = addDaysInBranchTz(new Date(), -days, 'UTC');
    const rows = await this.prisma.db.attendance.findMany({
      where: {
        ...(branchId ? { branchId } : {}),
        checkInAt: { gte: since },
        decision: { in: ['ALLOWED', 'OVERRIDDEN'] },
      },
      include: { branch: { select: { timezone: true } } },
    });

    const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({ hour, count: 0 }));
    for (const r of rows) {
      const p = getZonedParts(r.checkInAt, r.branch.timezone);
      hourBuckets[p.hour]!.count += 1;
    }
    return { periodDays: days, totalVisits: rows.length, hourBuckets };
  }

  async getLeadFunnel(auth: AuthPrincipal, branchId?: string) {
    if (branchId) assertBranchAccess(auth, branchId);
    const leads = await this.prisma.db.lead.findMany({
      where: { deletedAt: null, ...(branchId ? { branchId } : {}) },
      include: { stage: true, source: true },
    });

    const byStage: Record<string, number> = {};
    const bySource: Record<string, { total: number; won: number }> = {};

    for (const l of leads) {
      byStage[l.stage.code] = (byStage[l.stage.code] ?? 0) + 1;
      const src = l.source?.name ?? 'Unknown';
      const entry = bySource[src] ?? { total: 0, won: 0 };
      entry.total += 1;
      if (l.stage.isWon) entry.won += 1;
      bySource[src] = entry;
    }

    return { totalLeads: leads.length, byStage, bySource };
  }

  async saveReport(auth: AuthPrincipal, input: z.infer<typeof SaveReportSchema>) {
    return this.prisma.db.savedReport.create({
      data: {
        accountId: auth.accountId!,
        name: input.name,
        configJson: input.config as object,
        scheduleCron: input.scheduleCron,
        createdBy: auth.userId,
      },
    });
  }

  async listSavedReports() {
    return this.prisma.db.savedReport.findMany({ orderBy: { createdAt: 'desc' } });
  }
}

@ApiTags('Reports & Analytics')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('dashboard')
  @Auth('report.finance.view')
  @ApiOperation({ summary: 'Real-time owner/branch KPI dashboard & daily summary' })
  dashboard(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.reportsService.getDashboard(auth, branchId);
  }

  @Get('revenue')
  @Auth('report.finance.view')
  @ApiOperation({ summary: 'Revenue, payment mode split, and P&L summary' })
  revenue(
    @CurrentAuth() auth: AuthPrincipal,
    @Query('branchId') branchId?: string,
    @Query('days') days = '30',
  ) {
    return this.reportsService.getRevenueAndPnl(auth, branchId, Number(days) || 30);
  }

  @Get('attendance-heatmap')
  @Auth('attendance.view')
  @ApiOperation({ summary: 'Peak-hour attendance heatmap in branch timezone' })
  heatmap(
    @CurrentAuth() auth: AuthPrincipal,
    @Query('branchId') branchId?: string,
    @Query('days') days = '30',
  ) {
    return this.reportsService.getAttendanceHeatmap(auth, branchId, Number(days) || 30);
  }

  @Get('lead-funnel')
  @Auth('lead.view')
  @ApiOperation({ summary: 'Lead conversion funnel and source ROI' })
  leadFunnel(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId?: string) {
    return this.reportsService.getLeadFunnel(auth, branchId);
  }

  @Get('saved')
  @Auth('report.finance.view')
  listSaved() {
    return this.reportsService.listSavedReports();
  }

  @Post('saved')
  @Auth('report.finance.view')
  saveReport(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(SaveReportSchema)) body: z.infer<typeof SaveReportSchema>,
  ) {
    return this.reportsService.saveReport(auth, body);
  }
}

@Module({
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}

