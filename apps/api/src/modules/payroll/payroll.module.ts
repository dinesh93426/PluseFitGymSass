import {
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { PayrollRunStatus } from '@fitledger/db';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';

const CreateCommissionRuleSchema = z.object({
  name: z.string().min(2).max(120),
  triggerType: z.enum(['PT_SESSION', 'PACKAGE_SALE', 'NEW_MEMBER', 'TARGET_SLAB']),
  rateBps: z.number().int().min(0).max(10000).optional(),
  flatMinor: z.number().int().min(0).optional(),
});

const RunPayrollSchema = z.object({
  monthKey: z.string().regex(/^\d{4}-\d{2}$/),
});

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService) {}

  createRule(auth: AuthPrincipal, input: z.infer<typeof CreateCommissionRuleSchema>) {
    return this.prisma.db.commissionRule.create({
      data: { accountId: auth.accountId!, ...input },
    });
  }

  listRules() {
    return this.prisma.db.commissionRule.findMany({ where: { isActive: true } });
  }

  async generatePayrollRun(auth: AuthPrincipal, monthKey: string) {
    const accountId = auth.accountId!;
    const [yearStr, monthStr] = monthKey.split('-');
    const start = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, 1));
    const end = new Date(Date.UTC(Number(yearStr), Number(monthStr), 1));

    const staffList = await this.prisma.db.staff.findMany({
      where: { isActive: true, deletedAt: null },
      include: {
        commissionEntries: {
          where: { earnedAt: { gte: start, lt: end } },
        },
      },
    });

    const run = await this.prisma.db.payrollRun.upsert({
      where: { accountId_monthKey: { accountId, monthKey } },
      update: {},
      create: { accountId, monthKey, status: PayrollRunStatus.DRAFT },
    });

    let totalMinor = 0;
    for (const s of staffList) {
      const commMinor = s.commissionEntries.reduce((sum, c) => sum + c.amountMinor, 0);
      const netMinor = s.baseSalaryMinor + commMinor;
      totalMinor += netMinor;

      await this.prisma.db.payslip.upsert({
        where: { payrollRunId_staffId: { payrollRunId: run.id, staffId: s.id } },
        update: { baseMinor: s.baseSalaryMinor, commissionMinor: commMinor, netMinor },
        create: {
          accountId,
          payrollRunId: run.id,
          staffId: s.id,
          baseMinor: s.baseSalaryMinor,
          commissionMinor: commMinor,
          netMinor,
        },
      });
    }

    return this.prisma.db.payrollRun.update({
      where: { id: run.id },
      data: { totalMinor },
      include: { payslips: { include: { staff: { include: { user: { select: { fullName: true } } } } } } },
    });
  }

  async finalizePayroll(id: string) {
    const run = await this.prisma.db.payrollRun.findFirst({ where: { id } });
    if (!run) throw new NotFoundException('Payroll run not found');
    return this.prisma.db.payrollRun.update({
      where: { id },
      data: { status: PayrollRunStatus.FINALIZED, finalizedAt: new Date() },
    });
  }
}

@ApiTags('Payroll & Commissions')
@ApiBearerAuth()
@Controller('payroll')
export class PayrollController {
  constructor(private readonly service: PayrollService) {}

  @Get('commission-rules')
  @Auth('payroll.view')
  listRules() {
    return this.service.listRules();
  }

  @Post('commission-rules')
  @Auth('payroll.manage')
  createRule(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateCommissionRuleSchema))
    body: z.infer<typeof CreateCommissionRuleSchema>,
  ) {
    return this.service.createRule(auth, body);
  }

  @Post('runs')
  @Auth('payroll.manage')
  @ApiOperation({ summary: 'Generate monthly payroll sheet with trainer commissions' })
  generateRun(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(RunPayrollSchema)) body: z.infer<typeof RunPayrollSchema>,
  ) {
    return this.service.generatePayrollRun(auth, body.monthKey);
  }

  @Post('runs/:id/finalize')
  @Auth('payroll.manage')
  finalize(@Param('id') id: string) {
    return this.service.finalizePayroll(id);
  }
}

@Module({
  controllers: [PayrollController],
  providers: [PayrollService],
  exports: [PayrollService],
})
export class PayrollModule {}

