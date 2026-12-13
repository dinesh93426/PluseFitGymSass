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
import * as membershipsService from "../memberships/memberships.service";
import * as paymentsService from "../payments/payments.service";
import * as fitnessService from "../fitness/fitness.service";
import * as classesService from "../classes/classes.service";
import { listMembershipsQuerySchema } from "../memberships/memberships.validation";
import * as membersService from "./members.service";
import {
  createMemberNoteSchema,
  createMemberSchema,
  memberProfileQuerySchema,
  SearchMembersQuery,
  searchMembersQuerySchema,
  updateMemberNoteSchema,
  updateMemberSchema,
} from "./members.validation";
import { ListMembershipsQuery } from "../memberships/memberships.validation";

const router = Router();

const idParamSchema = z.object({ id: z.string().uuid() });
const memberIdParamSchema = z.object({ memberId: z.string().uuid() });
const noteParamsSchema = z.object({ id: z.string().uuid(), noteId: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get(
  "/stats",
  requirePermission("members.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId =
        typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await membersService.getMemberStats(req.auth!, branchId);
      return sendSuccess(res, "Member statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/search",
  requirePermission("members.view"),
  validateRequest({ query: searchMembersQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as SearchMembersQuery;
      const result = await membersService.searchMembers(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Members retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requirePermission("members.create"),
  validateRequest({ body: createMemberSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const created = await membersService.createMember(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Member created successfully", created, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("members.view"),
  validateRequest({ query: searchMembersQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as SearchMembersQuery;
      const result = await membersService.searchMembers(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Members retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/balance",
  requireAnyPermission("payments.view", "invoices.view", "members.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const balance = await paymentsService.getMemberBalance(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Member billing balance retrieved", balance);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/profile",
  requirePermission("members.view"),
  validateRequest({ params: idParamSchema, query: memberProfileQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as { page: number; limit: number };
      const profile = await membersService.getMemberProfile(
        req.auth!,
        String(req.params.id),
        query.page,
        query.limit
      );
      return sendSuccess(res, "Member profile retrieved", profile);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:memberId/memberships",
  requirePermission("memberships.view"),
  validateRequest({ params: memberIdParamSchema, query: listMembershipsQuerySchema }),
  async (req, res, next) => {
    try {
      // Ensure caller is authorized to view this member before reading membership history
      await membersService.getMemberById(req.auth!, String(req.params.memberId));
      const baseQuery = req.query as unknown as ListMembershipsQuery;
      const result = await membershipsService.listMemberships(req.auth!, {
        ...baseQuery,
        memberId: String(req.params.memberId),
      });
      return res.status(200).json({
        success: true,
        message: "Member memberships retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:memberId/workout-plans",
  requireAnyPermission("workouts.view", "fitness.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const items = await fitnessService.listMemberWorkoutPlans(
        req.auth!,
        String(req.params.memberId)
      );
      return sendSuccess(res, "Member workout plans retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:memberId/workout-progress",
  requireAnyPermission("workouts.view", "workouts.progress", "fitness.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const items = await fitnessService.listMemberWorkoutProgress(
        req.auth!,
        String(req.params.memberId)
      );
      return sendSuccess(res, "Member workout progress retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:memberId/diet-plans",
  requireAnyPermission("dietplans.view", "fitness.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const items = await fitnessService.listMemberDietPlans(
        req.auth!,
        String(req.params.memberId)
      );
      return sendSuccess(res, "Member diet plans retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:memberId/fitness-history",
  requireAnyPermission("assessments.view", "fitness.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const items = await fitnessService.getMemberFitnessHistory(
        req.auth!,
        String(req.params.memberId)
      );
      return sendSuccess(res, "Member fitness assessment history retrieved", items);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:memberId/class-bookings",
  requireAnyPermission("classes.view", "classes.book"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      await membersService.getMemberById(req.auth!, String(req.params.memberId));
      const result = await classesService.listClassBookings(req.auth!, {
        memberId: String(req.params.memberId),
        page: 1,
        limit: 50,
      });
      return res.status(200).json({
        success: true,
        message: "Member class bookings retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/notes",
  requirePermission("members.edit"),
  validateRequest({ params: idParamSchema, body: createMemberNoteSchema }),
  async (req, res, next) => {
    try {
      const note = await membersService.createMemberNote(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Member note added", note, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/notes",
  requirePermission("members.view"),
  validateRequest({ params: idParamSchema, query: memberProfileQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as { page: number; limit: number };
      const result = await membersService.listMemberNotes(
        req.auth!,
        String(req.params.id),
        query.page,
        query.limit
      );
      return res.status(200).json({
        success: true,
        message: "Member notes retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id/notes/:noteId",
  requirePermission("members.edit"),
  validateRequest({ params: noteParamsSchema, body: updateMemberNoteSchema }),
  async (req, res, next) => {
    try {
      const note = await membersService.updateMemberNote(
        req.auth!,
        String(req.params.id),
        String(req.params.noteId),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Member note updated", note);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id/notes/:noteId",
  requirePermission("members.edit"),
  validateRequest({ params: noteParamsSchema }),
  async (req, res, next) => {
    try {
      await membersService.deleteMemberNote(
        req.auth!,
        String(req.params.id),
        String(req.params.noteId),
        req.ip
      );
      return sendSuccess(res, "Member note deleted", {});
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requirePermission("members.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const member = await membersService.getMemberById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Member retrieved", member);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("members.edit"),
  validateRequest({ params: idParamSchema, body: updateMemberSchema }),
  async (req, res, next) => {
    try {
      const updated = await membersService.updateMember(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Member updated successfully", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requirePermission("members.delete"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const archived = await membersService.deleteMember(
        req.auth!,
        String(req.params.id),
        req.ip
      );
      return sendSuccess(res, "Member archived successfully", archived);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
