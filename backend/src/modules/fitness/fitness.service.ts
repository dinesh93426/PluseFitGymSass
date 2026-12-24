import { AssignmentStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { canViewSensitiveMemberData } from "../members/members.utils";
import { EXERCISE_CATALOG, getExpectedLottieUrl, resolveCatalogExercise } from "./exercise-catalog";
import { WORKOUT_LIBRARY_TEMPLATES } from "./workout-templates";
import {
  AssignDietPlanInput,
  AssignWorkoutPlanInput,
  CreateAssessmentInput,
  CreateDietPlanInput,
  CreateExerciseInput,
  CreateWorkoutPlanInput,
  ListFitnessQuery,
  RecordWorkoutProgressInput,
  UpdateAssessmentInput,
  UpdateDietPlanInput,
  UpdateWorkoutPlanInput,
} from "./fitness.validation";

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calculateBmi(weightKg?: number | null, heightCm?: number | null): number | null {
  if (!weightKg || !heightCm || weightKg <= 0 || heightCm <= 0) {
    return null;
  }
  const heightM = heightCm / 100;
  return round2(weightKg / (heightM * heightM));
}

async function verifyMemberInCallerOrgAndBranch(caller: AuthenticatedContext, memberId: string) {
  const member = await prisma.member.findFirst({
    where: { id: memberId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, branchId: true, fullName: true, memberCode: true },
  });
  if (!member) throw new AppError("Member not found in your organization", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }
  return member;
}

async function verifyTrainerInCallerOrg(caller: AuthenticatedContext, trainerId: string) {
  const trainer = await prisma.trainer.findFirst({
    where: { id: trainerId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, branchId: true, fullName: true },
  });
  if (!trainer) throw new AppError("Trainer not found in your organization", 404);
  return trainer;
}

// -----------------------------------------------------------------------------
// EXERCISE LIBRARY
// -----------------------------------------------------------------------------

export async function createExercise(caller: AuthenticatedContext, input: CreateExerciseInput) {
  const catalog = resolveCatalogExercise(input.name);
  try {
    return await prisma.exercise.create({
      data: {
        organizationId: caller.organizationId,
        name: input.name,
        category: input.category,
        muscleGroup: input.muscleGroup,
        equipment: input.equipment ?? catalog?.equipment ?? null,
        difficulty: input.difficulty,
        instructions: input.instructions ?? catalog?.instructions ?? null,
        safetyNotes: input.safetyNotes ?? null,
        defaultSets: input.defaultSets,
        defaultReps: input.defaultReps,
        defaultRestSec: input.defaultRestSec,
        defaultDurationSec: input.defaultDurationSec ?? catalog?.defaultDurationSec ?? null,
        animationKey: input.animationKey ?? catalog?.animationKey ?? null,
        animationUrl: input.animationUrl ?? getExpectedLottieUrl(input.animationKey ?? catalog?.animationKey) ?? null,
        animationType: "LOTTIE",
        animationStatus: input.animationUrl ? "READY" : "MISSING",
        animationVersion: 1,
        focusAreas: input.focusAreas ?? catalog?.focusAreas ?? [],
        createdByUserId: caller.userId,
      },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError(`Exercise "${input.name}" already exists in your library`, 409);
    }
    throw err;
  }
}

export async function listExercises(caller: AuthenticatedContext, query: { category?: string; q?: string }) {
  const existingCount = await prisma.exercise.count({
    where: { organizationId: caller.organizationId },
  });
  if (existingCount === 0) {
    await prisma.exercise.createMany({
      data: EXERCISE_CATALOG.map((item) => ({
        organizationId: caller.organizationId,
        name: item.name,
        category: item.category,
        muscleGroup: item.muscleGroup,
        equipment: item.equipment,
        difficulty: item.difficulty,
        instructions: item.instructions,
        defaultSets: item.defaultSets,
        defaultReps: item.defaultReps,
        defaultRestSec: item.defaultRestSec,
        defaultDurationSec: item.defaultDurationSec,
        animationKey: item.animationKey,
        animationUrl: getExpectedLottieUrl(item.animationKey),
        animationType: "LOTTIE",
        animationStatus: "MISSING",
        animationVersion: 1,
        focusAreas: item.focusAreas,
        createdByUserId: caller.userId,
      })),
      skipDuplicates: true,
    });
  }

  const rows = await prisma.exercise.findMany({
    where: {
      organizationId: caller.organizationId,
      ...(query.category ? { category: { equals: query.category, mode: "insensitive" } } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: "insensitive" } },
              { muscleGroup: { contains: query.q, mode: "insensitive" } },
              { category: { contains: query.q, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ category: "asc" }, { name: "asc" }],
  });

  return rows.map((row) => {
    const catalog = resolveCatalogExercise(row.name);
    return {
      ...row,
      animationKey: row.animationKey ?? catalog?.animationKey ?? null,
      focusAreas: row.focusAreas.length > 0 ? row.focusAreas : (catalog?.focusAreas ?? []),
      defaultDurationSec: row.defaultDurationSec ?? catalog?.defaultDurationSec ?? null,
      instructions: row.instructions ?? catalog?.instructions ?? null,
    };
  });
}

export async function seedWorkoutLibraryForOrg(
  organizationId: string,
  createdByUserId?: string
): Promise<{ exercisesCreated: number; plansCreated: number; plansSkipped: number }> {
  const exerciseSeedResult = await prisma.exercise.createMany({
    data: EXERCISE_CATALOG.map((item) => ({
      organizationId,
      name: item.name,
      category: item.category,
      muscleGroup: item.muscleGroup,
      equipment: item.equipment,
      difficulty: item.difficulty,
      instructions: item.instructions,
      safetyNotes: item.safetyNotes ?? null,
      defaultSets: item.defaultSets,
      defaultReps: item.defaultReps,
      defaultRestSec: item.defaultRestSec,
      defaultDurationSec: item.defaultDurationSec,
      animationKey: item.animationKey,
      focusAreas: item.focusAreas,
      createdByUserId: createdByUserId ?? null,
    })),
    skipDuplicates: true,
  });

  const orgExercises = await prisma.exercise.findMany({
    where: { organizationId },
    select: { id: true, name: true },
  });
  const exByName = new Map(orgExercises.map((e) => [e.name.trim().toLowerCase(), e.id]));

  let plansCreated = 0;
  let plansSkipped = 0;

  for (const tpl of WORKOUT_LIBRARY_TEMPLATES) {
    const existing = await prisma.workoutPlan.findFirst({
      where: {
        organizationId,
        name: tpl.name,
        deletedAt: null,
      },
      select: { id: true },
    });

    if (existing) {
      plansSkipped += 1;
      continue;
    }

    await prisma.$transaction(async (tx) => {
      const plan = await tx.workoutPlan.create({
        data: {
          organizationId,
          name: tpl.name,
          description: tpl.description,
          goal: tpl.goal,
          level: tpl.level,
          daysPerWeek: tpl.daysPerWeek,
          durationWeeks: tpl.durationWeeks,
          instructions: tpl.instructions,
          isTemplate: true,
          exercisesJson: tpl.days as unknown as Prisma.InputJsonValue,
        },
      });

      for (const day of tpl.days) {
        const createdDay = await tx.workoutDay.create({
          data: {
            organizationId,
            workoutPlanId: plan.id,
            dayNumber: day.dayNumber,
            dayOfWeek: day.dayOfWeek,
            title: day.title,
            focusArea: day.focusArea,
            notes: day.notes ?? null,
          },
        });

        for (let idx = 0; idx < day.exercises.length; idx += 1) {
          const item = day.exercises[idx]!;
          const catalog = resolveCatalogExercise(item.exerciseName);
          const exerciseId = exByName.get(item.exerciseName.trim().toLowerCase()) ?? null;
          await tx.workoutExercise.create({
            data: {
              organizationId,
              workoutDayId: createdDay.id,
              exerciseId,
              exerciseName: item.exerciseName,
              orderIndex: idx,
              sets: item.sets,
              repetitions: item.repetitions,
              restSeconds: item.restSeconds,
              durationMinutes: item.durationMinutes ?? null,
              durationSeconds: item.durationSeconds ?? catalog?.defaultDurationSec ?? null,
              instructions: catalog?.instructions ?? null,
            },
          });
        }
      }
    });
    plansCreated += 1;
  }

  return {
    exercisesCreated: exerciseSeedResult.count,
    plansCreated,
    plansSkipped,
  };
}

// -----------------------------------------------------------------------------
// WORKOUT PLANS & HISTORY PRESERVATION
// -----------------------------------------------------------------------------

const WORKOUT_PLAN_INCLUDE = {
  trainer: { select: { id: true, fullName: true, specialty: true } },
  days: {
    orderBy: { dayNumber: "asc" },
    include: {
      exercises: {
        orderBy: { orderIndex: "asc" },
        include: {
          exercise: {
            select: {
              id: true,
              name: true,
              category: true,
              muscleGroup: true,
              equipment: true,
              difficulty: true,
              instructions: true,
              defaultDurationSec: true,
              animationKey: true,
              animationUrl: true,
              focusAreas: true,
            },
          },
        },
      },
    },
  },
} as const;

export async function createWorkoutPlan(
  caller: AuthenticatedContext,
  input: CreateWorkoutPlanInput,
  ipAddress?: string
) {
  if (input.trainerId) await verifyTrainerInCallerOrg(caller, input.trainerId);
  if (input.memberId) await verifyMemberInCallerOrgAndBranch(caller, input.memberId);

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.workoutPlan.create({
      data: {
        organizationId: caller.organizationId,
        trainerId: input.trainerId ?? null,
        memberId: input.memberId ?? null,
        name: input.name,
        description: input.description ?? null,
        goal: input.goal,
        level: input.level,
        daysPerWeek: input.daysPerWeek,
        durationWeeks: input.durationWeeks,
        startDate: input.startDate ? new Date(input.startDate) : null,
        endDate: input.endDate ? new Date(input.endDate) : null,
        instructions: input.instructions ?? null,
        isTemplate: input.isTemplate,
        exercisesJson: input.days as unknown as Prisma.InputJsonValue,
      },
    });

    for (const day of input.days) {
      const createdDay = await tx.workoutDay.create({
        data: {
          organizationId: caller.organizationId,
          workoutPlanId: plan.id,
          dayNumber: day.dayNumber,
          dayOfWeek: day.dayOfWeek ?? null,
          title: day.title,
          focusArea: day.focusArea ?? null,
          notes: day.notes ?? null,
        },
      });

      for (let idx = 0; idx < day.exercises.length; idx += 1) {
        const ex = day.exercises[idx]!;
        const catalog = resolveCatalogExercise(ex.exerciseName);
        await tx.workoutExercise.create({
          data: {
            organizationId: caller.organizationId,
            workoutDayId: createdDay.id,
            exerciseId: ex.exerciseId ?? null,
            exerciseName: ex.exerciseName,
            orderIndex: idx,
            sets: ex.sets,
            repetitions: ex.repetitions,
            weightKg: ex.weightKg ?? null,
            restSeconds: ex.restSeconds,
            durationMinutes: ex.durationMinutes ?? null,
            durationSeconds: ex.durationSeconds ?? catalog?.defaultDurationSec ?? null,
            instructions: ex.instructions ?? catalog?.instructions ?? null,
          },
        });
      }
    }

    return tx.workoutPlan.findUniqueOrThrow({
      where: { id: plan.id },
      include: WORKOUT_PLAN_INCLUDE,
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WORKOUT_PLAN_CREATED",
    targetType: "WorkoutPlan",
    targetId: created.id,
    metadata: { name: created.name, goal: created.goal, daysCount: input.days.length },
    ipAddress,
  });

  return created;
}

export async function listWorkoutPlans(caller: AuthenticatedContext, query: ListFitnessQuery) {
  const where: Prisma.WorkoutPlanWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(query.goal ? { goal: { contains: query.goal, mode: "insensitive" } } : {}),
    ...(query.level ? { level: query.level } : {}),
    ...(query.trainerId ? { trainerId: query.trainerId } : {}),
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { goal: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.workoutPlan.count({ where }),
    prisma.workoutPlan.findMany({
      where,
      include: WORKOUT_PLAN_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

export async function getWorkoutPlanById(caller: AuthenticatedContext, planId: string) {
  const plan = await prisma.workoutPlan.findFirst({
    where: { id: planId, organizationId: caller.organizationId, deletedAt: null },
    include: WORKOUT_PLAN_INCLUDE,
  });
  if (!plan) throw new AppError("Workout plan not found", 404);
  return plan;
}

export async function deleteWorkoutPlan(
  caller: AuthenticatedContext,
  planId: string,
  ipAddress?: string
) {
  const existing = await getWorkoutPlanById(caller, planId);
  await prisma.workoutPlan.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });
  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WORKOUT_PLAN_DELETED",
    targetType: "WorkoutPlan",
    targetId: existing.id,
    metadata: { name: existing.name },
    ipAddress,
  });
  return { id: existing.id, deleted: true };
}

export async function updateWorkoutPlan(
  caller: AuthenticatedContext,
  planId: string,
  input: UpdateWorkoutPlanInput,
  ipAddress?: string
) {
  const existing = await getWorkoutPlanById(caller, planId);
  if (input.trainerId) await verifyTrainerInCallerOrg(caller, input.trainerId);

  // Preserve historical plans if this plan has existing member assignments/progress or snapshot flag is set
  const [assignmentCount, progressCount] = await Promise.all([
    prisma.workoutPlanAssignment.count({ where: { workoutPlanId: existing.id } }),
    prisma.workoutProgress.count({ where: { workoutPlanId: existing.id } }),
  ]);

  const mustCloneSnapshot = input.createNewVersionSnapshot && (assignmentCount > 0 || progressCount > 0);

  const savedPlan = await prisma.$transaction(async (tx) => {
    if (mustCloneSnapshot) {
      const nextDays = input.days ?? existing.days.map((d) => ({
        dayNumber: d.dayNumber,
        dayOfWeek: d.dayOfWeek,
        title: d.title,
        focusArea: d.focusArea,
        notes: d.notes,
        exercises: d.exercises.map((e) => ({
          exerciseId: e.exerciseId,
          exerciseName: e.exerciseName,
          sets: e.sets,
          repetitions: e.repetitions,
          weightKg: e.weightKg ? Number(e.weightKg) : null,
          restSeconds: e.restSeconds,
          durationMinutes: e.durationMinutes,
          instructions: e.instructions,
        })),
      }));

      const newVersion = await tx.workoutPlan.create({
        data: {
          organizationId: caller.organizationId,
          trainerId: input.trainerId !== undefined ? input.trainerId : existing.trainerId,
          memberId: existing.memberId,
          name: input.name ?? existing.name,
          description: input.description !== undefined ? input.description : existing.description,
          goal: input.goal ?? existing.goal,
          level: input.level ?? existing.level,
          daysPerWeek: input.daysPerWeek ?? existing.daysPerWeek,
          durationWeeks: input.durationWeeks ?? existing.durationWeeks,
          instructions: input.instructions !== undefined ? input.instructions : existing.instructions,
          isTemplate: existing.isTemplate,
          version: existing.version + 1,
          replacedPlanId: existing.id,
          exercisesJson: nextDays as unknown as Prisma.InputJsonValue,
        },
      });

      for (const day of nextDays) {
        const createdDay = await tx.workoutDay.create({
          data: {
            organizationId: caller.organizationId,
            workoutPlanId: newVersion.id,
            dayNumber: day.dayNumber,
            dayOfWeek: day.dayOfWeek ?? null,
            title: day.title,
            focusArea: day.focusArea ?? null,
            notes: day.notes ?? null,
          },
        });
        for (let idx = 0; idx < day.exercises.length; idx += 1) {
          const ex = day.exercises[idx]!;
          const catalog = resolveCatalogExercise(ex.exerciseName);
          await tx.workoutExercise.create({
            data: {
              organizationId: caller.organizationId,
              workoutDayId: createdDay.id,
              exerciseId: ex.exerciseId ?? null,
              exerciseName: ex.exerciseName,
              orderIndex: idx,
              sets: ex.sets,
              repetitions: ex.repetitions,
              weightKg: ex.weightKg ?? null,
              restSeconds: ex.restSeconds,
              durationMinutes: ex.durationMinutes ?? null,
              durationSeconds:
                ("durationSeconds" in ex ? ex.durationSeconds : undefined) ?? catalog?.defaultDurationSec ?? null,
              instructions: ex.instructions ?? catalog?.instructions ?? null,
            },
          });
        }
      }

      return tx.workoutPlan.findUniqueOrThrow({
        where: { id: newVersion.id },
        include: WORKOUT_PLAN_INCLUDE,
      });
    }

    await tx.workoutPlan.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.goal !== undefined ? { goal: input.goal } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
        ...(input.daysPerWeek !== undefined ? { daysPerWeek: input.daysPerWeek } : {}),
        ...(input.durationWeeks !== undefined ? { durationWeeks: input.durationWeeks } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
        ...(input.days !== undefined ? { exercisesJson: input.days as unknown as Prisma.InputJsonValue } : {}),
      },
    });

    if (input.days !== undefined) {
      await tx.workoutDay.deleteMany({ where: { workoutPlanId: existing.id } });
      for (const day of input.days) {
        const createdDay = await tx.workoutDay.create({
          data: {
            organizationId: caller.organizationId,
            workoutPlanId: existing.id,
            dayNumber: day.dayNumber,
            dayOfWeek: day.dayOfWeek ?? null,
            title: day.title,
            focusArea: day.focusArea ?? null,
            notes: day.notes ?? null,
          },
        });
        for (let idx = 0; idx < day.exercises.length; idx += 1) {
          const ex = day.exercises[idx]!;
          const catalog = resolveCatalogExercise(ex.exerciseName);
          await tx.workoutExercise.create({
            data: {
              organizationId: caller.organizationId,
              workoutDayId: createdDay.id,
              exerciseId: ex.exerciseId ?? null,
              exerciseName: ex.exerciseName,
              orderIndex: idx,
              sets: ex.sets,
              repetitions: ex.repetitions,
              weightKg: ex.weightKg ?? null,
              restSeconds: ex.restSeconds,
              durationMinutes: ex.durationMinutes ?? null,
              durationSeconds:
                ("durationSeconds" in ex ? ex.durationSeconds : undefined) ?? catalog?.defaultDurationSec ?? null,
              instructions: ex.instructions ?? catalog?.instructions ?? null,
            },
          });
        }
      }
    }

    return tx.workoutPlan.findUniqueOrThrow({
      where: { id: existing.id },
      include: WORKOUT_PLAN_INCLUDE,
    });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WORKOUT_PLAN_UPDATED",
    targetType: "WorkoutPlan",
    targetId: savedPlan.id,
    metadata: { versionedSnapshotCreated: mustCloneSnapshot, version: savedPlan.version },
    ipAddress,
  });

  return savedPlan;
}

