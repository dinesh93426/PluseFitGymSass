import { Router } from "express";
import { z } from "zod";
import { BranchStatus, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { authenticate, requireBranchAccess, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";
import { recordAuditLog } from "../../services/audit.service";
import { assertOrganizationCapacity } from "../saas/entitlements.service";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import { appCache, invalidateOrgAnalyticsCache, invalidateOrgNamespace, orgCacheKey } from "../../utils/cache";

const router = Router();

const createBranchSchema = z.object({
  code: z.string().trim().min(2).max(20).toUpperCase(),
  name: z.string().trim().min(2).max(120),
  city: z.string().trim().min(2).max(80),
  address: z.string().trim().min(4).max(250),
  phone: z.string().trim().min(8).max(24),
  email: z.string().trim().email().optional(),
  managerName: z.string().trim().max(120).optional(),
  openingDate: z.coerce.date().nullable().optional(),
  capacity: z.coerce.number().int().positive().optional(),
  monthlyRevenueTarget: z.coerce.number().min(0).optional(),
  openHours: z.string().trim().min(3).max(80).optional(),
  status: z.nativeEnum(BranchStatus).optional(),
});

const updateBranchSchema = createBranchSchema
  .partial()
  .refine((data) => Object.keys(data).length > 0, "Provide at least one branch field to update");
const branchParamSchema = z.object({ branchId: z.string().uuid() });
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
      const scopeSuffix = auth.allBranchesAccess
        ? "all"
        : [...auth.branchIds].sort().join(",");
      const branches = await appCache.getOrSet(
        orgCacheKey(auth.organizationId, "branches", `accessible:${scopeSuffix}`),
        45_000,
        () =>
          prisma.branch.findMany({
            where: {
              organizationId: auth.organizationId,
              deletedAt: null,
              ...(auth.allBranchesAccess ? {} : { id: { in: auth.branchIds } }),
            },
            orderBy: { createdAt: "asc" },
          })
      );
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
      const scopeSuffix = auth.allBranchesAccess
        ? "all"
        : [...auth.branchIds].sort().join(",");
      const branches = await appCache.getOrSet(
        orgCacheKey(auth.organizationId, "branches", `list:${scopeSuffix}`),
        45_000,
        () =>
          prisma.branch.findMany({
            where: {
              organizationId: auth.organizationId,
              deletedAt: null,
              ...(auth.allBranchesAccess ? {} : { id: { in: auth.branchIds } }),
            },
            orderBy: { createdAt: "asc" },
          })
      );
      return sendSuccess(res, "Branches retrieved", { branches });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:branchId",
  authenticate,
  requireOrganization,
  requirePermission("branches.view"),
  validateRequest({ params: branchParamSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branch = await prisma.branch.findFirst({
        where: {
          id: String(req.params.branchId),
          organizationId: req.auth!.organizationId,
          deletedAt: null,
        },
      });
      if (!branch) {
        throw new AppError("Branch not found in your organization", 404);
      }
      return sendSuccess(res, "Branch retrieved", branch);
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
      invalidateOrgNamespace(req.auth!.organizationId, "branches");
      invalidateOrgNamespace(req.auth!.organizationId, "profile");
      invalidateOrgAnalyticsCache(req.auth!.organizationId);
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
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        next(new AppError("A branch with this code already exists in your organization", 409));
        return;
      }
      next(err);
    }
  }
);

