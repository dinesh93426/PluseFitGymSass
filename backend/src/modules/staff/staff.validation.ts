import { EmploymentStatus, EmploymentType, StaffDepartment } from "@prisma/client";
import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .min(8, "Valid phone number is required")
  .max(24)
  .regex(/^[+\d][\d\s-]{6,22}$/, "Valid phone number required");

export const createStaffSchema = z.object({
  branchId: z.string().uuid(),
  branchIds: z.array(z.string().uuid()).default([]),
  userId: z.string().uuid().nullable().optional(),
  employeeCode: z.string().trim().min(2).max(40).optional(),
  fullName: z.string().trim().min(2, "Full name is required").max(120),
  email: z.string().trim().email("Valid email required").transform((v) => v.toLowerCase()),
  phone: phoneSchema,
  address: z.string().trim().max(300).nullable().optional(),
  profileImageUrl: z.string().trim().url().nullable().optional(),
  designation: z.string().trim().min(2, "Job title is required").max(100),
  department: z.nativeEnum(StaffDepartment).default("OPERATIONS"),
  employmentType: z.nativeEnum(EmploymentType).default("FULL_TIME"),
  employmentStatus: z.nativeEnum(EmploymentStatus).default("ACTIVE"),
  joinDate: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid joinDate" })
    .optional(),
  baseSalaryInr: z.coerce.number().min(0).max(5000000).default(0),
  allowancesInr: z.coerce.number().min(0).max(1000000).default(0),
  salaryNotes: z.string().trim().max(500).nullable().optional(),
  emergencyContactName: z.string().trim().max(120).nullable().optional(),
  emergencyContactPhone: phoneSchema.nullable().optional(),
  emergencyContactRelation: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const updateStaffSchema = z.object({
  branchId: z.string().uuid().optional(),
  branchIds: z.array(z.string().uuid()).optional(),
  userId: z.string().uuid().nullable().optional(),
  fullName: z.string().trim().min(2).max(120).optional(),
  email: z.string().trim().email().transform((v) => v.toLowerCase()).optional(),
  phone: phoneSchema.optional(),
  address: z.string().trim().max(300).nullable().optional(),
  profileImageUrl: z.string().trim().url().nullable().optional(),
  designation: z.string().trim().min(2).max(100).optional(),
  department: z.nativeEnum(StaffDepartment).optional(),
  employmentType: z.nativeEnum(EmploymentType).optional(),
  employmentStatus: z.nativeEnum(EmploymentStatus).optional(),
  baseSalaryInr: z.coerce.number().min(0).max(5000000).optional(),
  allowancesInr: z.coerce.number().min(0).max(1000000).optional(),
  salaryNotes: z.string().trim().max(500).nullable().optional(),
  emergencyContactName: z.string().trim().max(120).nullable().optional(),
  emergencyContactPhone: phoneSchema.nullable().optional(),
  emergencyContactRelation: z.string().trim().max(60).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const deactivateStaffSchema = z.object({
  reason: z.string().trim().min(2).max(500).default("Deactivated by administrator"),
  employmentStatus: z
    .enum(["INACTIVE", "RESIGNED", "TERMINATED", "ON_LEAVE", "SUSPENDED"])
    .default("INACTIVE"),
});

export const listStaffQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  department: z.nativeEnum(StaffDepartment).optional(),
  employmentStatus: z.nativeEnum(EmploymentStatus).optional(),
  isActive: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export type CreateStaffInput = z.infer<typeof createStaffSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;
export type DeactivateStaffInput = z.infer<typeof deactivateStaffSchema>;
export type ListStaffQuery = z.infer<typeof listStaffQuerySchema>;
