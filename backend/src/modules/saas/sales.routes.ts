import { Prisma, SalesProspectStatus } from "@prisma/client";
import { Request, Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { requirePlatformAdminPermission } from "../../middleware/platformAdminAuth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";

const router = Router();

const prospectSchema = z.object({
  gymName: z.string().trim().min(2).max(160),
  location: z.string().trim().max(200).optional(),
  ownerName: z.string().trim().max(120).optional(),
  ownerEmail: z.string().trim().email().optional(),
  ownerPhone: z.string().trim().max(24).optional(),
  leadSource: z.string().trim().max(80).optional(),
  websiteAvailable: z.boolean().default(false),
  currentSoftware: z.string().trim().max(120).optional(),
  businessSize: z.string().trim().max(80).optional(),
  estimatedMemberCount: z.number().int().min(0).optional(),
  status: z.nativeEnum(SalesProspectStatus).default("NEW"),
  followUpAt: z.string().datetime().optional(),
  demoScheduledAt: z.string().datetime().optional(),
  notes: z.string().trim().max(5000).optional(),
});

const updateProspectSchema = prospectSchema.partial().extend({
  followUpAt: z.string().datetime().nullable().optional(),
  demoScheduledAt: z.string().datetime().nullable().optional(),
});
const activitySchema = z.object({
  action: z.string().trim().min(2).max(120),
  details: z.record(z.string(), z.unknown()).optional(),
});

async function writeSalesAudit(
  req: Request,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Prisma.InputJsonValue
) {
  await prisma.platformAuditLog.create({
    data: {
      actorUserId: req.platformAdmin!.userId,
      action,
      targetType,
      targetId,
      metadata,
      ipAddress: req.ip,
    },
  });
}

router.get("/summary", requirePlatformAdminPermission("sales.read"), async (_req, res, next) => {
  try {
    const [total, grouped] = await Promise.all([
      prisma.salesProspect.count(),
      prisma.salesProspect.groupBy({ by: ["status"], _count: { _all: true } }),
    ]);
    const count = (status: SalesProspectStatus) =>
      grouped.find((item) => item.status === status)?._count._all ?? 0;
    const trialStarted = count("TRIAL_STARTED");
    const converted = count("CONVERTED");
    const demoCompleted = count("DEMO_COMPLETED");
    return sendSuccess(res, "Sales pipeline summary retrieved", {
      totalProspects: total,
      contacted: count("CONTACTED"),
      demosCompleted: demoCompleted,
      trialsStarted: trialStarted,
      paidConversions: converted,
      conversionRate: total ? Number(((converted / total) * 100).toFixed(1)) : 0,
      pipeline: grouped.map((item) => ({ status: item.status, count: item._count._all })),
    });
  } catch (err) {
    next(err);
  }
});

router.get("/", requirePlatformAdminPermission("sales.read"), async (req, res, next) => {
  try {
    const page = Math.max(1, Number(req.query.page ?? 1));
    const limit = Math.min(100, Math.max(1, Number(req.query.limit ?? 30)));
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    if (status && !Object.values(SalesProspectStatus).includes(status as SalesProspectStatus)) {
      throw new AppError("Invalid sales prospect status", 400);
    }
    const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
    const where: Prisma.SalesProspectWhereInput = {
      ...(status ? { status: status as SalesProspectStatus } : {}),
      ...(search
        ? {
            OR: [
              { gymName: { contains: search, mode: "insensitive" } },
              { location: { contains: search, mode: "insensitive" } },
              { ownerName: { contains: search, mode: "insensitive" } },
              { ownerEmail: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [total, prospects] = await Promise.all([
      prisma.salesProspect.count({ where }),
      prisma.salesProspect.findMany({
        where,
        include: { activities: { orderBy: { createdAt: "desc" }, take: 3 } },
        orderBy: [{ followUpAt: "asc" }, { updatedAt: "desc" }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);
    return sendSuccess(res, "Sales prospects retrieved", {
      items: prospects,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/",
  requirePlatformAdminPermission("sales.manage"),
  validateRequest({ body: prospectSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof prospectSchema>;
      const prospect = await prisma.salesProspect.create({
        data: {
          ...body,
          followUpAt: body.followUpAt ? new Date(body.followUpAt) : null,
          demoScheduledAt: body.demoScheduledAt ? new Date(body.demoScheduledAt) : null,
          createdByUserId: req.platformAdmin!.userId,
        },
      });
      await prisma.salesActivity.create({
        data: {
          prospectId: prospect.id,
          actorUserId: req.platformAdmin!.userId,
          action: "PROSPECT_CREATED",
        },
      });
      await writeSalesAudit(req, "SAAS_PROSPECT_CREATED", "SalesProspect", prospect.id, {
        gymName: prospect.gymName,
      });
      return sendSuccess(res, "Sales prospect created", prospect, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePlatformAdminPermission("sales.manage"),
  validateRequest({ params: z.object({ id: z.string().uuid() }), body: updateProspectSchema }),
  async (req, res, next) => {
    try {
      const existing = await prisma.salesProspect.findUnique({ where: { id: req.params.id } });
      if (!existing) throw new AppError("Sales prospect not found", 404);
      const body = req.body as z.infer<typeof updateProspectSchema>;
      const prospect = await prisma.salesProspect.update({
        where: { id: existing.id },
        data: {
          ...body,
          ...(body.followUpAt !== undefined ? { followUpAt: body.followUpAt ? new Date(body.followUpAt) : null } : {}),
          ...(body.demoScheduledAt !== undefined ? { demoScheduledAt: body.demoScheduledAt ? new Date(body.demoScheduledAt) : null } : {}),
          updatedAt: new Date(),
        },
      });
      const changedFields = Object.keys(body);
      if (changedFields.length) {
        await prisma.salesActivity.create({
          data: {
            prospectId: prospect.id,
            actorUserId: req.platformAdmin!.userId,
            action: body.status ? `STATUS_CHANGED_TO_${body.status}` : "PROSPECT_UPDATED",
            details: { changedFields } as Prisma.InputJsonValue,
          },
        });
      }
      await writeSalesAudit(req, "SAAS_PROSPECT_UPDATED", "SalesProspect", prospect.id, {
        changedFields,
      });
      return sendSuccess(res, "Sales prospect updated", prospect);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/activities",
  requirePlatformAdminPermission("sales.manage"),
  validateRequest({
    params: z.object({ id: z.string().uuid() }),
    body: activitySchema,
  }),
  async (req, res, next) => {
    try {
      const exists = await prisma.salesProspect.findUnique({
        where: { id: req.params.id },
        select: { id: true },
      });
      if (!exists) throw new AppError("Sales prospect not found", 404);
      const body = req.body as z.infer<typeof activitySchema>;
      const activity = await prisma.salesActivity.create({
        data: {
          prospectId: exists.id,
          actorUserId: req.platformAdmin!.userId,
          action: body.action,
          details: body.details as Prisma.InputJsonValue | undefined,
        },
      });
      await writeSalesAudit(req, "SAAS_PROSPECT_ACTIVITY_ADDED", "SalesProspect", exists.id, {
        activity: body.action,
      });
      return sendSuccess(res, "Prospect activity added", activity, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id/activities",
  requirePlatformAdminPermission("sales.read"),
  validateRequest({ params: z.object({ id: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const prospect = await prisma.salesProspect.findUnique({
        where: { id: req.params.id },
        select: { id: true },
      });
      if (!prospect) throw new AppError("Sales prospect not found", 404);
      const activities = await prisma.salesActivity.findMany({
        where: { prospectId: prospect.id },
        orderBy: { createdAt: "desc" },
      });
      return sendSuccess(res, "Prospect activity timeline retrieved", activities);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
