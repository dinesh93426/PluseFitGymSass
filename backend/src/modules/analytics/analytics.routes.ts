import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as analyticsService from "./analytics.service";

const router = Router();

const analyticsQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  dateFrom: z.string().trim().optional(),
  dateTo: z.string().trim().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.use(
  authenticate,
  requireOrganization,
  requireAnyPermission("analytics.view", "billing.reports", "crm.analytics", "ai.insights.view")
);

router.get(
  "/overview",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getConsolidatedAnalyticsOverview(req.auth!, q);
      return sendSuccess(res, "Consolidated analytics overview retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/revenue",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getRevenueAnalytics(req.auth!, q);
      return sendSuccess(res, "Revenue analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/memberships",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getMembershipAnalytics(req.auth!, q);
      return sendSuccess(res, "Membership analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/attendance",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getAttendanceAnalytics(req.auth!, q);
      return sendSuccess(res, "Attendance analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/retention",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getMemberRetentionAnalytics(req.auth!, q);
      return sendSuccess(res, "Member retention analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/leads",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getLeadConversionAnalytics(req.auth!, q);
      return sendSuccess(res, "Lead conversion analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/branches",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getBranchPerformanceAnalytics(req.auth!, q);
      return sendSuccess(res, "Branch performance analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/trainers",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getTrainerPerformanceAnalytics(req.auth!, q);
      return sendSuccess(res, "Trainer performance analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/payments",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getPaymentCollectionAnalytics(req.auth!, q);
      return sendSuccess(res, "Payment collection analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/automations",
  validateRequest({ query: analyticsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as z.infer<typeof analyticsQuerySchema>;
      const data = await analyticsService.getAutomationPerformanceAnalytics(req.auth!, q);
      return sendSuccess(res, "Automation performance analytics retrieved", data);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
