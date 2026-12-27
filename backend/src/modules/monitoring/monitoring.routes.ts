import crypto from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import { authenticate, requireAnyPermission, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { emailService, resolveEmailProvider } from "../../services/email.service";
import { executeCronSweeps, startAsyncCronSweeps } from "../../services/cron-sweeps.service";
import { runMembershipRenewalEmailSweep } from "../../services/renewal-email.service";
import { getMonitoringSummary, recordMonitoringError } from "../../services/monitoring.service";
import { sendSuccess } from "../../utils/apiResponse";
import { logger } from "../../utils/logger";

const router = Router();

const frontendErrorSchema = z.object({
  message: z.string().trim().min(1).max(500),
  route: z.string().trim().max(200).optional(),
  code: z.string().trim().max(80).optional(),
  component: z.string().trim().max(120).optional(),
});

const testEmailSchema = z.object({
  to: z.string().trim().email(),
});

router.post(
  "/frontend-error",
  validateRequest({ body: frontendErrorSchema }),
  (req, res) => {
    const body = req.body as z.infer<typeof frontendErrorSchema>;
    recordMonitoringError({
      source: "frontend",
      code: body.code ?? "FRONTEND_ERROR",
      message: body.message,
      path: body.route ?? "unknown",
      requestId: req.requestId ?? null,
    });
    logger.error("Frontend error reported", {
      requestId: req.requestId ?? null,
      route: body.route ?? "unknown",
      component: body.component ?? "unknown",
      code: body.code ?? "FRONTEND_ERROR",
      errorMessage: body.message,
    });
    return sendSuccess(res, "Frontend error recorded", { recorded: true }, 202);
  }
);

router.get(
  "/summary",
  authenticate,
  requireOrganization,
  requireAnyPermission("organizations.view", "analytics.view", "automations.view"),
  async (req, res, next) => {
    try {
      const summary = await getMonitoringSummary(req.auth!.organizationId);
      return sendSuccess(res, "Monitoring summary retrieved", summary);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/integrations-status",
  authenticate,
  requireOrganization,
  requireAnyPermission("organizations.view", "organizations.manage", "whatsapp.view"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const [waConn, emailSent24h, emailFailed24h, waFailed24h] = await Promise.all([
        prisma.whatsAppConnection.findUnique({
          where: { organizationId: orgId },
          select: {
            status: true,
            provider: true,
            displayPhoneNumber: true,
            verifiedBusinessName: true,
            lastTestedAt: true,
            lastSyncedAt: true,
            lastError: true,
          },
        }),
        prisma.emailDeliveryLog.count({
          where: { organizationId: orgId, status: "SENT", createdAt: { gte: since24h } },
        }),
        prisma.emailDeliveryLog.count({
          where: { organizationId: orgId, status: "FAILED", createdAt: { gte: since24h } },
        }),
        prisma.whatsAppMessage.count({
          where: { organizationId: orgId, status: "FAILED", updatedAt: { gte: since24h } },
        }),
      ]);

      const metaPlatformConfigured = Boolean(
        env.META_APP_SECRET &&
          !env.META_APP_SECRET.includes("REPLACE_WITH") &&
          env.META_WEBHOOK_VERIFY_TOKEN &&
          !env.META_WEBHOOK_VERIFY_TOKEN.includes("REPLACE_WITH")
      );

      return sendSuccess(res, "External integrations status retrieved", {
        whatsapp: {
          provider: env.WHATSAPP_PROVIDER,
          platformWebhookConfigured: metaPlatformConfigured,
          organizationStatus: waConn?.status ?? "DISCONNECTED",
          displayPhoneNumber: waConn?.displayPhoneNumber ?? null,
          verifiedName: waConn?.verifiedBusinessName ?? null,
          lastTestedAt: waConn?.lastTestedAt ?? null,
          lastSyncedAt: waConn?.lastSyncedAt ?? null,
          failedMessages24h: waFailed24h,
          errorMessage: waConn?.lastError ?? null,
        },
        email: {
          configured: emailService.isConfigured(),
          provider: resolveEmailProvider(),
          emailFrom: emailService.getFromAddress(),
          sent24h: emailSent24h,
          failed24h: emailFailed24h,
        },
        paymentGateway: {
          provider: "razorpay",
          status: "PENDING",
          liveTransactionsEnabled: false,
          note: "Online payment gateway (Razorpay) keys & webhook verification are pending configuration. Manual payment recording (Cash/UPI/Card/Bank) is active.",
        },
        aiProvider: {
          configured: env.isAiConfigured,
          provider: env.AI_PROVIDER,
          model: env.AI_MODEL,
          dailyTokenLimitPerOrg: env.AI_DAILY_TOKEN_LIMIT_PER_ORG,
          status: env.isAiConfigured ? "CONFIGURED" : "UNAVAILABLE_FALLBACK",
        },
        security: {
          cookieSecure: env.cookieSecure,
          cookieSameSite: env.COOKIE_SAME_SITE,
          encryptionKeyConfigured: env.encryptionKey.length >= 32,
          jwtSecretsStrong: env.jwtAccessSecret.length >= 32 && env.jwtRefreshSecret.length >= 32,
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/test-email",
  authenticate,
  requireOrganization,
  requirePermission("organizations.manage"),
  validateRequest({ body: testEmailSchema }),
  async (req, res, next) => {
    try {
      const { to } = req.body as z.infer<typeof testEmailSchema>;
      const result = await emailService.sendTransactionalEmail({
        to,
        subject: "VYQORA / PulseFit OS — Resend Test Email",
        kind: "TEST_EMAIL",
        organizationId: req.auth!.organizationId,
        text: "This is a test email from VYQORA confirming Resend delivery is working.",
        html: "<p>This is a test email from <strong>VYQORA</strong> confirming Resend delivery is working.</p>",
      });
      return sendSuccess(res, result.delivered ? "Test email sent" : "Test email failed", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/email-logs",
  authenticate,
  requireOrganization,
  async (req, res, next) => {
    try {
      const organizationId = req.auth!.organizationId;
      const [sentCount, failedCount, queuedCount, items] = await Promise.all([
        prisma.emailDeliveryLog.count({ where: { organizationId, status: "SENT" } }),
        prisma.emailDeliveryLog.count({ where: { organizationId, status: "FAILED" } }),
        prisma.emailDeliveryLog.count({ where: { organizationId, status: "QUEUED" } }),
        prisma.emailDeliveryLog.findMany({
          where: { organizationId },
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            memberId: true,
            membershipId: true,
            toEmail: true,
            kind: true,
            subject: true,
            status: true,
            providerMessageId: true,
            errorMessage: true,
            sentAt: true,
            createdAt: true,
          },
        }),
      ]);

      return sendSuccess(res, "Email notification history retrieved", {
        summary: {
          total: sentCount + failedCount + queuedCount,
          sent: sentCount,
          failed: failedCount,
          queued: queuedCount,
        },
        items,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/run-renewal-emails",
  authenticate,
  requireOrganization,
  requirePermission("organizations.manage"),
  async (req, res, next) => {
    try {
      const result = await runMembershipRenewalEmailSweep(req.auth!.organizationId);
      return sendSuccess(res, "Membership renewal email sweep completed", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/cron/sweeps",
  async (req, res, next) => {
    try {
      const configuredSecret = env.CRON_SECRET.trim();
      if (!configuredSecret) {
        return res.status(503).json({
          success: false,
          message: "CRON_SECRET is not configured on this server",
        });
      }
      const cronHeader = req.headers["x-cron-secret"];
      const authHeader = req.headers.authorization;
      const bearerSecret =
        typeof authHeader === "string" && authHeader.startsWith("Bearer ")
          ? authHeader.slice(7).trim()
          : "";
      const providedSecret =
        typeof cronHeader === "string" && cronHeader.trim() ? cronHeader.trim() : bearerSecret;
      const expectedBuf = Buffer.from(configuredSecret);
      const providedBuf = Buffer.from(providedSecret);
      if (
        expectedBuf.length !== providedBuf.length ||
        !crypto.timingSafeEqual(expectedBuf, providedBuf)
      ) {
        return res.status(401).json({
          success: false,
          message: "Invalid cron secret",
        });
      }

      const isAsync =
        req.query.async === "true" ||
        req.headers["x-cron-mode"] === "async";

      const result = isAsync
        ? await startAsyncCronSweeps()
        : await executeCronSweeps();
      if (result.skipped) {
        return res.status(409).json({
          success: false,
          message: result.reason ?? "Cron sweep already running",
          data: result,
        });
      }

      if (isAsync) {
        return sendSuccess(res, "Scheduled sweeps started asynchronously", result, 202);
      }

      return sendSuccess(res, "Scheduled sweeps completed", result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
