import { SubscriptionCycle, SubscriptionStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import {
  authenticatePlatformAdmin,
  requirePlatformAdminPermission,
  requirePlatformAdminRole,
} from "../../middleware/platformAdminAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";
import { prisma } from "../../config/database";
import { requestPasswordReset } from "../auth/auth.service";
import * as customerService from "./customer-management.service";

const router = Router();
const idParams = z.object({ id: z.string().uuid() });
const customerFields = {
  ownerFullName: z.string().trim().min(2).max(120),
  ownerEmail: z.string().trim().email().max(254),
  ownerPhone: z.string().trim().min(5).max(24),
  ownerAlternatePhone: z.string().trim().max(24).optional(),
  businessName: z.string().trim().min(2).max(160),
  legalName: z.string().trim().max(160).optional(),
  businessType: z.string().trim().max(80).optional(),
  businessEmail: z.string().trim().email().max(254),
  businessPhone: z.string().trim().min(5).max(24),
  businessAlternatePhone: z.string().trim().max(24).optional(),
  website: z.string().trim().url().max(255).optional().or(z.literal("")),
  logoUrl: z.string().trim().url().max(500).optional().or(z.literal("")),
  address: z.string().trim().min(3).max(500),
  city: z.string().trim().min(2).max(100),
  state: z.string().trim().max(100).optional(),
  country: z.string().trim().min(2).max(100).default("India"),
  postalCode: z.string().trim().max(20).optional(),
  gstin: z.string().trim().max(32).optional(),
  businessDescription: z.string().trim().max(2000).optional(),
  initialBranchName: z.string().trim().min(2).max(120),
  initialBranchAddress: z.string().trim().min(3).max(500),
  initialBranchCity: z.string().trim().min(2).max(100),
  initialBranchPhone: z.string().trim().min(5).max(24),
  initialBranchManager: z.string().trim().max(120).optional(),
  planId: z.string().uuid(),
  cycle: z.nativeEnum(SubscriptionCycle),
  subscriptionStatus: z.nativeEnum(SubscriptionStatus),
  startsAt: z.coerce.date(),
  expiresAt: z.coerce.date(),
  trialDays: z.number().int().min(0).max(365).default(14),
  billingArrangement: z.enum(["MANUALLY_PROVISIONED", "COMPLIMENTARY"]),
  internalNotes: z.string().trim().max(2000).optional(),
  maxBranches: z.number().int().min(-1).max(100000).optional(),
  maxMembers: z.number().int().min(-1).max(100000000).optional(),
  maxStaff: z.number().int().min(-1).max(1000000).optional(),
  maxWhatsappMessages: z.number().int().min(-1).max(100000000).optional(),
  maxAiTokensPerMonth: z.number().int().min(-1).max(1000000000).optional(),
  storageGb: z.number().int().min(-1).max(1000000).optional(),
  featureOverrides: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{1,60}$/), z.boolean()).default({}),
  initialCredits: z.number().int().min(0).max(2_000_000_000).default(0),
  creditExpiresAt: z.coerce.date().optional(),
};
const createCustomerSchema = z.object(customerFields).refine(
  (value) => value.expiresAt > value.startsAt,
  { message: "Subscription expiry must be after its start date", path: ["expiresAt"] }
);
const updateCustomerSchema = z.object({
  businessName: z.string().trim().min(2).max(160).optional(),
  legalName: z.string().trim().max(160).optional(),
  businessType: z.string().trim().max(80).nullable().optional(),
  businessEmail: z.string().trim().email().max(254).optional(),
  businessPhone: z.string().trim().min(5).max(24).optional(),
  businessAlternatePhone: z.string().trim().max(24).nullable().optional(),
  website: z.string().trim().url().max(255).nullable().optional(),
  logoUrl: z.string().trim().url().max(500).nullable().optional(),
  address: z.string().trim().max(500).nullable().optional(),
  city: z.string().trim().max(100).nullable().optional(),
  state: z.string().trim().max(100).nullable().optional(),
  country: z.string().trim().max(100).nullable().optional(),
  postalCode: z.string().trim().max(20).nullable().optional(),
  gstin: z.string().trim().max(32).nullable().optional(),
  businessDescription: z.string().trim().max(2000).nullable().optional(),
  ownerFullName: z.string().trim().min(2).max(120).optional(),
  ownerEmail: z.string().trim().email().max(254).optional(),
  ownerPhone: z.string().trim().max(24).nullable().optional(),
  ownerAlternatePhone: z.string().trim().max(24).nullable().optional(),
  maxBranches: z.number().int().min(-1).max(100000).optional(),
  maxMembers: z.number().int().min(-1).max(100000000).optional(),
  maxStaff: z.number().int().min(-1).max(1000000).optional(),
  maxWhatsappMessages: z.number().int().min(-1).max(100000000).optional(),
  maxAiTokensPerMonth: z.number().int().min(-1).max(1000000000).optional(),
  storageGb: z.number().int().min(-1).max(1000000).optional(),
  featureOverrides: z.record(z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{1,60}$/), z.boolean()).optional(),
  planId: z.string().uuid().optional(),
  cycle: z.nativeEnum(SubscriptionCycle).optional(),
  subscriptionStartsAt: z.coerce.date().optional(),
  subscriptionExpiresAt: z.coerce.date().optional(),
}).refine((value) => Object.values(value).some((item) => item !== undefined), {
  message: "At least one customer field must be provided",
});

