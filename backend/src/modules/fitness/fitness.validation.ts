import { FitnessLevel } from "@prisma/client";
import { z } from "zod";

export const WORKOUT_GOALS = [
  "WEIGHT_LOSS",
  "MUSCLE_GAIN",
  "STRENGTH",
  "ENDURANCE",
  "GENERAL_FITNESS",
  "FLEXIBILITY",
] as const;

export const createExerciseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  category: z.string().trim().min(2).max(60),
  muscleGroup: z.string().trim().min(2).max(80),
  equipment: z.string().trim().max(80).nullable().optional(),
  difficulty: z.nativeEnum(FitnessLevel).default("BEGINNER"),
  instructions: z.string().trim().max(2000).nullable().optional(),
  safetyNotes: z.string().trim().max(1000).nullable().optional(),
  defaultSets: z.coerce.number().int().min(1).max(20).default(3),
  defaultReps: z.string().trim().min(1).max(40).default("10-12"),
  defaultRestSec: z.coerce.number().int().min(0).max(600).default(60),
  defaultDurationSec: z.coerce.number().int().min(0).max(3600).nullable().optional(),
  animationKey: z.string().trim().max(80).nullable().optional(),
  animationUrl: z.string().trim().max(500).nullable().optional(),
  focusAreas: z.array(z.string().trim().min(1).max(60)).max(12).optional(),
});

const workoutExerciseItemSchema = z.object({
  exerciseId: z.string().uuid().nullable().optional(),
  exerciseName: z.string().trim().min(2).max(120),
  sets: z.coerce.number().int().min(1).max(30).default(3),
  repetitions: z.string().trim().min(1).max(40).default("10-12"),
  weightKg: z.coerce.number().min(0).max(1000).nullable().optional(),
  restSeconds: z.coerce.number().int().min(0).max(600).default(60),
  durationMinutes: z.coerce.number().int().min(1).max(240).nullable().optional(),
  durationSeconds: z.coerce.number().int().min(0).max(3600).nullable().optional(),
  instructions: z.string().trim().max(1000).nullable().optional(),
});

const workoutDayInputSchema = z.object({
  dayNumber: z.coerce.number().int().min(1).max(7),
  dayOfWeek: z.coerce.number().int().min(0).max(6).nullable().optional(),
  title: z.string().trim().min(2).max(120),
  focusArea: z.string().trim().max(120).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  exercises: z.array(workoutExerciseItemSchema).min(0).max(40),
});

export const createWorkoutPlanSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  goal: z.string().trim().min(2).max(80),
  level: z.nativeEnum(FitnessLevel).default("INTERMEDIATE"),
  trainerId: z.string().uuid().nullable().optional(),
  memberId: z.string().uuid().nullable().optional(),
  daysPerWeek: z.coerce.number().int().min(1).max(7).default(4),
  durationWeeks: z.coerce.number().int().min(1).max(104).default(8),
  startDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid startDate" })
    .optional(),
  endDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid endDate" })
    .optional(),
  instructions: z.string().trim().max(2000).nullable().optional(),
  isTemplate: z.boolean().default(true),
  days: z.array(workoutDayInputSchema).max(7).default([]),
});

export const updateWorkoutPlanSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  goal: z.string().trim().min(2).max(80).optional(),
  level: z.nativeEnum(FitnessLevel).optional(),
  trainerId: z.string().uuid().nullable().optional(),
  daysPerWeek: z.coerce.number().int().min(1).max(7).optional(),
  durationWeeks: z.coerce.number().int().min(1).max(104).optional(),
  instructions: z.string().trim().max(2000).nullable().optional(),
  createNewVersionSnapshot: z.boolean().default(true),
  days: z.array(workoutDayInputSchema).max(7).optional(),
});

export const assignWorkoutPlanSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid().nullable().optional(),
  startDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid startDate" })
    .optional(),
  endDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid endDate" })
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const recordWorkoutProgressSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid().nullable().optional(),
  workoutExerciseId: z.string().uuid().nullable().optional(),
  exerciseName: z.string().trim().min(2).max(120),
  completed: z.boolean().default(true),
  actualSets: z.coerce.number().int().min(0).max(50).default(3),
  actualRepetitions: z.string().trim().max(60).nullable().optional(),
  weightUsedKg: z.coerce.number().min(0).max(1000).nullable().optional(),
  durationMinutes: z.coerce.number().int().min(0).max(480).nullable().optional(),
  completedAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid completedAt" })
    .optional(),
  memberFeedback: z.string().trim().max(1000).nullable().optional(),
  trainerNotes: z.string().trim().max(1000).nullable().optional(),
});

