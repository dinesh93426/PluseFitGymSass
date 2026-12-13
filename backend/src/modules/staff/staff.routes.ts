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
import * as staffService from "./staff.service";
import {
  createStaffSchema,
  deactivateStaffSchema,
  ListStaffQuery,
  listStaffQuerySchema,
  updateStaffSchema,
} from "./staff.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });
const activityQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

router.use(authenticate, requireOrganization, requireFeature("staffManagement"));

router.get(
  "/dashboard",
  requireAnyPermission("staff.view", "analytics.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const dash = await staffService.getStaffDashboard(req.auth!, branchId);
      return sendSuccess(res, "Staff dashboard retrieved", dash);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requireAnyPermission("staff.create", "staff.manage"),
  validateRequest({ body: createStaffSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const created = await staffService.createStaffMember(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Staff member created successfully", created, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requireAnyPermission("staff.view", "staff.manage"),
  validateRequest({ query: listStaffQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListStaffQuery;
      const result = await staffService.listStaff(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Staff members retrieved",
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
  requireAnyPermission("staff.view", "staff.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const staff = await staffService.getStaffById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Staff details retrieved", staff);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAnyPermission("staff.update", "staff.manage"),
  validateRequest({ params: idParamSchema, body: updateStaffSchema }),
  async (req, res, next) => {
    try {
      const updated = await staffService.updateStaffMember(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Staff member updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/activate",
  requireAnyPermission("staff.update", "staff.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const activated = await staffService.activateStaffMember(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Staff member activated", activated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/deactivate",
  requireAnyPermission("staff.deactivate", "staff.manage"),
  validateRequest({ params: idParamSchema, body: deactivateStaffSchema }),
  async (req, res, next) => {
    try {
      const deactivated = await staffService.deactivateStaffMember(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Staff member deactivated", deactivated);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/activity",
  requirePermission("staff.view"),
  validateRequest({ params: idParamSchema, query: activityQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof activityQuerySchema>;
      const result = await staffService.getStaffActivity(
        req.auth!,
        String(req.params.id),
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Staff activity retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