export async function listWorkoutAssignments(caller: AuthenticatedContext, branchId?: string) {
  return prisma.workoutPlanAssignment.findMany({
    where: {
      organizationId: caller.organizationId,
      ...(branchId ? { branchId } : {}),
      ...(!caller.allBranchesAccess && !branchId ? { branchId: { in: caller.branchIds } } : {}),
    },
    orderBy: { assignedAt: "desc" },
    take: 100,
    include: {
      workoutPlan: { select: { id: true, name: true, daysPerWeek: true } },
      member: { select: { id: true, fullName: true, memberCode: true } },
      trainer: { select: { id: true, fullName: true } },
    },
  });
}

export async function assignWorkoutPlanToMember(
  caller: AuthenticatedContext,
  planId: string,
  input: AssignWorkoutPlanInput,
  ipAddress?: string
) {
  const [plan, member] = await Promise.all([
    getWorkoutPlanById(caller, planId),
    verifyMemberInCallerOrgAndBranch(caller, input.memberId),
  ]);
  const trainerId = input.trainerId ?? plan.trainerId ?? null;
  if (trainerId) await verifyTrainerInCallerOrg(caller, trainerId);

  const now = new Date();
  const startDate = input.startDate ? new Date(input.startDate) : now;
  const endDate = input.endDate
    ? new Date(input.endDate)
    : new Date(startDate.getTime() + plan.durationWeeks * 7 * 24 * 60 * 60 * 1000);

  const assignment = await prisma.$transaction(async (tx) => {
    // Preserve prior plan assignments as REPLACED instead of deleting
    await tx.workoutPlanAssignment.updateMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        status: AssignmentStatus.ACTIVE,
      },
      data: { status: AssignmentStatus.REPLACED, replacedAt: now },
    });

    const created = await tx.workoutPlanAssignment.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        workoutPlanId: plan.id,
        memberId: member.id,
        trainerId,
        startDate,
        endDate,
        status: AssignmentStatus.ACTIVE,
        notes: input.notes ?? null,
        assignedByUserId: caller.userId,
      },
      include: {
        workoutPlan: { select: { id: true, name: true, goal: true, level: true, version: true } },
        member: { select: { id: true, memberCode: true, fullName: true } },
        trainer: { select: { id: true, fullName: true } },
      },
    });

    await tx.memberActivity.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        type: "WORKOUT_PLAN_ASSIGNED",
        title: "Workout plan assigned",
        description: `Assigned "${plan.name}" (${plan.goal})`,
        metadata: { workoutPlanId: plan.id, assignmentId: created.id },
      },
    });

    return created;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WORKOUT_PLAN_ASSIGNED",
    targetType: "WorkoutPlanAssignment",
    targetId: assignment.id,
    metadata: { workoutPlanId: plan.id, memberId: member.id },
    ipAddress,
  });

  return assignment;
}

