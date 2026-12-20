import { CookieOptions, NextFunction, Request, Response } from "express";
import { env } from "../../config/env";
import { parseDurationMs } from "../../utils/crypto";
import { sendSuccess } from "../../utils/apiResponse";
import * as authService from "./auth.service";

export const REFRESH_COOKIE_NAME = "pulsefit_refresh_token";

function getRefreshCookieSameSite(req: Request): CookieOptions["sameSite"] {
  const origin = req.get("origin");
  if (origin && env.cookieSecure) {
    try {
      if (new URL(origin).hostname !== req.hostname) return "none";
    } catch {
      return env.COOKIE_SAME_SITE;
    }
  }
  return env.COOKIE_SAME_SITE;
}

function getRefreshCookieOptions(req: Request): CookieOptions {
  return {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: getRefreshCookieSameSite(req),
    path: "/api/v1/auth",
    maxAge: parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, 7 * 24 * 60 * 60 * 1000),
  };
}

function getRequestMeta(req: Request) {
  return {
    ipAddress: req.ip,
    userAgent: req.get("user-agent"),
  };
}

export async function registerOrganizationController(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await authService.registerOrganization(req.body, getRequestMeta(req));
    return sendSuccess(res, "Organization and owner account registered successfully", data, 201);
  } catch (err) {
    next(err);
  }
}

export async function registerUserController(req: Request, res: Response, next: NextFunction) {
  try {
    const data = await authService.registerUserInOrganization(req.auth!, req.body, getRequestMeta(req));
    return sendSuccess(res, "User registered in organization", data, 201);
  } catch (err) {
    next(err);
  }
}

export async function loginController(req: Request, res: Response, next: NextFunction) {
  try {
    const result = await authService.loginWithPassword(req.body.email, req.body.password, getRequestMeta(req));
    res.cookie(REFRESH_COOKIE_NAME, result.rawRefreshToken, getRefreshCookieOptions(req));
    return sendSuccess(res, "Login successful", {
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
      (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    if (!cookieToken) {
      return res.status(401).json({
        success: false,
        message: "Refresh token cookie missing",
        errors: [],
      });
    }
    const result = await authService.rotateRefreshToken(cookieToken, getRequestMeta(req));
    res.cookie(REFRESH_COOKIE_NAME, result.rawRefreshToken, getRefreshCookieOptions(req));
    return sendSuccess(res, "Access token refreshed", {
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
      (req.cookies?.[REFRESH_COOKIE_NAME] as string | undefined) ||
      (typeof req.body?.refreshToken === "string" ? req.body.refreshToken : undefined);
    await authService.logoutSession(cookieToken, getRequestMeta(req));
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: env.cookieSecure,
      sameSite: getRefreshCookieSameSite(req),
      path: "/api/v1/auth",
    });
    return sendSuccess(res, "Logged out successfully", {});
  } catch (err) {
    next(err);
  }
}

export async function meController(req: Request, res: Response, next: NextFunction) {
  try {
    const profile = await authService.getAuthenticatedProfile(req.auth!);
    return sendSuccess(res, "Authenticated user profile fetched", profile);
  } catch (err) {
    next(err);
  }
}

export async function listSessionsController(req: Request, res: Response, next: NextFunction) {
  try {
    const sessions = await authService.listActiveSessions(req.auth!.userId, req.auth!.organizationId);
    return sendSuccess(res, "Active sessions retrieved", { sessions });
  } catch (err) {
    next(err);
  }
}

export async function revokeSessionController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.revokeSingleSession(req.auth!.userId, req.auth!.organizationId, String(req.params.sessionId));
    return sendSuccess(res, "Session revoked", {});
  } catch (err) {
    next(err);
  }
}

export async function changePasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.changePassword(req.auth!, req.body.currentPassword, req.body.newPassword, getRequestMeta(req));
    res.clearCookie(REFRESH_COOKIE_NAME, {
      httpOnly: true,
      secure: env.cookieSecure,
      sameSite: getRefreshCookieSameSite(req),
      path: "/api/v1/auth",
    });
    return sendSuccess(res, "Password changed successfully. Please sign in again.", {});
  } catch (err) {
    next(err);
  }
}

export async function forgotPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.requestPasswordReset(req.body.email, getRequestMeta(req));
    return sendSuccess(
      res,
      "If an active account exists for this email, a password reset link has been sent.",
      {}
    );
  } catch (err) {
    next(err);
  }
}

export async function resetPasswordController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.resetPasswordWithToken(req.body.token, req.body.newPassword, getRequestMeta(req));
    return sendSuccess(res, "Password has been reset successfully", {});
  } catch (err) {
    next(err);
  }
}

export async function verifyEmailController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.verifyEmailWithToken(req.body.token, getRequestMeta(req));
    return sendSuccess(res, "Email address verified successfully", {});
  } catch (err) {
    next(err);
  }
}

export async function resendVerificationController(req: Request, res: Response, next: NextFunction) {
  try {
    await authService.resendVerificationEmail(req.body.email);
    return sendSuccess(
      res,
      "If an unverified account exists for this email, a new verification link has been sent.",
      {}
    );
  } catch (err) {
    next(err);
  }
}
