import { Prisma, TaxMode } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { recordAuditLog } from "../../services/audit.service";
import { AppError, sendSuccess } from "../../utils/apiResponse";

const router = Router();

export const ONBOARDING_STEPS = [
  { step: 1, key: "owner_registration", title: "Gym Owner Registration" },
  { step: 2, key: "organization_creation", title: "Organization Creation" },
  { step: 3, key: "gym_profile", title: "Gym Profile Setup" },
  { step: 4, key: "branch_creation", title: "Branch Creation" },
  { step: 5, key: "business_contact", title: "Business Contact Information" },
  { step: 6, key: "branding", title: "Logo & Branding Configuration" },
  { step: 7, key: "localization", title: "Currency, Timezone & Locale" },
  { step: 8, key: "gst_tax", title: "GST & Tax Configuration" },
  { step: 9, key: "invoice_billing", title: "Invoice Numbering & Billing Settings" },
  { step: 10, key: "membership_plans", title: "Membership Plan Creation" },
  { step: 11, key: "staff_invitation", title: "Staff & Trainer Invitation" },
  { step: 12, key: "whatsapp_setup", title: "WhatsApp Integration Setup" },
  { step: 13, key: "member_import", title: "Initial Member Import" },
  { step: 14, key: "completion", title: "Onboarding Completion" },
] as const;

const saveProgressSchema = z.object({
  currentStep: z.number().int().min(1).max(14),
  completedSteps: z.array(z.number().int().min(1).max(14)).optional(),
  skippedSteps: z.array(z.number().int().min(1).max(14)).optional(),
  organization: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      legalName: z.string().trim().min(2).max(160).optional(),
      tagline: z.string().trim().max(200).nullable().optional(),
      website: z.string().trim().max(200).nullable().optional(),
      email: z.string().trim().email().optional(),
      phone: z.string().trim().min(8).max(24).optional(),
      address: z.string().trim().max(250).nullable().optional(),
      city: z.string().trim().max(80).nullable().optional(),
      state: z.string().trim().max(80).nullable().optional(),
      country: z.string().trim().max(80).nullable().optional(),
      logoUrl: z.string().trim().max(500).nullable().optional(),
      brandColor: z
        .string()
        .trim()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      timezone: z.string().trim().min(2).max(60).optional(),
      currency: z.string().trim().min(3).max(6).optional(),
      locale: z.string().trim().min(2).max(20).optional(),
      gstin: z.string().trim().max(20).nullable().optional(),
    })
    .optional(),
  taxSettings: z
    .object({
      gstEnabled: z.boolean().optional(),
      gstin: z.string().trim().max(20).nullable().optional(),
      legalName: z.string().trim().max(160).nullable().optional(),
      state: z.string().trim().max(80).nullable().optional(),
      defaultTaxRatePct: z.number().min(0).max(50).optional(),
      defaultTaxMode: z.nativeEnum(TaxMode).optional(),
      invoicePrefix: z.string().trim().min(1).max(12).optional(),
      receiptPrefix: z.string().trim().min(1).max(12).optional(),
      refundPrefix: z.string().trim().min(1).max(12).optional(),
      allowOverpaymentAdvance: z.boolean().optional(),
    })
    .optional(),
});

router.use(authenticate, requireOrganization);

