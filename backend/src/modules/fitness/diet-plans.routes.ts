import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireOrganization,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import * as fitnessService from "./fitness.service";
import {
  assignDietPlanSchema,
  createDietPlanSchema,
  ListFitnessQuery,
  listFitnessQuerySchema,
  updateDietPlanSchema,
} from "./fitness.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization, requireFeature("workoutDiet"));

router.post(
  "/",
  requireAnyPermission("dietplans.manage", "fitness.manage"),
  validateRequest({ body: createDietPlanSchema }),
  async (req, res, next) => {
    try {
      const plan = await fitnessService.createDietPlan(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Diet plan created successfully", plan, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requireAnyPermission("dietplans.view", "fitness.view"),
  validateRequest({ query: listFitnessQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListFitnessQuery;
      const result = await fitnessService.listDietPlans(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Diet plans retrieved",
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
  requireAnyPermission("dietplans.view", "fitness.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const plan = await fitnessService.getDietPlanById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Diet plan details retrieved", plan);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAnyPermission("dietplans.manage", "fitness.manage"),
  validateRequest({ params: idParamSchema, body: updateDietPlanSchema }),
  async (req, res, next) => {
    try {
      const updated = await fitnessService.updateDietPlan(
        req.auth!,
        String(req.params.id),
        req.body
      );
      return sendSuccess(res, "Diet plan updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requireAnyPermission("dietplans.manage", "fitness.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const deleted = await fitnessService.deleteDietPlan(req.auth!, String(req.params.id), req.ip);
      return sendSuccess(res, "Diet plan deleted successfully", deleted);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/assign",
  requireAnyPermission("dietplans.manage", "fitness.manage"),
  validateRequest({ params: idParamSchema, body: assignDietPlanSchema }),
  async (req, res, next) => {
    try {
      const assignment = await fitnessService.assignDietPlanToMember(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Diet plan assigned to member", assignment, 201);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
