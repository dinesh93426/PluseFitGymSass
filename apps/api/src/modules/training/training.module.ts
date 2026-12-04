import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { z } from '@fitledger/shared';
import { Auth, CurrentAuth, type AuthPrincipal } from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';

const CreateProgramSchema = z.object({
  name: z.string().min(2).max(120),
  weeks: z.number().int().min(1).max(52).default(4),
  daysPerWeek: z.number().int().min(1).max(7).default(4),
  schedule: z.record(z.unknown()).default({}),
});

const AssignProgramSchema = z.object({
  memberId: z.string().min(1),
  programId: z.string().min(1),
  trainerId: z.string().optional(),
});

const LogWorkoutSchema = z.object({
  memberId: z.string().min(1),
  exerciseName: z.string().min(2).max(120),
  sets: z.array(z.object({ reps: z.number().int().positive(), weightKg: z.number().min(0) })).min(1),
});

const CreateDietSchema = z.object({
  name: z.string().min(2).max(120),
  targetKcal: z.number().int().min(800).max(6000),
  macros: z.record(z.unknown()).default({}),
  meals: z.array(z.record(z.unknown())).default([]),
});

const AssignDietSchema = z.object({
  memberId: z.string().min(1),
  templateId: z.string().min(1),
});

const RecordMeasurementSchema = z.object({
  memberId: z.string().min(1),
  weightKg: z.number().positive().optional(),
  heightCm: z.number().positive().optional(),
  bodyFatPct: z.number().min(1).max(70).optional(),
  muscleMassKg: z.number().positive().optional(),
});

const CreateWaiverSchema = z.object({
  title: z.string().min(2).max(120),
  bodyHtml: z.string().min(10),
  expiryDays: z.number().int().positive().optional(),
});

const SignWaiverSchema = z.object({
  memberId: z.string().min(1),
  answers: z.record(z.unknown()).default({}),
});

const CreateChallengeSchema = z.object({
  branchId: z.string().optional(),
  title: z.string().min(2).max(120),
  metric: z.enum(['VISITS', 'WORKOUTS', 'STEPS']).default('VISITS'),
  startsAt: z.string().datetime(),
  endsAt: z.string().datetime(),
});

@Injectable()
export class TrainingService {
  constructor(private readonly prisma: PrismaService) {}

  listPrograms() {
    return this.prisma.db.workoutProgram.findMany({ where: { deletedAt: null }, orderBy: { createdAt: 'desc' } });
  }

  createProgram(auth: AuthPrincipal, input: z.infer<typeof CreateProgramSchema>) {
    return this.prisma.db.workoutProgram.create({
      data: {
        accountId: auth.accountId!,
        name: input.name,
        weeks: input.weeks,
        daysPerWeek: input.daysPerWeek,
        scheduleJson: input.schedule as object,
      },
    });
  }

  assignProgram(auth: AuthPrincipal, input: z.infer<typeof AssignProgramSchema>) {
    return this.prisma.db.workoutAssignment.create({
      data: {
        accountId: auth.accountId!,
        memberId: input.memberId,
        programId: input.programId,
        trainerId: input.trainerId,
        startDate: new Date(),
      },
    });
  }

  async logWorkout(auth: AuthPrincipal, input: z.infer<typeof LogWorkoutSchema>) {
    const maxWeight = Math.max(...input.sets.map((s) => s.weightKg));
    const prevLogs = await this.prisma.db.workoutLog.findMany({
      where: { memberId: input.memberId, exerciseName: input.exerciseName },
      orderBy: { loggedAt: 'desc' },
      take: 25,
    });
    const prevMax = prevLogs.reduce((best, log) => {
      const sets = (log.setsJson as Array<{ weightKg?: number }>) ?? [];
      const m = Math.max(0, ...sets.map((s) => s.weightKg ?? 0));
      return Math.max(best, m);
    }, 0);

    return this.prisma.db.workoutLog.create({
      data: {
        accountId: auth.accountId!,
        memberId: input.memberId,
        exerciseName: input.exerciseName,
        setsJson: input.sets as object,
        isPr: maxWeight > prevMax && maxWeight > 0,
      },
    });
  }

  createDietTemplate(auth: AuthPrincipal, input: z.infer<typeof CreateDietSchema>) {
    return this.prisma.db.dietPlanTemplate.create({
      data: {
        accountId: auth.accountId!,
        name: input.name,
        targetKcal: input.targetKcal,
        macrosJson: input.macros as object,
        mealsJson: input.meals as object,
      },
    });
  }

  assignDiet(auth: AuthPrincipal, input: z.infer<typeof AssignDietSchema>) {
    return this.prisma.db.dietAssignment.create({
      data: {
        accountId: auth.accountId!,
        memberId: input.memberId,
        templateId: input.templateId,
        startDate: new Date(),
      },
    });
  }

