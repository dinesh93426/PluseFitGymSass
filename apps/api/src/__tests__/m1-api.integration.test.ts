import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { runWithTenantContext } from '@fitledger/db';
import { type AuthPrincipal } from '../common/guards/auth.guards';
import { PrismaService } from '../common/prisma/prisma.service';
import { AccountsService } from '../modules/accounts/accounts.module';
import { AuditService } from '../modules/audit/audit.module';
import { AuthService } from '../modules/auth/auth.module';
import { BranchesService } from '../modules/branches/branches.module';
import { RolesService } from '../modules/roles/roles.module';
import { SettingsService } from '../modules/settings/settings.module';

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const canRun = Boolean(dbUrl);

test('M1 API Integration: Signup -> OTP Login -> Refresh Rotation -> Branches -> Roles -> Settings -> Audit', { skip: !canRun }, async () => {
  if (dbUrl) process.env.DATABASE_URL = dbUrl;
  process.env.OTP_MOCK_MODE = 'true';
  process.env.OTP_STATIC_TEST_CODE = '654321';

  const prisma = new PrismaService();
  const auditService = new AuditService(prisma);
  const authService = new AuthService(prisma, auditService);
  const accountsService = new AccountsService(prisma, auditService);
  const branchesService = new BranchesService(prisma, auditService);
  const rolesService = new RolesService(prisma, auditService);
  const settingsService = new SettingsService(prisma, auditService);

  const phone = `+9198765${Math.floor(10000 + Math.random() * 89999)}`;
  let createdAccountId = '';

  before(async () => {
    // Ensure clean state
  });

  after(async () => {
    if (createdAccountId) {
      await prisma.raw.$transaction([
        prisma.raw.session.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.userBranch.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.rolePermission.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.role.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.settings.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.creditWallet.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.user.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.branch.deleteMany({ where: { accountId: createdAccountId } }),
        prisma.raw.account.update({
          where: { id: createdAccountId },
          data: { deletedAt: new Date(), status: 'CANCELLED' },
        }),
      ]);
    }
    await prisma.onModuleDestroy();
  });

  // 1. Request OTP & Signup (15-day free trial)
  const otpRes = await authService.requestOtp({ phone, purpose: 'SIGNUP' }, { ipAddress: '127.0.0.1' });
  assert.equal(otpRes.sent, true);
  assert.equal(otpRes.debugOtp, '654321');

  const signupRes = await authService.signup(
    {
      phone,
      otpCode: '654321',
      ownerName: 'Ananya Rao',
      businessName: 'Prana Yoga & Strength',
      branchName: 'Koramangala Studio',
      countryCode: 'IN',
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      taxRegime: 'INDIA_GST',
      locale: 'en',
    },
    { ipAddress: '127.0.0.1', requestId: 'req-signup-1' },
  );

  createdAccountId = signupRes.account.id;
  assert.equal(signupRes.account.status, 'TRIALING');
  assert.ok(signupRes.accessToken);
  assert.ok(signupRes.refreshToken);

  // 2. Refresh token rotation & replay detection
  const rotated = await authService.refreshToken(signupRes.refreshToken, { ipAddress: '127.0.0.1' });
  assert.notEqual(rotated.refreshToken, signupRes.refreshToken);
  await assert.rejects(
    () => authService.refreshToken(signupRes.refreshToken, { ipAddress: '127.0.0.1' }),
    UnauthorizedException,
  );

  // 3. Re-login via OTP
  await authService.requestOtp({ phone, purpose: 'LOGIN' }, { ipAddress: '127.0.0.1' });
  const loginRes = await authService.verifyOtpLogin(
    { phone, code: '654321', purpose: 'LOGIN' },
    { ipAddress: '127.0.0.1', requestId: 'req-login-1' },
  );
  assert.equal(loginRes.requiresAccountSelection, false);
  assert.ok('sessionId' in loginRes);

  const ownerAuth: AuthPrincipal = {
    userId: signupRes.user.id,
    sessionId: (loginRes as { sessionId: string }).sessionId,
    accountId: createdAccountId,
    isPlatformAdmin: false,
    branchIds: [signupRes.branch.id],
    allBranches: true,
    permissions: ['account.settings.view', 'account.settings.update', 'branch.create', 'branch.view', 'branch.update', 'role.manage', 'audit.view'],
    roles: ['OWNER'],
  };

  // 4. Tenant-scoped operations: Account update, Branch create/list, Role permissions customize, Settings
  await runWithTenantContext({ accountId: createdAccountId, userId: ownerAuth.userId }, async () => {
    const updatedAccount = await accountsService.updateCurrent(
      createdAccountId,
      { isDemoMode: true },
      ownerAuth.userId,
      { requestId: 'req-acc-1' },
    );
    assert.equal(updatedAccount.isDemoMode, true);

    const branch2 = await branchesService.create(
      ownerAuth,
      {
        code: 'HSR',
        name: 'HSR Layout',
        countryCode: 'IN',
        timezone: 'Asia/Kolkata',
        invoicePrefix: 'HSR',
        memberCodePrefix: 'HSR',
      },
      { requestId: 'req-br-1' },
    );
    assert.equal(branch2.code, 'HSR');

    // Non-owner limited to branch1 cannot access branch2
    const managerAuth: AuthPrincipal = {
      ...ownerAuth,
      allBranches: false,
      branchIds: [signupRes.branch.id],
      roles: ['BRANCH_MANAGER'],
    };
    const managerBranches = await branchesService.list(managerAuth);
    assert.equal(managerBranches.length, 1);
    await assert.rejects(() => branchesService.getById(managerAuth, branch2.id), ForbiddenException);

    // Customize Receptionist role permissions
    const roles = await rolesService.listRoles();
    const receptionist = roles.find((r) => r.name === 'RECEPTIONIST');
    assert.ok(receptionist);
    const updatedRole = await rolesService.updateRolePermissions(
      ownerAuth,
      receptionist.id,
      { permissionCodes: ['member.view', 'payment.collect', 'attendance.checkin'] },
      { requestId: 'req-role-1' },
    );
    assert.deepEqual(updatedRole.permissions.sort(), ['attendance.checkin', 'member.view', 'payment.collect']);

    // Settings account + branch override
    await settingsService.upsertNamespace(
      ownerAuth,
      'billing',
      null,
      { defaultTaxRateBps: 1800, invoiceFooter: 'Account Footer' },
      { requestId: 'req-set-1' },
    );
    await settingsService.upsertNamespace(
      ownerAuth,
      'billing',
      branch2.id,
      { invoiceFooter: 'HSR Branch Footer' },
      { requestId: 'req-set-2' },
    );
    const effective = await settingsService.getNamespace(createdAccountId, 'billing', branch2.id);
    assert.equal(effective.effective.defaultTaxRateBps, 1800);
    assert.equal(effective.effective.invoiceFooter, 'HSR Branch Footer');

    // Audit log contains all recorded actions
    const logs = await auditService.listForAccount(createdAccountId, { limit: 50 });
    const actions = logs.items.map((l) => l.action);
    assert.ok(actions.includes('account.created'));
    assert.ok(actions.includes('auth.login.otp'));
    assert.ok(actions.includes('branch.created'));
    assert.ok(actions.includes('role.permissions.updated'));
    assert.ok(actions.includes('settings.updated'));
  });
});
