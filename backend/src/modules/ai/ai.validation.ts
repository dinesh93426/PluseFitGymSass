import { AiPriority, AiRecommendationStatus } from "@prisma/client";
import { z } from "zod";

export const aiChatSchema = z.object({
  conversationId: z.string().uuid().optional(),
  branchId: z.string().uuid().optional(),
  message: z.string().trim().min(2, "Question or message is required").max(2000),
});

export const aiScopeQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const listRecommendationsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  status: z.nativeEnum(AiRecommendationStatus).optional(),
  priority: z.nativeEnum(AiPriority).optional(),
  category: z.string().trim().max(60).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const triggerAiJobSchema = z.object({
  jobType: z
    .enum([
      "ALL",
      "DAILY_SUMMARY",
      "CHURN_RISK",
      "RENEWAL_RISK",
      "REVENUE_FORECAST",
      "LEAD_PRIORITY",
      "RECOMMENDATIONS",
    ])
    .default("ALL"),
  branchId: z.string().uuid().optional(),
});

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type AiScopeQuery = z.infer<typeof aiScopeQuerySchema>;
export type ListRecommendationsQuery = z.infer<typeof listRecommendationsQuerySchema>;
export type TriggerAiJobInput = z.infer<typeof triggerAiJobSchema>;
