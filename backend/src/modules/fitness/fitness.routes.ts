import { Router } from "express";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
} from "../../middleware/auth";
import { sendSuccess } from "../../utils/apiResponse";
import * as fitnessService from "./fitness.service";

const router = Router();

router.use(authenticate, requireOrganization);

router.get(
  "/dashboard",
  requireAnyPermission("fitness.view", "workouts.view", "assessments.view", "analytics.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const dash = await fitnessService.getFitnessDashboard(req.auth!, branchId);
      return sendSuccess(res, "Fitness dashboard retrieved", dash);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
