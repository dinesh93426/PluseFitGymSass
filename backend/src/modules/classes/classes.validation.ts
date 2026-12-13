import { ClassBookingStatus, ClassStatus, FitnessLevel } from "@prisma/client";
import { z } from "zod";

export const createClassSchema = z.object({
  branchId: z.string().uuid(),
  trainerId: z.string().uuid(),
  title: z.string().trim().min(2, "Class name is required").max(120),
  description: z.string().trim().max(2000).nullable().optional(),
  category: z.string().trim().min(2).max(60),
  classType: z.string().trim().max(60).nullable().optional(),
  difficulty: z.nativeEnum(FitnessLevel).default("INTERMEDIATE"),
  durationMin: z.coerce.number().int().min(15).max(300).default(45),
  studioRoom: z.string().trim().min(1).max(80).default("Main Studio"),
  capacity: z.coerce.number().int().min(1).max(500).default(20),
  waitlistCapacity: z.coerce.number().int().min(0).max(200).default(5),
  isPaid: z.boolean().default(false),
  priceInr: z.coerce.number().min(0).max(50000).default(0),
  requiredMembershipPlanIds: z.array(z.string().uuid()).default([]),
  allowAllActiveMemberships: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const updateClassSchema = createClassSchema.partial();

export const listClassesQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  trainerId: z.string().uuid().optional(),
  category: z.string().trim().max(60).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const createClassSessionSchema = z
  .object({
    branchId: z.string().uuid().optional(),
    trainerId: z.string().uuid().optional(),
    startsAt: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid startsAt required" }),
    endsAt: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid endsAt required" }),
    capacity: z.coerce.number().int().min(1).max(500).optional(),
    waitlistCapacity: z.coerce.number().int().min(0).max(200).optional(),
    bookingDeadline: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid bookingDeadline" })
      .nullable()
      .optional(),
  })
  .refine((d) => new Date(d.endsAt) > new Date(d.startsAt), {
    message: "endsAt must be after startsAt",
  });

export const updateClassSessionSchema = z.object({
  trainerId: z.string().uuid().optional(),
  startsAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid startsAt required" })
    .optional(),
  endsAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Valid endsAt required" })
    .optional(),
  capacity: z.coerce.number().int().min(1).max(500).optional(),
  waitlistCapacity: z.coerce.number().int().min(0).max(200).optional(),
  bookingDeadline: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid bookingDeadline" })
    .nullable()
    .optional(),
  status: z.nativeEnum(ClassStatus).optional(),
});

export const cancelClassSessionSchema = z.object({
  reason: z.string().trim().min(2).max(500).default("Session cancelled"),
});

export const sessionCalendarQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  trainerId: z.string().uuid().optional(),
  fromDate: z.string().trim().optional(),
  toDate: z.string().trim().optional(),
  status: z.nativeEnum(ClassStatus).optional(),
});

export const bookClassSessionSchema = z.object({
  memberId: z.string().uuid(),
});

export const cancelBookingSchema = z.object({
  reason: z.string().trim().min(2).max(500).default("Cancelled by member/staff"),
});

export const markClassAttendanceSchema = z.object({
  notes: z.string().trim().max(500).nullable().optional(),
});

export const listBookingsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  classSessionId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional(),
  status: z.nativeEnum(ClassBookingStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateClassInput = z.infer<typeof createClassSchema>;
export type UpdateClassInput = z.infer<typeof updateClassSchema>;
export type ListClassesQuery = z.infer<typeof listClassesQuerySchema>;
export type CreateClassSessionInput = z.infer<typeof createClassSessionSchema>;
export type UpdateClassSessionInput = z.infer<typeof updateClassSessionSchema>;
export type SessionCalendarQuery = z.infer<typeof sessionCalendarQuerySchema>;
export type BookClassSessionInput = z.infer<typeof bookClassSessionSchema>;
export type ListBookingsQuery = z.infer<typeof listBookingsQuerySchema>;
