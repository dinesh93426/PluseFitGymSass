import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import { validateRequest } from "../../middleware/validateRequest";
import { authRateLimiter } from "../../middleware/rateLimiter";
import { authenticate, requireOrganization, requirePermission, verifyCookieOrigin } from "../../middleware/auth";
import * as authController from "./auth.controller";
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerOrganizationSchema,
  registerUserSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from "./auth.validation";

const router = Router();

if (env.NODE_ENV === "test") {
  router.post(
    "/register-organization",
    authRateLimiter,
    validateRequest({ body: registerOrganizationSchema }),
    authController.registerOrganizationController
  );
}

router.post(
  "/register",
  authenticate,
  requireOrganization,
  requirePermission("users.create"),
  validateRequest({ body: registerUserSchema }),
  authController.registerUserController
);

router.post(
  "/login",
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  authController.loginController
);

router.post("/refresh", verifyCookieOrigin, authController.refreshController);
router.post("/logout", verifyCookieOrigin, authController.logoutController);

router.get("/me", authenticate, requireOrganization, authController.meController);
router.get("/sessions", authenticate, requireOrganization, authController.listSessionsController);
router.delete(
  "/sessions/:sessionId",
  authenticate,
  requireOrganization,
  validateRequest({ params: z.object({ sessionId: z.string().uuid() }) }),
  authController.revokeSessionController
);

router.post(
  "/change-password",
  authenticate,
  requireOrganization,
  validateRequest({ body: changePasswordSchema }),
  authController.changePasswordController
);

router.post(
  "/forgot-password",
  authRateLimiter,
  validateRequest({ body: forgotPasswordSchema }),
  authController.forgotPasswordController
);

router.post(
  "/reset-password",
  authRateLimiter,
  validateRequest({ body: resetPasswordSchema }),
  authController.resetPasswordController
);

router.post(
  "/verify-email",
  authRateLimiter,
  validateRequest({ body: verifyEmailSchema }),
  authController.verifyEmailController
);

router.post(
  "/resend-verification",
  authRateLimiter,
  validateRequest({ body: resendVerificationSchema }),
  authController.resendVerificationController
);

export default router;
