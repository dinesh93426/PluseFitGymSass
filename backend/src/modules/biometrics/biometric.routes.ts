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
import * as biometricService from "./biometric.service";
import {
  createBiometricDeviceSchema,
  deleteBiometricSchema,
  deviceWebhookEventSchema,
  enrollFaceSchema,
  enrollFingerprintSchema,
  faceIdentifyCheckInSchema,
  fingerprintScanCheckInSchema,
  listBiometricDevicesQuerySchema,
  listBiometricEventsQuerySchema,
  offlineBatchSyncSchema,
  recordBiometricConsentSchema,
  updateBiometricDeviceSchema,
} from "./biometric.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });
const memberIdParamSchema = z.object({ memberId: z.string().uuid() });

router.use(authenticate, requireOrganization);

router.get("/hardware-matrix", requireAnyPermission("attendance.view", "members.view"), (_req, res) => {
  return sendSuccess(
    res,
    "Biometric hardware compatibility matrix retrieved",
    biometricService.getHardwareCompatibilityGuide()
  );
});

router.get(
  "/devices",
  requireAnyPermission("attendance.view", "attendance.checkin", "members.view"),
  validateRequest({ query: listBiometricDevicesQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const devices = await biometricService.listDevices(req.auth!, req.query as never);
      return sendSuccess(res, "Biometric devices retrieved", devices);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/devices",
  requireAnyPermission("attendance.settings.manage", "branches.manage", "attendance.manual"),
  validateRequest({ body: createBiometricDeviceSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const device = await biometricService.createDevice(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Biometric device registered", device, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/devices/:id",
  requireAnyPermission("attendance.settings.manage", "branches.manage", "attendance.manual"),
  validateRequest({ params: idParamSchema, body: updateBiometricDeviceSchema }),
  async (req, res, next) => {
    try {
      const device = await biometricService.updateDevice(req.auth!, req.params.id!, req.body, req.ip);
      return sendSuccess(res, "Biometric device updated", device);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/devices/:id",
  requireAnyPermission("attendance.settings.manage", "branches.manage", "attendance.manual"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const result = await biometricService.deleteDevice(req.auth!, req.params.id!, req.ip);
      return sendSuccess(res, "Biometric device removed", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/members/:memberId/status",
  requireAnyPermission("members.view", "attendance.view"),
  validateRequest({ params: memberIdParamSchema }),
  async (req, res, next) => {
    try {
      const status = await biometricService.getMemberBiometricStatus(req.auth!, req.params.memberId!);
      return sendSuccess(res, "Member biometric status retrieved", status);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/members/:memberId/consent",
  requireAnyPermission("members.create", "members.edit"),
  validateRequest({ params: memberIdParamSchema, body: recordBiometricConsentSchema }),
  async (req, res, next) => {
    try {
      const data = await biometricService.recordBiometricConsent(
        req.auth!,
        req.params.memberId!,
        req.body,
        req.ip
      );
      return sendSuccess(res, "Member biometric consent updated", data);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/enroll/fingerprint",
  requireAnyPermission("members.create", "members.edit", "attendance.checkin"),
  validateRequest({ body: enrollFingerprintSchema }),
  async (req, res, next) => {
    try {
      const enrollment = await biometricService.enrollFingerprint(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Fingerprint biometric template registered", enrollment, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/enroll/face",
  requireAnyPermission("members.create", "members.edit", "attendance.checkin"),
  validateRequest({ body: enrollFaceSchema }),
  async (req, res, next) => {
    try {
      const enrollment = await biometricService.enrollFace(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Face recognition biometric template registered", enrollment, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/members/:memberId",
  requireAnyPermission("members.edit", "members.delete"),
  validateRequest({ params: memberIdParamSchema, body: deleteBiometricSchema }),
  async (req, res, next) => {
    try {
      const result = await biometricService.deleteMemberBiometric(
        req.auth!,
        req.params.memberId!,
        req.body,
        req.ip
      );
      return sendSuccess(res, "Biometric registration securely deleted", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/attendance/fingerprint",
  requirePermission("attendance.checkin"),
  validateRequest({ body: fingerprintScanCheckInSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const result = await biometricService.processFingerprintAttendance(req.auth!, req.body, req.ip);
      return sendSuccess(res, result.message, result, result.recognized ? 200 : 200);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/attendance/face",
  requirePermission("attendance.checkin"),
  validateRequest({ body: faceIdentifyCheckInSchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const result = await biometricService.processFaceAttendance(req.auth!, req.body, req.ip);
      return sendSuccess(res, result.message, result, 200);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/devices/sync-offline",
  requirePermission("attendance.checkin"),
  validateRequest({ body: offlineBatchSyncSchema }),
  async (req, res, next) => {
    try {
      const result = await biometricService.syncOfflineBatchEvents(req.auth!, req.body, req.ip);
      return sendSuccess(res, "Offline biometric events synced", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/events",
  requireAnyPermission("attendance.view", "attendance.analytics"),
  validateRequest({ query: listBiometricEventsQuerySchema }),
  requireBranchAccess("branchId"),
  async (req, res, next) => {
    try {
      const events = await biometricService.listBiometricEvents(req.auth!, req.query as never);
      return sendSuccess(res, "Biometric events retrieved", events);
    } catch (err) {
      next(err);
    }
  }
);

export const biometricWebhookRouter = Router();

biometricWebhookRouter.post(
  "/device-event",
  validateRequest({ body: deviceWebhookEventSchema }),
  async (req, res, next) => {
    try {
      const rawBody = (req as { rawBody?: Buffer }).rawBody;
      const sigHeader =
        typeof req.headers["x-biometric-signature"] === "string"
          ? req.headers["x-biometric-signature"]
          : undefined;
      const result = await biometricService.ingestSignedDeviceWebhook({
        rawBody,
        signatureHeader: sigHeader,
        input: req.body,
        ipAddress: req.ip,
      });
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