router.patch(
  "/:branchId",
  authenticate,
  requireOrganization,
  requirePermission("branches.manage"),
  validateRequest({ params: branchParamSchema, body: updateBranchSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = String(req.params.branchId);
      const existing = await prisma.branch.findFirst({
        where: {
          id: branchId,
          organizationId: req.auth!.organizationId,
          deletedAt: null,
        },
        select: { id: true },
      });
      if (!existing) {
        throw new AppError("Branch not found in your organization", 404);
      }

      const branch = await prisma.branch.update({
        where: { id: existing.id },
        data: req.body,
      });
      invalidateOrgNamespace(req.auth!.organizationId, "branches");
      invalidateOrgNamespace(req.auth!.organizationId, "profile");
      invalidateOrgAnalyticsCache(req.auth!.organizationId);
      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: "BRANCH_UPDATED",
        targetType: "Branch",
        targetId: branch.id,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Branch updated", branch);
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
        select: {
          id: true,
          fullName: true,
          branchId: true,
          role: { select: { slug: true } },
          userBranches: { select: { branchId: true } },
          userRoles: { select: { role: { select: { slug: true } } } },
        },
      });
      if (!user) {
        throw new AppError("User not found in your organization", 404);
      }

      const isBranchLimited = user.userRoles.some(
        ({ role }) =>
          role.slug === SYSTEM_ROLE_SLUGS.BRANCH_MANAGER ||
          role.slug === SYSTEM_ROLE_SLUGS.TRAINER
      ) ||
        user.role?.slug === SYSTEM_ROLE_SLUGS.BRANCH_MANAGER ||
        user.role?.slug === SYSTEM_ROLE_SLUGS.TRAINER;
      const assignedBranchIds = Array.from(
        new Set([
          ...user.userBranches.map(({ branchId: assignedBranchId }) => assignedBranchId),
          ...(user.branchId ? [user.branchId] : []),
        ])
      );
      if (
        isBranchLimited &&
        assignedBranchIds.length > 0 &&
        (assignedBranchIds.length !== 1 || !assignedBranchIds.includes(branchId))
      ) {
        throw new AppError("Branch managers and trainers can only be assigned to one branch", 400);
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

router.delete(
  "/:branchId",
  authenticate,
  requireOrganization,
  requirePermission("branches.manage"),
  validateRequest({
    params: branchParamSchema,
    query: z.object({ confirm: z.literal("true") }),
  }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const branchId = String(req.params.branchId);
      const existing = await prisma.branch.findFirst({
        where: { id: branchId, organizationId: orgId, deletedAt: null },
        select: { id: true, name: true },
      });
      if (!existing) {
        throw new AppError("Branch not found in your organization", 404);
      }

      const dependencyCounts = await prisma.$transaction([
        prisma.member.count({ where: { organizationId: orgId, branchId } }),
        prisma.membership.count({ where: { organizationId: orgId, branchId } }),
        prisma.payment.count({ where: { organizationId: orgId, branchId } }),
        prisma.invoice.count({ where: { organizationId: orgId, branchId } }),
        prisma.attendance.count({ where: { organizationId: orgId, branchId } }),
        prisma.staff.count({ where: { organizationId: orgId, branchId } }),
        prisma.trainer.count({ where: { organizationId: orgId, branchId } }),
        prisma.expense.count({ where: { organizationId: orgId, branchId } }),
        prisma.lead.count({ where: { organizationId: orgId, branchId } }),
        prisma.whatsAppMessage.count({ where: { organizationId: orgId, branchId } }),
        prisma.class.count({ where: { organizationId: orgId, branchId } }),
      ]);
      const dependencyCount = dependencyCounts.reduce((sum, count) => sum + count, 0);

      if (dependencyCount > 0) {
        throw new AppError(
          "Branch cannot be deleted because it contains business records. Deactivate it instead.",
          409,
          [],
          "BRANCH_HAS_DEPENDENCIES"
        );
      }

      const archived = await prisma.branch.update({
        where: { id: existing.id },
        data: { deletedAt: new Date(), status: "INACTIVE" },
      });
      invalidateOrgNamespace(orgId, "branches");
      invalidateOrgNamespace(orgId, "profile");
      invalidateOrgAnalyticsCache(orgId);
      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "BRANCH_ARCHIVED",
        targetType: "Branch",
        targetId: existing.id,
        metadata: { name: existing.name },
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Branch archived", archived);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
