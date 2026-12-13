import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import {
  enqueueBackgroundJob,
  markJobCompleted,
  markJobFailedOrRetry,
  markJobProcessing,
  QUEUE_NAMES,
} from "../../jobs/queue.manager";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
} from "../../middleware/auth";
import { aiChatRateLimiter } from "../../middleware/rateLimiter";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import * as aiAssistantService from "./ai.assistant.service";
import * as aiInsightsService from "./ai.insights.service";
import {
  aiChatSchema,
  AiScopeQuery,
  aiScopeQuerySchema,
  ListRecommendationsQuery,
  listRecommendationsQuerySchema,
  TriggerAiJobInput,
  triggerAiJobSchema,
} from "./ai.validation";

const router = Router();

const branchOnlyQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
});

const conversationIdParamSchema = z.object({
  conversationId: z.string().uuid(),
});

const memberIdParamSchema = z.object({
  memberId: z.string().uuid(),
});

const leadIdParamSchema = z.object({
  leadId: z.string().uuid(),
});

const idParamSchema = z.object({
  id: z.string().uuid(),
});

router.use(authenticate, requireOrganization, requireFeature("aiAssistant"));

// -----------------------------------------------------------------------------
// 1. AI BUSINESS ASSISTANT CHAT
// -----------------------------------------------------------------------------

