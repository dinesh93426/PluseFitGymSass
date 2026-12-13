import {
  AutomationAudience,
  AutomationStatus,
  AutomationTriggerEvent,
} from "@prisma/client";
import { z } from "zod";

export const automationConditionsSchema = z
  .object({
    minOverdueAmountInr: z.coerce.number().min(0).max(1000000).optional(),
    membershipStatus: z.enum(["ACTIVE", "EXPIRING_SOON", "EXPIRED", "PENDING_PAYMENT"]).optional(),
    leadSources: z.array(z.string().trim().min(1).max(40)).max(15).optional(),
    leadStages: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    inactiveDaysMin: z.coerce.number().int().min(1).max(365).optional(),
    requireApprovedTemplate: z.boolean().default(true),
    requireMarketingOptIn: z.boolean().optional(),
    trialHoursBefore: z.coerce.number().min(0.25).max(168).optional(),
  })
  .strict()
  .default({ requireApprovedTemplate: true });

export const createAutomationSchema = z.object({
  branchId: z.string().uuid().nullable().optional(),
  templateId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(3, "Automation name required").max(160),
  description: z.string().trim().max(1000).nullable().optional(),
  triggerEvent: z.nativeEnum(AutomationTriggerEvent),
  targetAudience: z.nativeEnum(AutomationAudience).default("BOTH"),
  delayMinutes: z.coerce.number().int().min(0).max(43200).default(0),
  triggerOffsetDays: z.coerce.number().int().min(0).max(365).nullable().optional(),
  conditionsJson: automationConditionsSchema.optional(),
  activateImmediately: z.boolean().default(false),
});

export const updateAutomationSchema = z.object({
  branchId: z.string().uuid().nullable().optional(),
  templateId: z.string().uuid().nullable().optional(),
  name: z.string().trim().min(3).max(160).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  triggerEvent: z.nativeEnum(AutomationTriggerEvent).optional(),
  targetAudience: z.nativeEnum(AutomationAudience).optional(),
  delayMinutes: z.coerce.number().int().min(0).max(43200).optional(),
  triggerOffsetDays: z.coerce.number().int().min(0).max(365).nullable().optional(),
  conditionsJson: automationConditionsSchema.optional(),
});

export const listAutomationsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  triggerEvent: z.nativeEnum(AutomationTriggerEvent).optional(),
  status: z.nativeEnum(AutomationStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const runSweepSchema = z.object({
  sweepType: z
    .enum([
      "ALL",
      "MEMBERSHIP_EXPIRY",
      "PAYMENT_REMINDER",
      "BIRTHDAY",
      "LEAD_FOLLOWUP",
      "MEMBER_INACTIVE",
    ])
    .default("ALL"),
  branchId: z.string().uuid().optional(),
});

export const automationDashboardQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
});

export type AutomationConditions = z.infer<typeof automationConditionsSchema>;
export type CreateAutomationInput = z.infer<typeof createAutomationSchema>;
export type UpdateAutomationInput = z.infer<typeof updateAutomationSchema>;
export type ListAutomationsQuery = z.infer<typeof listAutomationsQuerySchema>;
export type RunSweepInput = z.infer<typeof runSweepSchema>;
export type AutomationDashboardQuery = z.infer<typeof automationDashboardQuerySchema>;
