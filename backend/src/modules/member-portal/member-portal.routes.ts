import { Router } from "express";
import { z } from "zod";
import { env } from "../../config/env";
import {
  memberOtpRequestRateLimiter,
  memberOtpVerifyRateLimiter,
  qrVerifyRateLimiter,
} from "../../middleware/rateLimiter";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { authenticateMemberPortal } from "./member-portal.auth";
import * as mpService from "./member-portal.service";

const router = Router();

const MEMBER_REFRESH_COOKIE = "fitboat_member_rt";

function setMemberRefreshCookie(res: import("express").Response, rawToken: string) {
  res.cookie(MEMBER_REFRESH_COOKIE, rawToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.COOKIE_SAME_SITE,
    path: "/api/v1/member-portal",
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function clearMemberRefreshCookie(res: import("express").Response) {
  res.clearCookie(MEMBER_REFRESH_COOKIE, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.COOKIE_SAME_SITE,
    path: "/api/v1/member-portal",
  });
}

// =============================================================================
// PUBLIC: QR RESOLUTION & OTP AUTHENTICATION
// =============================================================================

router.get(
  "/qr/:token",
  qrVerifyRateLimiter,
  validateRequest({ params: z.object({ token: z.string().trim().min(16).max(200) }) }),
  async (req, res, next) => {
    try {
      const info = await mpService.resolveBranchByQrToken(String(req.params.token));
      return sendSuccess(res, "Branch portal QR verified", info);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/auth/mobile-login",
  memberOtpRequestRateLimiter,
  validateRequest({
    body: z.object({
      qrToken: z.string().trim().min(16).max(200),
      phone: z.string().trim().min(8).max(24),
      memberCode: z.string().trim().min(2).max(40).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.loginMemberByPhoneOnly({
        qrToken: req.body.qrToken,
        phone: req.body.phone,
        memberCode: req.body.memberCode,
        userAgent: req.header("user-agent"),
        ipAddress: req.ip,
      });

      if (result.requiresAccountSelection) {
        return sendSuccess(
          res,
          "Multiple member records found. Please select your Member ID.",
          result
        );
      }

      setMemberRefreshCookie(res, result.rawRefreshToken);
      return sendSuccess(res, "Member login successful", {
        requiresAccountSelection: false,
        lowSecurityAccess: true,
        accessToken: result.accessToken,
        refreshToken: result.rawRefreshToken,
        member: result.member,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/auth/request-otp",
  memberOtpRequestRateLimiter,
  validateRequest({
    body: z.object({
      qrToken: z.string().trim().min(16).max(200),
      phone: z.string().trim().min(8).max(24),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.requestMemberOtp({
        qrToken: req.body.qrToken,
        phone: req.body.phone,
        ipAddress: req.ip,
      });
      return sendSuccess(res, result.message, result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/auth/verify-otp",
  memberOtpVerifyRateLimiter,
  validateRequest({
    body: z.object({
      challengeId: z.string().uuid(),
      otp: z.string().trim().regex(/^\d{6}$/, "Enter a valid 6-digit OTP"),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.verifyMemberOtp({
        challengeId: req.body.challengeId,
        otp: req.body.otp,
        userAgent: req.header("user-agent"),
        ipAddress: req.ip,
      });

      if (result.requiresAccountSelection) {
        return sendSuccess(res, "Multiple member records matched. Verify your Member ID.", result);
      }

      setMemberRefreshCookie(res, result.rawRefreshToken);
      return sendSuccess(res, "Member login successful", {
        requiresAccountSelection: false,
        accessToken: result.accessToken,
        refreshToken: result.rawRefreshToken,
        member: result.member,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/auth/select-account",
  memberOtpVerifyRateLimiter,
  validateRequest({
    body: z.object({
      selectionToken: z.string().min(20),
      memberCode: z.string().trim().min(2).max(40),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.selectMemberAccountAfterOtp({
        selectionToken: req.body.selectionToken,
        memberCode: req.body.memberCode,
        userAgent: req.header("user-agent"),
        ipAddress: req.ip,
      });
      setMemberRefreshCookie(res, result.rawRefreshToken);
      return sendSuccess(res, "Member login successful", {
        accessToken: result.accessToken,
        refreshToken: result.rawRefreshToken,
        member: result.member,
      });
    } catch (err) {
      next(err);
    }
  }
);

router.post("/auth/refresh", async (req, res, next) => {
  try {
    const rawRt =
      (req.cookies?.[MEMBER_REFRESH_COOKIE] as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    if (!rawRt) {
      return res.status(401).json({
        success: false,
        message: "No active member portal session",
        error: { code: "MEMBER_UNAUTHORIZED" },
      });
    }
    const result = await mpService.refreshMemberPortalSession(rawRt);
    setMemberRefreshCookie(res, result.rawRefreshToken);
    return sendSuccess(res, "Session refreshed", {
      accessToken: result.accessToken,
      refreshToken: result.rawRefreshToken,
    });
  } catch (err) {
    clearMemberRefreshCookie(res);
    next(err);
  }
});

router.post("/auth/logout", async (req, res, next) => {
  try {
    const rawRt =
      (req.cookies?.[MEMBER_REFRESH_COOKIE] as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    await mpService.logoutMemberPortalSession(rawRt);
    clearMemberRefreshCookie(res);
    return sendSuccess(res, "Logged out of Member Portal", {});
  } catch (err) {
    next(err);
  }
});

// =============================================================================
// AUTHENTICATED MEMBER PORTAL ROUTES
// =============================================================================

router.get("/dashboard", authenticateMemberPortal, async (req, res, next) => {
  try {
    const data = await mpService.getMemberDashboard(req.memberAuth!);
    return sendSuccess(res, "Member dashboard loaded", data);
  } catch (err) {
    next(err);
  }
});

router.get("/attendance", authenticateMemberPortal, async (req, res, next) => {
  try {
    const data = await mpService.getMemberAttendanceDetails(req.memberAuth!);
    return sendSuccess(res, "Member attendance loaded", data);
  } catch (err) {
    next(err);
  }
});

router.post("/attendance/check-in", authenticateMemberPortal, async (req, res, next) => {
  try {
    const data = await mpService.memberPortalCheckIn(req.memberAuth!);
    return sendSuccess(res, "Checked in successfully", data, 201);
  } catch (err) {
    next(err);
  }
});

router.post("/attendance/check-out", authenticateMemberPortal, async (req, res, next) => {
  try {
    const data = await mpService.memberPortalCheckOut(req.memberAuth!);
    return sendSuccess(res, "Checked out successfully", data);
  } catch (err) {
    next(err);
  }
});

router.get("/workouts", authenticateMemberPortal, async (req, res, next) => {
  try {
    const data = await mpService.getMemberWorkouts(req.memberAuth!);
    return sendSuccess(res, "Member workout plan loaded", data);
  } catch (err) {
    next(err);
  }
});

router.get("/diet", authenticateMemberPortal, async (req, res, next) => {
  try {
    const data = await mpService.getMemberDiets(req.memberAuth!);
    return sendSuccess(res, "Member diet plan loaded", data);
  } catch (err) {
    next(err);
  }
});

router.post(
  "/workouts/progress",
  authenticateMemberPortal,
  validateRequest({
    body: z.object({
      workoutPlanId: z.string().uuid(),
      workoutDayId: z.string().uuid().optional(),
      workoutExerciseId: z.string().uuid().optional(),
      exerciseName: z.string().trim().min(1).max(160),
      completed: z.boolean().default(true),
      actualSets: z.number().int().min(0).max(50).optional(),
      actualRepetitions: z.string().trim().max(40).optional(),
      durationMinutes: z.number().int().min(0).max(300).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const progress = await mpService.recordMemberWorkoutProgress(req.memberAuth!, req.body);
      return sendSuccess(res, "Workout progress recorded", progress, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/payments/whatsapp-request",
  authenticateMemberPortal,
  validateRequest({
    body: z.object({
      membershipId: z.string().uuid().optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const result = await mpService.createWhatsAppPaymentRequest(req.memberAuth!, {
        membershipId: req.body.membershipId,
        ipAddress: req.ip,
      });
      return sendSuccess(res, "WhatsApp payment request created (Pending verification)", result, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get(
  "/payments/:paymentId/receipt",
  authenticateMemberPortal,
  validateRequest({ params: z.object({ paymentId: z.string().uuid() }) }),
  async (req, res, next) => {
    try {
      const receipt = await mpService.getMemberReceipt(req.memberAuth!, String(req.params.paymentId));
      return sendSuccess(res, "Receipt retrieved", receipt);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
