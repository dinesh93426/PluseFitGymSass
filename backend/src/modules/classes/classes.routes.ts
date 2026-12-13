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
import * as classesService from "./classes.service";
import {
  createClassSchema,
  createClassSessionSchema,
  ListClassesQuery,
  listClassesQuerySchema,
  updateClassSchema,
} from "./classes.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.post(
  "/",
  requireAnyPermission("classes.manage", "classes.create"),
  validateRequest({ body: createClassSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const created = await classesService.createGroupClass(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Group class created successfully", created, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("classes.view"),
  validateRequest({ query: listClassesQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListClassesQuery;
      const result = await classesService.listGroupClasses(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Classes retrieved",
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
  requirePermission("classes.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const gymClass = await classesService.getGroupClassById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Class details retrieved", gymClass);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("classes.manage"),
  validateRequest({ params: idParamSchema, body: updateClassSchema }),
  async (req, res, next) => {
    try {
      const updated = await classesService.updateGroupClass(
        req.auth!,
        String(req.params.id),
        req.body
      );
      return sendSuccess(res, "Class updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/activate",
  requirePermission("classes.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const updated = await classesService.setClassActivation(
        req.auth!,
        String(req.params.id),
        true,
        req.ip
      );
      return sendSuccess(res, "Class activated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/deactivate",
  requirePermission("classes.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const updated = await classesService.setClassActivation(
        req.auth!,
        String(req.params.id),
        false,
        req.ip
      );
      return sendSuccess(res, "Class deactivated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/sessions",
  requirePermission("classes.manage"),
  validateRequest({ params: idParamSchema, body: createClassSessionSchema }),
  async (req, res, next) => {
    try {
      const session = await classesService.createClassSession(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Class session scheduled successfully", session, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/sessions",
  requirePermission("classes.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const sessions = await classesService.listClassSessionsForClass(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Class sessions retrieved", sessions);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
