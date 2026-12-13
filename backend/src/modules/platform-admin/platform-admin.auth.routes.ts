import { Router } from "express";
import { z } from "zod";
import { authenticatePlatformAdmin, requirePlatformAdminSetupComplete } from "../../middleware/platformAdminAuth";
import { authRateLimiter } from "../../middleware/rateLimiter";
import { validateRequest } from "../../middleware/validateRequest";
import { verifyCookieOrigin } from "../../middleware/auth";
import * as controller from "./platform-admin.auth.controller";

const router = Router();

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});
const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(254),
});
const resetPasswordSchema = z.object({
  token: z.string().trim().min(32).max(200),
  newPassword: z.string().min(12).max(128),
});
const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(200),
  newPassword: z.string().min(12).max(128),
});

router.post(
  "/login",
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  controller.loginController
);
router.post("/refresh", verifyCookieOrigin, controller.refreshController);
router.post("/logout", verifyCookieOrigin, controller.logoutController);
router.post(
  "/forgot-password",
  authRateLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  controller.forgotPasswordController
);
router.post(
  "/reset-password",
  authRateLimiter,
  validateRequest({ body: resetPasswordSchema }),
  controller.resetPasswordController
);
router.get("/me", authenticatePlatformAdmin, controller.meController);
router.post(
  "/change-password",
  authenticatePlatformAdmin,
  validateRequest({ body: changePasswordSchema }),
  controller.changePasswordController
);
router.get(
  "/sessions",
  authenticatePlatformAdmin,
  requirePlatformAdminSetupComplete,
  controller.sessionsController
);
router.delete(
  "/sessions/:sessionId",
  authenticatePlatformAdmin,
  requirePlatformAdminSetupComplete,
  validateRequest({ params: z.object({ sessionId: z.string().uuid() }) }),
  controller.revokeSessionController
);

export default router;
