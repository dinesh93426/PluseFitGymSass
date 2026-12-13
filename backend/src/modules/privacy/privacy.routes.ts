import crypto from "node:crypto";
import { ConsentType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { recordAuditLog } from "../../services/audit.service";
import { sendSuccess } from "../../utils/apiResponse";

const router = Router();

const consentSchema = z.object({
  consentType: z.nativeEnum(ConsentType),
  version: z.string().trim().min(1).max(20).default("1.0"),
  granted: z.boolean(),
  memberId: z.string().uuid().optional(),
});

const deletionRequestSchema = z.object({
  reason: z.string().trim().min(5).max(1000),
  confirmOrganizationName: z.string().trim().min(2).max(160),
});

router.get("/policies", (_req, res) => {
  return sendSuccess(res, "Policy metadata retrieved", {
    requiresLegalReview: true,
    legalReviewNote:
      "Draft policy templates are provided for pilot launch. Qualified legal counsel must review and approve these documents for DPDP Act (India) / GDPR / local jurisdiction compliance before public GA.",
    privacyPolicyVersion: "1.0-pilot",
    termsVersion: "1.0-pilot",
    dataRetentionDays: {
      auditLogs: 365,
      whatsappMessages: 180,
      cancelledInvoices: 2555,
      deletedAccountsGracePeriodDays: 30,
    },
  });
});

router.use(authenticate, requireOrganization);

router.get("/consents", async (req, res, next) => {
  try {
    const records = await prisma.userConsentRecord.findMany({
      where: {
        organizationId: req.auth!.organizationId,
        userId: req.auth!.userId,
      },
      orderBy: { grantedAt: "desc" },
    });
    return sendSuccess(res, "Consent records retrieved", records);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/consents",
  validateRequest({ body: consentSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof consentSchema>;
      const record = await prisma.userConsentRecord.create({
        data: {
          organizationId: req.auth!.organizationId,
          userId: body.memberId ? null : req.auth!.userId,
          memberId: body.memberId ?? null,
          consentType: body.consentType,
          version: body.version,
          granted: body.granted,
          ipAddress: req.ip ?? null,
          revokedAt: body.granted ? null : new Date(),
        },
      });

      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: body.granted ? "CONSENT_GRANTED" : "CONSENT_REVOKED",
        targetType: "UserConsentRecord",
        targetId: record.id,
        metadata: { consentType: body.consentType, version: body.version },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Consent preference recorded", record, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/data-export",
  requirePermission("organizations.manage"),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const [organization, branches, members, plans, memberships, invoices, payments, leads] =
        await Promise.all([
          prisma.organization.findFirst({ where: { id: orgId, deletedAt: null } }),
          prisma.branch.findMany({ where: { organizationId: orgId, deletedAt: null } }),
          prisma.member.findMany({ where: { organizationId: orgId, deletedAt: null }, take: 5000 }),
          prisma.membershipPlan.findMany({ where: { organizationId: orgId, deletedAt: null } }),
          prisma.membership.findMany({ where: { organizationId: orgId }, take: 5000 }),
          prisma.invoice.findMany({ where: { organizationId: orgId }, take: 5000 }),
          prisma.payment.findMany({ where: { organizationId: orgId }, take: 5000 }),
          prisma.lead.findMany({ where: { organizationId: orgId, deletedAt: null }, take: 5000 }),
        ]);

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "DATA_EXPORT_REQUESTED",
        targetType: "Organization",
        targetId: orgId,
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Organization data export generated", {
        exportedAt: new Date().toISOString(),
        organization,
        branches,
        members,
        membershipPlans: plans,
        memberships,
        invoices,
        payments,
        leads,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/account-deletion-request",
  requirePermission("organizations.manage"),
  validateRequest({ body: deletionRequestSchema }),
  async (req, res, next) => {
    try {
      const orgId = req.auth!.organizationId;
      const body = req.body as z.infer<typeof deletionRequestSchema>;
      const ticketNumber = `DEL-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;

      const ticket = await prisma.supportTicket.create({
        data: {
          organizationId: orgId,
          userId: req.auth!.userId,
          ticketNumber,
          category: "ACCOUNT_DELETION",
          priority: "HIGH",
          status: "OPEN",
          subject: `Account Deletion Request (${body.confirmOrganizationName})`,
          description: body.reason,
        },
      });

      await recordAuditLog({
        organizationId: orgId,
        actorUserId: req.auth!.userId,
        action: "ACCOUNT_DELETION_REQUESTED",
        targetType: "SupportTicket",
        targetId: ticket.id,
        metadata: { ticketNumber },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Account deletion request logged", ticket, 201);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