export async function listMemberWorkoutPlans(caller: AuthenticatedContext, memberId: string) {
  await verifyMemberInCallerOrgAndBranch(caller, memberId);
  return prisma.workoutPlanAssignment.findMany({
    where: { organizationId: caller.organizationId, memberId },
    include: {
      workoutPlan: { include: WORKOUT_PLAN_INCLUDE },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
    orderBy: { assignedAt: "desc" },
  });
}

// -----------------------------------------------------------------------------
// WORKOUT PROGRESS TRACKING
// -----------------------------------------------------------------------------

export async function recordWorkoutProgress(
  caller: AuthenticatedContext,
  planId: string,
  input: RecordWorkoutProgressInput,
  ipAddress?: string
) {
  const [plan, member] = await Promise.all([
    getWorkoutPlanById(caller, planId),
    verifyMemberInCallerOrgAndBranch(caller, input.memberId),
  ]);
  if (input.trainerId) await verifyTrainerInCallerOrg(caller, input.trainerId);

  const created = await prisma.workoutProgress.create({
    data: {
      organizationId: caller.organizationId,
      workoutPlanId: plan.id,
      workoutExerciseId: input.workoutExerciseId ?? null,
      memberId: member.id,
      trainerId: input.trainerId ?? plan.trainerId ?? null,
      recordedByUserId: caller.userId,
      exerciseName: input.exerciseName,
      completed: input.completed,
      actualSets: input.actualSets,
      actualRepetitions: input.actualRepetitions ?? null,
      weightUsedKg: input.weightUsedKg ?? null,
      durationMinutes: input.durationMinutes ?? null,
      completedAt: input.completedAt ? new Date(input.completedAt) : new Date(),
      memberFeedback: input.memberFeedback ?? null,
      trainerNotes: input.trainerNotes ?? null,
    },
    include: {
      member: { select: { id: true, memberCode: true, fullName: true } },
      workoutPlan: { select: { id: true, name: true } },
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "WORKOUT_PROGRESS_RECORDED",
    targetType: "WorkoutProgress",
    targetId: created.id,
    metadata: { workoutPlanId: plan.id, memberId: member.id, exerciseName: input.exerciseName },
    ipAddress,
  });

  return created;
}

export async function listPlanProgress(caller: AuthenticatedContext, planId: string) {
  await getWorkoutPlanById(caller, planId);
  return prisma.workoutProgress.findMany({
    where: { organizationId: caller.organizationId, workoutPlanId: planId },
    include: {
      member: { select: { id: true, memberCode: true, fullName: true } },
      trainer: { select: { id: true, fullName: true } },
    },
    orderBy: { completedAt: "desc" },
  });
}

export async function listMemberWorkoutProgress(caller: AuthenticatedContext, memberId: string) {
  await verifyMemberInCallerOrgAndBranch(caller, memberId);
  return prisma.workoutProgress.findMany({
    where: { organizationId: caller.organizationId, memberId },
    include: {
      workoutPlan: { select: { id: true, name: true, goal: true } },
      trainer: { select: { id: true, fullName: true } },
    },
    orderBy: { completedAt: "desc" },
  });
}

// -----------------------------------------------------------------------------
// DIET PLANS
// -----------------------------------------------------------------------------

const DIET_PLAN_INCLUDE = {
  trainer: { select: { id: true, fullName: true } },
  meals: {
    orderBy: { orderIndex: "asc" },
    include: { foodItems: true },
  },
} as const;

export async function createDietPlan(
  caller: AuthenticatedContext,
  input: CreateDietPlanInput,
  ipAddress?: string
) {
  if (input.trainerId) await verifyTrainerInCallerOrg(caller, input.trainerId);

  let calcCalories = 0;
  let calcProtein = 0;
  let calcCarbs = 0;
  let calcFats = 0;
  for (const meal of input.meals) {
    for (const item of meal.foodItems) {
      calcCalories += item.calories;
      calcProtein += item.proteinGrams;
      calcCarbs += item.carbsGrams;
      calcFats += item.fatsGrams;
    }
  }

  const created = await prisma.$transaction(async (tx) => {
    const plan = await tx.dietPlan.create({
      data: {
        organizationId: caller.organizationId,
        trainerId: input.trainerId ?? null,
        name: input.name,
        description: input.description ?? null,
        preference: input.preference,
        goal: input.goal,
        calories: input.calories ?? (calcCalories > 0 ? calcCalories : 2000),
        proteinGrams: input.proteinGrams ?? (calcProtein > 0 ? Math.round(calcProtein) : 120),
        carbsGrams: input.carbsGrams ?? (calcCarbs > 0 ? Math.round(calcCarbs) : 200),
        fatsGrams: input.fatsGrams ?? (calcFats > 0 ? Math.round(calcFats) : 60),
        instructions: input.instructions ?? null,
        isTemplate: input.isTemplate,
        startDate: input.startDate ? new Date(input.startDate) : null,
        endDate: input.endDate ? new Date(input.endDate) : null,
        mealsJson: input.meals as unknown as Prisma.InputJsonValue,
      },
    });

    for (let mIdx = 0; mIdx < input.meals.length; mIdx += 1) {
      const m = input.meals[mIdx]!;
      const createdMeal = await tx.dietMeal.create({
        data: {
          organizationId: caller.organizationId,
          dietPlanId: plan.id,
          mealName: m.mealName,
          mealTiming: m.mealTiming ?? null,
          orderIndex: mIdx,
          notes: m.notes ?? null,
        },
      });
      for (const fi of m.foodItems) {
        await tx.dietFoodItem.create({
          data: {
            organizationId: caller.organizationId,
            dietMealId: createdMeal.id,
            foodName: fi.foodName,
            portionSize: fi.portionSize,
            calories: fi.calories,
            proteinGrams: fi.proteinGrams,
            carbsGrams: fi.carbsGrams,
            fatsGrams: fi.fatsGrams,
            notes: fi.notes ?? null,
          },
        });
      }
    }

    return tx.dietPlan.findUniqueOrThrow({ where: { id: plan.id }, include: DIET_PLAN_INCLUDE });
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "DIET_PLAN_CREATED",
    targetType: "DietPlan",
    targetId: created.id,
    ipAddress,
  });

  return created;
}

export async function listDietPlans(caller: AuthenticatedContext, query: ListFitnessQuery) {
  const where: Prisma.DietPlanWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(query.goal ? { goal: { contains: query.goal, mode: "insensitive" } } : {}),
    ...(query.trainerId ? { trainerId: query.trainerId } : {}),
    ...(query.q
      ? {
          OR: [
            { name: { contains: query.q, mode: "insensitive" } },
            { preference: { contains: query.q, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.dietPlan.count({ where }),
    prisma.dietPlan.findMany({
      where,
      include: DIET_PLAN_INCLUDE,
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);
  return {
    items,
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

export async function getDietPlanById(caller: AuthenticatedContext, planId: string) {
  const plan = await prisma.dietPlan.findFirst({
    where: { id: planId, organizationId: caller.organizationId, deletedAt: null },
    include: DIET_PLAN_INCLUDE,
  });
  if (!plan) throw new AppError("Diet plan not found", 404);
  return plan;
}

export async function updateDietPlan(
  caller: AuthenticatedContext,
  planId: string,
  input: UpdateDietPlanInput
) {
  const existing = await getDietPlanById(caller, planId);
  if (input.trainerId) await verifyTrainerInCallerOrg(caller, input.trainerId);

  return prisma.$transaction(async (tx) => {
    await tx.dietPlan.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.trainerId !== undefined ? { trainerId: input.trainerId } : {}),
        ...(input.preference !== undefined ? { preference: input.preference } : {}),
        ...(input.goal !== undefined ? { goal: input.goal } : {}),
        ...(input.calories !== undefined ? { calories: input.calories } : {}),
        ...(input.proteinGrams !== undefined ? { proteinGrams: input.proteinGrams } : {}),
        ...(input.carbsGrams !== undefined ? { carbsGrams: input.carbsGrams } : {}),
        ...(input.fatsGrams !== undefined ? { fatsGrams: input.fatsGrams } : {}),
        ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
        ...(input.meals !== undefined ? { mealsJson: input.meals as unknown as Prisma.InputJsonValue } : {}),
      },
    });

    if (input.meals !== undefined) {
      await tx.dietMeal.deleteMany({ where: { dietPlanId: existing.id } });
      for (let mIdx = 0; mIdx < input.meals.length; mIdx += 1) {
        const m = input.meals[mIdx]!;
        const createdMeal = await tx.dietMeal.create({
          data: {
            organizationId: caller.organizationId,
            dietPlanId: existing.id,
            mealName: m.mealName,
            mealTiming: m.mealTiming ?? null,
            orderIndex: mIdx,
            notes: m.notes ?? null,
          },
        });
        for (const fi of m.foodItems) {
          await tx.dietFoodItem.create({
            data: {
              organizationId: caller.organizationId,
              dietMealId: createdMeal.id,
              foodName: fi.foodName,
              portionSize: fi.portionSize,
              calories: fi.calories,
              proteinGrams: fi.proteinGrams,
              carbsGrams: fi.carbsGrams,
              fatsGrams: fi.fatsGrams,
              notes: fi.notes ?? null,
            },
          });
        }
      }
    }

    return tx.dietPlan.findUniqueOrThrow({ where: { id: existing.id }, include: DIET_PLAN_INCLUDE });
  });
}

export async function deleteDietPlan(
  caller: AuthenticatedContext,
  planId: string,
  ipAddress?: string
) {
  const existing = await getDietPlanById(caller, planId);
  await prisma.dietPlan.update({
    where: { id: existing.id },
    data: { deletedAt: new Date() },
  });
  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "DIET_PLAN_DELETED",
    targetType: "DietPlan",
    targetId: existing.id,
    metadata: { name: existing.name },
    ipAddress,
  });
  return { id: existing.id, deleted: true };
}

export async function assignDietPlanToMember(
  caller: AuthenticatedContext,
  planId: string,
  input: AssignDietPlanInput,
  ipAddress?: string
) {
  const [plan, member] = await Promise.all([
    getDietPlanById(caller, planId),
    verifyMemberInCallerOrgAndBranch(caller, input.memberId),
  ]);
  const trainerId = input.trainerId ?? plan.trainerId ?? null;
  if (trainerId) await verifyTrainerInCallerOrg(caller, trainerId);

  const now = new Date();
  const assignment = await prisma.$transaction(async (tx) => {
    await tx.dietPlanAssignment.updateMany({
      where: {
        organizationId: caller.organizationId,
        memberId: member.id,
        status: AssignmentStatus.ACTIVE,
      },
      data: { status: AssignmentStatus.REPLACED, replacedAt: now },
    });

    const created = await tx.dietPlanAssignment.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        dietPlanId: plan.id,
        memberId: member.id,
        trainerId,
        startDate: input.startDate ? new Date(input.startDate) : now,
        endDate: input.endDate ? new Date(input.endDate) : null,
        status: AssignmentStatus.ACTIVE,
        notes: input.notes ?? null,
        assignedByUserId: caller.userId,
      },
      include: {
        dietPlan: { select: { id: true, name: true, preference: true, calories: true, disclaimer: true } },
        member: { select: { id: true, memberCode: true, fullName: true } },
        trainer: { select: { id: true, fullName: true } },
      },
    });

    await tx.memberActivity.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        type: "DIET_PLAN_ASSIGNED",
        title: "Diet plan assigned",
        description: `Assigned nutrition plan "${plan.name}" (${plan.calories} kcal)`,
        metadata: { dietPlanId: plan.id, assignmentId: created.id },
      },
    });

    return created;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "DIET_PLAN_ASSIGNED",
    targetType: "DietPlanAssignment",
    targetId: assignment.id,
    ipAddress,
  });

  return assignment;
}

