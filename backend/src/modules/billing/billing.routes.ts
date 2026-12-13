import { Router } from "express";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as billingService from "./billing.service";
import { BillingQuery, billingQuerySchema, updateTaxSettingsSchema } from "./billing.validation";

const router = Router();

router.use(authenticate, requireOrganization);

router.get(
  "/tax-settings",
  requireAnyPermission("invoices.view", "organizations.view", "payments.manage"),
  async (req, res, next) => {
    try {
      const settings = await billingService.getTaxSettings(req.auth!);
      return sendSuccess(res, "Tax settings retrieved", settings);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/tax-settings",
  requireAnyPermission("organizations.manage", "payments.manage", "settings.manage"),
  validateRequest({ body: updateTaxSettingsSchema }),
  async (req, res, next) => {
    try {
      const updated = await billingService.updateTaxSettings(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Tax settings updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/dashboard",
  requireAnyPermission("billing.reports", "payments.view", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const dashboard = await billingService.getBillingDashboard(req.auth!, query);
      return sendSuccess(res, "Billing dashboard retrieved", dashboard);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/daily-collections",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getTimeBucketCollectionReport(req.auth!, "daily", query);
      return res.status(200).json({
        success: true,
        message: "Daily collection report retrieved",
        data: report.items,
        summary: report.summary,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/weekly-collections",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getTimeBucketCollectionReport(req.auth!, "weekly", query);
      return res.status(200).json({
        success: true,
        message: "Weekly collection report retrieved",
        data: report.items,
        summary: report.summary,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/monthly-revenue",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getTimeBucketCollectionReport(req.auth!, "monthly", query);
      return res.status(200).json({
        success: true,
        message: "Monthly revenue report retrieved",
        data: report.items,
        summary: report.summary,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/outstanding-dues",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getDuesReport(req.auth!, false, query);
      return res.status(200).json({
        success: true,
        message: "Outstanding dues report retrieved",
        data: report.items,
        summary: report.summary,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/overdue-invoices",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getDuesReport(req.auth!, true, query);
      return res.status(200).json({
        success: true,
        message: "Overdue invoices report retrieved",
        data: report.items,
        summary: report.summary,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/refunds",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getRefundReport(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Refund report retrieved",
        data: report.items,
        summary: report.summary,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/payment-methods",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getPaymentMethodReport(req.auth!, query);
      return sendSuccess(res, "Payment method report retrieved", report.items);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/reports/branch-revenue",
  requireAnyPermission("billing.reports", "analytics.view"),
  validateRequest({ query: billingQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as BillingQuery;
      const report = await billingService.getBranchRevenueReport(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Branch revenue report retrieved",
        data: report.items,
        pagination: report.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
