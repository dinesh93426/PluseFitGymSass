import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireBranchAccess, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";
import { recordAuditLog } from "../../services/audit.service";
import { assertOrganizationCapacity } from "../saas/entitlements.service";

const router = Router();

const createBranchSchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(4).max(250),
  phone: z.string().trim().min(8).max(24),
  email: z.string().trim().email().optional(),
  managerName: z.string().trim().max(120).optional(),
  capacity: z.coerce.number().int().positive().optional(),
});

const assignBranchUserSchema = z.object({
  userId: z.string().uuid(),
});

router.get(
  "/accessible",
  authenticate,
  requireOrganization,
  async (req, res, next) => {
    try {
      const auth = req.auth!;
      const branches = await prisma.branch.findMany({
        where: {
          organizationId: auth.organizationId,
          deletedAt: null,
          ...(auth.allBranchesAccess ? {} : { id: { in: auth.branchIds } }),
        },
        orderBy: { createdAt: "asc" },
      });
      return sendSuccess(res, "Accessible branches retrieved", {
        allBranchesAccess: auth.allBranchesAccess,
        branches,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  authenticate,
  requireOrganization,
  requirePermission("branches.view"),
  async (req, res, next) => {
    try {
      const auth = req.auth!;
      const branches = await prisma.branch.findMany({
        where: {
          organizationId: auth.organizationId,
          deletedAt: null,
          ...(auth.allBranchesAccess ? {} : { id: { in: auth.branchIds } }),
        },
        orderBy: { createdAt: "asc" },
      });
      return sendSuccess(res, "Branches retrieved", { branches });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  authenticate,
  requireOrganization,
  requirePermission("branches.manage"),
  validateRequest({ body: createBranchSchema }),
  async (req, res, next) => {
    try {
      const branch = await prisma.$transaction(async (tx) => {
        await assertOrganizationCapacity(tx, req.auth!.organizationId, "maxBranches");
        return tx.branch.create({
          data: {
            ...req.body,
            organizationId: req.auth!.organizationId,
          },
        });
      });
      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: "BRANCH_CREATED",
        targetType: "Branch",
        targetId: branch.id,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Branch created", branch, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:branchId/users",
  authenticate,
  requireOrganization,
  requirePermission("branches.manage"),
  requirePermission("users.edit"),
  validateRequest({
    params: z.object({ branchId: z.string().uuid() }),
    body: assignBranchUserSchema,
  }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const branchId = String(req.params.branchId);
      const userId = String(req.body.userId);

      const user = await prisma.user.findFirst({
        where: { id: userId, organizationId: orgId, deletedAt: null },
        select: { id: true, fullName: true },
      });
      if (!user) {
        throw new AppError("User not found in your organization", 404);
      }

      const assignment = await prisma.userBranch.upsert({
        where: { userId_branchId: { userId, branchId } },
        update: {},
        create: { userId, branchId },
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "BRANCH_USER_ASSIGNED",
        targetType: "UserBranch",
        targetId: assignment.id,
        metadata: { branchId, userId },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "User assigned to branch", assignment, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:branchId/users/:userId",
  authenticate,
  requireOrganization,
  requirePermission("branches.manage"),
  requirePermission("users.edit"),
  validateRequest({
    params: z.object({ branchId: z.string().uuid(), userId: z.string().uuid() }),
  }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const branchId = String(req.params.branchId);
      const userId = String(req.params.userId);

      const user = await prisma.user.findFirst({
        where: { id: userId, organizationId: orgId, deletedAt: null },
        select: { id: true, branchId: true },
      });
      if (!user) {
        throw new AppError("User not found in your organization", 404);
      }

      await prisma.$transaction([
        prisma.userBranch.deleteMany({ where: { userId, branchId } }),
        ...(user.branchId === branchId
          ? [prisma.user.update({ where: { id: userId }, data: { branchId: null } })]
          : []),
      ]);

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "BRANCH_USER_REMOVED",
        targetType: "User",
        targetId: userId,
        metadata: { branchId },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "User removed from branch", {});
    } catch (err) {
      next(err);
    }
  }
);

export default router;
