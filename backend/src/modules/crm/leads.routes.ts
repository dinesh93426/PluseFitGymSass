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
import * as analyticsService from "./crm.analytics";
import * as crmService from "./crm.service";
import {
  assignLeadSchema,
  convertLeadSchema,
  createFollowUpSchema,
  createLeadSchema,
  createTrialSchema,
  importLeadsSchema,
  ListLeadsQuery,
  listLeadsQuerySchema,
  updateLeadSchema,
} from "./crm.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });
const paginationQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

router.use(authenticate, requireOrganization, requireFeature("crm"));

// -----------------------------------------------------------------------------
// STATIC ROUTES (must precede /:id)
// -----------------------------------------------------------------------------

router.get(
  "/stats",
  requireAnyPermission("crm.analytics", "leads.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await analyticsService.getLeadStats(req.auth!, branchId);
      return sendSuccess(res, "Lead statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/search",
  requirePermission("leads.view"),
  validateRequest({ query: listLeadsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListLeadsQuery;
      const result = await crmService.listOrSearchLeads(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Lead search results retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/assigned-to-me",
  requirePermission("leads.view"),
  validateRequest({ query: listLeadsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListLeadsQuery;
      const result = await crmService.listOrSearchLeads(req.auth!, query, {
        assignedToMe: true,
      });
      return res.status(200).json({
        success: true,
        message: "Assigned leads retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/unassigned",
  requirePermission("leads.view"),
  validateRequest({ query: listLeadsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListLeadsQuery;
      const result = await crmService.listOrSearchLeads(req.auth!, query, {
        unassignedOnly: true,
      });
      return res.status(200).json({
        success: true,
        message: "Unassigned leads retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/assignment-history",
  requireAnyPermission("leads.assign", "leads.view"),
  validateRequest({ query: paginationQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof paginationQuerySchema>;
      const result = await crmService.getAssignmentHistory(
        req.auth!,
        query.branchId,
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Lead assignment history retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/import",
  requirePermission("leads.import"),
  validateRequest({ body: importLeadsSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const result = await crmService.importLeads(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Lead CSV import processed", result, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/export",
  requirePermission("leads.export"),
  validateRequest({ query: listLeadsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListLeadsQuery;
      const result = await crmService.exportLeadsCsv(req.auth!, query);
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="leads-export.csv"');
      res.setHeader("X-Export-Count", String(result.count));
      return res.status(200).send(result.csv);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// LEAD CRUD
// -----------------------------------------------------------------------------

router.post(
  "/",
  requirePermission("leads.create"),
  validateRequest({ body: createLeadSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const lead = await crmService.createLead(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Lead created successfully", lead, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("leads.view"),
  validateRequest({ query: listLeadsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListLeadsQuery;
      const result = await crmService.listOrSearchLeads(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Leads retrieved",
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
  requirePermission("leads.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const lead = await crmService.getLeadById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Lead details retrieved", lead);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("leads.update"),
  validateRequest({ params: idParamSchema, body: updateLeadSchema }),
  async (req, res, next) => {
    try {
      const lead = await crmService.updateLead(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Lead updated successfully", lead);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/archive",
  requirePermission("leads.archive"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const lead = await crmService.archiveOrDeleteLead(
        req.auth!,
        String(req.params.id),
        "archive",
        req.ip
      );
      return sendSuccess(res, "Lead archived successfully", lead);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requirePermission("leads.archive"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const lead = await crmService.archiveOrDeleteLead(
        req.auth!,
        String(req.params.id),
        "delete",
        req.ip
      );
      return sendSuccess(res, "Lead deleted successfully", lead);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// LEAD ASSIGNMENT, TIMELINE & CONVERSION
// -----------------------------------------------------------------------------

router.post(
  "/:id/assign",
  requirePermission("leads.assign"),
  validateRequest({ params: idParamSchema, body: assignLeadSchema }),
  async (req, res, next) => {
    try {
      const lead = await crmService.assignLead(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Lead assigned successfully", lead);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/activities",
  requirePermission("leads.view"),
  validateRequest({ params: idParamSchema, query: paginationQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof paginationQuerySchema>;
      const result = await crmService.getLeadActivities(
        req.auth!,
        String(req.params.id),
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Lead activity timeline retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/convert",
  requirePermission("leads.convert"),
  validateRequest({ params: idParamSchema, body: convertLeadSchema }),
  async (req, res, next) => {
    try {
      const result = await crmService.convertLeadToMember(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Lead converted to member successfully", result, 201);
    } catch (err) {
      next(err);
    }
  }
);

// -----------------------------------------------------------------------------
// NESTED FOLLOW-UPS & TRIALS
// -----------------------------------------------------------------------------

router.post(
  "/:id/follow-ups",
  requirePermission("followups.create"),
  validateRequest({ params: idParamSchema, body: createFollowUpSchema }),
  async (req, res, next) => {
    try {
      const followUp = await crmService.createFollowUp(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Follow-up scheduled successfully", followUp, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/follow-ups",
  requirePermission("followups.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const items = await crmService.listLeadFollowUps(req.auth!, String(req.params.id));
      return sendSuccess(res, "Lead follow-ups retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/trials",
  requirePermission("trials.manage"),
  validateRequest({ params: idParamSchema, body: createTrialSchema }),
  async (req, res, next) => {
    try {
      const trial = await crmService.scheduleLeadTrial(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Trial session scheduled successfully", trial, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/trials",
  requireAnyPermission("trials.manage", "leads.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const items = await crmService.listLeadTrials(req.auth!, String(req.params.id));
      return sendSuccess(res, "Lead trial sessions retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
