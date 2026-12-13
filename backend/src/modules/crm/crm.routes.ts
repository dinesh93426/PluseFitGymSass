import { Router } from "express";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { requireFeature } from "../saas/entitlements.service";
import * as analyticsService from "./crm.analytics";
import { CrmDashboardQuery, crmDashboardQuerySchema } from "./crm.validation";

const router = Router();

router.use(authenticate, requireOrganization, requireFeature("crm"));

router.get(
  "/dashboard",
  requireAnyPermission("crm.analytics", "analytics.view"),
  validateRequest({ query: crmDashboardQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as CrmDashboardQuery;
      const dashboard = await analyticsService.getCrmDashboard(req.auth!, query);
      return sendSuccess(res, "CRM dashboard analytics retrieved", dashboard);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
