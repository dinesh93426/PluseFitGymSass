import { Global, Injectable, Module, Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { PrismaService } from '../../common/prisma/prisma.service';

export interface AuditEntryInput {
  accountId: string | null;
  branchId?: string | null;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson?: unknown;
  afterJson?: unknown;
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

const REDACTED_KEYS = new Set([
  'password',
  'passwordHash',
  'otp',
  'otpCode',
  'refreshToken',
  'refreshTokenHash',
  'secret',
  'twoFactorSecret',
]);

function sanitizeForAudit(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(sanitizeForAudit);
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACTED_KEYS.has(k) ? '[REDACTED]' : sanitizeForAudit(v);
    }
    return out;
  }
  return value;
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(entry: AuditEntryInput): Promise<void> {
    await this.prisma.raw.auditLog.create({
      data: {
        accountId: entry.accountId,
        branchId: entry.branchId ?? null,
        actorUserId: entry.actorUserId ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId,
        beforeJson:
          entry.beforeJson !== undefined
            ? (sanitizeForAudit(entry.beforeJson) as object)
            : undefined,
        afterJson:
          entry.afterJson !== undefined
            ? (sanitizeForAudit(entry.afterJson) as object)
            : undefined,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        requestId: entry.requestId,
      },
    });
  }

  async listForAccount(
    accountId: string,
    query: {
      cursor?: string;
      limit?: number;
      entityType?: string;
      action?: string;
      branchId?: string;
    },
  ) {
    const take = Math.min(Math.max(query.limit ?? 25, 1), 100);
    const where: Record<string, unknown> = { accountId };
    if (query.entityType) where.entityType = query.entityType;
    if (query.action) where.action = { contains: query.action, mode: 'insensitive' };
    if (query.branchId) where.branchId = query.branchId;

    const rows = await this.prisma.raw.auditLog.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > take;
    const items = hasMore ? rows.slice(0, take) : rows;
    const nextCursor = hasMore ? (items[items.length - 1]?.id ?? null) : null;

    return { items, nextCursor };
  }
}

@ApiTags('Audit Logs')
@ApiBearerAuth()
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @Auth('audit.view')
  @ApiOperation({ summary: 'List immutable audit logs for the current account' })
  @ApiQuery({ name: 'cursor', required: false })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  @ApiQuery({ name: 'entityType', required: false })
  @ApiQuery({ name: 'action', required: false })
  @ApiQuery({ name: 'branchId', required: false })
  async list(
    @CurrentAuth() auth: AuthPrincipal,
    @Query('cursor') cursor?: string,
    @Query('limit') limit?: string,
    @Query('entityType') entityType?: string,
    @Query('action') action?: string,
    @Query('branchId') branchId?: string,
  ) {
    if (!auth.accountId) {
      return { items: [], nextCursor: null };
    }
    if (branchId) {
      assertBranchAccess(auth, branchId);
    }
    return this.auditService.listForAccount(auth.accountId, {
      cursor,
      limit: limit ? Number(limit) : undefined,
      entityType,
      action,
      branchId,
    });
  }
}

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

export function extractRequestMeta(req: Request & { requestId?: string }): RequestMeta {
  return {
    ipAddress: req.ip || req.socket?.remoteAddress,
    userAgent: req.headers['user-agent'],
    requestId: req.requestId,
  };
}

@Global()
@Module({
  controllers: [AuditController],
  providers: [AuditService],
  exports: [AuditService],
})
export class AuditModule {}
