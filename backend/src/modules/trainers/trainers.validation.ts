import { EmploymentType, TrainerStatus } from "@prisma/client";
import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .min(8, "Valid phone number is required")
  .max(24)
  .regex(/^[+\d][\d\s-]{6,22}$/, "Valid phone number required");

const hhmmRegex = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const TRAINER_SPECIALIZATIONS = [
  "WEIGHT_TRAINING",
  "STRENGTH_TRAINING",
  "CARDIO",
  "YOGA",
  "CROSSFIT",
  "PERSONAL_TRAINING",
  "NUTRITION",
  "REHABILITATION",
] as const;

export const createTrainerSchema = z.object({
  branchId: z.string().uuid(),
  staffId: z.string().uuid().nullable().optional(),
  employeeCode: z.string().trim().min(2).max(40).optional(),
  fullName: z.string().trim().min(2).max(120),
  phone: phoneSchema,
  email: z.string().trim().email().transform((v) => v.toLowerCase()),
  specialty: z.string().trim().min(2).max(120).optional(),
  specializations: z.array(z.string().trim().min(2).max(60)).min(1).default(["PERSONAL_TRAINING"]),
  certifications: z.array(z.string().trim().min(2).max(120)).default([]),
  skills: z.array(z.string().trim().min(2).max(80)).default([]),
  availableBranchIds: z.array(z.string().uuid()).default([]),
  workingHoursJson: z.record(z.unknown()).default({}),
  maxActiveMembers: z.coerce.number().int().min(1).max(500).default(30),
  experienceYears: z.coerce.number().int().min(0).max(60).default(1),
  commissionPct: z.coerce.number().min(0).max(100).default(20),
  baseSalaryInr: z.coerce.number().min(0).max(5000000).optional(),
  employmentType: z.nativeEnum(EmploymentType).default("FULL_TIME"),
  status: z.nativeEnum(TrainerStatus).default("ACTIVE"),
  profileDescription: z.string().trim().max(2000).nullable().optional(),
});

export const updateTrainerSchema = z.object({
  branchId: z.string().uuid().optional(),
  staffId: z.string().uuid().nullable().optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: phoneSchema.optional(),
  email: z.string().trim().email().transform((v) => v.toLowerCase()).optional(),
  specialty: z.string().trim().min(2).max(120).optional(),
  specializations: z.array(z.string().trim().min(2).max(60)).optional(),
  certifications: z.array(z.string().trim().min(2).max(120)).optional(),
  skills: z.array(z.string().trim().min(2).max(80)).optional(),
  availableBranchIds: z.array(z.string().uuid()).optional(),
  workingHoursJson: z.record(z.unknown()).optional(),
  maxActiveMembers: z.coerce.number().int().min(1).max(500).optional(),
  experienceYears: z.coerce.number().int().min(0).max(60).optional(),
  commissionPct: z.coerce.number().min(0).max(100).optional(),
  baseSalaryInr: z.coerce.number().min(0).max(5000000).optional(),
  employmentType: z.nativeEnum(EmploymentType).optional(),
  status: z.nativeEnum(TrainerStatus).optional(),
  isActive: z.boolean().optional(),
  profileDescription: z.string().trim().max(2000).nullable().optional(),
});

export const assignMemberTrainerSchema = z.object({
  memberId: z.string().uuid(),
  branchId: z.string().uuid().optional(),
  notes: z.string().trim().max(500).nullable().optional(),
});

export const removeMemberTrainerSchema = z.object({
  memberId: z.string().uuid(),
  reason: z.string().trim().max(500).nullable().optional(),
});

export const createAvailabilitySlotSchema = z
  .object({
    branchId: z.string().uuid(),
    dayOfWeek: z.coerce.number().int().min(0).max(6),
    startTime: z.string().regex(hhmmRegex, "startTime must be HH:mm"),
    endTime: z.string().regex(hhmmRegex, "endTime must be HH:mm"),
    breakStartTime: z.string().regex(hhmmRegex, "breakStartTime must be HH:mm").nullable().optional(),
    breakEndTime: z.string().regex(hhmmRegex, "breakEndTime must be HH:mm").nullable().optional(),
    sessionDurationMin: z.coerce.number().int().min(15).max(240).default(60),
    unavailableDates: z
      .array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Dates must be YYYY-MM-DD"))
      .default([]),
    isActive: z.boolean().default(true),
  })
  .refine((d) => d.endTime > d.startTime, {
    message: "endTime must be later than startTime",
  })
  .refine(
    (d) =>
      (!d.breakStartTime && !d.breakEndTime) ||
      (Boolean(d.breakStartTime && d.breakEndTime) &&
        d.breakEndTime! > d.breakStartTime! &&
        d.breakStartTime! >= d.startTime &&
        d.breakEndTime! <= d.endTime),
    { message: "Break window must fall inside startTime and endTime" }
  );

export const updateAvailabilitySlotSchema = z.object({
  branchId: z.string().uuid().optional(),
  dayOfWeek: z.coerce.number().int().min(0).max(6).optional(),
  startTime: z.string().regex(hhmmRegex).optional(),
  endTime: z.string().regex(hhmmRegex).optional(),
  breakStartTime: z.string().regex(hhmmRegex).nullable().optional(),
  breakEndTime: z.string().regex(hhmmRegex).nullable().optional(),
  sessionDurationMin: z.coerce.number().int().min(15).max(240).optional(),
  unavailableDates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).optional(),
  isActive: z.boolean().optional(),
});

export const listTrainersQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  specialization: z.string().trim().max(60).optional(),
  status: z.nativeEnum(TrainerStatus).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const trainerScheduleQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
});

export type CreateTrainerInput = z.infer<typeof createTrainerSchema>;
export type UpdateTrainerInput = z.infer<typeof updateTrainerSchema>;
export type AssignMemberTrainerInput = z.infer<typeof assignMemberTrainerSchema>;
export type RemoveMemberTrainerInput = z.infer<typeof removeMemberTrainerSchema>;
export type CreateAvailabilitySlotInput = z.infer<typeof createAvailabilitySlotSchema>;
export type UpdateAvailabilitySlotInput = z.infer<typeof updateAvailabilitySlotSchema>;
export type ListTrainersQuery = z.infer<typeof listTrainersQuerySchema>;
export type TrainerScheduleQuery = z.infer<typeof trainerScheduleQuerySchema>;
