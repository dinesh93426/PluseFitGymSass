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
import * as paymentsService from "./payments.service";
import {
  createPaymentSchema,
  createRefundSchema,
  ListPaymentsQuery,
  listPaymentsQuerySchema,
} from "./payments.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get(
  "/stats",
  requirePermission("payments.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId =
        typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await paymentsService.getPaymentStats(req.auth!, branchId);
      return sendSuccess(res, "Payment statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requireAnyPermission("payments.create", "payments.manage"),
  validateRequest({ body: createPaymentSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const headerKey = req.header("Idempotency-Key") ?? undefined;
      const result = await paymentsService.createPayment(
        req.auth!,
        req.body,
        headerKey,
        req.ip
      );
      return sendSuccess(
        res,
        result.idempotentReplay
          ? "Payment retrieved (idempotent replay)"
          : result.pendingGatewayVerification
            ? "Online payment recorded as PENDING awaiting gateway webhook verification"
            : "Payment recorded successfully",
        result.payment,
        result.idempotentReplay ? 200 : 201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("payments.view"),
  validateRequest({ query: listPaymentsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListPaymentsQuery;
      const result = await paymentsService.listPayments(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Payments retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requirePermission("payments.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const payment = await paymentsService.getPaymentById(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Payment retrieved", payment);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/refund",
  requireAnyPermission("payments.refund", "payments.manage"),
  validateRequest({ params: idParamSchema, body: createRefundSchema }),
  async (req, res, next) => {
    try {
      const headerKey = req.header("Idempotency-Key") ?? undefined;
      const result = await paymentsService.createRefund(
        req.auth!,
        String(req.params.id),
        req.body,
        headerKey,
        req.ip
      );
      return sendSuccess(
        res,
        result.idempotentReplay
          ? "Refund retrieved (idempotent replay)"
          : "Refund recorded successfully",
        result,
        result.idempotentReplay ? 200 : 201
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
