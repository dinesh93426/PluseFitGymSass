import { AttendanceMethod, AttendanceStatus } from "@prisma/client";
import { z } from "zod";

const optionalIsoDateSchema = z
  .string()
  .trim()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid date format" })
  .optional();

export const checkInSchema = z
  .object({
    memberId: z.string().uuid().optional(),
    memberCode: z.string().trim().min(2).max(40).optional(),
    branchId: z.string().uuid().optional(),
    method: z.nativeEnum(AttendanceMethod).default("MANUAL"),
    deviceLabel: z.string().trim().max(120).nullable().optional(),
    overrideUsed: z.boolean().default(false),
    manualReason: z.string().trim().min(2).max(500).optional(),
    notes: z.string().trim().max(1000).nullable().optional(),
    checkInTime: optionalIsoDateSchema,
  })
  .refine((d) => Boolean(d.memberId || d.memberCode), {
    message: "Either memberId or memberCode is required",
    path: ["memberId"],
  })
  .refine(
    (d) => (d.method !== "MANUAL" && d.method !== "MANUAL_DESK") || Boolean(d.manualReason),
    {
      message: "manualReason is required for manual check-in",
      path: ["manualReason"],
    }
  );

export const checkOutSchema = z
  .object({
    memberId: z.string().uuid().optional(),
    attendanceId: z.string().uuid().optional(),
    method: z.nativeEnum(AttendanceMethod).default("MANUAL"),
    checkOutTime: optionalIsoDateSchema,
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .refine((d) => Boolean(d.memberId || d.attendanceId), {
    message: "Either memberId or attendanceId is required",
    path: ["memberId"],
  });

export const qrGenerateSchema = z.object({
  memberId: z.string().uuid(),
  branchId: z.string().uuid().nullable().optional(),
  expiresInDays: z.coerce.number().int().min(1).max(3650).optional(),
});

export const qrVerifySchema = z.object({
  qrToken: z.string().trim().min(12).max(512),
  branchId: z.string().uuid().optional(),
  deviceLabel: z.string().trim().max(120).nullable().optional(),
  overrideUsed: z.boolean().default(false),
});

export const qrRevokeSchema = z
  .object({
    memberId: z.string().uuid().optional(),
    credentialId: z.string().uuid().optional(),
    reason: z.string().trim().min(2).max(300).default("Revoked by staff"),
  })
  .refine((d) => Boolean(d.memberId || d.credentialId), {
    message: "Either memberId or credentialId is required",
    path: ["memberId"],
  });

export const listAttendanceQuerySchema = z.object({
  memberId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  method: z.nativeEnum(AttendanceMethod).optional(),
  status: z.nativeEnum(AttendanceStatus).optional(),
  dateFrom: optionalIsoDateSchema,
  dateTo: optionalIsoDateSchema,
  q: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  sortBy: z
    .enum(["checkInTime", "checkOutTime", "attendanceDate", "durationMinutes", "status"])
    .default("checkInTime"),
  sortOrder: z.enum(["asc", "desc"]).default("desc"),
});

export const attendanceDashboardQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  dateFrom: optionalIsoDateSchema,
  dateTo: optionalIsoDateSchema,
});

export const updateAttendanceSchema = z.object({
  branchId: z.string().uuid().optional(),
  checkInTime: optionalIsoDateSchema,
  checkOutTime: z
    .union([z.string().trim().refine((v) => !Number.isNaN(Date.parse(v))), z.null()])
    .optional(),
  method: z.nativeEnum(AttendanceMethod).optional(),
  checkOutMethod: z.nativeEnum(AttendanceMethod).nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  reason: z.string().trim().min(3).max(500),
});

export const cancelAttendanceSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const updateAttendanceSettingsSchema = z.object({
  gracePeriodDays: z.coerce.number().int().min(0).max(90).optional(),
  allowExpiredOverride: z.boolean().optional(),
  allowFrozenCheckIn: z.boolean().optional(),
  allowPendingPaymentCheckIn: z.boolean().optional(),
  enforceBranchMatch: z.boolean().optional(),
  requireBranchSpecificQr: z.boolean().optional(),
  autoCheckoutHours: z.coerce.number().int().min(1).max(48).optional(),
  maxOccupancyPerBranch: z.coerce.number().int().min(1).max(10000).optional(),
  lowAttendanceInactiveDays: z.coerce.number().int().min(3).max(180).optional(),
  declineDropPctThreshold: z.coerce.number().int().min(10).max(95).optional(),
  notifyOnCheckIn: z.boolean().optional(),
  notifyOnCheckOut: z.boolean().optional(),
  notifyOnRejectedCheckIn: z.boolean().optional(),
});

export type CheckInInput = z.infer<typeof checkInSchema>;
export type CheckOutInput = z.infer<typeof checkOutSchema>;
export type QrGenerateInput = z.infer<typeof qrGenerateSchema>;
export type QrVerifyInput = z.infer<typeof qrVerifySchema>;
export type QrRevokeInput = z.infer<typeof qrRevokeSchema>;
export type ListAttendanceQuery = z.infer<typeof listAttendanceQuerySchema>;
export type AttendanceDashboardQuery = z.infer<typeof attendanceDashboardQuerySchema>;
export type UpdateAttendanceInput = z.infer<typeof updateAttendanceSchema>;
export type UpdateAttendanceSettingsInput = z.infer<typeof updateAttendanceSettingsSchema>;
