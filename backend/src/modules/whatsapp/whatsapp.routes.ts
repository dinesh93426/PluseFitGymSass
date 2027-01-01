import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
  requirePermission,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import { whatsappSendRateLimiter } from "../../middleware/rateLimiter";
import * as waService from "./whatsapp.service";
import * as automationsService from "../automations/automations.service";
import {
  confirmPhoneVerificationSchema,
  connectWhatsAppSchema,
  createWhatsAppCampaignSchema,
  listWhatsAppCampaignsQuerySchema,
  embeddedSignupSchema,
  createWhatsAppTemplateSchema,
  ListWhatsAppMessagesQuery,
  listWhatsAppMessagesQuerySchema,
  ListWhatsAppTemplatesQuery,
  listWhatsAppTemplatesQuerySchema,
  requestPhoneVerificationSchema,
  sendTestWhatsAppMessageSchema,
  sendWhatsAppMessageSchema,
  toggleCentralizedScheduleSchema,
  updateWhatsAppTemplateSchema,
  uploadWhatsAppMediaSchema,
  upsertWhatsAppConsentSchema,
} from "./whatsapp.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization, requireFeature("whatsappAutomation"));

router.get(
  "/centralized/overview",
  requirePermission("whatsapp.view"),
  async (req, res, next) => {
    try {
      const [connection, wallet, schedules, stats, recentMessages, consentSummary] = await Promise.all([
        waService.getWhatsAppConnection(req.auth!),
        waService.getWhatsAppWallet(req.auth!),
        automationsService.getCentralizedScheduleStates(req.auth!),
        waService.getWhatsAppMessageStats(req.auth!),
        waService.listWhatsAppMessages(req.auth!, { page: 1, limit: 25 }),
        waService.getWhatsAppConsentSummary(req.auth!.organizationId, req.auth!),
      ]);

      const exhausted = wallet.wallet.balanceCredits <= 0 || wallet.wallet.autoPaused;
      return sendSuccess(res, "Centralized WhatsApp automation overview retrieved", {
        service: {
          mode: connection.mode,
          managedBy: connection.managedBy,
          connected: connection.connected,
          senderDisplayName: connection.senderDisplayName,
          status: wallet.wallet.adminSuspended
            ? "SUSPENDED"
            : exhausted
              ? "EXHAUSTED"
              : connection.connected
                ? "ACTIVE"
                : "UNCONFIGURED",
          exhaustedMessage: exhausted
            ? "Your WhatsApp credits have been exhausted. Contact VYQORA Admin to recharge."
            : null,
        },
        wallet: {
          availableCredits: wallet.wallet.balanceCredits,
          totalAllocatedCredits: wallet.wallet.totalCredited,
          usedCredits: wallet.wallet.totalDebited,
          utilityCostCredits: wallet.wallet.utilityCostCredits,
          marketingCostCredits: wallet.wallet.marketingCostCredits,
          authCostCredits: wallet.wallet.authCostCredits,
          autoPaused: wallet.wallet.autoPaused,
          adminSuspended: wallet.wallet.adminSuspended,
          pauseReason: wallet.wallet.pauseReason,
          lowBalanceThreshold: wallet.wallet.lowBalanceThreshold,
          isLowBalance: wallet.wallet.isLowBalance,
          recentTransactions: wallet.recentTransactions,
        },
        schedules,
        stats,
        recentMessages: recentMessages.items,
        consentSummary,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/centralized/schedules/toggle",
  requirePermission("automations.activate"),
  validateRequest({ body: toggleCentralizedScheduleSchema }),
  async (req, res, next) => {
    try {
      const result = await automationsService.toggleCentralizedSchedule(
        req.auth!,
        req.body,
        req.ip
      );
      return sendSuccess(res, "WhatsApp automation schedule updated", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/embedded-signup",
  requirePermission("whatsapp.connect"),
  validateRequest({ body: embeddedSignupSchema }),
  async (req, res, next) => {
    try {
      const conn = await waService.connectWhatsAppWithEmbeddedSignup(req.auth!, req.body, req.ip);
      return sendSuccess(res, "WhatsApp Business account connected", conn, 201);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// CONNECTION MANAGEMENT
// -----------------------------------------------------------------------------

router.post(
  "/connect",
  requirePermission("whatsapp.connect"),
  validateRequest({ body: connectWhatsAppSchema }),
  async (req, res, next) => {
    try {
      const conn = await waService.connectWhatsAppAccount(req.auth!, req.body, req.ip);
      return sendSuccess(res, "WhatsApp Business account connected", conn, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/connection",
  requirePermission("whatsapp.view"),
  async (req, res, next) => {
    try {
      const state = await waService.getWhatsAppConnection(req.auth!);
      return sendSuccess(res, "WhatsApp Business connection retrieved", state);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/disconnect",
  requirePermission("whatsapp.disconnect"),
  async (req, res, next) => {
    try {
      const conn = await waService.disconnectWhatsAppAccount(req.auth!, req.ip);
      return sendSuccess(res, "WhatsApp Business account disconnected", conn);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/test-connection",
  requirePermission("whatsapp.connect"),
  async (req, res, next) => {
    try {
      const result = await waService.testWhatsAppConnection(req.auth!, req.ip);
      return sendSuccess(res, "WhatsApp connection verified", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/phone-numbers",
  requirePermission("whatsapp.view"),
  async (req, res, next) => {
    try {
      const data = await waService.listWhatsAppPhoneNumbers(req.auth!);
      return sendSuccess(res, "WhatsApp Business phone numbers retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/verify-phone/request",
  requirePermission("whatsapp.connect"),
  validateRequest({ body: requestPhoneVerificationSchema }),
  async (req, res, next) => {
    try {
      const data = await waService.requestPhoneVerification(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Verification code requested from Meta", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/verify-phone/confirm",
  requirePermission("whatsapp.connect"),
  validateRequest({ body: confirmPhoneVerificationSchema }),
  async (req, res, next) => {
    try {
      const data = await waService.confirmPhoneVerification(req.auth!, req.body, req.ip);
      return sendSuccess(res, "WhatsApp Business phone number verified", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/wallet",
  requirePermission("whatsapp.view"),
  async (req, res, next) => {
    try {
      const data = await waService.getWhatsAppWallet(req.auth!);
      return sendSuccess(res, "WhatsApp credit wallet retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/wallet/transactions",
  requirePermission("whatsapp.view"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1) || 1);
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 20) || 20));
      const data = await waService.listWhatsAppWalletTransactions(req.auth!, { page, limit });
      return sendSuccess(res, "WhatsApp wallet transactions retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// CONSENT MANAGEMENT
// -----------------------------------------------------------------------------

router.post(
  "/consent",
  requirePermission("whatsapp.send"),
  validateRequest({ body: upsertWhatsAppConsentSchema }),
  async (req, res, next) => {
    try {
      const consent = await waService.upsertWhatsAppConsent(req.auth!, req.body, req.ip);
      return sendSuccess(res, "WhatsApp consent updated", consent);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/consent/sync-members",
  requirePermission("whatsapp.send"),
  async (req, res, next) => {
    try {
      const result = await waService.syncMemberWhatsAppConsents(req.auth!, req.ip);
      return sendSuccess(res, "Member WhatsApp consents synchronized", result);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// MESSAGES (static routes before /:id)
// -----------------------------------------------------------------------------

router.post(
  "/test-message",
  whatsappSendRateLimiter,
  requirePermission("whatsapp.send"),
  validateRequest({ body: sendTestWhatsAppMessageSchema }),
  async (req, res, next) => {
    try {
      const result = await waService.sendTestWhatsAppMessage(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Test WhatsApp message sent via Meta Cloud API", result, 200);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/messages/send",
  whatsappSendRateLimiter,
  requirePermission("whatsapp.send"),
  validateRequest({ body: sendWhatsAppMessageSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const headerIdem = req.header("idempotency-key");
      const bodyPayload = {
        ...req.body,
        ...(headerIdem && !req.body.idempotencyKey ? { idempotencyKey: headerIdem } : {}),
      };
      const result = await waService.queueWhatsAppMessage(req.auth!, bodyPayload, req.ip);
      return sendSuccess(
        res,
        result.idempotentReplay ? "Idempotent WhatsApp message replay" : "WhatsApp message queued",
        result,
        result.idempotentReplay ? 200 : 202
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/media/upload",
  whatsappSendRateLimiter,
  requirePermission("whatsapp.send"),
  validateRequest({ body: uploadWhatsAppMediaSchema }),
  async (req, res, next) => {
    try {
      const result = await waService.uploadWhatsAppOfferMedia(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Offer image uploaded to WhatsApp Cloud media", result, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/campaigns",
  whatsappSendRateLimiter,
  requirePermission("whatsapp.send"),
  validateRequest({ body: createWhatsAppCampaignSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const body = {
        ...req.body,
        idempotencyKey: req.header("idempotency-key") ?? req.body.idempotencyKey,
      };
      const result = await waService.createWhatsAppCampaign(req.auth!, body, req.ip);
      return sendSuccess(res, result.idempotentReplay ? "Campaign already created" : "Campaign queued", result, result.idempotentReplay ? 200 : 202);
    } catch (err) {
      next(err);
    }
  }
);

const campaignIdParamSchema = z.object({ id: z.string().uuid() });

router.post(
  "/campaigns/:id/retry-failed",
  whatsappSendRateLimiter,
  requirePermission("whatsapp.send"),
  validateRequest({ params: campaignIdParamSchema }),
  async (req, res, next) => {
    try {
      const result = await waService.retryFailedCampaignMessages(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Campaign retry completed", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/campaigns",
  requirePermission("whatsapp.view"),
  validateRequest({ query: listWhatsAppCampaignsQuerySchema }),
  async (req, res, next) => {
    try {
      const campaigns = await waService.listWhatsAppCampaigns(
        req.auth!,
        req.query as unknown as { status?: "DRAFT" | "SCHEDULED" | "RUNNING" | "COMPLETED" | "PAUSED" | "FAILED"; page: number; limit: number }
      );
      return sendSuccess(res, "WhatsApp campaigns retrieved", campaigns);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/messages/stats",
  requirePermission("whatsapp.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await waService.getWhatsAppMessageStats(req.auth!, branchId);
      return sendSuccess(res, "WhatsApp message statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/messages",
  requirePermission("whatsapp.view"),
  validateRequest({ query: listWhatsAppMessagesQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListWhatsAppMessagesQuery;
      const result = await waService.listWhatsAppMessages(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "WhatsApp messages retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/messages/:id",
  requirePermission("whatsapp.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const msg = await waService.getWhatsAppMessageById(req.auth!, String(req.params.id));
      return sendSuccess(res, "WhatsApp message details retrieved", msg);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// TEMPLATES (static /sync before /:id)
// -----------------------------------------------------------------------------

router.post(
  "/templates",
  requireAnyPermission("whatsapp.templates.manage", "whatsapp.manage"),
  validateRequest({ body: createWhatsAppTemplateSchema }),
  async (req, res, next) => {
    try {
      const tpl = await waService.createWhatsAppTemplate(req.auth!, req.body, req.ip);
      return sendSuccess(res, "WhatsApp template created", tpl, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/templates/sync",
  requireAnyPermission("whatsapp.templates.manage", "whatsapp.manage"),
  async (req, res, next) => {
    try {
      const result = await waService.syncWhatsAppTemplatesFromProvider(req.auth!, req.ip);
      return sendSuccess(res, "WhatsApp templates synchronized from Meta", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/templates",
  requirePermission("whatsapp.view"),
  validateRequest({ query: listWhatsAppTemplatesQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListWhatsAppTemplatesQuery;
      const templates = await waService.listWhatsAppTemplates(req.auth!, query);
      return sendSuccess(res, "WhatsApp templates retrieved", templates);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/templates/:id",
  requirePermission("whatsapp.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const tpl = await waService.getWhatsAppTemplateById(req.auth!, String(req.params.id));
      return sendSuccess(res, "WhatsApp template retrieved", tpl);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/templates/:id",
  requireAnyPermission("whatsapp.templates.manage", "whatsapp.manage"),
  validateRequest({ params: idParamSchema, body: updateWhatsAppTemplateSchema }),
  async (req, res, next) => {
    try {
      const tpl = await waService.updateWhatsAppTemplate(
        req.auth!,
        String(req.params.id),
        req.body
      );
      return sendSuccess(res, "WhatsApp template updated", tpl);
    } catch (err) {
      next(err);
    }
  }
);

export const whatsappDirectApiRouter = Router();
whatsappDirectApiRouter.use(authenticate, requireOrganization, requireFeature("whatsappAutomation"));

whatsappDirectApiRouter.get(
  "/status",
  requirePermission("whatsapp.view"),
  async (req, res, next) => {
    try {
      const state = await waService.getWhatsAppConnection(req.auth!);
      return sendSuccess(res, "WhatsApp Business connection status retrieved", state);
    } catch (err) {
      next(err);
    }
  }
);

whatsappDirectApiRouter.get(
  "/templates",
  requirePermission("whatsapp.view"),
  validateRequest({ query: listWhatsAppTemplatesQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListWhatsAppTemplatesQuery;
      const templates = await waService.listWhatsAppTemplates(req.auth!, query);
      return sendSuccess(res, "WhatsApp templates retrieved", templates);
    } catch (err) {
      next(err);
    }
  }
);

whatsappDirectApiRouter.post(
  "/send",
  whatsappSendRateLimiter,
  requirePermission("whatsapp.send"),
  async (req, res, next) => {
    try {
      const body = (req.body as Record<string, unknown>) ?? {};
      if (body.memberId || body.leadId) {
        const parsed = sendWhatsAppMessageSchema.parse(body);
        const result = await waService.queueWhatsAppMessage(req.auth!, parsed, req.ip);
        return sendSuccess(res, "WhatsApp message queued", result, 202);
      }
      const parsedTest = sendTestWhatsAppMessageSchema.parse(body);
      const result = await waService.sendTestWhatsAppMessage(req.auth!, parsedTest, req.ip);
      return sendSuccess(res, "WhatsApp message sent via Meta Cloud API", result, 200);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
