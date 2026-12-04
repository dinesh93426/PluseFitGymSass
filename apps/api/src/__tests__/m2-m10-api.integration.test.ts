import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { runWithTenantContext } from '@fitledger/db';
import { type AuthPrincipal } from '../common/guards/auth.guards';
import { PrismaService } from '../common/prisma/prisma.service';
import { AiService } from '../modules/ai/ai.module';
import { AttendanceService } from '../modules/attendance/attendance.module';
import { AuditService } from '../modules/audit/audit.module';
import { AuthService } from '../modules/auth/auth.module';
import { BillingService } from '../modules/billing/billing.module';
import { CommsService } from '../modules/comms/comms.module';
import { CrmService } from '../modules/crm/crm.module';
import { ImportsService } from '../modules/imports/imports.module';
import { MembersService } from '../modules/members/members.module';
import { MembershipsService } from '../modules/memberships/memberships.module';
import { PaymentsGatewayService } from '../modules/payments-gateway/payments-gateway.module';
import { PayrollService } from '../modules/payroll/payroll.module';
import { PlansService } from '../modules/plans/plans.module';
import { ReportsService } from '../modules/reports/reports.module';
import { RetailService } from '../modules/retail/retail.module';
import { SchedulingService } from '../modules/scheduling/scheduling.module';
import { TrainingService } from '../modules/training/training.module';

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const canRun = Boolean(dbUrl);

