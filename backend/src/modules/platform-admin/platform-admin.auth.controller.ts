import { CookieOptions, NextFunction, Request, Response } from "express";
import { env } from "../../config/env";
import { parseDurationMs } from "../../utils/crypto";
import { sendSuccess } from "../../utils/apiResponse";
import * as authService from "./platform-admin.auth.service";

export const PLATFORM_ADMIN_REFRESH_COOKIE = "fitboat_admin_refresh";

function getRefreshCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.COOKIE_SAME_SITE,
    path: "/api/v1/admin/auth",
    maxAge: parseDurationMs(
      env.PLATFORM_ADMIN_REFRESH_EXPIRES_IN,
      7 * 24 * 60 * 60 * 1000
    ),
  };
}

function getRequestMeta(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
  };
}

export async function loginController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.loginPlatformAdmin(
      req.body.email,
      req.body.password,
      getRequestMeta(req)
    );
    res.cookie(PLATFORM_ADMIN_REFRESH_COOKIE, result.rawRefreshToken, getRefreshCookieOptions());
    return sendSuccess(res, "Platform admin login successful", {
      ...result.payload,
      refreshToken: result.rawRefreshToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function refreshController(req: Request, res: Response, next: NextFunction) {
  try {
    const cookieToken =
      (req.cookies?.[PLATFORM_ADMIN_REFRESH_COOKIE] as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    if (!cookieToken) {
      return res.status(401).json({
        success: false,
        message: "Platform admin refresh token cookie missing",
        errors: [],
      });
    }

    const result = await authService.rotatePlatformAdminRefreshToken(cookieToken, getRequestMeta(req));
    res.cookie(PLATFORM_ADMIN_REFRESH_COOKIE, result.rawRefreshToken, getRefreshCookieOptions());
    return sendSuccess(res, "Platform admin access token refreshed", {
      accessToken: result.accessToken,
      refreshToken: result.rawRefreshToken,
    });
  } catch (err) {
    next(err);
  }
}

export async function logoutController(req: Request, res: Response, next: NextFunction) {
  try {
    const cookieToken =
      (req.cookies?.[PLATFORM_ADMIN_REFRESH_COOKIE] as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    await authService.logoutPlatformAdmin(cookieToken, getRequestMeta(req));
    res.clearCookie(PLATFORM_ADMIN_REFRESH_COOKIE, {
      ...getRefreshCookieOptions(),
      maxAge: undefined,
    });
    return sendSuccess(res, "Platform admin logged out", {});
  } catch (err) {
    next(err);
  }
}

export async function meController(req: Request, res: Response, next: NextFunction) {
  try {
    return sendSuccess(
      res,
      "Platform admin profile retrieved",
      authService.getPlatformAdminProfile(req.platformAdmin!)
    );
  } catch (err) {
    next(err);
  }
}

export async function sessionsController(req: Request, res: Response, next: NextFunction) {
  try {
    const sessions = await authService.listPlatformAdminSessions(req.platformAdmin!.userId);
    return sendSuccess(res, "Platform admin sessions retrieved", { sessions });
  } catch (err) {
    next(err);
  }
}

export async function revokeSessionController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.revokePlatformAdminSession(
      req.platformAdmin!.userId,
      String(req.params.sessionId),
      getRequestMeta(req)
    );
    return sendSuccess(res, "Platform admin session revoked", {});
  } catch (err) {
    next(err);
  }
}

export async function changePasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.changePlatformAdminPassword({
      userId: req.platformAdmin!.userId,
      sessionId: req.platformAdmin!.sessionId,
      currentPassword: req.body.currentPassword,
      newPassword: req.body.newPassword,
      meta: getRequestMeta(req),
    });
    res.clearCookie(PLATFORM_ADMIN_REFRESH_COOKIE, {
      ...getRefreshCookieOptions(),
      maxAge: undefined,
    });
    return sendSuccess(res, "Password changed. Sign in again with your new password.", {});
  } catch (err) {
    next(err);
  }
}

export async function forgotPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.requestPlatformAdminPasswordReset(req.body.email, getRequestMeta(req));
    return sendSuccess(
      res,
      "If an active platform admin account exists for this email, a reset link has been sent.",
      {}
    );
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.resetPlatformAdminPassword(
      req.body.token,
      req.body.newPassword,
      getRequestMeta(req)
    );
    return sendSuccess(res, "Platform admin password reset successfully", {});
  } catch (err) {
    next(err);
  }
}
