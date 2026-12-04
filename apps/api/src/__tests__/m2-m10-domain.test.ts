import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addDaysInBranchTz,
  addMonthsClampedInBranchTz,
  getBranchDayBoundsUtc,
  getFinancialYearLabel,
} from '../common/time/branch-time.util';
import {
  evaluateAccessRules,
  generateRotatingMemberQrToken,
  haversineDistanceMeters,
  verifyRotatingMemberQrToken,
} from '../modules/attendance/access-rules.util';
import { computeExplainableChurnScore } from '../modules/ai/ai.module';
import { renderInvoicePdfBuffer } from '../modules/billing/pdf-generator.util';
import { computeInvoiceTaxTotals } from '../modules/billing/tax-invoice.util';
import { parseCsvMatrix } from '../modules/imports/imports.module';
import {
  calculateElapsedFreezeDays,
  calculatePlanEndDate,
  calculateProratedCreditMinor,
  calculateRenewalStart,
} from '../modules/memberships/membership-math.util';

test('branch-time clamps Jan 31 + 1 month to Feb 28/29 and computes FY labels', () => {
  const jan31 = new Date('2026-01-31T10:00:00.000Z');
  const febEnd = addMonthsClampedInBranchTz(jan31, 1, 'Asia/Kolkata');
  assert.equal(febEnd.toISOString().slice(0, 10), '2026-02-28');

  const leapJan31 = new Date('2024-01-31T10:00:00.000Z');
  const leapFebEnd = addMonthsClampedInBranchTz(leapJan31, 1, 'Asia/Kolkata');
  assert.equal(leapFebEnd.toISOString().slice(0, 10), '2024-02-29');

  assert.equal(getFinancialYearLabel(new Date('2026-05-01T00:00:00Z'), 4, 'Asia/Kolkata'), '2026-27');
  assert.equal(getFinancialYearLabel(new Date('2026-02-01T00:00:00Z'), 4, 'Asia/Kolkata'), '2025-26');
  assert.equal(getFinancialYearLabel(new Date('2026-05-01T00:00:00Z'), 1, 'Asia/Dubai'), '2026');

  const bounds = getBranchDayBoundsUtc(new Date('2026-12-04T12:00:00Z'), 'Asia/Kolkata');
  assert.ok(bounds.endUtc > bounds.startUtc);
});

test('membership math calculates end dates, seamless renewals, freeze days, and proration', () => {
  const start = new Date('2026-03-01T00:00:00Z');
  const end = calculatePlanEndDate(start, { durationDays: 30 }, 'Asia/Kolkata');
  assert.ok(end);
  assert.equal(end.toISOString().slice(0, 10), '2026-03-30');

  const renewStartActive = calculateRenewalStart(
    end,
    new Date('2026-03-20T00:00:00Z'),
    'FROM_TODAY',
    'Asia/Kolkata',
  );
  assert.equal(renewStartActive.toISOString().slice(0, 10), '2026-03-31');

  const credit = calculateProratedCreditMinor(
    300000,
    new Date('2026-01-01T00:00:00Z'),
    new Date('2026-01-31T00:00:00Z'),
    new Date('2026-01-16T00:00:00Z'),
  );
  assert.equal(credit, 150000);
  assert.equal(
    calculateElapsedFreezeDays(new Date('2026-01-01T00:00:00Z'), new Date('2026-01-06T00:00:00Z')),
    5,
  );
});

test('tax calculation handles India GST intra/inter-state and GCC VAT in minor units', () => {
  const intra = computeInvoiceTaxTotals(
    [{ quantity: 1, unitMinor: 118000, taxRateBps: 1800, taxInclusive: true }],
    { taxRegime: 'INDIA_GST', branchStateCode: '29', placeOfSupply: '29' },
  );
  assert.equal(intra.taxableMinor, 100000);
  assert.equal(intra.cgstMinor, 9000);
  assert.equal(intra.sgstMinor, 9000);
  assert.equal(intra.igstMinor, 0);
  assert.equal(intra.totalMinor, 118000);

  const inter = computeInvoiceTaxTotals(
    [{ quantity: 1, unitMinor: 100000, taxRateBps: 1800, taxInclusive: false }],
    { taxRegime: 'INDIA_GST', branchStateCode: '29', placeOfSupply: '27' },
  );
  assert.equal(inter.igstMinor, 18000);
  assert.equal(inter.totalMinor, 118000);

  const gcc = computeInvoiceTaxTotals(
    [{ quantity: 1, unitMinor: 50000, taxRateBps: 500, taxInclusive: false }],
    { taxRegime: 'GCC_VAT' },
  );
  assert.equal(gcc.vatMinor, 2500);
  assert.equal(gcc.totalMinor, 52500);
});

