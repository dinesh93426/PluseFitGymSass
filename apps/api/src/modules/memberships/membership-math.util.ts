import { addDaysInBranchTz, addMonthsClampedInBranchTz } from '../../common/time/branch-time.util';

export interface PlanDurationSpec {
  durationDays?: number | null;
  durationMonths?: number | null;
  graceDays?: number | null;
}

export function calculatePlanEndDate(
  startDate: Date,
  plan: PlanDurationSpec,
  timeZone = 'Asia/Kolkata',
): Date | null {
  if (plan.durationMonths && plan.durationMonths > 0) {
    const rawEnd = addMonthsClampedInBranchTz(startDate, plan.durationMonths, timeZone);
    return addDaysInBranchTz(rawEnd, -1, timeZone);
  }
  if (plan.durationDays && plan.durationDays > 0) {
    return addDaysInBranchTz(startDate, plan.durationDays - 1, timeZone);
  }
  return null;
}

export function calculateGraceEndDate(
  endDate: Date | null,
  graceDays: number | null | undefined,
  timeZone = 'Asia/Kolkata',
): Date | null {
  if (!endDate) return null;
  const days = graceDays ?? 0;
  return days > 0 ? addDaysInBranchTz(endDate, days, timeZone) : endDate;
}

export function calculateRenewalStart(
  currentEndDate: Date | null,
  now: Date,
  gapMode: 'FROM_TODAY' | 'FROM_EXPIRY',
  timeZone = 'Asia/Kolkata',
): Date {
  if (!currentEndDate) return now;
  if (currentEndDate > now) {
    // Active membership -> seamless extension starting day after current endDate
    return addDaysInBranchTz(currentEndDate, 1, timeZone);
  }
  // Expired membership
  if (gapMode === 'FROM_EXPIRY') {
    return addDaysInBranchTz(currentEndDate, 1, timeZone);
  }
  return now;
}

export function calculateProratedCreditMinor(
  paidMinor: number,
  startDate: Date,
  endDate: Date | null,
  asOfDate: Date,
): number {
  if (!endDate || paidMinor <= 0) return 0;
  const totalMs = endDate.getTime() - startDate.getTime();
  if (totalMs <= 0) return 0;
  const remainingMs = Math.max(0, endDate.getTime() - asOfDate.getTime());
  const ratio = Math.min(1, remainingMs / totalMs);
  return Math.round(paidMinor * ratio);
}

export function calculateElapsedFreezeDays(frozenAt: Date, unfrozenAt: Date): number {
  const diffMs = Math.max(0, unfrozenAt.getTime() - frozenAt.getTime());
  return Math.max(1, Math.ceil(diffMs / 86_400_000));
}

