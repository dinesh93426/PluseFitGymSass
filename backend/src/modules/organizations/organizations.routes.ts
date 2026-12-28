import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";
import { recordAuditLog } from "../../services/audit.service";
import { appCache, invalidateOrgCache, orgCacheKey } from "../../utils/cache";

const router = Router();

const updateOrgSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  legalName: z.string().trim().min(2).max(160).optional(),
  gstin: z.string().trim().max(20).nullable().optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().min(8).max(24).optional(),
  website: z.string().trim().max(200).nullable().optional(),
  address: z.string().trim().max(250).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  state: z.string().trim().max(80).nullable().optional(),
  country: z.string().trim().max(80).nullable().optional(),
  tagline: z.string().trim().max(200).nullable().optional(),
});

router.get(
  "/current",
  authenticate,
  requireOrganization,
  requirePermission("organizations.view"),
  async (req, res, next) => {
    try {
      const org = await appCache.getOrSet(
        orgCacheKey(req.auth!.organizationId, "profile", "current"),
        45_000,
        async () =>
          prisma.organization.findFirst({
            where: { id: req.auth!.organizationId, deletedAt: null },
            include: {
              branches: {
                where: { deletedAt: null },
                select: { id: true, code: true, name: true, city: true, status: true },
              },
            },
          })
      );
      if (!org) throw new AppError("Organization not found", 404);
      return sendSuccess(res, "Organization retrieved", org);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/current",
  authenticate,
  requireOrganization,
  requirePermission("organizations.manage"),
  validateRequest({ body: updateOrgSchema }),
  async (req, res, next) => {
    try {
      const updated = await prisma.organization.update({
        where: { id: req.auth!.organizationId },
        data: req.body,
      });
      invalidateOrgCache(req.auth!.organizationId);
      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: "ORGANIZATION_UPDATED",
        targetType: "Organization",
        targetId: req.auth!.organizationId,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "Organization profile updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
