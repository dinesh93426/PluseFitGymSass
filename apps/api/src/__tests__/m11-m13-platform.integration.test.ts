import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { runWithTenantContext } from '@fitledger/db';
import { type AuthPrincipal } from '../common/guards/auth.guards';
import { PrismaService } from '../common/prisma/prisma.service';
import { AuditService } from '../modules/audit/audit.module';
import { AuthService } from '../modules/auth/auth.module';
import { JobsService } from '../modules/jobs/jobs.module';
import { MembersService } from '../modules/members/members.module';
import { PlatformAdminGuard, PlatformService } from '../modules/platform/platform.module';
import { ApiKeyGuard, PublicApiService } from '../modules/public-api/public-api.module';

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const canRun = Boolean(dbUrl);

test('M11-M13 Platform, Public API, Webhooks, DPDP, and Jobs Integration', { skip: !canRun }, async () => {
  if (dbUrl) process.env.DATABASE_URL = dbUrl;
  process.env.OTP_MOCK_MODE = 'true';
  process.env.OTP_STATIC_TEST_CODE = '778899';

  const prisma = new PrismaService();
  const auditService = new AuditService(prisma);
  const authService = new AuthService(prisma, auditService);
  const membersService = new MembersService(prisma, auditService);
  const platformService = new PlatformService(prisma, auditService);
  const publicApiService = new PublicApiService(prisma);
  const jobsService = new JobsService(prisma);

  const phone = `+9195555${Math.floor(10000 + Math.random() * 89999)}`;
  let accountId = '';
  let adminUserId = '';

  after(async () => {
    if (accountId) {
      await prisma.raw.account.update({
        where: { id: accountId },
        data: { deletedAt: new Date(), status: 'CANCELLED' },
      });
    }
    if (adminUserId) {
      await prisma.raw.user.delete({ where: { id: adminUserId } }).catch(() => undefined);
    }
    await prisma.onModuleDestroy();
  });

  await authService.requestOtp({ phone, purpose: 'SIGNUP' }, {});
  const signup = await authService.signup(
    {
      phone,
      otpCode: '778899',
      ownerName: 'Suresh Menon',
      businessName: 'Titan CrossFit',
      branchName: 'Kochi Hub',
      countryCode: 'IN',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      taxRegime: 'INDIA_GST',
      locale: 'ml',
    },
    {},
  );
  accountId = signup.account.id;
  const branchId = signup.branch.id;

  const adminUser = await prisma.raw.user.create({
    data: {
      accountId: null,
      phone: `+9190001${Math.floor(10000 + Math.random() * 89999)}`,
      fullName: 'Test Platform Admin',
      isPlatformAdmin: true,
    },
  });
  adminUserId = adminUser.id;

  const adminAuth: AuthPrincipal = {
    userId: adminUser.id,
    sessionId: 'adm_sess',
    accountId: null,
    isPlatformAdmin: true,
    branchIds: [],
    allBranches: true,
    permissions: [],
    roles: ['PLATFORM_ADMIN'],
  };

  const ownerAuth: AuthPrincipal = {
    userId: signup.user.id,
    sessionId: signup.sessionId,
    accountId,
    isPlatformAdmin: false,
    branchIds: [branchId],
    allBranches: true,
    permissions: ['member.create', 'member.export', 'member.delete', 'integration.manage'],
    roles: ['OWNER'],
  };

  // PlatformAdminGuard denies non-admin
  const guard = new PlatformAdminGuard();
  assert.throws(
    () =>
      guard.canActivate({
        switchToHttp: () => ({ getRequest: () => ({ auth: ownerAuth }) }),
      } as never),
    ForbiddenException,
  );

  // M11: SaaS subscription, MRR analytics, feature flag, audited impersonation
  const saasPlans = await platformService.listSaasPlans();
  assert.ok(saasPlans.length >= 1);
  await platformService.setTenantSubscription(
    adminAuth,
    accountId,
    { saasPlanId: saasPlans[0]!.id, interval: 'MONTHLY', branchCount: 2, status: 'ACTIVE' },
    {},
  );
  const analytics = await platformService.getPlatformAnalytics();
  assert.ok(analytics.mrrMinor > 0);

  const flag = await platformService.upsertFeatureFlag(
    adminAuth,
    { accountId, key: 'whitelabel.app', isEnabled: true },
    {},
  );
  assert.equal(flag.isEnabled, true);

  const imp = await platformService.impersonateOwner(
    adminAuth,
    accountId,
    'Customer billing check',
    {},
  );
  assert.ok(imp.accessToken);
  const impAudit = await prisma.raw.auditLog.findFirst({
    where: { accountId, action: 'platform.impersonation.started' },
  });
  assert.ok(impAudit);

  // M11: DPDP Export & Anonymize
  await runWithTenantContext({ accountId, userId: ownerAuth.userId }, async () => {
    const member = await membersService.create(
      ownerAuth,
      {
        branchId,
        fullName: 'DPDP Subject',
        phone: `+9194444${Math.floor(10000 + Math.random() * 89999)}`,
      },
      {},
    );
    const exported = await platformService.dpdpExportMember(member.id);
    assert.equal(exported.dataSubject.id, member.id);

    await platformService.dpdpAnonymizeMember(ownerAuth, member.id, {});
    const afterAnon = await prisma.raw.member.findUnique({ where: { id: member.id } });
    assert.ok(afterAnon?.fullName.startsWith('Anonymized Member'));

    // M12: API Key + ApiKeyGuard + Webhook + Public Widget Enquiry
    const keyRes = await publicApiService.createApiKey(ownerAuth, {
      name: 'Zapier Hook',
      scopes: ['members:read'],
    });
    assert.ok(keyRes.plainTextKeyOnce.startsWith('flk_live_'));

    const apiKeyGuard = new ApiKeyGuard(prisma);
    const mockReq: { headers: Record<string, string>; apiKeyContext?: unknown } = {
      headers: { 'x-api-key': keyRes.plainTextKeyOnce },
    };
    assert.equal(
      await apiKeyGuard.canActivate({
        switchToHttp: () => ({ getRequest: () => mockReq }),
      } as never),
      true,
    );
    await assert.rejects(
      () =>
        apiKeyGuard.canActivate({
          switchToHttp: () => ({ getRequest: () => ({ headers: { 'x-api-key': 'bad_key' } }) }),
        } as never),
      UnauthorizedException,
    );

    const wh = await publicApiService.createWebhook(ownerAuth, {
      url: 'https://example.com/hook',
      events: ['member.created'],
    });
    const delivery = await publicApiService.dispatchTestWebhook(wh.id);
    assert.equal(delivery.statusCode, 200);

    const lead = await publicApiService.submitWidgetEnquiry(signup.account.slug, {
      fullName: 'Widget Prospect',
      phone: `+9193333${Math.floor(10000 + Math.random() * 89999)}`,
      sourceName: 'Website Widget',
    });
    assert.equal(lead.fullName, 'Widget Prospect');
  });

  // M13: Background Rollover Job
  const rollover = await jobsService.runMembershipRolloverJob();
  assert.ok(typeof rollover.expiredCount === 'number');
});