router.post(
  "/chat",
  requireAnyPermission("ai.chat"),
  aiChatRateLimiter,
  validateRequest({ body: aiChatSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const data = await aiAssistantService.chatWithAiAssistant(
        req.auth!,
        req.body,
        req.ip,
        req.header("idempotency-key")
      );
      return sendSuccess(res, "AI assistant response generated", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/chat/history",
  requireAnyPermission("ai.chat"),
  validateRequest({ query: aiScopeQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as AiScopeQuery;
      const data = await aiAssistantService.listAiConversations(req.auth!, q.page, q.limit);
      return sendSuccess(res, "AI conversation history retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/chat/:conversationId",
  requireAnyPermission("ai.chat"),
  validateRequest({ params: conversationIdParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiAssistantService.getAiConversationById(
        req.auth!,
        req.params.conversationId
      );
      return sendSuccess(res, "AI conversation retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/chat/:conversationId",
  requireAnyPermission("ai.chat"),
  validateRequest({ params: conversationIdParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiAssistantService.deleteAiConversation(
        req.auth!,
        req.params.conversationId
      );
      return sendSuccess(res, "AI conversation deleted", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 2. MEMBER CHURN PREDICTION
// -----------------------------------------------------------------------------

router.get(
  "/churn-risk",
  requireAnyPermission("ai.insights.view"),
  validateRequest({ query: aiScopeQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as AiScopeQuery;
      const data = await aiInsightsService.getChurnRiskList(req.auth!, q);
      return sendSuccess(res, "Churn risk list retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/churn-risk/summary",
  requireAnyPermission("ai.insights.view"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getChurnRiskSummary(req.auth!, q.branchId);
      return sendSuccess(res, "Churn risk summary retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/churn-risk/:memberId",
  requireAnyPermission("ai.insights.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.getMemberChurnRisk(req.auth!, req.params.memberId);
      return sendSuccess(res, "Member churn risk analysis retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 3. MEMBERSHIP RENEWAL INTELLIGENCE
// -----------------------------------------------------------------------------

router.get(
  "/renewal-insights",
  requireAnyPermission("ai.insights.view"),
  validateRequest({ query: aiScopeQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as AiScopeQuery;
      const data = await aiInsightsService.getRenewalInsightsList(req.auth!, q);
      return sendSuccess(res, "Renewal insights retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/renewal-insights/:memberId",
  requireAnyPermission("ai.insights.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.getMemberRenewalInsight(req.auth!, req.params.memberId);
      return sendSuccess(res, "Member renewal insight retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 4. REVENUE FORECASTING & ANOMALIES
// -----------------------------------------------------------------------------

router.get(
  "/revenue-forecast",
  requireAnyPermission("ai.forecasts.view", "ai.insights.view"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getRevenueForecastOverview(req.auth!, q.branchId);
      return sendSuccess(res, "Revenue forecast retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/revenue-forecast/monthly",
  requireAnyPermission("ai.forecasts.view", "ai.insights.view"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getMonthlyRevenueForecast(req.auth!, q.branchId);
      return sendSuccess(res, "Monthly revenue forecast retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/revenue-forecast/branch-comparison",
  requireAnyPermission("ai.forecasts.view", "ai.insights.view"),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.getBranchRevenueComparisonForecast(req.auth!);
      return sendSuccess(res, "Branch revenue forecast comparison retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 5. LEAD CONVERSION INTELLIGENCE
// -----------------------------------------------------------------------------

router.get(
  "/lead-insights",
  requireAnyPermission("ai.insights.view", "crm.analytics"),
  validateRequest({ query: aiScopeQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as AiScopeQuery;
      const data = await aiInsightsService.getLeadInsightsList(req.auth!, q);
      return sendSuccess(res, "Lead conversion insights retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/lead-conversion-summary",
  requireAnyPermission("ai.insights.view", "crm.analytics"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getLeadConversionSummary(req.auth!, q.branchId);
      return sendSuccess(res, "Lead conversion summary retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/lead-insights/:leadId",
  requireAnyPermission("ai.insights.view", "crm.analytics"),
  validateRequest({ params: leadIdParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.getLeadInsightById(req.auth!, req.params.leadId);
      return sendSuccess(res, "Lead insight retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 6. ATTENDANCE INTELLIGENCE
// -----------------------------------------------------------------------------

router.get(
  "/attendance-insights",
  requireAnyPermission("ai.insights.view", "attendance.analytics"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getAttendanceInsightsOverview(req.auth!, q.branchId);
      return sendSuccess(res, "Attendance insights retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/attendance-insights/inactive-members",
  requireAnyPermission("ai.insights.view", "attendance.analytics"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getInactiveMembersInsight(req.auth!, q.branchId);
      return sendSuccess(res, "Inactive member attendance insights retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/attendance-insights/peak-hours",
  requireAnyPermission("ai.insights.view", "attendance.analytics"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getPeakHoursInsight(req.auth!, q.branchId);
      return sendSuccess(res, "Peak attendance hour insights retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 7. BUSINESS HEALTH SCORE, DAILY SUMMARY & RECOMMENDATIONS
// -----------------------------------------------------------------------------

router.get(
  "/business-health",
  requireAnyPermission("ai.insights.view", "analytics.view"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getBusinessHealthScore(req.auth!, q.branchId);
      return sendSuccess(res, "Business health score calculated", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/daily-summary",
  requireAnyPermission("ai.insights.view", "analytics.view"),
  validateRequest({ query: branchOnlyQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as { branchId?: string };
      const data = await aiInsightsService.getDailyBusinessSummary(req.auth!, q.branchId);
      return sendSuccess(res, "Daily business summary generated", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/recommendations",
  requireAnyPermission("ai.recommendations.view", "ai.insights.view"),
  validateRequest({ query: listRecommendationsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as ListRecommendationsQuery;
      const data = await aiInsightsService.getRecommendations(req.auth!, q);
      return sendSuccess(res, "AI recommendations retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/recommendations/:id",
  requireAnyPermission("ai.recommendations.view", "ai.insights.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.getRecommendationById(req.auth!, req.params.id);
      return sendSuccess(res, "AI recommendation retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/recommendations/:id/complete",
  requireAnyPermission("ai.recommendations.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.updateRecommendationStatus(
        req.auth!,
        req.params.id,
        "COMPLETED",
        req.ip
      );
      return sendSuccess(res, "AI recommendation marked completed", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/recommendations/:id/dismiss",
  requireAnyPermission("ai.recommendations.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const data = await aiInsightsService.updateRecommendationStatus(
        req.auth!,
        req.params.id,
        "DISMISSED",
        req.ip
      );
      return sendSuccess(res, "AI recommendation dismissed", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// 8. SCHEDULED AI INSIGHT JOB TRIGGER (BULLMQ / INLINE FALLBACK)
// -----------------------------------------------------------------------------

router.post(
  "/jobs/trigger",
  requireAnyPermission("ai.recommendations.manage", "ai.insights.view"),
  validateRequest({ body: triggerAiJobSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const body = req.body as TriggerAiJobInput;
      const organizationId = req.auth!.organizationId;
      const dispatch = await enqueueBackgroundJob({
        queueName: QUEUE_NAMES.AI_INSIGHTS,
        jobName: `ai-${body.jobType.toLowerCase()}`,
        organizationId,
        payload: {
          organizationId,
          jobType: body.jobType,
          branchId: body.branchId,
        },
      });

      if (!env.isRedisConfigured) {
        try {
          await markJobProcessing(dispatch.jobRecordId);
          const outcomes = await aiInsightsService.runScheduledAiInsightJob({
            organizationId,
            jobType: body.jobType,
            branchId: body.branchId,
          });
          await markJobCompleted(dispatch.jobRecordId, outcomes);
          return sendSuccess(
            res,
            "AI insight background job executed inline (Redis queue not configured)",
            {
              ...dispatch,
              status: "COMPLETED",
              executedInline: true,
              outcomes,
            },
            202
          );
        } catch (err) {
          await markJobFailedOrRetry(
            dispatch.jobRecordId,
            err instanceof Error ? err.message : "AI insight job failed"
          );
          throw err;
        }
      }

      return sendSuccess(
        res,
        "AI insight job queued in BullMQ",
        {
          ...dispatch,
          executedInline: false,
        },
        202
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
