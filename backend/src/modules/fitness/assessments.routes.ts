import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireOrganization,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as fitnessService from "./fitness.service";
import {
  createAssessmentSchema,
  ListFitnessQuery,
  listFitnessQuerySchema,
  updateAssessmentSchema,
} from "./fitness.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.post(
  "/",
  requireAnyPermission("assessments.create", "fitness.manage"),
  validateRequest({ body: createAssessmentSchema }),
  async (req, res, next) => {
    try {
      const assessment = await fitnessService.createFitnessAssessment(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Fitness assessment recorded", assessment, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requireAnyPermission("assessments.view", "fitness.view"),
  validateRequest({ query: listFitnessQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListFitnessQuery;
      const result = await fitnessService.listFitnessAssessments(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Fitness assessments retrieved",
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
  requireAnyPermission("assessments.view", "fitness.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const assessment = await fitnessService.getFitnessAssessmentById(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Fitness assessment retrieved", assessment);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAnyPermission("assessments.create", "fitness.manage"),
  validateRequest({ params: idParamSchema, body: updateAssessmentSchema }),
  async (req, res, next) => {
    try {
      const updated = await fitnessService.updateFitnessAssessment(
        req.auth!,
        String(req.params.id),
        req.body
      );
      return sendSuccess(res, "Fitness assessment updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
