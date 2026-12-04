import { Body, Controller, ForbiddenException, Get, Injectable, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { addDaysInBranchTz } from '../../common/time/branch-time.util';

const WorkoutDraftSchema = z.object({
  goal: z.string().min(2),
  level: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED']).default('BEGINNER'),
  daysPerWeek: z.number().int().min(2).max(6).default(4),
  equipment: z.string().default('Full Gym'),
  injuries: z.string().optional(),
});

const DietDraftSchema = z.object({
  goal: z.enum(['FAT_LOSS', 'MUSCLE_GAIN', 'MAINTENANCE']).default('FAT_LOSS'),
  cuisine: z.enum(['INDIAN', 'GCC', 'MIXED']).default('INDIAN'),
  targetKcal: z.number().int().min(1200).max(4500).default(2000),
  vegetarian: z.boolean().default(false),
});

const WhatsAppAssistantSchema = z.object({
  question: z.string().min(2).max(500),
});

const NlSearchSchema = z.object({
  query: z.string().min(2).max(300),
});

export function computeExplainableChurnScore(input: {
  daysSinceLastVisit: number | null;
  overdueDuesMinor: number;
  daysToExpiry: number | null;
}): { score: number; reasons: string[] } {
  let score = 10;
  const reasons: string[] = [];

  if (input.daysSinceLastVisit === null) {
    score += 35;
    reasons.push('No recorded gym visits yet');
  } else if (input.daysSinceLastVisit >= 21) {
    score += 45;
    reasons.push(`Absent for ${input.daysSinceLastVisit} days`);
  } else if (input.daysSinceLastVisit >= 10) {
    score += 25;
    reasons.push(`Visit frequency dropped (${input.daysSinceLastVisit}d since last check-in)`);
  }

  if (input.overdueDuesMinor > 0) {
    score += 20;
    reasons.push('Has unpaid/overdue invoice balance');
  }

  if (input.daysToExpiry !== null && input.daysToExpiry <= 7) {
    score += 20;
    reasons.push(`Membership expires in ${Math.max(0, input.daysToExpiry)} days`);
  }

  return { score: Math.min(100, score), reasons };
}

@Injectable()
export class AiService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertAiEnabled(accountId: string) {
    const account = await this.prisma.raw.account.findUnique({ where: { id: accountId } });
    if (!account?.aiFeaturesEnabled) {
      throw new ForbiddenException('AI features are disabled for this account.');
    }
  }

  async recomputeChurnRisk(accountId: string) {
    await this.assertAiEnabled(accountId);
    const members = await this.prisma.db.member.findMany({
      where: { deletedAt: null, status: { in: ['ACTIVE', 'EXPIRING_SOON'] } },
      include: {
        memberships: { where: { status: 'ACTIVE' }, orderBy: { endDate: 'desc' }, take: 1 },
        invoices: { where: { dueMinor: { gt: 0 }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } } },
      },
      take: 250,
    });

    const now = Date.now();
    const atRisk = [];

    for (const m of members) {
      const daysSinceLastVisit = m.lastVisitAt
        ? Math.floor((now - m.lastVisitAt.getTime()) / 86_400_000)
        : null;
      const overdueDuesMinor = m.invoices.reduce((s, i) => s + i.dueMinor, 0);
      const endDate = m.memberships[0]?.endDate;
      const daysToExpiry = endDate ? Math.ceil((endDate.getTime() - now) / 86_400_000) : null;

      const { score, reasons } = computeExplainableChurnScore({
        daysSinceLastVisit,
        overdueDuesMinor,
        daysToExpiry,
      });

      await this.prisma.db.member.update({
        where: { id: m.id },
        data: { churnRiskScore: score, churnRiskReasons: reasons as object },
      });

      if (score >= 55) {
        atRisk.push({
          memberId: m.id,
          fullName: m.fullName,
          phone: m.phone,
          churnRiskScore: score,
          reasons,
        });
      }
    }

    return { evaluated: members.length, atRiskCount: atRisk.length, atRisk };
  }

  async getOwnerInsights(accountId: string) {
    await this.assertAiEnabled(accountId);
    const weekAgo = addDaysInBranchTz(new Date(), -7, 'UTC');
    const [recentPayments, atRiskCount, totalActive] = await Promise.all([
      this.prisma.db.payment.aggregate({
        where: { deletedAt: null, status: 'CAPTURED', paidAt: { gte: weekAgo } },
        _sum: { amountMinor: true },
        _count: true,
      }),
      this.prisma.db.member.count({
        where: { deletedAt: null, churnRiskScore: { gte: 55 } },
      }),
      this.prisma.db.member.count({
        where: { deletedAt: null, status: { in: ['ACTIVE', 'EXPIRING_SOON'] } },
      }),
    ]);

    const weeklyMinor = recentPayments._sum.amountMinor ?? 0;
    return {
      summary: `Last 7 days: ${recentPayments._count} payments collected (${weeklyMinor} minor). ${atRiskCount} of ${totalActive} active members show elevated churn risk.`,
      suggestedActions: [
        atRiskCount > 0
          ? `Send WhatsApp win-back nudge to ${atRiskCount} at-risk members.`
          : 'Retention looks healthy this week.',
        'Review expiring memberships for the next 7 days and follow up on pending dues.',
      ],
    };
  }

  async generateWorkoutDraft(accountId: string, input: z.infer<typeof WorkoutDraftSchema>) {
    await this.assertAiEnabled(accountId);
    const schedule: Record<string, string[]> = {};
    for (let d = 1; d <= input.daysPerWeek; d++) {
      schedule[`Day ${d}`] =
        d % 2 === 1
          ? ['Goblet Squat 3x10', 'Push-Up / Bench Press 3x10', 'Lat Pulldown 3x12', 'Plank 3x45s']
          : ['Romanian Deadlift 3x10', 'Overhead Press 3x10', 'Seated Row 3x12', 'Farmer Carry 3x40m'];
    }

    const program = await this.prisma.db.workoutProgram.create({
      data: {
        accountId,
        name: `AI Draft: ${input.goal} (${input.level})`,
        weeks: 4,
        daysPerWeek: input.daysPerWeek,
        scheduleJson: schedule as object,
        isAiDraft: true,
      },
    });

    return {
      program,
      disclaimer:
        'AI-assisted draft only. Trainer sign-off is required before publishing' +
        (input.injuries ? ` (note reported injury: ${input.injuries}).` : '.'),
    };
  }

  async generateDietDraft(accountId: string, input: z.infer<typeof DietDraftSchema>) {
    await this.assertAiEnabled(accountId);
    const meals =
      input.cuisine === 'GCC'
        ? [
            { meal: 'Breakfast', items: input.vegetarian ? 'Foul medames + whole wheat pita' : 'Shakshuka (3 eggs) + labneh' },
            { meal: 'Lunch', items: input.vegetarian ? 'Lentil mujadara + fattoush salad' : 'Grilled chicken machboos (portion controlled) + salad' },
            { meal: 'Dinner', items: 'Grilled halloumi/fish + roasted vegetables' },
          ]
        : [
            { meal: 'Breakfast', items: input.vegetarian ? 'Moong dal chilla + curd' : '3 egg whites + 1 whole egg bhurji + 2 phulkas' },
            { meal: 'Lunch', items: input.vegetarian ? '100g paneer bhurji + dal + brown rice' : '150g grilled chicken + dal + cucumber salad' },
            { meal: 'Dinner', items: 'Soya/tofu or fish stir-fry + sautéed greens' },
          ];

    const template = await this.prisma.db.dietPlanTemplate.create({
      data: {
        accountId,
        name: `AI Draft: ${input.goal} (${input.cuisine})`,
        targetKcal: input.targetKcal,
        macrosJson: { proteinPct: 30, carbsPct: 45, fatPct: 25 } as object,
        mealsJson: meals as object,
        isAiDraft: true,
      },
    });

    return {
      template,
      disclaimer: 'AI-assisted nutrition suggestion. Requires trainer/nutritionist review.',
    };
  }

  async whatsappAssistant(accountId: string, question: string) {
    await this.assertAiEnabled(accountId);
    const q = question.toLowerCase();
    const [kbItems, plans] = await Promise.all([
      this.prisma.db.knowledgeBaseItem.findMany({ where: { isActive: true } }),
      this.prisma.db.plan.findMany({ where: { isActive: true, deletedAt: null }, take: 5 }),
    ]);

    const kbHit = kbItems.find((k) =>
      k.question
        .toLowerCase()
        .split(/\s+/)
        .some((word) => word.length > 3 && q.includes(word)),
    );
    if (kbHit) {
      return { answer: kbHit.answer, confidence: 0.88, handoffToHuman: false };
    }

    if (q.includes('price') || q.includes('plan') || q.includes('fee') || q.includes('cost')) {
      const summary = plans.map((p) => `${p.name}: ${p.priceMinor} minor`).join(' | ');
      return {
        answer: plans.length > 0 ? `Our active plans: ${summary}` : 'Contact reception for latest plan pricing.',
        confidence: plans.length > 0 ? 0.82 : 0.45,
        handoffToHuman: plans.length === 0,
      };
    }

    return {
      answer: 'Let me connect you with our front-desk team so we can help accurately.',
      confidence: 0.3,
      handoffToHuman: true,
    };
  }

  async naturalLanguageSearch(auth: AuthPrincipal, query: string) {
    await this.assertAiEnabled(auth.accountId!);
    const q = query.toLowerCase();
    const absentMatch = q.match(/(\d+)\s*(day|days|week|weeks)/);
    const absentDays = absentMatch
      ? Number(absentMatch[1]) * (absentMatch[2]?.startsWith('week') ? 7 : 1)
      : q.includes('absent') || q.includes("haven't visited")
        ? 14
        : undefined;
    const hasDues = q.includes('owe') || q.includes('due') || q.includes('unpaid');
    const expired = q.includes('expired');

    const cutoff = absentDays ? addDaysInBranchTz(new Date(), -absentDays, 'UTC') : undefined;
    const members = await this.prisma.db.member.findMany({
      where: {
        deletedAt: null,
        ...(expired ? { status: 'EXPIRED' } : {}),
        ...(cutoff ? { OR: [{ lastVisitAt: null }, { lastVisitAt: { lt: cutoff } }] } : {}),
        ...(hasDues
          ? { invoices: { some: { dueMinor: { gt: 0 }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } } } }
          : {}),
      },
      take: 50,
    });

    return {
      interpretedFilters: { absentDays, hasDues, expired },
      count: members.length,
      items: members,
    };
  }
}

