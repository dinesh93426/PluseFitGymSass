import { createHmac } from 'node:crypto';
import { getZonedParts } from '../../common/time/branch-time.util';

export interface AccessEvaluationInput {
  now: Date;
  branchId: string;
  branchTimezone: string;
  branchMaxCapacity?: number | null;
  currentOccupancy: number;
  memberStatus: string;
  activeMembership?: {
    id: string;
    status: string;
    endDate: Date | null;
    graceEndDate: Date | null;
    remainingVisits: number | null;
    allowedBranchIds: string[];
    allowedTimeSlots: Array<{ start: string; end: string }> | null;
  } | null;
  overdueDuesMinor: number;
  lastCheckInAt: Date | null;
  rules: {
    blockExpired: boolean;
    blockOverdueDues: boolean;
    overdueThresholdMinor: number;
    blockFrozen: boolean;
    blockWrongTimeSlot: boolean;
    blockWrongBranch: boolean;
    preventDoubleCheckinMin: number;
  };
}

export interface AccessEvaluationResult {
  allowed: boolean;
  reasons: string[];
  warnings: string[];
}

export function evaluateAccessRules(input: AccessEvaluationInput): AccessEvaluationResult {
  const reasons: string[] = [];
  const warnings: string[] = [];

  if (input.memberStatus === 'BLOCKED') {
    reasons.push('MEMBER_BLOCKED');
  }

  if (
    input.lastCheckInAt &&
    input.rules.preventDoubleCheckinMin > 0 &&
    input.now.getTime() - input.lastCheckInAt.getTime() <
      input.rules.preventDoubleCheckinMin * 60_000
  ) {
    reasons.push('DOUBLE_CHECKIN_WINDOW');
  }

  if (input.branchMaxCapacity && input.currentOccupancy >= input.branchMaxCapacity) {
    reasons.push('BRANCH_AT_CAPACITY');
  }

  const m = input.activeMembership;
  if (!m) {
    if (input.memberStatus === 'FROZEN') {
      if (input.rules.blockFrozen) reasons.push('MEMBERSHIP_FROZEN');
      else warnings.push('MEMBERSHIP_FROZEN');
    } else if (input.rules.blockExpired) {
      reasons.push('NO_ACTIVE_MEMBERSHIP');
    } else {
      warnings.push('NO_ACTIVE_MEMBERSHIP');
    }
  } else {
    if (m.status === 'FROZEN') {
      if (input.rules.blockFrozen) reasons.push('MEMBERSHIP_FROZEN');
      else warnings.push('MEMBERSHIP_FROZEN');
    }

    const effectiveEnd = m.graceEndDate ?? m.endDate;
    if (effectiveEnd && effectiveEnd < input.now) {
      if (input.rules.blockExpired) reasons.push('MEMBERSHIP_EXPIRED');
      else warnings.push('MEMBERSHIP_EXPIRED');
    } else if (m.endDate && m.endDate < input.now && effectiveEnd && effectiveEnd >= input.now) {
      warnings.push('IN_GRACE_PERIOD');
    }

    if (m.remainingVisits !== null && m.remainingVisits <= 0) {
      reasons.push('NO_REMAINING_VISITS');
    }

    if (
      m.allowedBranchIds.length > 0 &&
      !m.allowedBranchIds.includes(input.branchId)
    ) {
      if (input.rules.blockWrongBranch) reasons.push('WRONG_BRANCH');
      else warnings.push('WRONG_BRANCH');
    }

    if (m.allowedTimeSlots && m.allowedTimeSlots.length > 0) {
      const p = getZonedParts(input.now, input.branchTimezone);
      const hhmm = `${String(p.hour).padStart(2, '0')}:${String(p.minute).padStart(2, '0')}`;
      const inSlot = m.allowedTimeSlots.some((s) => hhmm >= s.start && hhmm <= s.end);
      if (!inSlot) {
        if (input.rules.blockWrongTimeSlot) reasons.push('OUTSIDE_ALLOWED_TIME_SLOT');
        else warnings.push('OUTSIDE_ALLOWED_TIME_SLOT');
      }
    }
  }

  if (input.overdueDuesMinor > input.rules.overdueThresholdMinor) {
    if (input.rules.blockOverdueDues) reasons.push('OVERDUE_DUES');
    else warnings.push('OVERDUE_DUES');
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    warnings,
  };
}

export function generateRotatingMemberQrToken(
  memberId: string,
  qrSecret: string,
  nowMs = Date.now(),
  stepSeconds = 60,
): string {
  const bucket = Math.floor(nowMs / (stepSeconds * 1000));
  const sig = createHmac('sha256', qrSecret)
    .update(`${memberId}:${bucket}`)
    .digest('hex')
    .slice(0, 16);
  return `${memberId}.${bucket}.${sig}`;
}

export function verifyRotatingMemberQrToken(
  token: string,
  qrSecret: string,
  nowMs = Date.now(),
  stepSeconds = 60,
): { valid: boolean; memberId: string | null } {
  const parts = token.split('.');
  if (parts.length !== 3) return { valid: false, memberId: null };
  const [memberId, bucketStr, sig] = parts;
  const bucket = Number(bucketStr);
  if (!memberId || !Number.isInteger(bucket) || !sig) {
    return { valid: false, memberId: null };
  }
  const currentBucket = Math.floor(nowMs / (stepSeconds * 1000));
  // Allow +/- 1 time step skew (60s)
  for (const candidate of [currentBucket - 1, currentBucket, currentBucket + 1]) {
    if (bucket !== candidate) continue;
    const expected = createHmac('sha256', qrSecret)
      .update(`${memberId}:${candidate}`)
      .digest('hex')
      .slice(0, 16);
    if (expected === sig) return { valid: true, memberId };
  }
  return { valid: false, memberId: null };
}

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