export async function listMemberDietPlans(caller: AuthenticatedContext, memberId: string) {
  await verifyMemberInCallerOrgAndBranch(caller, memberId);
  return prisma.dietPlanAssignment.findMany({
    where: { organizationId: caller.organizationId, memberId },
    include: {
      dietPlan: { include: DIET_PLAN_INCLUDE },
      trainer: { select: { id: true, fullName: true } },
    },
    orderBy: { assignedAt: "desc" },
  });
}

// -----------------------------------------------------------------------------
// FITNESS ASSESSMENTS (APPEND-ONLY HISTORY + CONDITIONAL BMI + SENSITIVE GUARD)
// -----------------------------------------------------------------------------

function serializeAssessment(
  a: {
    id: string;
    organizationId: string;
    memberId: string;
    trainerId: string;
    assessedAt: Date;
    nextAssessmentAt: Date | null;
    fitnessGoal: string;
    fitnessLevel: string;
    heightCm: Prisma.Decimal | null;
    weightKg: Prisma.Decimal;
    bmi: Prisma.Decimal | null;
    bodyFatPct: Prisma.Decimal | null;
    muscleMassKg: Prisma.Decimal | null;
    chestCm: Prisma.Decimal | null;
    waistCm: Prisma.Decimal | null;
    hipCm: Prisma.Decimal | null;
    restingHeartRate: number | null;
    measurementsJson: Prisma.JsonValue;
    observations: string | null;
    trainerNotes: string | null;
    isSensitive: boolean;
    createdAt: Date;
    updatedAt: Date;
    member?: { id: string; memberCode: string; fullName: string };
    trainer?: { id: string; fullName: string; specialty?: string };
  },
  canViewSensitive: boolean
) {
  const redactSensitive = a.isSensitive && !canViewSensitive;
  return {
    id: a.id,
    organizationId: a.organizationId,
    memberId: a.memberId,
    member: a.member,
    trainerId: a.trainerId,
    trainer: a.trainer,
    assessedAt: a.assessedAt,
    nextAssessmentAt: a.nextAssessmentAt,
    fitnessGoal: a.fitnessGoal,
    fitnessLevel: a.fitnessLevel,
    heightCm: a.heightCm ? Number(a.heightCm) : null,
    weightKg: Number(a.weightKg),
    bmi: a.bmi ? Number(a.bmi) : null,
    bodyFatPct: redactSensitive ? null : a.bodyFatPct ? Number(a.bodyFatPct) : null,
    muscleMassKg: redactSensitive ? null : a.muscleMassKg ? Number(a.muscleMassKg) : null,
    chestCm: redactSensitive ? null : a.chestCm ? Number(a.chestCm) : null,
    waistCm: redactSensitive ? null : a.waistCm ? Number(a.waistCm) : null,
    hipCm: redactSensitive ? null : a.hipCm ? Number(a.hipCm) : null,
    restingHeartRate: redactSensitive ? null : a.restingHeartRate,
    measurementsJson: redactSensitive ? {} : a.measurementsJson,
    observations: redactSensitive ? "[Restricted sensitive fitness assessment]" : a.observations,
    trainerNotes: redactSensitive ? null : a.trainerNotes,
    isSensitive: a.isSensitive,
    sensitiveRedacted: redactSensitive,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt,
  };
}

