import { Request, Router } from "express";
import {
  processMetaWhatsAppWebhook,
  verifyWhatsAppWebhookChallenge,
} from "./whatsapp.service";

const router = Router();

/**
 * Meta WhatsApp Business Cloud API webhook verification challenge.
 * GET /api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=...&hub.challenge=...
 */
router.get("/whatsapp", (req, res, next) => {
  try {
    const challenge = verifyWhatsAppWebhookChallenge(req.query as Record<string, unknown>);
    return res.status(200).type("text/plain").send(challenge);
  } catch (err) {
    next(err);
  }
});

/**
 * Meta WhatsApp webhook receiver with HMAC-SHA256 signature verification & idempotency.
 * POST /api/v1/webhooks/whatsapp
 */
router.post("/whatsapp", async (req, res, next) => {
  try {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signatureHeader = req.header("x-hub-signature-256");
    const result = await processMetaWhatsAppWebhook({
      rawBody,
      signatureHeader,
      payload: (req.body as Record<string, unknown>) ?? {},
    });
    return res.status(200).json({
      success: true,
      message: result.deduplicated ? "Webhook event already processed" : "Webhook processed",
      data: result,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