test('server-side PDF invoice generator outputs valid PDF header and EOF', () => {
  const pdf = renderInvoicePdfBuffer({
    businessName: 'IronPulse Indiranagar',
    taxRegistrationNo: '29AABCI1234F1Z5',
    branchName: 'Indiranagar',
    invoiceNumber: 'IND/2026-27/00001',
    issuedAtIso: '2026-12-04T08:00:00.000Z',
    memberName: 'Arjun Nair',
    memberCode: 'IND-1001',
    currency: 'INR',
    minorUnitFactor: 100,
    taxRegime: 'INDIA_GST',
    items: [{ description: 'Quarterly Pro', hsnSac: '999723', quantity: 1, totalMinor: 499900 }],
    subtotalMinor: 499900,
    discountMinor: 0,
    taxableMinor: 423644,
    cgstMinor: 38128,
    sgstMinor: 38128,
    igstMinor: 0,
    vatMinor: 0,
    totalMinor: 499900,
    paidMinor: 499900,
    dueMinor: 0,
    duplicateCopy: true,
  });
  const text = pdf.toString('utf8');
  assert.ok(text.startsWith('%PDF-1.4'));
  assert.ok(text.includes('DUPLICATE COPY'));
  assert.ok(text.trimEnd().endsWith('%%EOF'));
});

test('access rules engine blocks expired/frozen/wrong-branch/double-checkin and verifies rotating QR', () => {
  const now = new Date('2026-12-04T10:00:00.000Z');
  const blocked = evaluateAccessRules({
    now,
    branchId: 'b1',
    branchTimezone: 'Asia/Kolkata',
    currentOccupancy: 10,
    memberStatus: 'ACTIVE',
    activeMembership: {
      id: 'm1',
      status: 'ACTIVE',
      endDate: addDaysInBranchTz(now, -2, 'Asia/Kolkata'),
      graceEndDate: addDaysInBranchTz(now, -2, 'Asia/Kolkata'),
      remainingVisits: null,
      allowedBranchIds: ['b2'],
      allowedTimeSlots: null,
    },
    overdueDuesMinor: 50000,
    lastCheckInAt: new Date(now.getTime() - 5 * 60_000),
    rules: {
      blockExpired: true,
      blockOverdueDues: true,
      overdueThresholdMinor: 0,
      blockFrozen: true,
      blockWrongTimeSlot: true,
      blockWrongBranch: true,
      preventDoubleCheckinMin: 15,
    },
  });

  assert.equal(blocked.allowed, false);
  assert.ok(blocked.reasons.includes('MEMBERSHIP_EXPIRED'));
  assert.ok(blocked.reasons.includes('WRONG_BRANCH'));
  assert.ok(blocked.reasons.includes('OVERDUE_DUES'));
  assert.ok(blocked.reasons.includes('DOUBLE_CHECKIN_WINDOW'));

  const qr = generateRotatingMemberQrToken('mem_123', 'secret_abc', now.getTime());
  assert.deepEqual(verifyRotatingMemberQrToken(qr, 'secret_abc', now.getTime()), {
    valid: true,
    memberId: 'mem_123',
  });
  assert.equal(verifyRotatingMemberQrToken(qr, 'wrong_secret', now.getTime()).valid, false);
  assert.ok(haversineDistanceMeters(12.9716, 77.5946, 12.9718, 77.5947) < 50);
});

test('CSV parser and explainable AI churn score work cleanly', () => {
  const rows = parseCsvMatrix('fullName,phone\n"Riya, K.",+919800011122\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[1]?.[0], 'Riya, K.');

  const churn = computeExplainableChurnScore({
    daysSinceLastVisit: 25,
    overdueDuesMinor: 10000,
    daysToExpiry: 3,
  });
  assert.equal(churn.score, 95);
  assert.equal(churn.reasons.length, 3);
});