router.get(
  "/",
  requirePermission("organizations.view"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const [org, branchesCount, plansCount, staffCount, membersCount, waConn] = await Promise.all([
        prisma.organization.findFirst({
          where: { id: orgId, deletedAt: null },
          include: {
            taxSettings: true,
            branches: {
              where: { deletedAt: null },
              orderBy: { createdAt: "asc" },
              take: 5,
            },
          },
        }),
        prisma.branch.count({ where: { organizationId: orgId, deletedAt: null } }),
        prisma.membershipPlan.count({ where: { organizationId: orgId, deletedAt: null } }),
        prisma.staff.count({ where: { organizationId: orgId, deletedAt: null } }),
        prisma.member.count({ where: { organizationId: orgId, deletedAt: null } }),
        prisma.whatsAppConnection.findUnique({
          where: { organizationId: orgId },
          select: { status: true, displayPhoneNumber: true },
        }),
      ]);

      if (!org) throw new AppError("Organization not found", 404);

      const savedState = (org.onboardingStateJson as {
        completedSteps?: number[];
        skippedSteps?: number[];
      } | null) ?? { completedSteps: [1, 2], skippedSteps: [] };

      const autoCompleted = new Set<number>(savedState.completedSteps ?? [1, 2]);
      autoCompleted.add(1);
      autoCompleted.add(2);
      if (branchesCount > 0) autoCompleted.add(4);
      if (org.email && org.phone) autoCompleted.add(5);
      if (org.currency && org.timezone && org.locale) autoCompleted.add(7);
      if (org.taxSettings) {
        autoCompleted.add(8);
        autoCompleted.add(9);
      }
      if (plansCount > 0) autoCompleted.add(10);
      if (staffCount > 0) autoCompleted.add(11);
      if (waConn?.status === "CONNECTED") autoCompleted.add(12);
      if (membersCount > 0) autoCompleted.add(13);
      if (org.onboardingCompleted) autoCompleted.add(14);

      const skipped = new Set<number>(savedState.skippedSteps ?? []);

      return sendSuccess(res, "Onboarding state retrieved", {
        organizationId: org.id,
        onboardingCompleted: org.onboardingCompleted,
        onboardingStep: org.onboardingStep,
        onboardingCompletedAt: org.onboardingCompletedAt,
        organization: {
          id: org.id,
          name: org.name,
          legalName: org.legalName,
          tagline: org.tagline,
          website: org.website,
          email: org.email,
          phone: org.phone,
          address: org.address,
          city: org.city,
          state: org.state,
          country: org.country,
          gstin: org.gstin,
          logoUrl: org.logoUrl,
          brandColor: org.brandColor ?? "#075B55",
          timezone: org.timezone,
          currency: org.currency,
          locale: org.locale,
        },
        taxSettings: org.taxSettings,
        branches: org.branches,
        metrics: {
          branchesCount,
          plansCount,
          staffCount,
          membersCount,
          whatsappStatus: waConn?.status ?? "DISCONNECTED",
        },
        steps: ONBOARDING_STEPS.map((s) => ({
          ...s,
          status: autoCompleted.has(s.step)
            ? "completed"
            : skipped.has(s.step)
              ? "skipped"
              : "pending",
        })),
        progressPct: Math.round((autoCompleted.size / ONBOARDING_STEPS.length) * 100),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/progress",
  requirePermission("organizations.manage"),
  validateRequest({ body: saveProgressSchema }),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const body = req.body as z.infer<typeof saveProgressSchema>;

      const existing = await prisma.organization.findFirst({
        where: { id: orgId, deletedAt: null },
        select: { id: true, onboardingStateJson: true, legalName: true, state: true, gstin: true },
      });
      if (!existing) throw new AppError("Organization not found", 404);

      const prevState = (existing.onboardingStateJson as {
        completedSteps?: number[];
        skippedSteps?: number[];
      } | null) ?? {};

      const nextCompleted = Array.from(
        new Set([...(prevState.completedSteps ?? [1, 2]), ...(body.completedSteps ?? [])])
      ).sort((a, b) => a - b);

      const nextSkipped = Array.from(
        new Set([...(prevState.skippedSteps ?? []), ...(body.skippedSteps ?? [])])
      )
        .filter((s) => !nextCompleted.includes(s))
        .sort((a, b) => a - b);

      const updated = await prisma.$transaction(async (tx) => {
        const orgUpdateData: Prisma.OrganizationUpdateInput = {
          ...(body.organization ?? {}),
          onboardingStep: body.currentStep,
          onboardingStateJson: {
            completedSteps: nextCompleted,
            skippedSteps: nextSkipped,
            lastUpdatedAt: new Date().toISOString(),
          },
        };

        const org = await tx.organization.update({
          where: { id: orgId },
          data: orgUpdateData,
        });

        if (body.taxSettings) {
          await tx.organizationTaxSettings.upsert({
            where: { organizationId: orgId },
            create: {
              organizationId: orgId,
              gstEnabled: body.taxSettings.gstEnabled ?? true,
              gstin: body.taxSettings.gstin ?? existing.gstin,
              legalName: body.taxSettings.legalName ?? existing.legalName,
              state: body.taxSettings.state ?? existing.state,
              defaultTaxRatePct: body.taxSettings.defaultTaxRatePct ?? 18,
              defaultTaxMode: body.taxSettings.defaultTaxMode ?? "EXCLUSIVE",
              invoicePrefix: body.taxSettings.invoicePrefix ?? "INV",
              receiptPrefix: body.taxSettings.receiptPrefix ?? "RCP",
              refundPrefix: body.taxSettings.refundPrefix ?? "RFN",
              allowOverpaymentAdvance: body.taxSettings.allowOverpaymentAdvance ?? false,
            },
            update: {
              ...(body.taxSettings.gstEnabled !== undefined
                ? { gstEnabled: body.taxSettings.gstEnabled }
                : {}),
              ...(body.taxSettings.gstin !== undefined ? { gstin: body.taxSettings.gstin } : {}),
              ...(body.taxSettings.legalName !== undefined
                ? { legalName: body.taxSettings.legalName }
                : {}),
              ...(body.taxSettings.state !== undefined ? { state: body.taxSettings.state } : {}),
              ...(body.taxSettings.defaultTaxRatePct !== undefined
                ? { defaultTaxRatePct: body.taxSettings.defaultTaxRatePct }
                : {}),
              ...(body.taxSettings.defaultTaxMode !== undefined
                ? { defaultTaxMode: body.taxSettings.defaultTaxMode }
                : {}),
              ...(body.taxSettings.invoicePrefix !== undefined
                ? { invoicePrefix: body.taxSettings.invoicePrefix }
                : {}),
              ...(body.taxSettings.receiptPrefix !== undefined
                ? { receiptPrefix: body.taxSettings.receiptPrefix }
                : {}),
              ...(body.taxSettings.refundPrefix !== undefined
                ? { refundPrefix: body.taxSettings.refundPrefix }
                : {}),
              ...(body.taxSettings.allowOverpaymentAdvance !== undefined
                ? { allowOverpaymentAdvance: body.taxSettings.allowOverpaymentAdvance }
                : {}),
            },
          });
        }

        return org;
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "ONBOARDING_PROGRESS_SAVED",
        targetType: "Organization",
        targetId: orgId,
        metadata: { currentStep: body.currentStep },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Onboarding progress saved", {
        onboardingStep: updated.onboardingStep,
        onboardingCompleted: updated.onboardingCompleted,
        completedSteps: nextCompleted,
        skippedSteps: nextSkipped,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/complete",
  requirePermission("organizations.manage"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const org = await prisma.organization.findFirst({
        where: { id: orgId, deletedAt: null },
        select: { id: true, onboardingStateJson: true },
      });
      if (!org) throw new AppError("Organization not found", 404);

      const prevState = (org.onboardingStateJson as {
        completedSteps?: number[];
        skippedSteps?: number[];
      } | null) ?? {};

      const completedSteps = Array.from(
        new Set([...(prevState.completedSteps ?? []), 1, 2, 14])
      ).sort((a, b) => a - b);

      const updated = await prisma.organization.update({
        where: { id: orgId },
        data: {
          onboardingCompleted: true,
          onboardingStep: 14,
          onboardingCompletedAt: new Date(),
          onboardingStateJson: {
            completedSteps,
            skippedSteps: prevState.skippedSteps ?? [],
            completedAt: new Date().toISOString(),
          },
        },
        select: {
          id: true,
          onboardingCompleted: true,
          onboardingStep: true,
          onboardingCompletedAt: true,
        },
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "ONBOARDING_COMPLETED",
        targetType: "Organization",
        targetId: orgId,
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Gym onboarding completed", updated);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
