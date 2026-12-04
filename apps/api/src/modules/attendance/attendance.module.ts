import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from '@fitledger/shared';
import { AccessDecision, CheckInMethod, DeviceStatus, DeviceVendor } from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { addDaysInBranchTz, getBranchDayBoundsUtc } from '../../common/time/branch-time.util';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';
import {
  evaluateAccessRules,
  generateRotatingMemberQrToken,
  haversineDistanceMeters,
  verifyRotatingMemberQrToken,
} from './access-rules.util';

const CheckInSchema = z.object({
  branchId: z.string().min(1),
  memberId: z.string().optional(),
  qrToken: z.string().optional(),
  method: z
    .enum([
      'MANUAL',
      'MEMBER_QR',
      'WALL_QR',
      'NFC_RFID',
      'BIOMETRIC_FINGERPRINT',
      'FACE_RECOGNITION',
      'GEOFENCE_SELF',
    ])
    .default('MANUAL'),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  override: z.boolean().default(false),
  overrideReason: z.string().max(300).optional(),
  offlineSyncId: z.string().max(100).optional(),
  checkedInAt: z.string().datetime().optional(),
});

const OfflineSyncBatchSchema = z.object({
  branchId: z.string().min(1),
  items: z.array(
    z.object({
      offlineSyncId: z.string().min(1),
      memberId: z.string().min(1),
      method: z.enum(['MANUAL', 'MEMBER_QR', 'NFC_RFID']).default('MANUAL'),
      checkedInAt: z.string().datetime(),
    }),
  ),
});

const RegisterDeviceSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().min(2).max(120),
  vendor: z.enum(['ZKTECO', 'ESSL', 'HIKVISION', 'SUPREMA', 'GENERIC_WEBHOOK']),
  serialNumber: z.string().min(2).max(100),
  ipAddress: z.string().optional(),
});

const AccessRulesSchema = z.object({
  branchId: z.string().optional().nullable(),
  blockExpired: z.boolean().default(true),
  blockOverdueDues: z.boolean().default(false),
  overdueThresholdMinor: z.number().int().min(0).default(0),
  blockFrozen: z.boolean().default(true),
  blockWrongTimeSlot: z.boolean().default(true),
  blockWrongBranch: z.boolean().default(true),
  preventDoubleCheckinMin: z.number().int().min(0).max(1440).default(15),
});

