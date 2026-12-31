import { NextFunction, Request, Response, Router } from "express";
import { enqueueBackgroundJob, QUEUE_NAMES } from "../../jobs/queue.manager";
import { env } from "../../config/env";
import {
  processMetaWhatsAppWebhook,
  verifyWhatsAppWebhookChallenge,
} from "./whatsapp.service";

function handleWebhookVerification(req: Request, res: Response, next: NextFunction) {
  try {
    const mode = String(req.query["hub.mode"] ?? "");
    const challenge = verifyWhatsAppWebhookChallenge(req.query as Record<string, unknown>);
    console.info("[WHATSAPP_WEBHOOK] Verification challenge succeeded", {
      path: req.originalUrl.split("?")[0],
      mode,
    });
    return res.status(200).type("text/plain").send(challenge);
  } catch (err) {
    console.warn("[WHATSAPP_WEBHOOK] Verification challenge rejected", {
      path: req.originalUrl.split("?")[0],
      reason: err instanceof Error ? err.message : "Forbidden",
    });
    next(err);
  }
}

async function handleWebhookEvent(req: Request, res: Response, next: NextFunction) {
  try {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signatureHeader = req.header("x-hub-signature-256");
    const result = await processMetaWhatsAppWebhook({
      rawBody,
      signatureHeader,
      payload: (req.body as Record<string, unknown>) ?? {},
    });

    // Queue lightweight async post-processing only when a dedicated Redis worker is explicitly active
    if (
      !result.deduplicated &&
      result.eventId &&
      env.isRedisConfigured &&
      process.env.DEDICATED_WORKER_ACTIVE === "true"
    ) {
      void enqueueBackgroundJob({
        queueName: QUEUE_NAMES.WHATSAPP_DELIVERY,
        jobName: "whatsapp-webhook-followup",
        dedupKey: `wa-hook:${result.eventId}`,
        payload: {
          webhookEventId: result.eventId,
          processedStatuses: result.processedStatuses ?? 0,
          processedInbound: result.processedInbound ?? 0,
        },
        maxAttempts: 2,
      }).catch(() => undefined);
    }

    return res.status(200).json({
      success: true,
      message: result.deduplicated ? "Webhook event already processed" : "Webhook processed",
      data: result,
    });
  } catch (err) {
    console.warn("[WHATSAPP_WEBHOOK] Event rejected", {
      path: req.originalUrl.split("?")[0],
      reason: err instanceof Error ? err.message : "Invalid webhook request",
    });
    next(err);
  }
}

const router = Router();

/**
 * Legacy v1 route: GET/POST /api/v1/webhooks/whatsapp
 */
router.get("/whatsapp", handleWebhookVerification);
router.post("/whatsapp", handleWebhookEvent);

/**
 * Direct Meta Production Callback route: GET/POST /api/whatsapp/webhook
 */
export const whatsappWebhookDirectRouter = Router();
whatsappWebhookDirectRouter.get("/webhook", handleWebhookVerification);
whatsappWebhookDirectRouter.post("/webhook", handleWebhookEvent);

export default router;
