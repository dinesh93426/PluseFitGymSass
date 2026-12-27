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
import * as automationsService from "./automations.service";
import {
  AutomationDashboardQuery,
  automationDashboardQuerySchema,
  createAutomationSchema,
  ListAutomationsQuery,
  listAutomationsQuerySchema,
  runSweepSchema,
  updateAutomationSchema,
} from "./automations.validation";

const router = Router();
const seedDefaultsSchema = z.object({
  branchId: z.string().uuid().optional(),
  activateIfApproved: z.boolean().optional(),
});
const logsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(30),
});

router.use(authenticate, requireOrganization, requireFeature("whatsappAutomation"));

router.get(
  "/dashboard",
  requirePermission("automations.view"),
  validateRequest({ query: automationDashboardQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as AutomationDashboardQuery;
      const data = await automationsService.getAutomationDashboard(req.auth!, query);
      return sendSuccess(res, "Automation dashboard retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

const idParamSchema = z.object({ id: z.string().uuid() });

router.post(
  "/seed-defaults",
  requirePermission("automations.create"),
  validateRequest({ body: seedDefaultsSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const result = await automationsService.seedDefaultRenewalAutomations(
        req.auth!,
        req.body,
        req.ip
      );
      return sendSuccess(res, "Default renewal automations seeded", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/run-sweep",
  requirePermission("automations.activate"),
  validateRequest({ body: runSweepSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const result = await automationsService.runAutomationSweeps(req.body, req.auth!.organizationId);
      return sendSuccess(res, "Automation sweep executed", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requirePermission("automations.create"),
  validateRequest({ body: createAutomationSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const created = await automationsService.createAutomation(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Automation created successfully", created, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("automations.view"),
  validateRequest({ query: listAutomationsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListAutomationsQuery;
      const result = await automationsService.listAutomations(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Automations retrieved",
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
  requirePermission("automations.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const item = await automationsService.getAutomationById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Automation details retrieved", item);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("automations.update"),
  validateRequest({ params: idParamSchema, body: updateAutomationSchema }),
  async (req, res, next) => {
    try {
      const updated = await automationsService.updateAutomation(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Automation updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requirePermission("automations.delete"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const deleted = await automationsService.deleteAutomation(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Automation deleted successfully", deleted);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/activate",
  requirePermission("automations.activate"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const activated = await automationsService.activateAutomation(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Automation activated", activated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/pause",
  requirePermission("automations.activate"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const paused = await automationsService.pauseAutomation(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Automation paused", paused);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/logs",
  requirePermission("automations.logs.view"),
  validateRequest({ params: idParamSchema, query: logsQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof logsQuerySchema>;
      const result = await automationsService.getAutomationLogs(
        req.auth!,
        String(req.params.id),
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Automation logs retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
