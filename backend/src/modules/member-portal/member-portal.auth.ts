import { NextFunction, Request, Response } from "express";
import { prisma } from "../../config/database";
import { AppError } from "../../utils/apiResponse";
import { verifyMemberPortalAccessToken } from "../../utils/crypto";

export interface MemberPortalAuthContext {
  memberId: string;
  organizationId: string;
  branchId: string;
  sessionId: string;
  memberCode: string;
  fullName: string;
  phone: string;
}

declare global {
  namespace Express {
    interface Request {
      memberAuth?: MemberPortalAuthContext;
    }
  }
}

export async function authenticateMemberPortal(req: Request, _res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      throw new AppError("Member portal authentication required", 401, [], "MEMBER_UNAUTHORIZED");
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      throw new AppError("Member portal token missing", 401, [], "MEMBER_UNAUTHORIZED");
    }

    let decoded;
    try {
      decoded = verifyMemberPortalAccessToken(token);
    } catch {
      throw new AppError("Invalid or expired member portal session", 401, [], "MEMBER_UNAUTHORIZED");
    }

    const session = await prisma.memberPortalSession.findFirst({
      where: {
        id: decoded.sessionId,
        memberId: decoded.sub,
        organizationId: decoded.orgId,
        branchId: decoded.branchId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        member: {
          select: {
            id: true,
            organizationId: true,
            branchId: true,
            memberCode: true,
            fullName: true,
            phone: true,
            deletedAt: true,
          },
        },
        organization: {
          select: { status: true, deletedAt: true },
        },
        branch: {
          select: { deletedAt: true },
        },
      },
    });

    if (!session || !session.member || session.member.deletedAt) {
      throw new AppError("Member portal session is no longer valid", 401, [], "MEMBER_UNAUTHORIZED");
    }

    if (session.organization.deletedAt || session.organization.status === "SUSPENDED") {
      throw new AppError("This gym organization is currently unavailable", 403, [], "ORG_UNAVAILABLE");
    }

    if (session.branch.deletedAt) {
      throw new AppError("This branch is no longer active", 403, [], "BRANCH_UNAVAILABLE");
    }

    // Strict branch and organization match between JWT and live DB member record
    if (
      session.member.organizationId !== decoded.orgId ||
      session.member.branchId !== decoded.branchId
    ) {
      throw new AppError("Member branch assignment changed. Please re-scan your branch QR code.", 401, [], "BRANCH_MISMATCH");
    }

    req.memberAuth = {
      memberId: session.member.id,
      organizationId: session.member.organizationId,
      branchId: session.member.branchId,
      sessionId: session.id,
      memberCode: session.member.memberCode,
      fullName: session.member.fullName,
      phone: session.member.phone,
    };

    next();
  } catch (err) {
    next(err);
  }
}
