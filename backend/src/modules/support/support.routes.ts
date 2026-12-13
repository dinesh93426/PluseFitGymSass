import crypto from "node:crypto";
import { SupportTicketCategory, SupportTicketPriority, SupportTicketStatus } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { recordAuditLog } from "../../services/audit.service";
import { AppError, sendSuccess } from "../../utils/apiResponse";

const router = Router();

const createTicketSchema = z.object({
  category: z.nativeEnum(SupportTicketCategory).default("SUPPORT"),
  priority: z.nativeEnum(SupportTicketPriority).default("MEDIUM"),
  subject: z.string().trim().min(3).max(160),
  description: z.string().trim().min(10).max(4000),
  pageUrl: z.string().trim().max(300).optional(),
});

const updateTicketSchema = z.object({
  status: z.nativeEnum(SupportTicketStatus).optional(),
  resolutionNotes: z.string().trim().max(2000).optional(),
});

router.get("/maintenance", async (_req, res, next) => {
  try {
    const setting = await prisma.platformSetting.findUnique({ where: { key: "maintenance_mode" } });
    const value = (setting?.valueJson as { enabled?: boolean; message?: string } | null) ?? {
      enabled: false,
      message: "",
    };
    return sendSuccess(res, "Maintenance status retrieved", {
      enabled: Boolean(value.enabled),
      message: value.message ?? "",
    });
  } catch (err) {
    next(err);
  }
});

router.use(authenticate, requireOrganization);

router.get("/tickets", async (req, res, next) => {
  try {
    const tickets = await prisma.supportTicket.findMany({
      where: { organizationId: req.auth!.organizationId },
      orderBy: { createdAt: "desc" },
      take: 100,
    });
    return sendSuccess(res, "Support tickets retrieved", tickets);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/tickets",
  validateRequest({ body: createTicketSchema }),
  async (req, res, next) => {
    try {
      const body = createTicketSchema.parse(req.body);
      const ticketNumber = `TKT-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
      const ticket = await prisma.supportTicket.create({
        data: {
          organizationId: req.auth!.organizationId,
          userId: req.auth!.userId,
          ticketNumber,
          category: body.category,
          priority: body.priority,
          status: "OPEN",
          subject: body.subject,
          description: body.description,
          pageUrl: body.pageUrl ?? null,
        },
      });

      await recordAuditLog({
        organizationId: req.auth!.organizationId,
        actorUserId: req.auth!.userId,
        action: "SUPPORT_TICKET_CREATED",
        targetType: "SupportTicket",
        targetId: ticket.id,
        metadata: { ticketNumber, category: body.category, priority: body.priority },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Support ticket created", ticket, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/tickets/:id",
  validateRequest({ params: z.object({ id: z.string().uuid() }), body: updateTicketSchema }),
  async (req, res, next) => {
    try {
      const existing = await prisma.supportTicket.findFirst({
        where: { id: String(req.params.id), organizationId: req.auth!.organizationId },
      });
      if (!existing) throw new AppError("Support ticket not found", 404);

      const body = updateTicketSchema.parse(req.body);
      const updated = await prisma.supportTicket.update({
        where: { id: existing.id },
        data: {
          ...(body.status ? { status: body.status } : {}),
          ...(body.resolutionNotes !== undefined ? { resolutionNotes: body.resolutionNotes } : {}),
        },
      });

      await recordAuditLog({
        organizationId: existing.organizationId,
        actorUserId: req.auth!.userId,
        action: "SUPPORT_TICKET_UPDATED",
        targetType: "SupportTicket",
        targetId: existing.id,
        metadata: {
          previousStatus: existing.status,
          status: updated.status,
          resolutionNotesChanged: body.resolutionNotes !== undefined,
        },
        ipAddress: req.ip,
      });

      return sendSuccess(res, "Support ticket updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/audit-logs",
  requirePermission("organizations.view"),
  async (req, res, next) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1));
      const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 30)));
      const skip = (page - 1) * limit;
      const where = { organizationId: req.auth!.organizationId };

      const [total, items] = await Promise.all([
        prisma.auditLog.count({ where }),
        prisma.auditLog.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: limit,
        }),
      ]);

      return sendSuccess(res, "Audit logs retrieved", {
        items,
        pagination: {
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
