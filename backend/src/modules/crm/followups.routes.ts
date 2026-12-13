import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireBranchAccess,
  requireOrganization,
  requirePermission,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import * as crmService from "./crm.service";
import {
  cancelFollowUpSchema,
  completeFollowUpSchema,
  ListFollowUpsQuery,
  listFollowUpsQuerySchema,
  updateFollowUpSchema,
} from "./crm.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization, requireFeature("crm"));

router.get(
  "/upcoming",
  requirePermission("followups.view"),
  validateRequest({ query: listFollowUpsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListFollowUpsQuery;
      const result = await crmService.queryFollowUpsByWindow(
        req.auth!,
        "upcoming",
        query.branchId,
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Upcoming follow-ups retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/overdue",
  requirePermission("followups.view"),
  validateRequest({ query: listFollowUpsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListFollowUpsQuery;
      const result = await crmService.queryFollowUpsByWindow(
        req.auth!,
        "overdue",
        query.branchId,
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Overdue follow-ups retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/today",
  requirePermission("followups.view"),
  validateRequest({ query: listFollowUpsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListFollowUpsQuery;
      const result = await crmService.queryFollowUpsByWindow(
        req.auth!,
        "today",
        query.branchId,
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Today's follow-ups retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("followups.manage"),
  validateRequest({ params: idParamSchema, body: updateFollowUpSchema }),
  async (req, res, next) => {
    try {
      const updated = await crmService.updateFollowUp(req.auth!, String(req.params.id), req.body);
      return sendSuccess(res, "Follow-up updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/complete",
  requirePermission("followups.manage"),
  validateRequest({ params: idParamSchema, body: completeFollowUpSchema }),
  async (req, res, next) => {
    try {
      const completed = await crmService.completeFollowUp(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Follow-up marked as completed", completed);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/cancel",
  requirePermission("followups.manage"),
  validateRequest({ params: idParamSchema, body: cancelFollowUpSchema }),
  async (req, res, next) => {
    try {
      const cancelled = await crmService.cancelFollowUp(
        req.auth!,
        String(req.params.id),
        req.body.reason
      );
      return sendSuccess(res, "Follow-up cancelled", cancelled);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