export async function createFitnessAssessment(
  caller: AuthenticatedContext,
  input: CreateAssessmentInput,
  ipAddress?: string
) {
  const [member] = await Promise.all([
    verifyMemberInCallerOrgAndBranch(caller, input.memberId),
    verifyTrainerInCallerOrg(caller, input.trainerId),
  ]);

  const bmi = calculateBmi(input.weightKg, input.heightCm);

  const created = await prisma.$transaction(async (tx) => {
    const assessment = await tx.fitnessAssessment.create({
      data: {
        organizationId: caller.organizationId,
        memberId: member.id,
        trainerId: input.trainerId,
        assessedAt: input.assessedAt ? new Date(input.assessedAt) : new Date(),
        nextAssessmentAt: input.nextAssessmentAt ? new Date(input.nextAssessmentAt) : null,
        fitnessGoal: input.fitnessGoal,
        fitnessLevel: input.fitnessLevel,
        heightCm: input.heightCm ?? null,
        weightKg: input.weightKg,
        bmi,
        bodyFatPct: input.bodyFatPct ?? null,
        muscleMassKg: input.muscleMassKg ?? null,
        chestCm: input.chestCm ?? null,
        waistCm: input.waistCm ?? null,
        hipCm: input.hipCm ?? null,
        restingHeartRate: input.restingHeartRate ?? null,
        measurementsJson: input.measurementsJson as Prisma.InputJsonValue,
        observations: input.observations ?? null,
        trainerNotes: input.trainerNotes ?? null,
        isSensitive: input.isSensitive,
        recordedByUserId: caller.userId,
      },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        trainer: { select: { id: true, fullName: true, specialty: true } },
      },
    });

    await tx.memberActivity.create({
      data: {
        organizationId: caller.organizationId,
        branchId: member.branchId,
        memberId: member.id,
        actorUserId: caller.userId,
        type: "FITNESS_ASSESSMENT",
        title: "Fitness assessment logged",
        description: `Weight ${input.weightKg} kg${bmi ? `, BMI ${bmi}` : ""}`,
        metadata: { assessmentId: assessment.id },
      },
    });

    return assessment;
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "FITNESS_ASSESSMENT_CREATED",
    targetType: "FitnessAssessment",
    targetId: created.id,
    metadata: { memberId: member.id, weightKg: input.weightKg, bmi },
    ipAddress,
  });

  return serializeAssessment(created, canViewSensitiveMemberData(caller));
}

