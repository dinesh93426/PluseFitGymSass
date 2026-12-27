import {
  CreditTransactionType,
  OrganizationStatus,
  PlatformAdminRole,
  SubscriptionCycle,
  SubscriptionStatus,
  SupportTicketCategory,
  SupportTicketStatus,
  UserStatus,
} from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { validateRequest } from "../../middleware/validateRequest";
import {
  authenticatePlatformAdmin,
  requirePlatformAdminPermission,
  requirePlatformAdminSetupComplete,
} from "../../middleware/platformAdminAuth";
import { sendSuccess } from "../../utils/apiResponse";
import authRoutes from "./platform-admin.auth.routes";
import * as creditService from "./credits.service";
import * as adminService from "./platform-admin.service";
import customerManagementRoutes from "./customer-management.routes";
import platformAdminWhatsappRoutes from "./platform-admin-whatsapp.routes";
import salesRoutes from "../saas/sales.routes";

const router = Router();
const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
});
const idParamsSchema = z.object({ id: z.string().uuid() });
const organizationParamsSchema = z.object({ organizationId: z.string().uuid() });

const organizationListQuerySchema = listQuerySchema.extend({
  status: z.nativeEnum(OrganizationStatus).optional(),
});
const branchListQuerySchema = listQuerySchema.extend({
  organizationId: z.string().uuid().optional(),
});
const subscriptionListQuerySchema = listQuerySchema.extend({
  status: z.nativeEnum(SubscriptionStatus).optional(),
});
const creditListQuerySchema = listQuerySchema.extend({
  status: z.enum(["ACTIVE", "LOW", "EXPIRED"]).optional(),
});
const creditTransactionQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  organizationId: z.string().uuid().optional(),
  type: z.nativeEnum(CreditTransactionType).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const creditAdjustmentSchema = z.object({
  organizationId: z.string().uuid(),
  action: z.enum(["ADD", "DEDUCT", "PROMOTIONAL"]),
  amount: z.number().int().positive().max(2_000_000_000),
  reason: z.string().trim().min(5).max(500),
  idempotencyKey: z.string().trim().min(8).max(120),
  expiresAt: z.coerce.date().optional(),
});
const creditUsageRuleSchema = z.object({
  enabled: z.boolean(),
  creditUnitsPerUse: z.number().int().min(0).max(2_000_000_000),
  unitLabel: z.string().trim().min(2).max(60),
});
const organizationStatusSchema = z.object({
  status: z.enum(["ACTIVE", "SUSPENDED"]),
  reason: z.string().trim().min(5).max(500),
});
const branchLimitSchema = z.object({
  maxBranches: z.number().int().min(-1).max(100000),
  reason: z.string().trim().min(5).max(500),
});
const subscriptionActionSchema = z.object({
  action: z.enum(["CHANGE_PLAN", "EXTEND", "GRANT_TRIAL", "SUSPEND", "REACTIVATE"]),
  planId: z.string().uuid().optional(),
  cycle: z.nativeEnum(SubscriptionCycle).optional(),
  days: z.number().int().positive().max(3650).optional(),
  reason: z.string().trim().min(5).max(500),
});
const paymentReminderSchema = z.object({
  note: z.string().trim().min(1).max(2000),
  subject: z.string().trim().min(2).max(160).optional(),
  templateType: z.enum(["PAYMENT_REMINDER", "RENEWAL", "OFFER", "TRIAL_ENDING", "CUSTOM"]).optional(),
});
const planSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/),
  name: z.string().trim().min(2).max(80),
  category: z.string().trim().max(80).optional(),
  description: z.string().trim().max(500).optional(),
  monthlyPriceInr: z.number().min(0).max(100000000),
  annualPriceInr: z.number().min(0).max(1000000000),
  currency: z.string().trim().length(3).default("INR"),
  trialDays: z.number().int().min(0).max(365).default(14),
  trialEligible: z.boolean().default(true),
  maxBranches: z.number().int().min(-1).max(100000).default(1),
  maxMembers: z.number().int().min(-1).max(100000000).default(300),
  maxStaff: z.number().int().min(-1).max(1000000).default(5),
  maxWhatsappMessages: z.number().int().min(-1).max(100000000).default(0),
  maxAiTokensPerMonth: z.number().int().min(-1).max(1000000000).default(0),
  storageGb: z.number().int().min(-1).max(1000000).default(10),
  creditsIncluded: z.number().int().min(0).max(2_000_000_000).default(0),
  features: z.array(z.string().trim().min(1).max(80)).default([]),
  entitlements: z.record(z.string(), z.union([z.boolean(), z.number(), z.string()])).default({}),
  providerPlanIds: z.record(z.string(), z.string()).default({}),
  sortOrder: z.number().int().default(0),
  isPublic: z.boolean().default(true),
  isCustom: z.boolean().default(false),
  isActive: z.boolean().default(true),
});
const updatePlanSchema = planSchema.partial().omit({ code: true });
const adminUserCreateSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(254),
  password: z.string().min(12).max(128),
  role: z.nativeEnum(PlatformAdminRole),
});
const adminUserUpdateSchema = z.object({
  role: z.nativeEnum(PlatformAdminRole).optional(),
  status: z.nativeEnum(UserStatus).optional(),
}).refine((value) => value.role !== undefined || value.status !== undefined, {
  message: "At least one field must be provided",
});
const auditQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  action: z.string().trim().max(120).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});
const maintenanceSettingsSchema = z.object({
  enabled: z.boolean(),
  message: z.string().trim().min(3).max(500),
});

