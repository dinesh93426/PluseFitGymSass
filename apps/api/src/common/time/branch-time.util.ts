export interface ZonedDateParts {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  hour: number;
  minute: number;
  second: number;
}

export function getZonedParts(date: Date, timeZone = 'Asia/Kolkata'): ZonedDateParts {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = fmt.formatToParts(date);
  const pick = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? '0');
  const hour = pick('hour');
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: hour === 24 ? 0 : hour,
    minute: pick('minute'),
    second: pick('second'),
  };
}

function getTzOffsetMs(date: Date, timeZone: string): number {
  const p = getZonedParts(date, timeZone);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - date.getTime();
}

export function zonedDateTimeToUtc(parts: ZonedDateParts, timeZone: string): Date {
  const approxUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const offset1 = getTzOffsetMs(new Date(approxUtc), timeZone);
  const candidate = new Date(approxUtc - offset1);
  const offset2 = getTzOffsetMs(candidate, timeZone);
  return offset1 === offset2 ? candidate : new Date(approxUtc - offset2);
}

export function daysInMonth(year: number, month1Based: number): number {
  return new Date(Date.UTC(year, month1Based, 0)).getUTCDate();
}

export function addDaysInBranchTz(date: Date, days: number, timeZone = 'Asia/Kolkata'): Date {
  const p = getZonedParts(date, timeZone);
  const shifted = new Date(Date.UTC(p.year, p.month - 1, p.day + days, p.hour, p.minute, p.second));
  return zonedDateTimeToUtc(
    {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth() + 1,
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      second: shifted.getUTCSeconds(),
    },
    timeZone,
  );
}

export function addMonthsClampedInBranchTz(
  date: Date,
  months: number,
  timeZone = 'Asia/Kolkata',
): Date {
  const p = getZonedParts(date, timeZone);
  const totalMonths = p.year * 12 + (p.month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(p.day, daysInMonth(targetYear, targetMonth));
  return zonedDateTimeToUtc(
    {
      year: targetYear,
      month: targetMonth,
      day: clampedDay,
      hour: p.hour,
      minute: p.minute,
      second: p.second,
    },
    timeZone,
  );
}

export function getBranchDayBoundsUtc(
  date: Date,
  timeZone = 'Asia/Kolkata',
): { startUtc: Date; endUtc: Date } {
  const p = getZonedParts(date, timeZone);
  const startUtc = zonedDateTimeToUtc(
    { year: p.year, month: p.month, day: p.day, hour: 0, minute: 0, second: 0 },
    timeZone,
  );
  const endUtc = zonedDateTimeToUtc(
    { year: p.year, month: p.month, day: p.day, hour: 23, minute: 59, second: 59 },
    timeZone,
  );
  return { startUtc, endUtc };
}

export function getFinancialYearLabel(
  date: Date,
  fyStartMonth = 4,
  timeZone = 'Asia/Kolkata',
): string {
  const p = getZonedParts(date, timeZone);
  if (fyStartMonth <= 1) {
    return String(p.year);
  }
  const startYear = p.month >= fyStartMonth ? p.year : p.year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  return `${startYear}-${endYearShort}`;
}

