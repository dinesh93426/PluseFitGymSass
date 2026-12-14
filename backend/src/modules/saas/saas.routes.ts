import { Prisma, SubscriptionCycle } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, authorize, requireOrganization } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import {
  cancelOrganizationSubscription,
  createSubscriptionCheckout,
  getOrganizationBilling,
  listPublicPlans,
  reactivateOrganizationSubscription,
} from "./saas.service";
import { buildSaasInvoicePdfBuffer } from "./saasInvoicePdf.utils";

const router = Router();

const checkoutSchema = z.object({
  planId: z.string().uuid(),
  cycle: z.nativeEnum(SubscriptionCycle),
  billingName: z.string().trim().min(2).max(120),
  billingEmail: z.string().trim().email(),
});

const cancelSchema = z.object({ reason: z.string().trim().max(500).optional() });

router.get("/plans", async (_req, res, next) => {
  try {
    return sendSuccess(res, "Subscription plans retrieved", await listPublicPlans());
  } catch (err) {
    next(err);
  }
});

router.post("/webhooks/razorpay", async (req, res, next) => {
  try {
    const signature = req.header("x-razorpay-signature");
    const eventId = req.header("x-razorpay-event-id");
    const rawBody = (req as typeof req & { rawBody?: Buffer }).rawBody;
    if (!signature || !eventId || !rawBody) {
      throw new AppError("Missing Razorpay webhook signature, event ID, or raw request body", 400);
    }

    const { processRazorpayWebhook } = await import("./saas.service.js");
    const result = await processRazorpayWebhook({ signature, eventId, rawBody });
    return sendSuccess(res, result.duplicate ? "Webhook event already processed" : "Webhook accepted", result);
  } catch (err) {
    next(err);
  }
});

router.use(authenticate, requireOrganization);

router.get("/me", async (req, res, next) => {
  try {
    return sendSuccess(res, "Subscription billing retrieved", await getOrganizationBilling(req.auth!.organizationId));
  } catch (err) {
    next(err);
  }
});

router.get(
  "/invoices/:id/pdf",
  authorize(SYSTEM_ROLE_SLUGS.GYM_OWNER),
  validateRequest({ params: z.object({ id: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const invoice = await prisma.saaSInvoice.findFirst({
        where: { id: req.params.id, organizationId: req.auth!.organizationId },
        include: {
          organization: { select: { name: true, legalName: true, gstin: true, email: true } },
          subscriptionPlan: { select: { name: true } },
          subscription: { select: { cycle: true } },
        },
      });
      if (!invoice) throw new AppError("FitBoat invoice not found", 404);
      const pdf = buildSaasInvoicePdfBuffer({
        invoiceNumber: invoice.invoiceNumber,
        status: invoice.status,
        organizationName: invoice.organization.name,
        legalName: invoice.organization.legalName,
        gstin: invoice.organization.gstin,
        email: invoice.organization.email,
        planName: invoice.subscriptionPlan.name,
        cycle: invoice.subscription.cycle,
        currency: invoice.currency,
        subtotalPaise: invoice.subtotalPaise,
        taxPaise: invoice.taxPaise,
        totalPaise: invoice.totalPaise,
        periodStart: invoice.periodStart,
        periodEnd: invoice.periodEnd,
        createdAt: invoice.createdAt,
        paidAt: invoice.paidAt,
      });
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${invoice.invoiceNumber}.pdf"`);
      return res.status(200).send(pdf);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/checkout",
  authorize(SYSTEM_ROLE_SLUGS.GYM_OWNER),
  validateRequest({ body: checkoutSchema }),
  async (req, res, next) => {
    try {
      const result = await createSubscriptionCheckout({
        ...req.body,
        organizationId: req.auth!.organizationId,
        userId: req.auth!.userId,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Recurring checkout created by payment provider", result, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/cancel",
  authorize(SYSTEM_ROLE_SLUGS.GYM_OWNER),
  validateRequest({ body: cancelSchema }),
  async (req, res, next) => {
    try {
      const result = await cancelOrganizationSubscription({
        organizationId: req.auth!.organizationId,
        userId: req.auth!.userId,
        reason: req.body.reason,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Cancellation scheduled for the end of the billing period", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/reactivate",
  authorize(SYSTEM_ROLE_SLUGS.GYM_OWNER),
  async (req, res, next) => {
    try {
      const result = await reactivateOrganizationSubscription({
        organizationId: req.auth!.organizationId,
        userId: req.auth!.userId,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Subscription reactivated", result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
