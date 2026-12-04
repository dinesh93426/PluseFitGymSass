import type { CallHandler, ExecutionContext, NestInterceptor } from '@nestjs/common';
import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import * as jwt from 'jsonwebtoken';
import { Observable } from 'rxjs';
import { runWithTenantContext } from '@fitledger/db';
import type { PermissionCode } from '@fitledger/shared';
import { PrismaService } from '../prisma/prisma.service';

export interface AuthPrincipal {
  userId: string;
  sessionId: string;
  accountId: string | null;
  isPlatformAdmin: boolean;
  branchIds: string[];
  allBranches: boolean;
  permissions: PermissionCode[];
  roles: string[];
}

export const PERMISSIONS_KEY = 'fitledger_required_permissions';
export const RATE_LIMIT_KEY = 'fitledger_rate_limit';

export const RequirePermissions = (...permissions: PermissionCode[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);

export const RateLimit = (limit: number, windowMs: number) =>
  SetMetadata(RATE_LIMIT_KEY, { limit, windowMs });

export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthPrincipal => {
    const req = ctx.switchToHttp().getRequest<Request & { auth?: AuthPrincipal }>();
    if (!req.auth) {
      throw new UnauthorizedException('Authentication required');
    }
    return req.auth;
  },
);

@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly buckets = new Map<string, { count: number; resetAt: number }>();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const cfg = this.reflector.getAllAndOverride<{ limit: number; windowMs: number }>(
      RATE_LIMIT_KEY,
      [context.getHandler(), context.getClass()],
    );
    if (!cfg) return true;

    const req = context.switchToHttp().getRequest<Request>();
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${context.getClass().name}:${context.getHandler().name}:${ip}`;
    const now = Date.now();
    const bucket = this.buckets.get(key);

    if (!bucket || bucket.resetAt <= now) {
      this.buckets.set(key, { count: 1, resetAt: now + cfg.windowMs });
      return true;
    }

    if (bucket.count >= cfg.limit) {
      throw new HttpException(
        'Too many requests. Please wait a moment and try again.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    bucket.count += 1;
    return true;
  }
}

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<Request & { auth?: AuthPrincipal }>();
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException('Missing Bearer access token');
    }

    const token = authHeader.slice('Bearer '.length).trim();
    const secret =
      process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-in-production-min-32-chars';

    let payload: jwt.JwtPayload;
    try {
      payload = jwt.verify(token, secret) as jwt.JwtPayload;
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const userId = String(payload.sub ?? '');
    const sessionId = String(payload.sid ?? '');
    if (!userId || !sessionId) {
      throw new UnauthorizedException('Malformed access token claims');
    }

    const session = await this.prisma.raw.session.findUnique({
      where: { id: sessionId },
      include: {
        user: {
          include: {
            userBranches: {
              include: {
                role: {
                  include: {
                    rolePermissions: {
                      include: { permission: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    if (
      !session ||
      session.revokedAt ||
      session.expiresAt <= new Date() ||
      !session.user.isActive
    ) {
      throw new UnauthorizedException('Session has been revoked or expired');
    }

    const accountId = session.accountId ?? session.user.accountId ?? null;
    const branchIds = session.user.userBranches.map((ub) => ub.branchId);
    const allBranches = session.user.userBranches.some((ub) => ub.allBranches);
    const roles = Array.from(new Set(session.user.userBranches.map((ub) => ub.role.name)));
    const permissions = Array.from(
      new Set(
        session.user.userBranches.flatMap((ub) =>
          ub.role.rolePermissions.map((rp) => rp.permission.code as PermissionCode),
        ),
      ),
    );

    req.auth = {
      userId,
      sessionId,
      accountId,
      isPlatformAdmin: session.user.isPlatformAdmin,
      branchIds,
      allBranches,
      permissions,
      roles,
    };

    return true;
  }
}

@Injectable()
export class TenantContextInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<Request & { auth?: AuthPrincipal }>();
    const auth = req.auth;
    if (!auth) {
      return next.handle();
    }

    return new Observable((subscriber) => {
      return runWithTenantContext(
        {
          accountId: auth.accountId,
          userId: auth.userId,
          branchIds: auth.branchIds,
          allBranches: auth.allBranches,
          isPlatformAdmin: auth.isPlatformAdmin,
          bypassTenantScope: auth.isPlatformAdmin && auth.accountId === null,
        },
        () => next.handle().subscribe(subscriber),
      );
    });
  }
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<PermissionCode[]>(PERMISSIONS_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required || required.length === 0) return true;

    const req = context.switchToHttp().getRequest<Request & { auth?: AuthPrincipal }>();
    const auth = req.auth;
    if (!auth) {
      throw new UnauthorizedException('Authentication required');
    }

    if (auth.isPlatformAdmin) return true;

    const missing = required.filter((perm) => !auth.permissions.includes(perm));
    if (missing.length > 0) {
      throw new ForbiddenException(`Missing required permission(s): ${missing.join(', ')}`);
    }

    return true;
  }
}

export function Auth(...permissions: PermissionCode[]) {
  return applyDecorators(
    RequirePermissions(...permissions),
    UseGuards(JwtAuthGuard, PermissionsGuard),
  );
}

export function assertBranchAccess(auth: AuthPrincipal, branchId: string): void {
  if (auth.isPlatformAdmin || auth.allBranches) return;
  if (!auth.branchIds.includes(branchId)) {
    throw new ForbiddenException('You do not have access to this branch');
  }
}
