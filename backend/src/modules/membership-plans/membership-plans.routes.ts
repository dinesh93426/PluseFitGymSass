import { Router } from "express";
import { z } from "zod";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as plansService from "./membership-plans.service";
import {
  createMembershipPlanSchema,
  ListMembershipPlansQuery,
  listMembershipPlansQuerySchema,
  updateMembershipPlanSchema,
} from "./membership-plans.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.post(
  "/",
  requirePermission("membership_plans.manage"),
  validateRequest({ body: createMembershipPlanSchema }),
  async (req, res, next) => {
    try {
      const created = await plansService.createMembershipPlan(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Membership plan created successfully", created, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("memberships.view"),
  validateRequest({ query: listMembershipPlansQuerySchema }),
  async (req, res, next) => {
    try {
      const result = await plansService.listMembershipPlans(
        req.auth!,
        req.query as unknown as ListMembershipPlansQuery
      );
      return res.status(200).json({
        success: true,
        message: "Membership plans retrieved",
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
  requirePermission("memberships.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const plan = await plansService.getMembershipPlanById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Membership plan retrieved", plan);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("membership_plans.manage"),
  validateRequest({ params: idParamSchema, body: updateMembershipPlanSchema }),
  async (req, res, next) => {
    try {
      const updated = await plansService.updateMembershipPlan(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Membership plan updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requirePermission("membership_plans.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      await plansService.deleteMembershipPlan(req.auth!, String(req.params.id), req.ip);
      return sendSuccess(res, "Membership plan deleted successfully", {});
    } catch (err) {
      next(err);
    }
  }
);

export default router;
