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
import { requireFeature } from "../saas/entitlements.service";
import * as trainersService from "./trainers.service";
import {
  assignMemberTrainerSchema,
  createAvailabilitySlotSchema,
  createTrainerSchema,
  ListTrainersQuery,
  listTrainersQuerySchema,
  removeMemberTrainerSchema,
  TrainerScheduleQuery,
  trainerScheduleQuerySchema,
  updateAvailabilitySlotSchema,
  updateTrainerSchema,
} from "./trainers.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });
const slotParamSchema = z.object({ id: z.string().uuid(), slotId: z.string().uuid() });

router.use(authenticate, requireOrganization, requireFeature("staffManagement"));

router.get(
  "/stats",
  requireAnyPermission("staff.view", "trainers.manage", "analytics.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await trainersService.getTrainerStats(req.auth!, branchId);
      return sendSuccess(res, "Trainer statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requireAnyPermission("trainers.manage", "staff.manage"),
  validateRequest({ body: createTrainerSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const created = await trainersService.createTrainer(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Trainer created successfully", created, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requireAnyPermission("staff.view", "trainers.manage", "fitness.view", "classes.view"),
  validateRequest({ query: listTrainersQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListTrainersQuery;
      const result = await trainersService.listTrainers(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Trainers retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/dashboard",
  requireAnyPermission("staff.view", "trainers.manage", "analytics.view", "fitness.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const dash = await trainersService.getTrainerDashboard(req.auth!, String(req.params.id));
      return sendSuccess(res, "Trainer dashboard retrieved", dash);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requireAnyPermission("staff.view", "trainers.manage", "fitness.view", "classes.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const trainer = await trainersService.getTrainerById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Trainer details retrieved", trainer);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAnyPermission("trainers.manage", "staff.manage"),
  validateRequest({ params: idParamSchema, body: updateTrainerSchema }),
  async (req, res, next) => {
    try {
      const updated = await trainersService.updateTrainer(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Trainer updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/assign-member",
  requirePermission("trainers.assign"),
  validateRequest({ params: idParamSchema, body: assignMemberTrainerSchema }),
  async (req, res, next) => {
    try {
      const assignment = await trainersService.assignMemberToTrainer(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Member assigned to trainer", assignment, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/remove-member",
  requirePermission("trainers.assign"),
  validateRequest({ params: idParamSchema, body: removeMemberTrainerSchema }),
  async (req, res, next) => {
    try {
      const result = await trainersService.removeMemberFromTrainer(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Member removed from trainer", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/members",
  requireAnyPermission("staff.view", "trainers.manage", "trainers.assign"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const members = await trainersService.listTrainerMembers(req.auth!, String(req.params.id));
      return sendSuccess(res, "Trainer assigned members retrieved", members);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/schedule",
  requireAnyPermission("trainers.schedule", "staff.view", "classes.view"),
  validateRequest({ params: idParamSchema, query: trainerScheduleQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as TrainerScheduleQuery;
      const schedule = await trainersService.getTrainerSchedule(
        req.auth!,
        String(req.params.id),
        query
      );
      return sendSuccess(res, "Trainer schedule retrieved", schedule);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/availability",
  requirePermission("trainers.schedule"),
  validateRequest({ params: idParamSchema, body: createAvailabilitySlotSchema }),
  async (req, res, next) => {
    try {
      const slot = await trainersService.createTrainerAvailabilitySlot(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Trainer availability slot added", slot, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/availability",
  requireAnyPermission("trainers.schedule", "staff.view", "classes.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const slots = await trainersService.listTrainerAvailability(req.auth!, String(req.params.id));
      return sendSuccess(res, "Trainer availability retrieved", slots);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id/availability/:slotId",
  requirePermission("trainers.schedule"),
  validateRequest({ params: slotParamSchema, body: updateAvailabilitySlotSchema }),
  async (req, res, next) => {
    try {
      const slot = await trainersService.updateTrainerAvailabilitySlot(
        req.auth!,
        String(req.params.id),
        String(req.params.slotId),
        req.body
      );
      return sendSuccess(res, "Trainer availability slot updated", slot);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id/availability/:slotId",
  requirePermission("trainers.schedule"),
  validateRequest({ params: slotParamSchema }),
  async (req, res, next) => {
    try {
      const resData = await trainersService.deleteTrainerAvailabilitySlot(
        req.auth!,
        String(req.params.id),
        String(req.params.slotId)
      );
      return sendSuccess(res, "Trainer availability slot deleted", resData);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
