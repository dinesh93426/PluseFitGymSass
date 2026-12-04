import assert from 'node:assert/strict';
import test from 'node:test';
import { ForbiddenException, HttpException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  assertBranchAccess,
  PermissionsGuard,
  RateLimitGuard,
  type AuthPrincipal,
} from '../common/guards/auth.guards';
import {
  decryptField,
  encryptField,
  hashOtp,
  hashPassword,
  verifyOtpHash,
  verifyPassword,
} from '../common/security/crypto.util';

test('scrypt password hashing & verification', () => {
  const hash = hashPassword('StrongGymPass!99');
  assert.equal(verifyPassword('StrongGymPass!99', hash), true);
  assert.equal(verifyPassword('WrongPass', hash), false);
});

test('OTP hash verification binds phone, purpose, and code', () => {
  const digest = hashOtp('+919845011101', 'LOGIN', '482910');
  assert.equal(verifyOtpHash('+919845011101', 'LOGIN', '482910', digest), true);
  assert.equal(verifyOtpHash('+919845011101', 'SIGNUP', '482910', digest), false);
  assert.equal(verifyOtpHash('+919845099999', 'LOGIN', '482910', digest), false);
  assert.equal(verifyOtpHash('+919845011101', 'LOGIN', '000000', digest), false);
});

test('AES-256-GCM field encryption roundtrip and tamper detection', () => {
  const encrypted = encryptField('AADHAAR-1234-5678-9012');
  assert.notEqual(encrypted, 'AADHAAR-1234-5678-9012');
  assert.equal(decryptField(encrypted), 'AADHAAR-1234-5678-9012');
  assert.throws(() => decryptField(`${encrypted}ff`));
});

test('PermissionsGuard enforces granular RBAC permissions', () => {
  const reflector = {
    getAllAndOverride: () => ['payment.refund', 'branch.create'],
  } as unknown as Reflector;
  const guard = new PermissionsGuard(reflector);

  const makeCtx = (auth: AuthPrincipal) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ auth }),
      }),
    }) as never;

  assert.equal(
    guard.canActivate(
      makeCtx({
        userId: 'u1',
        sessionId: 's1',
        accountId: 'a1',
        isPlatformAdmin: false,
        branchIds: ['b1'],
        allBranches: true,
        permissions: ['payment.refund', 'branch.create'],
        roles: ['OWNER'],
      }),
    ),
    true,
  );

  assert.throws(
    () =>
      guard.canActivate(
        makeCtx({
          userId: 'u2',
          sessionId: 's2',
          accountId: 'a1',
          isPlatformAdmin: false,
          branchIds: ['b1'],
          allBranches: false,
          permissions: ['branch.view'],
          roles: ['RECEPTIONIST'],
        }),
      ),
    ForbiddenException,
  );
});

test('assertBranchAccess restricts non-owners to assigned branches', () => {
  const owner: AuthPrincipal = {
    userId: 'u1',
    sessionId: 's1',
    accountId: 'a1',
    isPlatformAdmin: false,
    branchIds: ['b1'],
    allBranches: true,
    permissions: [],
    roles: ['OWNER'],
  };
  assertBranchAccess(owner, 'b2');

  const manager: AuthPrincipal = {
    ...owner,
    allBranches: false,
    branchIds: ['b1'],
    roles: ['BRANCH_MANAGER'],
  };
  assertBranchAccess(manager, 'b1');
  assert.throws(() => assertBranchAccess(manager, 'b2'), ForbiddenException);
});

test('RateLimitGuard blocks requests exceeding window quota', () => {
  const reflector = {
    getAllAndOverride: () => ({ limit: 2, windowMs: 60_000 }),
  } as unknown as Reflector;
  const guard = new RateLimitGuard(reflector);

  const ctx = {
    getHandler: () => function testHandler() {},
    getClass: () => class TestController {},
    switchToHttp: () => ({
      getRequest: () => ({ ip: '127.0.0.1', socket: { remoteAddress: '127.0.0.1' } }),
    }),
  } as never;

  assert.equal(guard.canActivate(ctx), true);
  assert.equal(guard.canActivate(ctx), true);
  assert.throws(() => guard.canActivate(ctx), HttpException);
});

