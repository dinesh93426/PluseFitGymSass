import { Router } from "express";
import { z } from "zod";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import * as crmService from "./crm.service";
import { cancelTrialSchema, completeTrialSchema, updateTrialSchema } from "./crm.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization, requireFeature("crm"));

router.patch(
  "/:id",
  requirePermission("trials.manage"),
  validateRequest({ params: idParamSchema, body: updateTrialSchema }),
  async (req, res, next) => {
    try {
      const updated = await crmService.updateTrial(req.auth!, String(req.params.id), req.body);
      return sendSuccess(res, "Trial session updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/complete",
  requirePermission("trials.manage"),
  validateRequest({ params: idParamSchema, body: completeTrialSchema }),
  async (req, res, next) => {
    try {
      const completed = await crmService.completeTrial(req.auth!, String(req.params.id), req.body);
      return sendSuccess(res, "Trial session completed", completed);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/cancel",
  requirePermission("trials.manage"),
  validateRequest({ params: idParamSchema, body: cancelTrialSchema }),
  async (req, res, next) => {
    try {
      const cancelled = await crmService.cancelTrial(
        req.auth!,
        String(req.params.id),
        req.body.reason
      );
      return sendSuccess(res, "Trial session cancelled", cancelled);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
