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
import * as invoicesService from "./invoices.service";
import {
  createInvoiceSchema,
  ListInvoicesQuery,
  listInvoicesQuerySchema,
  updateDraftInvoiceSchema,
  voidInvoiceSchema,
} from "./invoices.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.post(
  "/",
  requireAnyPermission("invoices.create", "invoices.manage"),
  validateRequest({ body: createInvoiceSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const invoice = await invoicesService.createInvoice(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Invoice created successfully", invoice, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("invoices.view"),
  validateRequest({ query: listInvoicesQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListInvoicesQuery;
      const result = await invoicesService.listInvoices(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Invoices retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/pdf",
  requirePermission("invoices.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const { filename, buffer } = await invoicesService.getInvoicePdf(
        req.auth!,
        String(req.params.id)
      );
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
      return res.status(200).send(buffer);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/issue",
  requireAnyPermission("invoices.issue", "invoices.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const invoice = await invoicesService.issueInvoice(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Invoice issued successfully", invoice);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/void",
  requireAnyPermission("invoices.void", "invoices.manage"),
  validateRequest({ params: idParamSchema, body: voidInvoiceSchema }),
  async (req, res, next) => {
    try {
      const invoice = await invoicesService.voidInvoice(
        req.auth!,
        String(req.params.id),
        req.body.reason,
        req.ip
      );
      return sendSuccess(res, "Invoice voided successfully", invoice);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requirePermission("invoices.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const invoice = await invoicesService.getInvoiceById(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Invoice retrieved", invoice);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requireAnyPermission("invoices.create", "invoices.manage"),
  validateRequest({ params: idParamSchema, body: updateDraftInvoiceSchema }),
  async (req, res, next) => {
    try {
      const invoice = await invoicesService.updateDraftInvoice(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Draft invoice updated successfully", invoice);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
