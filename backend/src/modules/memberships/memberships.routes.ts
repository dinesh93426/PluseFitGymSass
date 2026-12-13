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
import * as membershipsService from "./memberships.service";
import {
  assignMembershipSchema,
  ExpiringMembershipsQuery,
  expiringMembershipsQuerySchema,
  freezeMembershipSchema,
  ListMembershipsQuery,
  listMembershipsQuerySchema,
  renewMembershipSchema,
  resumeMembershipSchema,
  transferMembershipSchema,
} from "./memberships.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get(
  "/stats",
  requirePermission("memberships.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId =
        typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await membershipsService.getMembershipStats(req.auth!, branchId);
      return sendSuccess(res, "Membership statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/expiring",
  requirePermission("memberships.view"),
  validateRequest({ query: expiringMembershipsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ExpiringMembershipsQuery;
      const result = await membershipsService.getExpiringMemberships(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Expiring memberships retrieved",
        data: result.items,
        summary: result.summary,
        timezone: result.timezone,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requirePermission("memberships.create"),
  validateRequest({ body: assignMembershipSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const headerKey = req.header("Idempotency-Key") ?? undefined;
      const result = await membershipsService.assignMembership(
        req.auth!,
        req.body,
        headerKey,
        req.ip
      );
      return sendSuccess(
        res,
        result.idempotentReplay
          ? "Membership retrieved (idempotent replay)"
          : "Membership assigned successfully",
        result.membership,
        result.idempotentReplay ? 200 : 201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("memberships.view"),
  validateRequest({ query: listMembershipsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListMembershipsQuery;
      const result = await membershipsService.listMemberships(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Memberships retrieved",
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
  requirePermission("memberships.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const membership = await membershipsService.getMembershipById(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Membership retrieved", membership);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/renew",
  requirePermission("memberships.renew"),
  validateRequest({ params: idParamSchema, body: renewMembershipSchema }),
  async (req, res, next) => {
    try {
      const headerKey = req.header("Idempotency-Key") ?? undefined;
      const result = await membershipsService.renewMembership(
        req.auth!,
        String(req.params.id),
        req.body,
        headerKey,
        req.ip
      );
      return sendSuccess(
        res,
        result.idempotentReplay
          ? "Membership renewal retrieved (idempotent replay)"
          : "Membership renewed successfully",
        result,
        result.idempotentReplay ? 200 : 201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/freeze",
  requirePermission("memberships.freeze"),
  validateRequest({ params: idParamSchema, body: freezeMembershipSchema }),
  async (req, res, next) => {
    try {
      const result = await membershipsService.freezeMembership(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Membership frozen successfully", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/resume",
  requirePermission("memberships.freeze"),
  validateRequest({ params: idParamSchema, body: resumeMembershipSchema }),
  async (req, res, next) => {
    try {
      const result = await membershipsService.resumeMembership(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Membership resumed successfully", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/freeze-history",
  requirePermission("memberships.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const history = await membershipsService.getFreezeHistory(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Membership freeze history retrieved", history);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/transfer",
  requirePermission("memberships.transfer"),
  validateRequest({ params: idParamSchema, body: transferMembershipSchema }),
  async (req, res, next) => {
    try {
      const result = await membershipsService.transferMembership(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Membership transferred successfully", result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
