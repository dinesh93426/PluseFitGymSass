import { NotificationType, Prisma } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireOrganization } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";

const router = Router();

const listNotificationsQuerySchema = z.object({
  isRead: z
    .enum(["true", "false"])
    .transform((v) => v === "true")
    .optional(),
  type: z.nativeEnum(NotificationType).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

const idParamSchema = z.object({
  id: z.string().uuid(),
});

router.use(authenticate, requireOrganization);

router.get(
  "/",
  validateRequest({ query: listNotificationsQuerySchema }),
  async (req, res, next) => {
    try {
      const q = req.query as unknown as {
        isRead?: boolean;
        type?: NotificationType;
        page: number;
        limit: number;
      };
      const where: Prisma.NotificationWhereInput = {
        organizationId: req.auth!.organizationId,
        ...(q.isRead !== undefined ? { isRead: q.isRead } : {}),
        ...(q.type ? { type: q.type } : {}),
      };
      const skip = (q.page - 1) * q.limit;
      const [total, unreadCount, items] = await Promise.all([
        prisma.notification.count({ where }),
        prisma.notification.count({
          where: { organizationId: req.auth!.organizationId, isRead: false },
        }),
        prisma.notification.findMany({
          where,
          orderBy: { createdAt: "desc" },
          skip,
          take: q.limit,
        }),
      ]);

      return sendSuccess(res, "Notifications retrieved", {
        items,
        unreadCount,
        pagination: {
          page: q.page,
          limit: q.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / q.limit)),
        },
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get("/unread-count", async (req, res, next) => {
  try {
    const unreadCount = await prisma.notification.count({
      where: { organizationId: req.auth!.organizationId, isRead: false },
    });
    return sendSuccess(res, "Unread notification count retrieved", { unreadCount });
  } catch (err) {
    next(err);
  }
});

router.post(
  "/:id/read",
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const existing = await prisma.notification.findFirst({
        where: { id: req.params.id, organizationId: req.auth!.organizationId },
      });
      if (!existing) {
        throw new AppError("Notification not found", 404);
      }
      const updated = await prisma.notification.update({
        where: { id: existing.id },
        data: { isRead: true },
      });
      return sendSuccess(res, "Notification marked as read", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post("/read-all", async (req, res, next) => {
  try {
    const result = await prisma.notification.updateMany({
      where: { organizationId: req.auth!.organizationId, isRead: false },
      data: { isRead: true },
    });
    return sendSuccess(res, "All notifications marked as read", {
      updatedCount: result.count,
    });
  } catch (err) {
    next(err);
  }
});

export default router;