function requestMeta(req: { ip?: string }) {
  return { ipAddress: req.ip };
}

function csvCell(value: unknown) {
  const text = value === null || value === undefined ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

router.use("/auth", authRoutes);
router.use(authenticatePlatformAdmin, requirePlatformAdminSetupComplete);
router.use("/sales", salesRoutes);
router.use("/whatsapp", platformAdminWhatsappRoutes);
router.use("/organizations", customerManagementRoutes);

router.get(
  "/dashboard",
  requirePlatformAdminPermission("dashboard.read"),
  async (_req, res, next) => {
    try {
      return sendSuccess(res, "Platform overview retrieved", await adminService.getDashboardOverview());
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/settings/maintenance",
  requirePlatformAdminPermission("settings.read"),
  async (_req, res, next) => {
    try {
      return sendSuccess(res, "Maintenance settings retrieved", await adminService.getMaintenanceSettings());
    } catch (err) {
      next(err);
    }
  }
);

router.put(
  "/settings/maintenance",
  requirePlatformAdminPermission("settings.manage"),
  validateRequest({ body: maintenanceSettingsSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Maintenance settings updated",
        await adminService.updateMaintenanceSettings(req.platformAdmin!, req.body, requestMeta(req))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/revenue",
  requirePlatformAdminPermission("revenue.read"),
  async (_req, res, next) => {
    try {
      return sendSuccess(res, "Platform revenue overview retrieved", await adminService.getRevenueOverview());
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/organizations",
  requirePlatformAdminPermission("organizations.read"),
  validateRequest({ query: organizationListQuerySchema }),
  async (req, res, next) => {
    try {
      const query = organizationListQuerySchema.parse(req.query);
      return sendSuccess(res, "Gym organizations retrieved", await adminService.listOrganizations(query));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/organizations/:id",
  requirePlatformAdminPermission("organizations.read"),
  validateRequest({ params: idParamsSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Gym organization details retrieved",
        await adminService.getOrganizationDetail(String(req.params.id))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/organizations/:id/status",
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({ params: idParamsSchema, body: organizationStatusSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Gym account status updated",
        await adminService.changeOrganizationStatus(
          req.platformAdmin!,
          String(req.params.id),
          req.body,
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/organizations/:id/branch-limit",
  requirePlatformAdminPermission("branches.manage"),
  validateRequest({ params: idParamsSchema, body: branchLimitSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Organization branch limit updated",
        await adminService.updateOrganizationBranchLimit(
          req.platformAdmin!,
          String(req.params.id),
          req.body.maxBranches,
          req.body.reason,
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/plans/:id",
  requirePlatformAdminPermission("plans.manage"),
  validateRequest({ params: idParamsSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Plan deleted or archived according to its history",
        await adminService.deleteOrArchivePlan(
          req.platformAdmin!,
          String(req.params.id),
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/plans/:id/duplicate",
  requirePlatformAdminPermission("plans.manage"),
  validateRequest({
    params: idParamsSchema,
    body: z.object({
      code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/).optional(),
      name: z.string().trim().min(2).max(80).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Subscription plan duplicated as an inactive draft",
        await adminService.duplicatePlan(
          req.platformAdmin!,
          String(req.params.id),
          req.body,
          requestMeta(req)
        ),
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/branches",
  requirePlatformAdminPermission("branches.read"),
  validateRequest({ query: branchListQuerySchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Gym branches retrieved",
        await adminService.listBranches(branchListQuerySchema.parse(req.query))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/credits",
  requirePlatformAdminPermission("credits.read"),
  validateRequest({ query: creditListQuerySchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Organization credit accounts retrieved",
        await creditService.listCreditAccounts(creditListQuerySchema.parse(req.query))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/credits/adjust",
  requirePlatformAdminPermission("credits.manage"),
  validateRequest({ body: creditAdjustmentSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Credit transaction recorded",
        await creditService.adjustOrganizationCredits(
          req.platformAdmin!,
          req.body,
          requestMeta(req)
        ),
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/credits/usage-rules",
  requirePlatformAdminPermission("credits.read"),
  async (_req, res, next) => {
    try {
      return sendSuccess(res, "Credit usage rules retrieved", await creditService.getCreditUsageRules());
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/credits/usage-rules/:featureCode",
  requirePlatformAdminPermission("credits.manage"),
  validateRequest({
    params: z.object({ featureCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,60}$/) }),
    body: creditUsageRuleSchema,
  }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Credit usage rule updated",
        await creditService.updateCreditUsageRule(
          req.platformAdmin!,
          String(req.params.featureCode),
          req.body,
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/credit-transactions/export.csv",
  requirePlatformAdminPermission("credits.read"),
  validateRequest({
    query: creditTransactionQuerySchema.omit({ page: true, limit: true }),
  }),
  async (req, res, next) => {
    try {
      const query = creditTransactionQuerySchema
        .omit({ page: true, limit: true })
        .parse(req.query);
      const rows = await creditService.exportCreditTransactions(query);
      const header = [
        "Transaction ID",
        "Organization",
        "Organization ID",
        "Type",
        "Amount",
        "Previous Balance",
        "New Balance",
        "Reason",
        "Admin",
        "Date",
      ];
      const body = rows.map((row) =>
        [
          row.id,
          row.organization.name,
          row.organizationId,
          row.type,
          row.amount,
          row.previousBalance,
          row.newBalance,
          row.reason,
          row.actor?.email ?? "",
          row.createdAt.toISOString(),
        ]
          .map(csvCell)
          .join(",")
      );
      res.setHeader("Content-Type", "text/csv; charset=utf-8");
      res.setHeader("Content-Disposition", 'attachment; filename="fitboat-credit-transactions.csv"');
      return res.status(200).send([header.map(csvCell).join(","), ...body].join("\r\n"));
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/credit-transactions",
  requirePlatformAdminPermission("credits.read"),
  validateRequest({ query: creditTransactionQuerySchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Credit transactions retrieved",
        await creditService.listCreditTransactions(creditTransactionQuerySchema.parse(req.query))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/subscriptions",
  requirePlatformAdminPermission("subscriptions.read"),
  validateRequest({ query: subscriptionListQuerySchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Gym subscriptions retrieved",
        await adminService.listSubscriptions(subscriptionListQuerySchema.parse(req.query))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/subscriptions/:organizationId/payment-reminder",
  requirePlatformAdminPermission("subscriptions.manage"),
  validateRequest({ params: organizationParamsSchema, body: paymentReminderSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Unpaid subscription payment reminder sent",
        await adminService.sendSubscriptionPaymentReminder(
          req.platformAdmin!,
          String(req.params.organizationId),
          {
            note: req.body.note,
            subject: req.body.subject,
            templateType: req.body.templateType,
          },
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/subscriptions/:organizationId/actions",
  requirePlatformAdminPermission("subscriptions.manage"),
  validateRequest({ params: organizationParamsSchema, body: subscriptionActionSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Subscription administration action completed",
        await adminService.adjustSubscription(
          req.platformAdmin!,
          String(req.params.organizationId),
          req.body,
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/plans",
  requirePlatformAdminPermission("plans.read"),
  async (_req, res, next) => {
    try {
      return sendSuccess(res, "Subscription plans retrieved", await adminService.listPlans());
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/plans",
  requirePlatformAdminPermission("plans.manage"),
  validateRequest({ body: planSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Subscription plan created",
        await adminService.createPlan(req.platformAdmin!, req.body, requestMeta(req)),
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/plans/:id",
  requirePlatformAdminPermission("plans.manage"),
  validateRequest({ params: idParamsSchema, body: updatePlanSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Subscription plan updated",
        await adminService.updatePlan(req.platformAdmin!, String(req.params.id), req.body, requestMeta(req))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/users",
  requirePlatformAdminPermission("adminUsers.read"),
  async (_req, res, next) => {
    try {
      return sendSuccess(res, "Platform admin users retrieved", await adminService.listPlatformAdminUsers());
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/users",
  requirePlatformAdminPermission("adminUsers.manage"),
  validateRequest({ body: adminUserCreateSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Platform admin user created; password change is required at first login",
        await adminService.createPlatformAdminUser(req.platformAdmin!, req.body, requestMeta(req)),
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/users/:id",
  requirePlatformAdminPermission("adminUsers.manage"),
  validateRequest({ params: idParamsSchema, body: adminUserUpdateSchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Platform admin user updated",
        await adminService.updatePlatformAdminUser(
          req.platformAdmin!,
          String(req.params.id),
          req.body,
          requestMeta(req)
        )
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/audit-logs",
  requirePlatformAdminPermission("audit.read"),
  validateRequest({ query: auditQuerySchema }),
  async (req, res, next) => {
    try {
      return sendSuccess(
        res,
        "Platform audit logs retrieved",
        await adminService.listPlatformAuditLogs(auditQuerySchema.parse(req.query))
      );
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/email-logs",
  requirePlatformAdminPermission("dashboard.read"),
  async (_req, res, next) => {
    try {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
      const [sent, failed, queued, sent24h, failed24h, items] = await Promise.all([
        prisma.emailDeliveryLog.count({ where: { status: "SENT" } }),
        prisma.emailDeliveryLog.count({ where: { status: "FAILED" } }),
        prisma.emailDeliveryLog.count({ where: { status: "QUEUED" } }),
        prisma.emailDeliveryLog.count({ where: { status: "SENT", createdAt: { gte: since24h } } }),
        prisma.emailDeliveryLog.count({ where: { status: "FAILED", createdAt: { gte: since24h } } }),
        prisma.emailDeliveryLog.findMany({
          orderBy: { createdAt: "desc" },
          take: 40,
          select: {
            id: true,
            organizationId: true,
            toEmail: true,
            kind: true,
            subject: true,
            status: true,
            providerMessageId: true,
            errorMessage: true,
            sentAt: true,
            createdAt: true,
            organization: { select: { id: true, name: true } },
          },
        }),
      ]);
      return sendSuccess(res, "Platform email delivery statistics retrieved", {
        summary: {
          total: sent + failed + queued,
          sent,
          failed,
          queued,
          sent24h,
          failed24h,
        },
        items,
      });
    } catch (err) {
      next(err);
    }
  }
);

const complaintsQuerySchema = z.object({
  status: z.nativeEnum(SupportTicketStatus).optional(),
  category: z.nativeEnum(SupportTicketCategory).optional(),
  search: z.string().trim().max(120).optional(),
});

const updateComplaintSchema = z.object({
  status: z.nativeEnum(SupportTicketStatus),
  resolutionNotes: z.string().trim().max(2000).optional(),
});

router.get(
  "/complaints",
  requirePlatformAdminPermission("organizations.read"),
  validateRequest({ query: complaintsQuerySchema }),
  async (req, res, next) => {
    try {
      const query = complaintsQuerySchema.parse(req.query);
      const where = {
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.search
          ? {
              OR: [
                { ticketNumber: { contains: query.search, mode: "insensitive" as const } },
                { subject: { contains: query.search, mode: "insensitive" as const } },
                { description: { contains: query.search, mode: "insensitive" as const } },
                { organization: { name: { contains: query.search, mode: "insensitive" as const } } },
              ],
            }
          : {}),
      };

      const [tickets, openCount, inProgressCount, resolvedCount, closedCount] = await Promise.all([
        prisma.supportTicket.findMany({
          where,
          orderBy: { createdAt: "desc" },
          take: 100,
          include: {
            organization: {
              select: {
                id: true,
                name: true,
                email: true,
                phone: true,
                city: true,
                state: true,
                status: true,
              },
            },
          },
        }),
        prisma.supportTicket.count({ where: { status: "OPEN" } }),
        prisma.supportTicket.count({ where: { status: "IN_PROGRESS" } }),
        prisma.supportTicket.count({ where: { status: "RESOLVED" } }),
        prisma.supportTicket.count({ where: { status: "CLOSED" } }),
      ]);

      const userIds = Array.from(new Set(tickets.map((t) => t.userId)));
      const users = userIds.length
        ? await prisma.user.findMany({
            where: { id: { in: userIds } },
            select: { id: true, fullName: true, email: true, phone: true },
          })
        : [];
      const userMap = new Map(users.map((u) => [u.id, u]));

      return sendSuccess(res, "Gym complaints and support tickets retrieved", {
        summary: {
          total: openCount + inProgressCount + resolvedCount + closedCount,
          open: openCount,
          inProgress: inProgressCount,
          resolved: resolvedCount,
          closed: closedCount,
        },
        items: tickets.map((t) => ({
          id: t.id,
          ticketNumber: t.ticketNumber,
          category: t.category,
          priority: t.priority,
          status: t.status,
          subject: t.subject,
          description: t.description,
          pageUrl: t.pageUrl,
          resolutionNotes: t.resolutionNotes,
          createdAt: t.createdAt,
          updatedAt: t.updatedAt,
          organization: t.organization,
          submittedBy: userMap.get(t.userId) ?? null,
        })),
      });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/complaints/:id",
  requirePlatformAdminPermission("organizations.manage"),
  validateRequest({ params: idParamsSchema, body: updateComplaintSchema }),
  async (req, res, next) => {
    try {
      const id = String(req.params.id);
      const body = updateComplaintSchema.parse(req.body);

      const existing = await prisma.supportTicket.findUnique({ where: { id } });
      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Support ticket not found",
        });
      }

      const updated = await prisma.supportTicket.update({
        where: { id },
        data: {
          status: body.status,
          ...(body.resolutionNotes !== undefined
            ? { resolutionNotes: body.resolutionNotes || null }
            : {}),
        },
      });

      await prisma.platformAuditLog.create({
        data: {
          actorUserId: req.platformAdmin!.userId,
          action: "SUPPORT_TICKET_UPDATED",
          targetType: "SupportTicket",
          targetId: id,
          metadata: {
            ticketNumber: existing.ticketNumber,
            previousStatus: existing.status,
            newStatus: body.status,
          },
          ipAddress: req.ip?.slice(0, 64),
        },
      });

      return sendSuccess(res, "Complaint status updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
