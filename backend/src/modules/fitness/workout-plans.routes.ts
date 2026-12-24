import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireOrganization,
  requirePermission,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import * as fitnessService from "./fitness.service";
import { WORKOUT_LIBRARY_TEMPLATES } from "./workout-templates";
import {
  assignWorkoutPlanSchema,
  createExerciseSchema,
  createWorkoutPlanSchema,
  ListFitnessQuery,
  listFitnessQuerySchema,
  recordWorkoutProgressSchema,
  updateWorkoutPlanSchema,
} from "./fitness.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization, requireFeature("workoutDiet"));

router.post(
  "/exercises",
  requireAnyPermission("workouts.create", "fitness.manage"),
  validateRequest({ body: createExerciseSchema }),
  async (req, res, next) => {
    try {
      const exercise = await fitnessService.createExercise(req.auth!, req.body);
      return sendSuccess(res, "Exercise added to library", exercise, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/exercises",
  requireAnyPermission("workouts.view", "fitness.view"),
  async (req, res, next) => {
    try {
      const category = typeof req.query.category === "string" ? req.query.category : undefined;
      const q = typeof req.query.q === "string" ? req.query.q : undefined;
      const exercises = await fitnessService.listExercises(req.auth!, { category, q });
      return sendSuccess(res, "Exercise library retrieved", exercises);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/templates",
  requireAnyPermission("workouts.view", "fitness.view"),
  async (req, res, next) => {
    try {
      const goal = typeof req.query.goal === "string" ? req.query.goal.trim().toUpperCase() : undefined;
      const level = typeof req.query.level === "string" ? req.query.level.trim().toUpperCase() : undefined;
      const filtered = WORKOUT_LIBRARY_TEMPLATES.filter((t) => {
        if (goal && t.goal !== goal) return false;
        if (level && t.level !== level) return false;
        return true;
      });
      return sendSuccess(res, "Workout templates retrieved", filtered);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/seed-library",
  requireAnyPermission("workouts.create", "fitness.manage"),
  async (req, res, next) => {
    try {
      const result = await fitnessService.seedWorkoutLibraryForOrg(req.auth!.organizationId, req.auth!.userId);
      return sendSuccess(res, "Workout library seeded idempotently", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requireAnyPermission("workouts.create", "fitness.manage"),
  validateRequest({ body: createWorkoutPlanSchema }),
  async (req, res, next) => {
    try {
      const plan = await fitnessService.createWorkoutPlan(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Workout plan created successfully", plan, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requireAnyPermission("workouts.view", "fitness.view"),
  validateRequest({ query: listFitnessQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListFitnessQuery;
      const result = await fitnessService.listWorkoutPlans(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Workout plans retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/assignments",
  requireAnyPermission("workouts.view", "fitness.view"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const items = await fitnessService.listWorkoutAssignments(req.auth!, branchId);
      return sendSuccess(res, "Workout assignments retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requireAnyPermission("workouts.view", "fitness.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const plan = await fitnessService.getWorkoutPlanById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Workout plan details retrieved", plan);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAnyPermission("workouts.create", "fitness.manage"),
  validateRequest({ params: idParamSchema, body: updateWorkoutPlanSchema }),
  async (req, res, next) => {
    try {
      const updated = await fitnessService.updateWorkoutPlan(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Workout plan updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requireAnyPermission("workouts.create", "fitness.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const deleted = await fitnessService.deleteWorkoutPlan(req.auth!, String(req.params.id), req.ip);
      return sendSuccess(res, "Workout plan deleted successfully", deleted);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/assign",
  requireAnyPermission("workouts.assign", "fitness.manage"),
  validateRequest({ params: idParamSchema, body: assignWorkoutPlanSchema }),
  async (req, res, next) => {
    try {
      const assignment = await fitnessService.assignWorkoutPlanToMember(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Workout plan assigned to member", assignment, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/progress",
  requireAnyPermission("workouts.progress", "fitness.manage"),
  validateRequest({ params: idParamSchema, body: recordWorkoutProgressSchema }),
  async (req, res, next) => {
    try {
      const progress = await fitnessService.recordWorkoutProgress(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Workout progress recorded", progress, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/progress",
  requirePermission("workouts.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const logs = await fitnessService.listPlanProgress(req.auth!, String(req.params.id));
      return sendSuccess(res, "Workout plan progress retrieved", logs);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