  recordMeasurement(auth: AuthPrincipal, input: z.infer<typeof RecordMeasurementSchema>) {
    return this.prisma.db.bodyMeasurement.create({
      data: {
        accountId: auth.accountId!,
        memberId: input.memberId,
        weightKg: input.weightKg,
        heightCm: input.heightCm,
        bodyFatPct: input.bodyFatPct,
        muscleMassKg: input.muscleMassKg,
        createdBy: auth.userId,
      },
    });
  }

  createWaiver(auth: AuthPrincipal, input: z.infer<typeof CreateWaiverSchema>) {
    return this.prisma.db.waiver.create({
      data: {
        accountId: auth.accountId!,
        title: input.title,
        bodyHtml: input.bodyHtml,
        expiryDays: input.expiryDays,
      },
    });
  }

  async signWaiver(auth: AuthPrincipal, waiverId: string, input: z.infer<typeof SignWaiverSchema>) {
    const waiver = await this.prisma.db.waiver.findFirst({ where: { id: waiverId } });
    if (!waiver) throw new NotFoundException('Waiver not found');
    const expiresAt = waiver.expiryDays
      ? new Date(Date.now() + waiver.expiryDays * 86_400_000)
      : null;

    return this.prisma.db.waiverSignature.create({
      data: {
        accountId: auth.accountId!,
        waiverId: waiver.id,
        memberId: input.memberId,
        answersJson: input.answers as object,
        expiresAt,
      },
    });
  }

  createChallenge(auth: AuthPrincipal, input: z.infer<typeof CreateChallengeSchema>) {
    if (new Date(input.endsAt) <= new Date(input.startsAt)) {
      throw new BadRequestException('Challenge end date must be after start date');
    }
    return this.prisma.db.challenge.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        title: input.title,
        metric: input.metric,
        startsAt: new Date(input.startsAt),
        endsAt: new Date(input.endsAt),
      },
    });
  }

  async leaderboard(challengeId: string) {
    return this.prisma.db.challengeEntry.findMany({
      where: { challengeId },
      include: { member: { select: { id: true, fullName: true, memberCode: true } } },
      orderBy: { score: 'desc' },
      take: 50,
    });
  }
}

@ApiTags('Training, Health & Nutrition')
@ApiBearerAuth()
@Controller('training')
export class TrainingController {
  constructor(private readonly service: TrainingService) {}

  @Get('programs')
  @Auth('training.program.manage')
  listPrograms() {
    return this.service.listPrograms();
  }

  @Post('programs')
  @Auth('training.program.manage')
  createProgram(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateProgramSchema)) body: z.infer<typeof CreateProgramSchema>,
  ) {
    return this.service.createProgram(auth, body);
  }

  @Post('programs/assign')
  @Auth('training.program.manage')
  assignProgram(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(AssignProgramSchema)) body: z.infer<typeof AssignProgramSchema>,
  ) {
    return this.service.assignProgram(auth, body);
  }

  @Post('workout-logs')
  @Auth('training.program.manage')
  logWorkout(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(LogWorkoutSchema)) body: z.infer<typeof LogWorkoutSchema>,
  ) {
    return this.service.logWorkout(auth, body);
  }

  @Post('diets')
  @Auth('diet.plan.manage')
  createDiet(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateDietSchema)) body: z.infer<typeof CreateDietSchema>,
  ) {
    return this.service.createDietTemplate(auth, body);
  }

  @Post('diets/assign')
  @Auth('diet.plan.manage')
  assignDiet(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(AssignDietSchema)) body: z.infer<typeof AssignDietSchema>,
  ) {
    return this.service.assignDiet(auth, body);
  }

  @Post('measurements')
  @Auth('member.health.view')
  recordMeasurement(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(RecordMeasurementSchema))
    body: z.infer<typeof RecordMeasurementSchema>,
  ) {
    return this.service.recordMeasurement(auth, body);
  }

  @Post('waivers')
  @Auth('member.update')
  createWaiver(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateWaiverSchema)) body: z.infer<typeof CreateWaiverSchema>,
  ) {
    return this.service.createWaiver(auth, body);
  }

  @Post('waivers/:id/sign')
  @Auth('member.update')
  signWaiver(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(SignWaiverSchema)) body: z.infer<typeof SignWaiverSchema>,
  ) {
    return this.service.signWaiver(auth, id, body);
  }

  @Post('challenges')
  @Auth('training.program.manage')
  createChallenge(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CreateChallengeSchema)) body: z.infer<typeof CreateChallengeSchema>,
  ) {
    return this.service.createChallenge(auth, body);
  }

  @Get('challenges/:id/leaderboard')
  @Auth('member.view')
  leaderboard(@Param('id') id: string, @Query('limit') _limit?: string) {
    return this.service.leaderboard(id);
  }
}

@Module({
  controllers: [TrainingController],
  providers: [TrainingService],
  exports: [TrainingService],
})
export class TrainingModule {}

