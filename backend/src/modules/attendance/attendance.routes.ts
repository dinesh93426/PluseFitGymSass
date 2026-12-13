import { Router } from "express";
import { z } from "zod";
import {
  authenticate,
  requireAnyPermission,
  requireBranchAccess,
  requireOrganization,
  requirePermission,
} from "../../middleware/auth";
import { qrVerifyRateLimiter } from "../../middleware/rateLimiter";
import { validateRequest } from "../../middleware/validateRequest";
import { AppError, sendSuccess } from "../../utils/apiResponse";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import * as analyticsService from "./attendance.analytics";
import * as attendanceService from "./attendance.service";
import {
  AttendanceDashboardQuery,
  attendanceDashboardQuerySchema,
  cancelAttendanceSchema,
  checkInSchema,
  checkOutSchema,
  ListAttendanceQuery,
  listAttendanceQuerySchema,
  qrGenerateSchema,
  qrRevokeSchema,
  qrVerifySchema,
  updateAttendanceSchema,
  updateAttendanceSettingsSchema,
} from "./attendance.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });
const memberIdParamSchema = z.object({ memberId: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.post(
  "/check-in",
  requirePermission("attendance.checkin"),
  validateRequest({ body: checkInSchema }),
  requireBranchAccess("branchId"),
  (req, _res, next) => {
    const method = req.body.method;
    if (method === "MANUAL" || method === "MANUAL_DESK") {
      const auth = req.auth!;
      const isOwner =
        auth.roles.includes(SYSTEM_ROLE_SLUGS.SUPER_ADMIN) ||
        auth.roles.includes(SYSTEM_ROLE_SLUGS.GYM_OWNER);
      if (!isOwner && !auth.permissions.includes("attendance.manual")) {
        return next(new AppError("Missing required permission: attendance.manual", 403));
      }
    }
    return next();
  },
  async (req, res, next) => {
    try {
      const record = await attendanceService.checkInMember(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Member checked in successfully", record, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/check-out",
  requirePermission("attendance.checkout"),
  validateRequest({ body: checkOutSchema }),
  async (req, res, next) => {
    try {
      const record = await attendanceService.checkOutMember(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Member checked out successfully", record);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/today",
  requirePermission("attendance.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const result = await attendanceService.getTodayAttendance(req.auth!, branchId);
      return sendSuccess(res, "Today's attendance retrieved", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/stats",
  requireAnyPermission("attendance.analytics", "attendance.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const stats = await analyticsService.getAttendanceStats(req.auth!, branchId);
      return sendSuccess(res, "Attendance statistics retrieved", stats);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/dashboard",
  requireAnyPermission("attendance.analytics", "analytics.view"),
  validateRequest({ query: attendanceDashboardQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as AttendanceDashboardQuery;
      const dashboard = await analyticsService.getAttendanceDashboard(req.auth!, query);
      return sendSuccess(res, "Attendance dashboard retrieved", dashboard);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/low-attendance",
  requireAnyPermission("attendance.analytics", "analytics.view"),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const list = await analyticsService.detectLowAttendanceMembers(req.auth!, branchId);
      return sendSuccess(res, "Low attendance risk members detected", list);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/settings",
  requirePermission("attendance.view"),
  async (req, res, next) => {
    try {
      const settings = await attendanceService.getOrDefaultAttendanceSettings(
        req.auth!.organizationId
      );
      return sendSuccess(res, "Attendance settings retrieved", settings);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/settings",
  requireAnyPermission("attendance.edit", "settings.manage"),
  validateRequest({ body: updateAttendanceSettingsSchema }),
  async (req, res, next) => {
    try {
      const updated = await attendanceService.updateAttendanceSettings(
        req.auth!,
        req.body,
        req.ip
      );
      return sendSuccess(res, "Attendance settings updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/qr/generate",
  requirePermission("attendance.qr.manage"),
  validateRequest({ body: qrGenerateSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const cred = await attendanceService.generateQrCredential(
        req.auth!,
        req.body,
        false,
        req.ip
      );
      return sendSuccess(res, "QR credential generated", cred, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/qr/regenerate",
  requirePermission("attendance.qr.manage"),
  validateRequest({ body: qrGenerateSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const cred = await attendanceService.generateQrCredential(
        req.auth!,
        req.body,
        true,
        req.ip
      );
      return sendSuccess(res, "QR credential regenerated", cred, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/qr/revoke",
  requirePermission("attendance.qr.manage"),
  validateRequest({ body: qrRevokeSchema }),
  async (req, res, next) => {
    try {
      const resData = await attendanceService.revokeQrCredential(
        req.auth!,
        req.body,
        req.ip
      );
      return sendSuccess(res, "QR credential revoked", resData);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/qr/verify",
  qrVerifyRateLimiter,
  requirePermission("attendance.checkin"),
  validateRequest({ body: qrVerifySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const record = await attendanceService.verifyQrCheckIn(req.auth!, req.body, req.ip);
      return sendSuccess(res, "QR check-in verified and recorded", record, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/member/:memberId",
  requirePermission("attendance.view"),
  validateRequest({ params: memberIdParamSchema, query: listAttendanceQuerySchema }),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListAttendanceQuery;
      const history = await analyticsService.getMemberAttendanceHistory(
        req.auth!,
        String(req.params.memberId),
        query
      );
      return sendSuccess(res, "Member attendance history retrieved", history);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/",
  requirePermission("attendance.view"),
  validateRequest({ query: listAttendanceQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const query = req.query as unknown as ListAttendanceQuery;
      const result = await attendanceService.listAttendance(req.auth!, query);
      return res.status(200).json({
        success: true,
        message: "Attendance records retrieved",
        data: result.items,
        pagination: result.pagination,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/:id",
  requirePermission("attendance.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const record = await attendanceService.getAttendanceById(
        req.auth!,
        String(req.params.id)
      );
      return sendSuccess(res, "Attendance record retrieved", record);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("attendance.edit"),
  validateRequest({ params: idParamSchema, body: updateAttendanceSchema }),
  async (req, res, next) => {
    try {
      const record = await attendanceService.updateAttendanceRecord(
        req.auth!,
        String(req.params.id),
        req.body,
        req.ip
      );
      return sendSuccess(res, "Attendance record updated", record);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/cancel",
  requirePermission("attendance.cancel"),
  validateRequest({ params: idParamSchema, body: cancelAttendanceSchema }),
  async (req, res, next) => {
    try {
      const record = await attendanceService.cancelAttendanceRecord(
        req.auth!,
        String(req.params.id),
        req.body.reason,
        req.ip
      );
      return sendSuccess(res, "Attendance record cancelled", record);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