const dietFoodItemInputSchema = z.object({
  foodName: z.string().trim().min(2).max(120),
  portionSize: z.string().trim().min(1).max(80),
  calories: z.coerce.number().int().min(0).max(10000).default(0),
  proteinGrams: z.coerce.number().min(0).max(1000).default(0),
  carbsGrams: z.coerce.number().min(0).max(2000).default(0),
  fatsGrams: z.coerce.number().min(0).max(1000).default(0),
  notes: z.string().trim().max(500).nullable().optional(),
});

const dietMealInputSchema = z.object({
  mealName: z.string().trim().min(2).max(80),
  mealTiming: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
  foodItems: z.array(dietFoodItemInputSchema).min(1).max(30),
});

export const createDietPlanSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).nullable().optional(),
  trainerId: z.string().uuid().nullable().optional(),
  preference: z.string().trim().min(2).max(60).default("Vegetarian"),
  goal: z.string().trim().min(2).max(80),
  calories: z.coerce.number().int().min(500).max(10000).optional(),
  proteinGrams: z.coerce.number().int().min(0).max(1000).optional(),
  carbsGrams: z.coerce.number().int().min(0).max(2000).optional(),
  fatsGrams: z.coerce.number().int().min(0).max(1000).optional(),
  instructions: z.string().trim().max(2000).nullable().optional(),
  isTemplate: z.boolean().default(true),
  startDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid startDate" })
    .optional(),
  endDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid endDate" })
    .optional(),
  meals: z.array(dietMealInputSchema).max(10).default([]),
});

export const updateDietPlanSchema = createDietPlanSchema.partial();

export const assignDietPlanSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid().nullable().optional(),
  startDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid startDate" })
    .optional(),
  endDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid endDate" })
    .optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const createAssessmentSchema = z.object({
  memberId: z.string().uuid(),
  trainerId: z.string().uuid(),
  assessedAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid assessedAt" })
    .optional(),
  nextAssessmentAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid nextAssessmentAt" })
    .nullable()
    .optional(),
  fitnessGoal: z.string().trim().min(2).max(120),
  fitnessLevel: z.nativeEnum(FitnessLevel).default("BEGINNER"),
  heightCm: z.coerce.number().min(50).max(280).nullable().optional(),
  weightKg: z.coerce.number().min(20).max(400),
  bodyFatPct: z.coerce.number().min(2).max(75).nullable().optional(),
  muscleMassKg: z.coerce.number().min(5).max(200).nullable().optional(),
  chestCm: z.coerce.number().min(30).max(250).nullable().optional(),
  waistCm: z.coerce.number().min(30).max(250).nullable().optional(),
  hipCm: z.coerce.number().min(30).max(250).nullable().optional(),
  restingHeartRate: z.coerce.number().int().min(30).max(220).nullable().optional(),
  measurementsJson: z.record(z.unknown()).default({}),
  observations: z.string().trim().max(2000).nullable().optional(),
  trainerNotes: z.string().trim().max(2000).nullable().optional(),
  isSensitive: z.boolean().default(false),
});

export const updateAssessmentSchema = z.object({
  nextAssessmentAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid nextAssessmentAt" })
    .nullable()
    .optional(),
  fitnessGoal: z.string().trim().min(2).max(120).optional(),
  fitnessLevel: z.nativeEnum(FitnessLevel).optional(),
  observations: z.string().trim().max(2000).nullable().optional(),
  trainerNotes: z.string().trim().max(2000).nullable().optional(),
  isSensitive: z.boolean().optional(),
});

export const listFitnessQuerySchema = z.object({
  goal: z.string().trim().max(80).optional(),
  level: z.nativeEnum(FitnessLevel).optional(),
  trainerId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateExerciseInput = z.infer<typeof createExerciseSchema>;
export type CreateWorkoutPlanInput = z.infer<typeof createWorkoutPlanSchema>;
export type UpdateWorkoutPlanInput = z.infer<typeof updateWorkoutPlanSchema>;
export type AssignWorkoutPlanInput = z.infer<typeof assignWorkoutPlanSchema>;
export type RecordWorkoutProgressInput = z.infer<typeof recordWorkoutProgressSchema>;
export type CreateDietPlanInput = z.infer<typeof createDietPlanSchema>;
export type UpdateDietPlanInput = z.infer<typeof updateDietPlanSchema>;
export type AssignDietPlanInput = z.infer<typeof assignDietPlanSchema>;
export type CreateAssessmentInput = z.infer<typeof createAssessmentSchema>;
export type UpdateAssessmentInput = z.infer<typeof updateAssessmentSchema>;
export type ListFitnessQuery = z.infer<typeof listFitnessQuerySchema>;
