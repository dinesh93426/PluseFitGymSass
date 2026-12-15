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
import * as expensesService from "./expenses.service";
import {
  createExpenseSchema,
  listExpensesQuerySchema,
  updateExpenseSchema,
} from "./expenses.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get(
  "/",
  requireAnyPermission("expenses.manage", "billing.reports"),
  validateRequest({ query: listExpensesQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as z.infer<typeof listExpensesQuerySchema>;
      const result = await expensesService.listExpenses(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Expenses retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/",
  requirePermission("expenses.manage"),
  validateRequest({ body: createExpenseSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const expense = await expensesService.createExpense(req.auth!, req.body);
      return sendSuccess(res, "Expense recorded successfully", expense, 201);
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("expenses.manage"),
  validateRequest({ params: idParamSchema, body: updateExpenseSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const expense = await expensesService.updateExpense(
        req.auth!,
        String(req.params.id),
        req.body
      );
      return sendSuccess(res, "Expense updated successfully", expense);
    } catch (error) {
      next(error);
    }
  }
);

router.delete(
  "/:id",
  requirePermission("expenses.manage"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      await expensesService.deleteExpense(req.auth!, String(req.params.id));
      return sendSuccess(res, "Expense deleted successfully", null);
    } catch (error) {
      next(error);
    }
  }
);

export default router;