@Injectable()
export class AttendanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async getMemberQrToken(auth: AuthPrincipal, memberId: string) {
    const member = await this.prisma.db.member.findFirst({
      where: { id: memberId, deletedAt: null },
    });
    if (!member || !member.qrSecret) throw new NotFoundException('Member not found');
    assertBranchAccess(auth, member.branchId);
    return {
      memberId: member.id,
      qrToken: generateRotatingMemberQrToken(member.id, member.qrSecret),
      ttlSeconds: 60,
    };
  }

  async checkIn(
    auth: AuthPrincipal,
    input: z.infer<typeof CheckInSchema>,
    meta: RequestMeta,
  ) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;

    if (input.offlineSyncId) {
      const existing = await this.prisma.db.attendance.findFirst({
        where: { offlineSyncId: input.offlineSyncId },
        include: { member: true },
      });
      if (existing) {
        return { idempotentReplay: true, attendance: existing, allowed: existing.decision !== 'DENIED' };
      }
    }

    let resolvedMemberId = input.memberId;
    if (input.method === 'MEMBER_QR' && input.qrToken) {
      const parts = input.qrToken.split('.');
      const candidateId = parts[0];
      if (!candidateId) throw new BadRequestException('Invalid QR token format');
      const m = await this.prisma.db.member.findFirst({
        where: { id: candidateId, deletedAt: null },
      });
      if (!m || !m.qrSecret) throw new BadRequestException('Invalid member QR token');
      const verified = verifyRotatingMemberQrToken(input.qrToken, m.qrSecret);
      if (!verified.valid) throw new BadRequestException('Expired or tampered member QR code');
      resolvedMemberId = m.id;
    }

    if (!resolvedMemberId) {
      throw new BadRequestException('memberId or valid qrToken is required');
    }

    const [branch, member, rulesRow, activeMembership, duesAgg, lastAttendance] = await Promise.all([
      this.prisma.db.branch.findFirst({ where: { id: input.branchId, deletedAt: null } }),
      this.prisma.db.member.findFirst({ where: { id: resolvedMemberId, deletedAt: null } }),
      this.prisma.db.accessRule.findFirst({
        where: { OR: [{ branchId: input.branchId }, { branchId: null }] },
        orderBy: { branchId: 'desc' },
      }),
      this.prisma.db.membership.findFirst({
        where: {
          memberId: resolvedMemberId,
          deletedAt: null,
          status: { in: ['ACTIVE', 'FROZEN'] },
        },
        include: { plan: true },
        orderBy: { endDate: 'desc' },
      }),
      this.prisma.db.invoice.aggregate({
        where: {
          memberId: resolvedMemberId,
          deletedAt: null,
          dueMinor: { gt: 0 },
          status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] },
        },
        _sum: { dueMinor: true },
      }),
      this.prisma.db.attendance.findFirst({
        where: { memberId: resolvedMemberId, decision: { in: ['ALLOWED', 'OVERRIDDEN'] } },
        orderBy: { checkInAt: 'desc' },
      }),
    ]);

    if (!branch) throw new NotFoundException('Branch not found');
    if (!member) throw new NotFoundException('Member not found');

    if (
      input.method === 'GEOFENCE_SELF' &&
      branch.latitude !== null &&
      branch.longitude !== null
    ) {
      if (input.latitude === undefined || input.longitude === undefined) {
        throw new BadRequestException('Location coordinates required for geofenced check-in');
      }
      const dist = haversineDistanceMeters(
        input.latitude,
        input.longitude,
        Number(branch.latitude),
        Number(branch.longitude),
      );
      if (dist > branch.geofenceRadiusM) {
        throw new BadRequestException(
          `Outside branch geofence (${Math.round(dist)}m away; limit ${branch.geofenceRadiusM}m).`,
        );
      }
    }

    const { startUtc } = getBranchDayBoundsUtc(new Date(), branch.timezone);
    const currentOccupancy = await this.prisma.db.attendance.count({
      where: {
        branchId: branch.id,
        checkInAt: { gte: startUtc },
        checkOutAt: null,
        decision: { in: ['ALLOWED', 'OVERRIDDEN'] },
      },
    });

    const now = input.checkedInAt ? new Date(input.checkedInAt) : new Date();
    const evaluation = evaluateAccessRules({
      now,
      branchId: branch.id,
      branchTimezone: branch.timezone,
      branchMaxCapacity: branch.maxCapacity,
      currentOccupancy,
      memberStatus: member.status,
      activeMembership: activeMembership
        ? {
            id: activeMembership.id,
            status: activeMembership.status,
            endDate: activeMembership.endDate,
            graceEndDate: activeMembership.graceEndDate,
            remainingVisits: activeMembership.remainingVisits,
            allowedBranchIds: activeMembership.allowedBranchIds,
            allowedTimeSlots: activeMembership.plan.allowedTimeSlots as Array<{
              start: string;
              end: string;
            }> | null,
          }
        : null,
      overdueDuesMinor: duesAgg._sum.dueMinor ?? 0,
      lastCheckInAt: lastAttendance?.checkInAt ?? null,
      rules: rulesRow ?? {
        blockExpired: true,
        blockOverdueDues: false,
        overdueThresholdMinor: 0,
        blockFrozen: true,
        blockWrongTimeSlot: true,
        blockWrongBranch: true,
        preventDoubleCheckinMin: 15,
      },
    });

    let decision: AccessDecision = evaluation.allowed
      ? AccessDecision.ALLOWED
      : AccessDecision.DENIED;

    if (!evaluation.allowed && input.override) {
      if (!auth.permissions.includes('attendance.override') && !auth.isPlatformAdmin) {
        throw new BadRequestException('Missing attendance.override permission to override access rules.');
      }
      if (!input.overrideReason?.trim()) {
        throw new BadRequestException('Override reason is required.');
      }
      decision = AccessDecision.OVERRIDDEN;
    }

    const attendance = await this.prisma.db.attendance.create({
      data: {
        accountId,
        branchId: branch.id,
        memberId: member.id,
        membershipId: activeMembership?.id,
        method: input.method as CheckInMethod,
        decision,
        denialReason: evaluation.reasons.join(',') || null,
        overrideReason: decision === AccessDecision.OVERRIDDEN ? input.overrideReason : null,
        overriddenBy: decision === AccessDecision.OVERRIDDEN ? auth.userId : null,
        checkInAt: now,
        offlineSyncId: input.offlineSyncId,
        createdBy: auth.userId,
      },
      include: {
        member: {
          select: { id: true, fullName: true, memberCode: true, photoUrl: true, status: true },
        },
      },
    });

    if (decision !== AccessDecision.DENIED) {
      await this.prisma.db.member.update({
        where: { id: member.id },
        data: { lastVisitAt: now },
      });
      if (activeMembership && activeMembership.remainingVisits !== null && activeMembership.remainingVisits > 0) {
        await this.prisma.db.membership.update({
          where: { id: activeMembership.id },
          data: { remainingVisits: { decrement: 1 } },
        });
      }
    }

    if (decision === AccessDecision.OVERRIDDEN) {
      await this.auditService.log({
        accountId,
        branchId: branch.id,
        actorUserId: auth.userId,
        action: 'attendance.override',
        entityType: 'Attendance',
        entityId: attendance.id,
        afterJson: {
          memberId: member.id,
          reasons: evaluation.reasons,
          overrideReason: input.overrideReason,
        },
        ...meta,
      });
    }

    return {
      allowed: decision !== AccessDecision.DENIED,
      decision,
      reasons: evaluation.reasons,
      warnings: evaluation.warnings,
      attendance,
    };
  }

  async checkOut(auth: AuthPrincipal, attendanceId: string) {
    const row = await this.prisma.db.attendance.findFirst({ where: { id: attendanceId } });
    if (!row) throw new NotFoundException('Attendance record not found');
    assertBranchAccess(auth, row.branchId);
    const now = new Date();
    const durationMin = Math.max(1, Math.round((now.getTime() - row.checkInAt.getTime()) / 60_000));
    return this.prisma.db.attendance.update({
      where: { id: row.id },
      data: { checkOutAt: now, durationMin },
    });
  }

  async syncOfflineBatch(
    auth: AuthPrincipal,
    input: z.infer<typeof OfflineSyncBatchSchema>,
    meta: RequestMeta,
  ) {
    const results = [];
    for (const item of input.items) {
      const res = await this.checkIn(
        auth,
        {
          branchId: input.branchId,
          memberId: item.memberId,
          method: item.method,
          checkedInAt: item.checkedInAt,
          offlineSyncId: item.offlineSyncId,
          override: false,
        },
        meta,
      );
      results.push({ offlineSyncId: item.offlineSyncId, decision: res.decision });
    }
    return { synced: results.length, results };
  }

  async listTodayAndOccupancy(auth: AuthPrincipal, branchId: string) {
    assertBranchAccess(auth, branchId);
    const branch = await this.prisma.db.branch.findFirst({ where: { id: branchId } });
    if (!branch) throw new NotFoundException('Branch not found');

    const { startUtc, endUtc } = getBranchDayBoundsUtc(new Date(), branch.timezone);
    const rows = await this.prisma.db.attendance.findMany({
      where: { branchId, checkInAt: { gte: startUtc, lte: endUtc } },
      include: {
        member: { select: { id: true, fullName: true, memberCode: true, status: true, photoUrl: true } },
      },
      orderBy: { checkInAt: 'desc' },
      take: 100,
    });

    const activeCount = rows.filter(
      (r) => r.checkOutAt === null && r.decision !== AccessDecision.DENIED,
    ).length;

    return { activeCount, maxCapacity: branch.maxCapacity, items: rows };
  }

  async getAbsentMembers(auth: AuthPrincipal, branchId: string | undefined, days: number) {
    if (branchId) assertBranchAccess(auth, branchId);
    const cutoff = addDaysInBranchTz(new Date(), -days, 'UTC');
    return this.prisma.db.member.findMany({
      where: {
        deletedAt: null,
        status: { in: ['ACTIVE', 'EXPIRING_SOON'] },
        ...(branchId
          ? { branchId }
          : auth.allBranches || auth.isPlatformAdmin
            ? {}
            : { branchId: { in: auth.branchIds } }),
        OR: [{ lastVisitAt: null }, { lastVisitAt: { lt: cutoff } }],
      },
      select: {
        id: true,
        memberCode: true,
        fullName: true,
        phone: true,
        lastVisitAt: true,
        branchId: true,
      },
      orderBy: { lastVisitAt: 'asc' },
      take: 100,
    });
  }

  async registerDevice(auth: AuthPrincipal, input: z.infer<typeof RegisterDeviceSchema>) {
    assertBranchAccess(auth, input.branchId);
    return this.prisma.db.accessDevice.create({
      data: {
        accountId: auth.accountId!,
        branchId: input.branchId,
        name: input.name,
        vendor: input.vendor as DeviceVendor,
        serialNumber: input.serialNumber,
        ipAddress: input.ipAddress,
        status: DeviceStatus.ONLINE,
        lastHeartbeatAt: new Date(),
        createdBy: auth.userId,
      },
    });
  }

  async upsertRules(auth: AuthPrincipal, input: z.infer<typeof AccessRulesSchema>) {
    if (input.branchId) assertBranchAccess(auth, input.branchId);
    const existing = await this.prisma.db.accessRule.findFirst({
      where: { branchId: input.branchId ?? null },
    });
    if (existing) {
      return this.prisma.db.accessRule.update({
        where: { id: existing.id },
        data: { ...input, branchId: input.branchId ?? null },
      });
    }
    return this.prisma.db.accessRule.create({
      data: { accountId: auth.accountId!, ...input, branchId: input.branchId ?? null },
    });
  }
}