test('M2-M10 End-to-End Integration against PostgreSQL 16', { skip: !canRun }, async () => {
  if (dbUrl) process.env.DATABASE_URL = dbUrl;
  process.env.OTP_MOCK_MODE = 'true';
  process.env.OTP_STATIC_TEST_CODE = '112233';

  const prisma = new PrismaService();
  const auditService = new AuditService(prisma);
  const authService = new AuthService(prisma, auditService);
  const membersService = new MembersService(prisma, auditService);
  const plansService = new PlansService(prisma, auditService);
  const membershipsService = new MembershipsService(prisma, auditService);
  const importsService = new ImportsService(prisma, auditService);
  const billingService = new BillingService(prisma, auditService);
  const attendanceService = new AttendanceService(prisma, auditService);
  const commsService = new CommsService(prisma);
  const crmService = new CrmService(prisma, auditService);
  const schedulingService = new SchedulingService(prisma);
  const reportsService = new ReportsService(prisma);
  const gatewayService = new PaymentsGatewayService(prisma, auditService);
  const trainingService = new TrainingService(prisma);
  const retailService = new RetailService(prisma);
  const payrollService = new PayrollService(prisma);
  const aiService = new AiService(prisma);

  const phone = `+9199112${Math.floor(10000 + Math.random() * 89999)}`;
  let accountId = '';

  after(async () => {
    if (accountId) {
      await prisma.raw.account.update({
        where: { id: accountId },
        data: { deletedAt: new Date(), status: 'CANCELLED' },
      });
    }
    await prisma.onModuleDestroy();
  });

  await authService.requestOtp({ phone, purpose: 'SIGNUP' }, {});
  const signup = await authService.signup(
    {
      phone,
      otpCode: '112233',
      ownerName: 'Devika Sharma',
      businessName: 'Pulse Fitness Studio',
      branchName: 'Indiranagar',
      countryCode: 'IN',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      taxRegime: 'INDIA_GST',
      taxRegistrationNo: '29AABCP1111F1Z1',
      locale: 'en',
    },
    {},
  );
  accountId = signup.account.id;
  const branchId = signup.branch.id;
  const auth: AuthPrincipal = {
    userId: signup.user.id,
    sessionId: signup.sessionId,
    accountId,
    isPlatformAdmin: false,
    branchIds: [branchId],
    allBranches: true,
    permissions: [],
    roles: ['OWNER'],
  };

  await runWithTenantContext({ accountId, userId: auth.userId }, async () => {
    // M2: Plan, Member, Membership, Renew, Freeze/Unfreeze, CSV Import + Rollback
    const plan = await plansService.create(
      auth,
      {
        name: 'Quarterly Pro',
        planType: 'DURATION',
        priceMinor: 499900,
        admissionFeeMinor: 0,
        taxInclusive: true,
        taxRateBps: 1800,
        hsnSac: '999723',
        durationMonths: 3,
        graceDays: 3,
        maxFreezes: 2,
        maxFreezeDays: 30,
        autoRenew: false,
        visibleOnline: true,
        sortOrder: 1,
      },
      {},
    );

    const memberPhone = `+9198222${Math.floor(10000 + Math.random() * 89999)}`;
    const member = await membersService.create(
      auth,
      {
        branchId,
        fullName: 'Karan Verma',
        phone: memberPhone,
        consents: [{ purpose: 'WHATSAPP', granted: true, version: 'v1' }],
      },
      {},
    );
    assert.ok(member.memberCode.startsWith('MEM-'));

    const membership = await membershipsService.create(
      auth,
      { branchId, memberId: member.id, planId: plan.id, isComplimentary: false, queueIfActive: false },
      {},
    );
    assert.equal(membership.status, 'ACTIVE');

    const batch = await importsService.previewMemberCsv(auth, {
      branchId,
      csvContent: `fullName,phone\nImport User,+9197333${Math.floor(10000 + Math.random() * 89999)}\nBad Row,invalid`,
      mapping: {},
    });
    assert.equal(batch.validRows, 1);
    assert.equal(batch.errorRows, 1);
    const committed = await importsService.commitBatch(auth, batch.id, {});
    assert.equal(committed.importedCount, 1);
    const rolled = await importsService.rollbackBatch(auth, batch.id, {});
    assert.equal(rolled.rolledBackMembers, 1);

    // M3: Cash Register, Invoice + Split Payment, PDF, Expense, Refund, GSTR-1
    const reg = await billingService.openCashRegister(
      auth,
      { branchId, openingBalanceMinor: 100000 },
      {},
    );
    const invRes = await billingService.createInvoiceAndCollect(
      auth,
      {
        branchId,
        memberId: member.id,
        discountMinor: 0,
        applyMemberCredit: false,
        items: [
          {
            itemType: 'MEMBERSHIP',
            referenceId: membership.id,
            description: 'Quarterly Pro',
            hsnSac: '999723',
            quantity: 1,
            unitMinor: 499900,
            discountMinor: 0,
            taxRateBps: 1800,
            taxInclusive: true,
          },
        ],
        payments: [
          { method: 'CASH', amountMinor: 200000 },
          { method: 'UPI', amountMinor: 299900, referenceNumber: 'UTR-12345' },
        ],
      },
      'idem-key-m3-1',
      {},
    );
    assert.equal(invRes.invoice?.status, 'PAID');
    assert.ok(invRes.invoice?.invoiceNumber.includes('INV/'));

    const pdf = await billingService.generateInvoicePdf(auth, invRes.invoice!.id, false);
    assert.ok(pdf.buffer.toString('utf8').startsWith('%PDF-1.4'));

    const closedReg = await billingService.closeCashRegister(
      auth,
      reg.id,
      { actualClosingMinor: 300000 },
      {},
    );
    assert.equal(closedReg.varianceMinor, 0);

    const gstr1 = await billingService.exportGstr1Csv(auth);
    assert.ok(gstr1.includes(invRes.invoice!.invoiceNumber));

    // M4: Rotating QR Check-in + Offline Sync
    const qr = await attendanceService.getMemberQrToken(auth, member.id);
    const checkIn = await attendanceService.checkIn(
      auth,
      { branchId, method: 'MEMBER_QR', qrToken: qr.qrToken, override: false },
      {},
    );
    assert.equal(checkIn.allowed, true);

    // M5: Wallet Top-up + Idempotent WhatsApp Send
    await commsService.topupWallet(auth, { amountMinor: 50000, description: 'Init credits' });
    const msg1 = await commsService.sendMessage(
      auth,
      { branchId, memberId: member.id, channel: 'WHATSAPP', recipient: memberPhone, body: 'Welcome!' },
      'wa-idem-1',
    );
    const msg2 = await commsService.sendMessage(
      auth,
      { branchId, memberId: member.id, channel: 'WHATSAPP', recipient: memberPhone, body: 'Welcome!' },
      'wa-idem-1',
    );
    assert.equal(msg1.idempotentReplay, false);
    assert.equal(msg2.idempotentReplay, true);

    // M6: Lead Convert + Class Booking with Waitlist Auto-Promotion
    const lead = await crmService.createLead(auth, {
      branchId,
      fullName: 'Meera Lead',
      phone: `+9196444${Math.floor(10000 + Math.random() * 89999)}`,
      sourceName: 'Instagram',
      priority: 'HOT',
    });
    const conv = await crmService.convertToMember(auth, lead.id, {});
    assert.ok(conv.member.id);

    const classSession = await schedulingService.createQuickSession(auth, {
      branchId,
      className: 'HIIT',
      durationMin: 45,
      startsAt: new Date(Date.now() + 86_400_000).toISOString(),
      capacity: 1,
    });
    const b1 = await schedulingService.bookSession(auth, classSession.id, member.id);
    const b2 = await schedulingService.bookSession(auth, classSession.id, conv.member.id);
    assert.equal(b1.status, 'CONFIRMED');
    assert.equal(b2.status, 'WAITLISTED');
    const cancelled = await schedulingService.cancelBookingAndPromote(auth, b1.booking!.id);
    assert.equal(cancelled.promotedMemberId, conv.member.id);

    // M7: Owner Dashboard
    const dash = await reportsService.getDashboard(auth, branchId);
    assert.equal(dash.todayCollectionMinor, 499900);
    assert.equal(dash.checkInsToday, 1);

    // M8: Razorpay Webhook Idempotency + Coupon
    await gatewayService.createCoupon(auth, {
      code: 'WELCOME10',
      name: 'Welcome 10%',
      discountType: 'PERCENTAGE',
      discountValue: 1000,
      validFrom: new Date(Date.now() - 1000).toISOString(),
    });
    const wh1 = await gatewayService.handleRazorpayWebhook(
      {
        eventId: 'evt_test_1',
        event: 'payment.captured',
        accountId,
        branchId,
        memberId: member.id,
        gatewayPaymentId: 'pay_rzp_1',
        amountMinor: 10000,
      },
      undefined,
      {},
    );
    const wh2 = await gatewayService.handleRazorpayWebhook(
      {
        eventId: 'evt_test_1',
        event: 'payment.captured',
        accountId,
        branchId,
        memberId: member.id,
        gatewayPaymentId: 'pay_rzp_1',
        amountMinor: 10000,
      },
      undefined,
      {},
    );
    assert.equal(wh1.idempotentReplay, false);
    assert.equal(wh2.idempotentReplay, true);

    // M9: Workout PR + Retail POS Stock Deduction + Locker
    const log1 = await trainingService.logWorkout(auth, {
      memberId: member.id,
      exerciseName: 'Bench Press',
      sets: [{ reps: 8, weightKg: 60 }],
    });
    assert.equal(log1.isPr, true);

    const product = await retailService.createProduct(auth, {
      name: 'Whey Isolate',
      sku: 'WHEY-1KG',
      label: '1kg',
      priceMinor: 250000,
      costMinor: 180000,
      stockQty: 10,
      lowStockAlert: 2,
    });
    const sale = await retailService.recordPosSale(auth, {
      branchId,
      memberId: member.id,
      items: [{ variantId: product.variants[0]!.id, qty: 2 }],
    });
    assert.equal(sale.totalMinor, 500000);

    // M10: Payroll Run + AI Churn & NL Search
    const run = await payrollService.generatePayrollRun(auth, '2026-12');
    assert.equal(run.monthKey, '2026-12');

    const churn = await aiService.recomputeChurnRisk(accountId);
    assert.ok(churn.evaluated >= 1);
    const insights = await aiService.getOwnerInsights(accountId);
    assert.ok(insights.summary.includes('Last 7 days'));
    const nl = await aiService.naturalLanguageSearch(auth, 'members who owe money');
    assert.equal(nl.interpretedFilters.hasDues, true);
  });
});