@ApiTags('Assistive AI')
@ApiBearerAuth()
@Controller('ai')
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('churn/recompute')
  @Auth('ai.use')
  @ApiOperation({ summary: 'Recompute explainable churn risk scores with contributing reasons' })
  recomputeChurn(@CurrentAuth() auth: AuthPrincipal) {
    return this.aiService.recomputeChurnRisk(auth.accountId!);
  }

  @Get('insights')
  @Auth('ai.use')
  @ApiOperation({ summary: 'Weekly plain-language owner insights with suggested actions' })
  insights(@CurrentAuth() auth: AuthPrincipal) {
    return this.aiService.getOwnerInsights(auth.accountId!);
  }

  @Post('workout-draft')
  @Auth('ai.use')
  generateWorkout(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(WorkoutDraftSchema)) body: z.infer<typeof WorkoutDraftSchema>,
  ) {
    return this.aiService.generateWorkoutDraft(auth.accountId!, body);
  }

  @Post('diet-draft')
  @Auth('ai.use')
  generateDiet(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(DietDraftSchema)) body: z.infer<typeof DietDraftSchema>,
  ) {
    return this.aiService.generateDietDraft(auth.accountId!, body);
  }

  @Post('whatsapp-assistant')
  @Auth('ai.use')
  assistant(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(WhatsAppAssistantSchema))
    body: z.infer<typeof WhatsAppAssistantSchema>,
  ) {
    return this.aiService.whatsappAssistant(auth.accountId!, body.question);
  }

  @Post('nl-search')
  @Auth('ai.use')
  nlSearch(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(NlSearchSchema)) body: z.infer<typeof NlSearchSchema>,
  ) {
    return this.aiService.naturalLanguageSearch(auth, body.query);
  }
}

@Module({
  controllers: [AiController],
  providers: [AiService],
  exports: [AiService],
})
export class AiModule {}

