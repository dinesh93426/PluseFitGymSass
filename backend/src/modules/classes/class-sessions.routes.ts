import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
  requirePermission,
} from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as classesService from "./classes.service";
import {
  bookClassSessionSchema,
  cancelClassSessionSchema,
  SessionCalendarQuery,
  sessionCalendarQuerySchema,
  updateClassSessionSchema,
} from "./classes.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get(
  "/calendar",
  requirePermission("classes.view"),
  validateRequest({ query: sessionCalendarQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as SessionCalendarQuery;
      const sessions = await classesService.getClassSessionsCalendar(req.auth!, query);
      return sendSuccess(res, "Class schedule calendar retrieved", sessions);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requirePermission("classes.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const session = await classesService.getClassSessionById(req.auth!, String(req.params.id));
      return sendSuccess(res, "Class session details retrieved", session);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("classes.manage"),
  validateRequest({ params: idParamSchema, body: updateClassSessionSchema }),
  async (req, res, next) => {
    try {
      const updated = await classesService.updateClassSession(
        req.auth!,
        String(req.params.id),
        req.body
      );
      return sendSuccess(res, "Class session updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/cancel",
  requirePermission("classes.manage"),
  validateRequest({ params: idParamSchema, body: cancelClassSessionSchema }),
  async (req, res, next) => {
    try {
      const cancelled = await classesService.cancelClassSession(
        req.auth!,
        String(req.params.id),
        req.body.reason,
        req.ip
      );
      return sendSuccess(res, "Class session cancelled", cancelled);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/book",
  requireAnyPermission("classes.book", "classes.manage"),
  validateRequest({ params: idParamSchema, body: bookClassSessionSchema }),
  async (req, res, next) => {
    try {
      const booking = await classesService.bookClassSession(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(
        res,
        booking.status === "WAITLISTED"
          ? "Class full — member added to waitlist"
          : "Class session booked successfully",
        booking,
        201
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