@ApiTags('Attendance & Access')
@ApiBearerAuth()
@Controller('attendance')
export class AttendanceController {
  constructor(private readonly attendanceService: AttendanceService) {}

  @Get('members/:memberId/qr')
  @Auth('attendance.checkin')
  @ApiOperation({ summary: 'Generate rotating 60s signed QR token for member check-in' })
  memberQr(@CurrentAuth() auth: AuthPrincipal, @Param('memberId') memberId: string) {
    return this.attendanceService.getMemberQrToken(auth, memberId);
  }

  @Post('check-in')
  @Auth('attendance.checkin')
  @ApiOperation({ summary: 'Check in member via manual/QR/geofence/device with rules engine' })
  checkIn(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(CheckInSchema)) body: z.infer<typeof CheckInSchema>,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.attendanceService.checkIn(auth, body, extractRequestMeta(req));
  }

  @Post(':id/check-out')
  @Auth('attendance.checkin')
  @ApiOperation({ summary: 'Check out member and calculate visit duration' })
  checkOut(@CurrentAuth() auth: AuthPrincipal, @Param('id') id: string) {
    return this.attendanceService.checkOut(auth, id);
  }

  @Post('sync-offline')
  @Auth('attendance.checkin')
  @ApiOperation({ summary: 'Idempotently sync queued offline check-ins from mobile staff app' })
  syncOffline(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(OfflineSyncBatchSchema))
    body: z.infer<typeof OfflineSyncBatchSchema>,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.attendanceService.syncOfflineBatch(auth, body, extractRequestMeta(req));
  }

  @Get('today')
  @Auth('attendance.view')
  @ApiOperation({ summary: 'List today check-ins & live branch occupancy' })
  today(@CurrentAuth() auth: AuthPrincipal, @Query('branchId') branchId: string) {
    return this.attendanceService.listTodayAndOccupancy(auth, branchId);
  }

  @Get('absent')
  @Auth('attendance.view')
  @ApiOperation({ summary: 'Detect active members absent for N days (7/14/30)' })
  absent(
    @CurrentAuth() auth: AuthPrincipal,
    @Query('branchId') branchId?: string,
    @Query('days') days = '7',
  ) {
    return this.attendanceService.getAbsentMembers(auth, branchId, Number(days) || 7);
  }

  @Post('devices')
  @Auth('device.manage')
  @ApiOperation({ summary: 'Register biometric / face / RFID access device' })
  registerDevice(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(RegisterDeviceSchema)) body: z.infer<typeof RegisterDeviceSchema>,
  ) {
    return this.attendanceService.registerDevice(auth, body);
  }

  @Put('rules')
  @Auth('device.manage')
  @ApiOperation({ summary: 'Configure account or branch access rules' })
  upsertRules(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(AccessRulesSchema)) body: z.infer<typeof AccessRulesSchema>,
  ) {
    return this.attendanceService.upsertRules(auth, body);
  }
}

@Module({
  controllers: [AttendanceController],
  providers: [AttendanceService],
  exports: [AttendanceService],
})
export class AttendanceModule {}

