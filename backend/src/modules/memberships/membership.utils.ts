import { PlanDurationUnit } from "@prisma/client";
import { AppError } from "../../utils/apiResponse";

export const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computePlanDurationDays(durationValue: number, durationUnit: PlanDurationUnit): number {
  if (durationUnit === "DAYS") return durationValue;
  if (durationUnit === "MONTHS") return durationValue * 30;
  return durationValue * 365;
}

export interface ComputedPricingBreakdown {
  basePriceInr: number;
  registrationFeeInr: number;
  discountInr: number;
  taxableSubtotalInr: number;
  gstPct: number;
  taxAmountInr: number;
  finalAmountInr: number;
}

/**
 * Authoritative backend pricing calculator.
 * Never trusts client-submitted totals or final amounts.
 */
export function computePlanPricing(params: {
  basePriceInr: number;
  registrationFeeInr: number;
  discountInr: number;
  gstPct: number;
}): ComputedPricingBreakdown {
  const basePriceInr = round2(params.basePriceInr);
  const registrationFeeInr = round2(params.registrationFeeInr);
  const discountInr = round2(params.discountInr);
  const gstPct = round2(params.gstPct);

  const grossAmount = round2(basePriceInr + registrationFeeInr);
  if (discountInr < 0) {
    throw new AppError("Discount cannot be negative", 400);
  }
  if (discountInr > grossAmount) {
    throw new AppError(
      `Approved discount (${discountInr}) cannot exceed gross price (${grossAmount})`,
      400
    );
  }

  const taxableSubtotalInr = round2(Math.max(0, grossAmount - discountInr));
  const taxAmountInr = round2(taxableSubtotalInr * (gstPct / 100));
  const finalAmountInr = round2(taxableSubtotalInr + taxAmountInr);

  return {
    basePriceInr,
    registrationFeeInr,
    discountInr,
    taxableSubtotalInr,
    gstPct,
    taxAmountInr,
    finalAmountInr,
  };
}

export function validateTimeZone(timeZone: string): string {
  try {
    Intl.DateTimeFormat("en-US", { timeZone }).format(new Date());
    return timeZone;
  } catch {
    return "Asia/Kolkata";
  }
}

export function getZonedDateParts(
  date: Date,
  timeZone = "Asia/Kolkata"
): { year: number; month: number; day: number } {
  const tz = validateTimeZone(timeZone);
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const parts = formatter.formatToParts(date);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  return {
    year: Number(map.get("year")),
    month: Number(map.get("month")),
    day: Number(map.get("day")),
  };
}

function getTimeZoneOffsetMs(utcDate: Date, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
  const parts = formatter.formatToParts(utcDate);
  const map = new Map(parts.map((p) => [p.type, p.value]));
  const hour = Number(map.get("hour")) === 24 ? 0 : Number(map.get("hour"));
  const asUtc = Date.UTC(
    Number(map.get("year")),
    Number(map.get("month")) - 1,
    Number(map.get("day")),
    hour,
    Number(map.get("minute")),
    Number(map.get("second"))
  );
  return asUtc - utcDate.getTime();
}

/**
 * Converts a YYYY-MM-DD calendar date in `timeZone` to the UTC Date representing 00:00:00.000 local time.
 */
export function zonedStartOfDayUtc(
  year: number,
  month: number,
  day: number,
  timeZone = "Asia/Kolkata"
): Date {
  const tz = validateTimeZone(timeZone);
  const approxUtc = new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
  const offset1 = getTimeZoneOffsetMs(approxUtc, tz);
  const corrected = new Date(approxUtc.getTime() - offset1);
  const offset2 = getTimeZoneOffsetMs(corrected, tz);
  if (offset2 !== offset1) {
    return new Date(approxUtc.getTime() - offset2);
  }
  return corrected;
}

/**
 * Converts a YYYY-MM-DD calendar date in `timeZone` to 23:59:59.999 local time in UTC.
 */
export function zonedEndOfDayUtc(
  year: number,
  month: number,
  day: number,
  timeZone = "Asia/Kolkata"
): Date {
  const nextStart = addCalendarDaysInZone(
    zonedStartOfDayUtc(year, month, day, timeZone),
    1,
    timeZone
  );
  return new Date(nextStart.getTime() - 1);
}

export function addCalendarDaysInZone(
  baseDate: Date,
  days: number,
  timeZone = "Asia/Kolkata"
): Date {
  const { year, month, day } = getZonedDateParts(baseDate, timeZone);
  const shifted = new Date(Date.UTC(year, month - 1, day + days));
  return zonedStartOfDayUtc(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
    timeZone
  );
}

/**
 * Calculates calendar-accurate expiry date in organization's timezone:
 * - DAYS: start + N days (matches `2026-12-01 + 30 days -> 2026-12-31`)
 * - MONTHS: start + N calendar months clamped to month-end (matches frontend `computeExpiryDate`)
 * - YEARS: start + N calendar years clamped to Feb 28/29 if needed
 */
export function calculateExpiryDateInZone(params: {
  startDate: Date;
  durationValue: number;
  durationUnit: PlanDurationUnit;
  customDurationDays?: number;
  timeZone?: string;
}): Date {
  const tz = validateTimeZone(params.timeZone ?? "Asia/Kolkata");
  if (params.customDurationDays !== undefined) {
    return addCalendarDaysInZone(params.startDate, params.customDurationDays, tz);
  }

  const { year, month, day } = getZonedDateParts(params.startDate, tz);
  if (params.durationUnit === "DAYS") {
    return addCalendarDaysInZone(params.startDate, params.durationValue, tz);
  }

  const targetMonthOffset =
    params.durationUnit === "YEARS" ? params.durationValue * 12 : params.durationValue;

  const firstOfTargetMonth = new Date(Date.UTC(year, month - 1 + targetMonthOffset, 1));
  const targetYear = firstOfTargetMonth.getUTCFullYear();
  const targetMonth = firstOfTargetMonth.getUTCMonth() + 1;
  const lastDayOfTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return zonedStartOfDayUtc(targetYear, targetMonth, clampedDay, tz);
}

/**
 * Inclusive whole-day calendar difference in `timeZone`: `(targetDay - refDay)`.
 * - `< 0`: expired before today
 * - `0`: expires today
 * - `> 0`: expires in N days
 */
export function getDaysUntilInZone(
  targetDate: Date,
  refDate = new Date(),
  timeZone = "Asia/Kolkata"
): number {
  const t = getZonedDateParts(targetDate, timeZone);
  const r = getZonedDateParts(refDate, timeZone);
  const tUtc = Date.UTC(t.year, t.month - 1, t.day);
  const rUtc = Date.UTC(r.year, r.month - 1, r.day);
  return Math.round((tUtc - rUtc) / MS_PER_DAY);
}
