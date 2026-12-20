import { MemberPaymentRequestStatus, PaymentMethod } from "@prisma/client";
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
import * as mpService from "./member-portal.service";
import { DEFAULT_WHATSAPP_PAYMENT_TEMPLATE, validateWhatsAppNumber } from "./member-portal.utils";
import { prisma } from "../../config/database";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";

const router = Router();

router.use(authenticate, requireOrganization);

// -----------------------------------------------------------------------------
// BRANCH-WISE MEMBER PORTAL QR MANAGEMENT
// -----------------------------------------------------------------------------

router.get(
  "/branches/:branchId/qr",
  requirePermission("branches.view"),
  validateRequest({ params: z.object({ branchId: z.string().uuid() }) }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const data = await mpService.getBranchPortalQr(req.auth!, String(req.params.branchId));
      return sendSuccess(res, "Branch Member Portal QR status retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/branches/:branchId/qr/generate",
  requireAnyPermission("branches.manage", "branches.view"),
  validateRequest({ params: z.object({ branchId: z.string().uuid() }) }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const data = await mpService.generateOrRegenerateBranchPortalQr(
        req.auth!,
        String(req.params.branchId),
        { regenerate: false, ipAddress: req.ip }
      );
      return sendSuccess(res, "Branch Member Portal QR generated", data, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/branches/:branchId/qr/regenerate",
  requireAnyPermission("branches.manage", "branches.view"),
  validateRequest({ params: z.object({ branchId: z.string().uuid() }) }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const data = await mpService.generateOrRegenerateBranchPortalQr(
        req.auth!,
        String(req.params.branchId),
        { regenerate: true, ipAddress: req.ip }
      );
      return sendSuccess(res, "Branch Member Portal QR regenerated (previous QR invalidated)", data);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// MEMBER PORTAL ACCOUNT RECOVERY (OWNER / STAFF)
// -----------------------------------------------------------------------------

router.post(
  "/members/:memberId/recover",
  requirePermission("members.manage"),
  validateRequest({ params: z.object({ memberId: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const result = await mpService.triggerMemberAccountRecovery(
        req.auth!,
        String(req.params.memberId),
        req.ip
      );
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// GYM OWNER WHATSAPP PAYMENT NUMBER & TEMPLATE SETTINGS
// -----------------------------------------------------------------------------

router.get(
  "/settings/whatsapp-payment",
  requirePermission("organizations.view"),
  async (req, res, next) => {
    try {
      const org = await prisma.organization.findFirst({
        where: { id: req.auth!.organizationId, deletedAt: null },
        select: {
          whatsappBusinessNumber: true,
          whatsappPaymentTemplate: true,
          whatsappConnection: { select: { displayPhoneNumber: true, status: true } },
        },
      });
      if (!org) throw new AppError("Organization not found", 404);
      return sendSuccess(res, "WhatsApp payment settings retrieved", {
        whatsappBusinessNumber: org.whatsappBusinessNumber ?? "",
        whatsappPaymentTemplate: org.whatsappPaymentTemplate ?? DEFAULT_WHATSAPP_PAYMENT_TEMPLATE,
        defaultTemplate: DEFAULT_WHATSAPP_PAYMENT_TEMPLATE,
        connectedCloudApiNumber:
          org.whatsappConnection?.status === "CONNECTED"
            ? org.whatsappConnection.displayPhoneNumber
            : null,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/settings/whatsapp-payment",
  requirePermission("organizations.manage"),
  validateRequest({
    body: z.object({
      whatsappBusinessNumber: z.string().trim().max(24),
      whatsappPaymentTemplate: z.string().trim().min(10).max(1500).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const normalized = req.body.whatsappBusinessNumber
        ? validateWhatsAppNumber(req.body.whatsappBusinessNumber)
        : null;
      if (req.body.whatsappBusinessNumber && !normalized) {
        throw new AppError("Enter a valid WhatsApp Business phone number with country code (e.g., 919876543210).", 400);
      }

      const updated = await prisma.organization.update({
        where: { id: req.auth!.organizationId },
        data: {
          whatsappBusinessNumber: normalized,
          ...(req.body.whatsappPaymentTemplate
            ? { whatsappPaymentTemplate: req.body.whatsappPaymentTemplate }
            : {}),
        },
        select: {
          whatsappBusinessNumber: true,
          whatsappPaymentTemplate: true,
        },
      });

      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: "WHATSAPP_PAYMENT_SETTINGS_UPDATED",
        targetType: "Organization",
        targetId: req.auth!.organizationId,
        ipAddress: req.ip,
      });

      return sendSuccess(res, "WhatsApp payment settings saved", updated);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// WHATSAPP PAYMENT REQUESTS & VERIFICATION
// -----------------------------------------------------------------------------

router.get(
  "/payment-requests",
  requirePermission("payments.view"),
  validateRequest({
    query: z.object({
      branchId: z.string().uuid().optional(),
      status: z.nativeEnum(MemberPaymentRequestStatus).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const q = req.query as { branchId?: string; status?: MemberPaymentRequestStatus };
      const items = await mpService.listOwnerPaymentRequests(req.auth!, q);
      return sendSuccess(res, "WhatsApp payment requests retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/payment-requests/:requestId/verify",
  requirePermission("payments.manage"),
  validateRequest({
    params: z.object({ requestId: z.string().uuid() }),
    body: z.object({
      method: z.nativeEnum(PaymentMethod).default("UPI"),
      referenceId: z.string().trim().max(120).optional(),
      notes: z.string().trim().max(500).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.verifyOwnerPaymentRequest(
        req.auth!,
        String(req.params.requestId),
        {
          method: req.body.method,
          referenceId: req.body.referenceId,
          notes: req.body.notes,
          ipAddress: req.ip,
        }
      );
      return sendSuccess(res, "Payment verified and receipt generated", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/payment-requests/:requestId/reject",
  requirePermission("payments.manage"),
  validateRequest({
    params: z.object({ requestId: z.string().uuid() }),
    body: z.object({
      notes: z.string().trim().max(500).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.rejectOwnerPaymentRequest(
        req.auth!,
        String(req.params.requestId),
        req.body.notes,
        req.ip
      );
      return sendSuccess(res, "Payment request rejected", result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