router.post(
  "/",
  authenticatePlatformAdmin,
  requirePlatformAdminRole("SUPER_ADMIN"),
  validateRequest({ body: createCustomerSchema }),
  async (req, res, next) => {
    try {
      const created = await customerService.createCustomer(
        req.platformAdmin!,
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(res, created.invitationMessage, created, 201);
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  "/:id",
  authenticatePlatformAdmin,
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({ params: idParams, body: updateCustomerSchema }),
  async (req, res, next) => {
    try {
      const result = await customerService.updateCustomer(
        req.platformAdmin!,
        String(req.params.id),
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(res, "Customer details updated", result);
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/:id/password-reset",
  authenticatePlatformAdmin,
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({ params: idParams }),
  async (req, res, next) => {
    try {
      const owner = await prisma.user.findFirst({
        where: {
          organizationId: String(req.params.id),
          deletedAt: null,
          userRoles: { some: { role: { slug: "GYM_OWNER" } } },
        },
        orderBy: { createdAt: "asc" },
        select: { id: true, email: true },
      });
      if (!owner) throw new AppError("Gym owner account not found", 404);
      const delivered = await requestPasswordReset(owner.email, { ipAddress: req.ip });
      await prisma.platformAuditLog.create({
        data: {
          actorUserId: req.platformAdmin!.userId,
          action: delivered ? "CUSTOMER_PASSWORD_RESET_SENT" : "CUSTOMER_PASSWORD_RESET_DELIVERY_FAILED",
          targetType: "User",
          targetId: owner.id,
          metadata: { delivered },
          ipAddress: req.ip,
        },
      });
      return sendSuccess(
        res,
        delivered
          ? "A secure password reset link was sent to the owner."
          : "The owner was not emailed because email delivery is unconfigured or failed.",
        { delivered }
      );
    } catch (error) {
      next(error);
    }
  }
);

router.post(
  "/:id/temporary-password",
  authenticatePlatformAdmin,
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({
    params: idParams,
    body: z.object({
      password: z.string().min(12).max(128),
      forcePasswordChange: z.boolean().default(true),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await customerService.setCustomerTemporaryPassword(
        req.platformAdmin!,
        String(req.params.id),
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(res, "Temporary password set and existing sessions revoked", result);
    } catch (error) {
      next(error);
    }
  }
);

router.patch(
  "/:id/archive",
  authenticatePlatformAdmin,
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({
    params: idParams,
    body: z.object({ reason: z.string().trim().min(5).max(500) }),
  }),
  async (req, res, next) => {
    try {
      const result = await customerService.archiveCustomer(
        req.platformAdmin!,
        String(req.params.id),
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(res, "Gym organization archived", result);
    } catch (error) {
      next(error);
    }
  }
);

router.get(
  "/:id/deletion-preview",
  authenticatePlatformAdmin,
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({ params: idParams }),
  async (req, res, next) => {
    try {
      const result = await customerService.getCustomerDeletionPreview(String(req.params.id));
      return sendSuccess(res, "Permanent deletion dependency preview retrieved", result);
    } catch (error) {
      next(error);
    }
  }
);

router.delete(
  "/:id",
  authenticatePlatformAdmin,
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({
    params: idParams,
    body: z.object({
      confirmName: z.string().trim().min(2).max(160),
      force: z.boolean().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await customerService.permanentlyDeleteCustomer(
        req.platformAdmin!,
        String(req.params.id),
        req.body,
        { ipAddress: req.ip }
      );
      return sendSuccess(res, "Eligible gym organization permanently deleted", result);
    } catch (error) {
      next(error);
    }
  }
);

export default router;