export async function listFitnessAssessments(caller: AuthenticatedContext, query: ListFitnessQuery) {
  const canSensitive = canViewSensitiveMemberData(caller);
  const where: Prisma.FitnessAssessmentWhereInput = {
    organizationId: caller.organizationId,
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.trainerId ? { trainerId: query.trainerId } : {}),
    ...(caller.allBranchesAccess ? {} : { member: { branchId: { in: caller.branchIds } } }),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.fitnessAssessment.count({ where }),
    prisma.fitnessAssessment.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        trainer: { select: { id: true, fullName: true, specialty: true } },
      },
      orderBy: { assessedAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map((a) => serializeAssessment(a, canSensitive)),
    pagination: { page: query.page, limit: query.limit, total, totalPages: Math.max(1, Math.ceil(total / query.limit)) },
  };
}

export async function getFitnessAssessmentById(caller: AuthenticatedContext, id: string) {
  const item = await prisma.fitnessAssessment.findFirst({
    where: { id, organizationId: caller.organizationId },
    include: {
      member: { select: { id: true, branchId: true, memberCode: true, fullName: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
  });
  if (!item) throw new AppError("Fitness assessment not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(item.member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }
  return serializeAssessment(item, canViewSensitiveMemberData(caller));
}

export async function updateFitnessAssessment(
  caller: AuthenticatedContext,
  id: string,
  input: UpdateAssessmentInput
) {
  const existing = await prisma.fitnessAssessment.findFirst({
    where: { id, organizationId: caller.organizationId },
    include: { member: { select: { branchId: true } } },
  });
  if (!existing) throw new AppError("Fitness assessment not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(existing.member.branchId)) {
    throw new AppError("Forbidden: member belongs to an unassigned branch", 403);
  }

  const updated = await prisma.fitnessAssessment.update({
    where: { id: existing.id },
    data: {
      ...(input.nextAssessmentAt !== undefined
        ? { nextAssessmentAt: input.nextAssessmentAt ? new Date(input.nextAssessmentAt) : null }
        : {}),
      ...(input.fitnessGoal !== undefined ? { fitnessGoal: input.fitnessGoal } : {}),
      ...(input.fitnessLevel !== undefined ? { fitnessLevel: input.fitnessLevel } : {}),
      ...(input.observations !== undefined ? { observations: input.observations } : {}),
      ...(input.trainerNotes !== undefined ? { trainerNotes: input.trainerNotes } : {}),
      ...(input.isSensitive !== undefined ? { isSensitive: input.isSensitive } : {}),
    },
    include: {
      member: { select: { id: true, memberCode: true, fullName: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
  });
  return serializeAssessment(updated, canViewSensitiveMemberData(caller));
}

export async function getMemberFitnessHistory(caller: AuthenticatedContext, memberId: string) {
  await verifyMemberInCallerOrgAndBranch(caller, memberId);
  const canSensitive = canViewSensitiveMemberData(caller);
  const rows = await prisma.fitnessAssessment.findMany({
    where: { organizationId: caller.organizationId, memberId },
    include: {
      member: { select: { id: true, memberCode: true, fullName: true } },
      trainer: { select: { id: true, fullName: true, specialty: true } },
    },
    orderBy: { assessedAt: "desc" },
  });
  return rows.map((r) => serializeAssessment(r, canSensitive));
}

// -----------------------------------------------------------------------------
// FITNESS DASHBOARD
// -----------------------------------------------------------------------------

export async function getFitnessDashboard(caller: AuthenticatedContext, branchId?: string) {
  if (branchId && !caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }
  const branchWhere = branchId
    ? { branchId }
    : caller.allBranchesAccess
      ? {}
      : { branchId: { in: caller.branchIds } };

  const [
    totalWorkoutPlans,
    activeWorkoutPlansAssigned,
    dietPlansAssigned,
    recentAssessments,
    progressLogsCount,
    completedProgressCount,
  ] = await Promise.all([
    prisma.workoutPlan.count({ where: { organizationId: caller.organizationId, deletedAt: null } }),
    prisma.workoutPlanAssignment.count({
      where: { organizationId: caller.organizationId, status: AssignmentStatus.ACTIVE, ...branchWhere },
    }),
    prisma.dietPlanAssignment.count({
      where: { organizationId: caller.organizationId, status: AssignmentStatus.ACTIVE, ...branchWhere },
    }),
    prisma.fitnessAssessment.findMany({
      where: {
        organizationId: caller.organizationId,
        ...(caller.allBranchesAccess && !branchId ? {} : { member: branchWhere }),
      },
      include: {
        member: { select: { id: true, memberCode: true, fullName: true } },
        trainer: { select: { id: true, fullName: true } },
      },
      orderBy: { assessedAt: "desc" },
      take: 10,
    }),
    prisma.workoutProgress.count({
      where: {
        organizationId: caller.organizationId,
        ...(caller.allBranchesAccess && !branchId ? {} : { member: branchWhere }),
      },
    }),
    prisma.workoutProgress.count({
      where: {
        organizationId: caller.organizationId,
        completed: true,
        ...(caller.allBranchesAccess && !branchId ? {} : { member: branchWhere }),
      },
    }),
  ]);

  return {
    totalWorkoutPlans,
    activeWorkoutPlans: activeWorkoutPlansAssigned,
    dietPlansAssigned,
    recentAssessments: recentAssessments.map((a) =>
      serializeAssessment(a, canViewSensitiveMemberData(caller))
    ),
    memberProgressSummary: {
      totalProgressEntries: progressLogsCount,
      completedExercisesCount: completedProgressCount,
      completionRatePct:
        progressLogsCount > 0 ? round2((completedProgressCount / progressLogsCount) * 100) : 0,
    },
  };
}
