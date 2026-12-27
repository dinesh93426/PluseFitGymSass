import { WhatsAppMessageStatus, WhatsAppWalletTransactionType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import {
  requirePlatformAdminPermission,
} from "../../middleware/platformAdminAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as waWalletService from "../whatsapp/whatsapp-wallet.service";

const router = Router();
const orgParamSchema = z.object({ organizationId: z.string().uuid() });

const overviewQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
});

const adjustCreditsSchema = z.object({
  action: z.enum(["ADD", "DEDUCT"]),
  creditKind: z.enum(["ALLOCATE", "BONUS", "DEDUCT"]).optional(),
  amountCredits: z.coerce.number().int().positive().max(10_000_000),
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: z.string().trim().min(4).max(120).optional(),
});

const suspendSchema = z.object({
  suspended: z.boolean(),
  reason: z.string().trim().min(3).max(500),
});

const messageLogsQuerySchema = z.object({
  organizationId: z.string().uuid().optional(),
  status: z.nativeEnum(WhatsAppMessageStatus).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

const transactionsQuerySchema = z.object({
  organizationId: z.string().uuid().optional(),
  type: z.nativeEnum(WhatsAppWalletTransactionType).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

router.get(
  "/overview",
  requirePlatformAdminPermission("credits.read"),
  validateRequest({ query: overviewQuerySchema }),
  async (req, res, next) => {
    try {
      const q = overviewQuerySchema.parse(req.query);
      const data = await waWalletService.adminGetWhatsAppOverview(q);
      return sendSuccess(res, "Platform WhatsApp & billing overview retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/wallets/:organizationId/credits",
  requirePlatformAdminPermission("credits.manage"),
  validateRequest({ params: orgParamSchema, body: adjustCreditsSchema }),
  async (req, res, next) => {
    try {
      const data = await waWalletService.adminAdjustWhatsAppCredits(
        req.platformAdmin!,
        String(req.params.organizationId),
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(res, "WhatsApp credit wallet updated", data, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/connections/:organizationId/suspension",
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({ params: orgParamSchema, body: suspendSchema }),
  async (req, res, next) => {
    try {
      const data = await waWalletService.adminToggleWhatsAppSuspension(
        req.platformAdmin!,
        String(req.params.organizationId),
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(
        res,
        req.body.suspended ? "WhatsApp automation suspended" : "WhatsApp automation resumed",
        data
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/messages",
  requirePlatformAdminPermission("organizations.read"),
  validateRequest({ query: messageLogsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = messageLogsQuerySchema.parse(req.query);
      const data = await waWalletService.adminListWhatsAppMessages(q);
      return sendSuccess(res, "Platform WhatsApp message logs retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/transactions",
  requirePlatformAdminPermission("credits.read"),
  validateRequest({ query: transactionsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = transactionsQuerySchema.parse(req.query);
      const data = await waWalletService.adminListWhatsAppTransactions(q);
      return sendSuccess(res, "Platform WhatsApp wallet transactions retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/centralized/test",
  requirePlatformAdminPermission("organizations.manage"),
  async (req, res, next) => {
    try {
      const data = await waWalletService.adminTestCentralizedWhatsApp(req.platformAdmin!, req.ip);
      return sendSuccess(res, "VYQORA centralized Meta WhatsApp connection verified", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/centralized/sync-templates",
  requirePlatformAdminPermission("organizations.manage"),
  async (req, res, next) => {
    try {
      const data = await waWalletService.adminSyncCentralizedTemplatesAllGyms(
        req.platformAdmin!,
        req.ip
      );
      return sendSuccess(res, "Centralized Meta templates synchronized across organizations", data);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
