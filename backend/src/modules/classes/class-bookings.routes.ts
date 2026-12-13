import { ClassAttendanceStatus } from "@prisma/client";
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
  cancelBookingSchema,
  ListBookingsQuery,
  listBookingsQuerySchema,
  markClassAttendanceSchema,
} from "./classes.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get(
  "/",
  requirePermission("classes.view"),
  validateRequest({ query: listBookingsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListBookingsQuery;
      const result = await classesService.listClassBookings(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Class bookings retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/cancel",
  requireAnyPermission("classes.book", "classes.manage"),
  validateRequest({ params: idParamSchema, body: cancelBookingSchema }),
  async (req, res, next) => {
    try {
      const result = await classesService.cancelClassBookingAndPromoteWaitlist(
        req.auth!,
        String(req.params.id),
        req.body.reason,
        req.ip
      );
      return sendSuccess(res, "Class booking cancelled", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/check-in",
  requireAnyPermission("classes.attendance", "classes.manage"),
  validateRequest({ params: idParamSchema, body: markClassAttendanceSchema }),
  async (req, res, next) => {
    try {
      const result = await classesService.markClassBookingAttendance(
        req.auth!,
        String(req.params.id),
        ClassAttendanceStatus.PRESENT,
        req.body.notes,
        req.ip
      );
      return sendSuccess(res, "Class attendance checked in", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/mark-absent",
  requireAnyPermission("classes.attendance", "classes.manage"),
  validateRequest({ params: idParamSchema, body: markClassAttendanceSchema }),
  async (req, res, next) => {
    try {
      const result = await classesService.markClassBookingAttendance(
        req.auth!,
        String(req.params.id),
        ClassAttendanceStatus.ABSENT,
        req.body.notes,
        req.ip
      );
      return sendSuccess(res, "Member marked absent for class session", result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
