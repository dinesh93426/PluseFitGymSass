import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as jwt from 'jsonwebtoken';
import {
  DEFAULT_ROLE_PERMISSIONS,
  PERMISSIONS,
  type PasswordLoginInput,
  type RequestOtpInput,
  type SignupAccountInput,
  type SystemRole,
  type VerifyOtpInput,
} from '@fitledger/shared';
import { AccountStatus, CurrencyCode, SystemRoleType, TaxRegime } from '@fitledger/db';
import { type AuthPrincipal } from '../../common/guards/auth.guards';
import { PrismaService } from '../../common/prisma/prisma.service';
import {
  generateOtpCode,
  hashOtp,
  hashToken,
  verifyOtpHash,
  verifyPassword,
} from '../../common/security/crypto.util';
import { AuditService } from '../audit/audit.module';

export interface RequestMeta {
  ipAddress?: string;
  userAgent?: string;
  requestId?: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  private getAccessSecret(): string {
    return process.env.JWT_ACCESS_SECRET ?? 'dev-access-secret-change-in-production-min-32-chars';
  }

  private getAccessTtl(): jwt.SignOptions['expiresIn'] {
    return (process.env.JWT_ACCESS_TTL ?? '15m') as jwt.SignOptions['expiresIn'];
  }

  private signAccessToken(payload: {
    userId: string;
    sessionId: string;
    accountId: string | null;
    isPlatformAdmin: boolean;
  }): string {
    return jwt.sign(
      {
        sub: payload.userId,
        sid: payload.sessionId,
        aid: payload.accountId,
        adm: payload.isPlatformAdmin,
      },
      this.getAccessSecret(),
      { expiresIn: this.getAccessTtl() },
    );
  }

  private async issueSessionTokens(
    user: { id: string; accountId: string | null; isPlatformAdmin: boolean },
    meta: RequestMeta & { deviceName?: string },
  ) {
    const rawSecret = randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);

    const session = await this.prisma.raw.session.create({
      data: {
        userId: user.id,
        accountId: user.accountId,
        refreshTokenHash: hashToken(rawSecret),
        deviceName: meta.deviceName ?? 'Web Browser',
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
        expiresAt,
      },
    });

    const accessToken = this.signAccessToken({
      userId: user.id,
      sessionId: session.id,
      accountId: user.accountId,
      isPlatformAdmin: user.isPlatformAdmin,
    });

    return {
      accessToken,
      refreshToken: `${session.id}.${rawSecret}`,
      expiresAt: session.expiresAt.toISOString(),
      sessionId: session.id,
    };
  }

  private async verifyOtpChallengeOrThrow(
    phone: string,
    code: string,
    purposes: string[],
  ): Promise<string> {
    const challenge = await this.prisma.raw.otpChallenge.findFirst({
      where: {
        phone,
        purpose: { in: purposes },
        verifiedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!challenge) {
      throw new UnauthorizedException('OTP expired or not requested. Request a new OTP.');
    }

    if (challenge.attempts >= challenge.maxAttempts) {
      throw new UnauthorizedException('Maximum OTP attempts exceeded. Request a new OTP.');
    }

    const valid = verifyOtpHash(phone, challenge.purpose, code, challenge.codeHash);
    if (!valid) {
      await this.prisma.raw.otpChallenge.update({
        where: { id: challenge.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException('Invalid OTP code. Please check and try again.');
    }

    await this.prisma.raw.otpChallenge.update({
      where: { id: challenge.id },
      data: { verifiedAt: new Date() },
    });

    return challenge.id;
  }

  async requestOtp(input: RequestOtpInput, meta: RequestMeta) {
    const code = generateOtpCode();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await this.prisma.raw.otpChallenge.create({
      data: {
        phone: input.phone,
        purpose: input.purpose,
        codeHash: hashOtp(input.phone, input.purpose, code),
        expiresAt,
        ipAddress: meta.ipAddress,
      },
    });

    const isMock = process.env.OTP_MOCK_MODE === 'true';
    return {
      sent: true,
      expiresAt: expiresAt.toISOString(),
      // Only expose debugOtp in explicit mock/test mode so E2E/dev flows work without SMS credentials
      ...(isMock ? { debugOtp: code } : {}),
    };
  }

  async verifyOtpLogin(input: VerifyOtpInput, meta: RequestMeta) {
    await this.verifyOtpChallengeOrThrow(input.phone, input.code, [input.purpose, 'LOGIN']);

    const users = await this.prisma.raw.user.findMany({
      where: {
        phone: input.phone,
        isActive: true,
        deletedAt: null,
        ...(input.accountId ? { accountId: input.accountId } : {}),
      },
      include: { account: true },
    });

    if (users.length === 0) {
      throw new NotFoundException(
        'No account found for this phone number. Start a 15-day free trial to create one.',
      );
    }

    if (users.length > 1 && !input.accountId) {
      return {
        requiresAccountSelection: true,
        accounts: users
          .filter((u) => u.account)
          .map((u) => ({
            accountId: u.account!.id,
            businessName: u.account!.businessName,
            slug: u.account!.slug,
          })),
      };
    }

    const user = users[0]!;
    await this.prisma.raw.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueSessionTokens(user, {
      ...meta,
      deviceName: input.deviceName,
    });

    await this.auditService.log({
      accountId: user.accountId,
      actorUserId: user.id,
      action: 'auth.login.otp',
      entityType: 'Session',
      entityId: tokens.sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return {
      requiresAccountSelection: false,
      user: {
        id: user.id,
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        accountId: user.accountId,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      ...tokens,
    };
  }

  async passwordLogin(input: PasswordLoginInput, meta: RequestMeta) {
    const users = await this.prisma.raw.user.findMany({
      where: {
        isActive: true,
        deletedAt: null,
        ...(input.accountId ? { accountId: input.accountId } : {}),
        OR: [{ phone: input.identifier }, { email: input.identifier.toLowerCase() }],
      },
      include: { account: true },
    });

    const user = users.find((u) => u.passwordHash && verifyPassword(input.password, u.passwordHash));
    if (!user) {
      throw new UnauthorizedException('Invalid credentials.');
    }

    if (users.length > 1 && !input.accountId) {
      return {
        requiresAccountSelection: true,
        accounts: users
          .filter((u) => u.account)
          .map((u) => ({
            accountId: u.account!.id,
            businessName: u.account!.businessName,
            slug: u.account!.slug,
          })),
      };
    }

    await this.prisma.raw.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.issueSessionTokens(user, {
      ...meta,
      deviceName: input.deviceName,
    });

    await this.auditService.log({
      accountId: user.accountId,
      actorUserId: user.id,
      action: 'auth.login.password',
      entityType: 'Session',
      entityId: tokens.sessionId,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      requestId: meta.requestId,
    });

    return {
      requiresAccountSelection: false,
      user: {
        id: user.id,
        fullName: user.fullName,
        phone: user.phone,
        email: user.email,
        accountId: user.accountId,
        isPlatformAdmin: user.isPlatformAdmin,
      },
      ...tokens,
    };
  }

  async signup(input: SignupAccountInput, meta: RequestMeta) {
    await this.verifyOtpChallengeOrThrow(input.phone, input.otpCode, ['SIGNUP', 'LOGIN']);

    const baseSlug = input.businessName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '')
      .slice(0, 40);
    const slug = `${baseSlug || 'gym'}-${randomBytes(3).toString('hex')}`;
    const trialEndsAt = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);

    const created = await this.prisma.raw.$transaction(async (tx) => {
      const existingOwner = await tx.account.findFirst({
        where: { ownerPhone: input.phone, deletedAt: null },
      });
      if (existingOwner) {
        throw new ConflictException(
          'An account with this owner phone already exists. Please sign in instead.',
        );
      }

      // Ensure system permission rows exist
      const permMap = new Map<string, string>();
      for (const code of PERMISSIONS) {
        const perm = await tx.permission.upsert({
          where: { code },
          update: {},
          create: { code, module: code.split('.')[0] ?? 'core' },
        });
        permMap.set(code, perm.id);
      }

      const account = await tx.account.create({
        data: {
          slug,
          businessName: input.businessName,
          ownerName: input.ownerName,
          ownerPhone: input.phone,
          ownerEmail: input.ownerEmail?.toLowerCase(),
          countryCode: input.countryCode.toUpperCase(),
          currency: input.currency as CurrencyCode,
          defaultTimezone: input.timezone,
          defaultLocale: input.locale,
          taxRegime: input.taxRegime as TaxRegime,
          taxRegistrationNo: input.taxRegistrationNo,
          status: AccountStatus.TRIALING,
          trialEndsAt,
          onboardingStep: 1,
        },
      });

      const branch = await tx.branch.create({
        data: {
          accountId: account.id,
          code: 'MAIN',
          name: input.branchName,
          phone: input.phone,
          countryCode: input.countryCode.toUpperCase(),
          timezone: input.timezone,
          taxRegistrationNo: input.taxRegistrationNo,
          invoicePrefix: 'INV',
          memberCodePrefix: 'MEM',
        },
      });

      let ownerRoleId = '';
      const roleEntries = Object.entries(DEFAULT_ROLE_PERMISSIONS) as Array<
        [Exclude<SystemRole, 'PLATFORM_ADMIN'>, readonly string[]]
      >;
      for (const [roleKey, permCodes] of roleEntries) {
        const role = await tx.role.create({
          data: {
            accountId: account.id,
            name: roleKey,
            systemRole: roleKey as SystemRoleType,
            isSystem: true,
            description: `Default ${roleKey} role`,
          },
        });
        if (roleKey === 'OWNER') ownerRoleId = role.id;

        if (permCodes.length > 0) {
          await tx.rolePermission.createMany({
            data: permCodes
              .map((code) => permMap.get(code))
              .filter((id): id is string => Boolean(id))
              .map((permissionId) => ({
                accountId: account.id,
                roleId: role.id,
                permissionId,
              })),
          });
        }
      }

      const user = await tx.user.create({
        data: {
          accountId: account.id,
          phone: input.phone,
          email: input.ownerEmail?.toLowerCase(),
          fullName: input.ownerName,
          preferredLocale: input.locale,
          lastLoginAt: new Date(),
        },
      });

      await tx.userBranch.create({
        data: {
          accountId: account.id,
          userId: user.id,
          branchId: branch.id,
          roleId: ownerRoleId,
          allBranches: true,
        },
      });

      await tx.creditWallet.create({
        data: {
          accountId: account.id,
          balanceMinor: 0,
        },
      });

      return { account, branch, user };
    });

    const tokens = await this.issueSessionTokens(created.user, {
      ...meta,
      deviceName: input.deviceName,
    });

    await this.auditService.log({
      accountId: created.account.id,
      branchId: created.branch.id,
      actorUserId: created.user.id,
      action: 'account.created',
      entityType: 'Account',
      entityId: created.account.id,
      afterJson: {
        slug: created.account.slug,
        businessName: created.account.businessName,
        currency: created.account.currency,
        taxRegime: created.account.taxRegime,
      },
      ...meta,
    });

    return {
      account: created.account,
      branch: created.branch,
      user: {
        id: created.user.id,
        fullName: created.user.fullName,
        phone: created.user.phone,
        email: created.user.email,
      },
      ...tokens,
    };
  }

  async refreshToken(refreshToken: string, meta: RequestMeta) {
    const dotIndex = refreshToken.indexOf('.');
    if (dotIndex <= 0) {
      throw new BadRequestException('Invalid refresh token format');
    }

    const sessionId = refreshToken.slice(0, dotIndex);
    const rawSecret = refreshToken.slice(dotIndex + 1);
    const session = await this.prisma.raw.session.findUnique({
      where: { id: sessionId },
      include: { user: true },
    });

    if (!session || session.revokedAt || session.expiresAt <= new Date() || !session.user.isActive) {
      throw new UnauthorizedException('Refresh session expired or revoked');
    }

    const candidateHash = Buffer.from(hashToken(rawSecret), 'hex');
    const storedHash = Buffer.from(session.refreshTokenHash, 'hex');
    if (candidateHash.length !== storedHash.length || !timingSafeEqual(candidateHash, storedHash)) {
      // Reuse / tampering detected -> revoke session immediately
      await this.prisma.raw.session.update({
        where: { id: session.id },
        data: { revokedAt: new Date() },
      });
      await this.auditService.log({
        accountId: session.accountId,
        actorUserId: session.userId,
        action: 'auth.refresh.reuse_detected',
        entityType: 'Session',
        entityId: session.id,
        ...meta,
      });
      throw new UnauthorizedException('Refresh token invalid or already rotated');
    }

    const nextSecret = randomBytes(32).toString('hex');
    const nextExpiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    await this.prisma.raw.session.update({
      where: { id: session.id },
      data: {
        refreshTokenHash: hashToken(nextSecret),
        expiresAt: nextExpiresAt,
        ipAddress: meta.ipAddress,
        userAgent: meta.userAgent,
      },
    });

    const accessToken = this.signAccessToken({
      userId: session.userId,
      sessionId: session.id,
      accountId: session.accountId,
      isPlatformAdmin: session.user.isPlatformAdmin,
    });

    return {
      accessToken,
      refreshToken: `${session.id}.${nextSecret}`,
      expiresAt: nextExpiresAt.toISOString(),
    };
  }

  async logout(auth: AuthPrincipal, meta: RequestMeta) {
    await this.prisma.raw.session.update({
      where: { id: auth.sessionId },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      actorUserId: auth.userId,
      action: 'auth.logout',
      entityType: 'Session',
      entityId: auth.sessionId,
      ...meta,
    });

    return { loggedOut: true };
  }

  async listSessions(userId: string) {
    return this.prisma.raw.session.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        deviceName: true,
        ipAddress: true,
        userAgent: true,
        createdAt: true,
        expiresAt: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeSession(auth: AuthPrincipal, targetSessionId: string, meta: RequestMeta) {
    const session = await this.prisma.raw.session.findFirst({
      where: { id: targetSessionId, userId: auth.userId },
    });
    if (!session) {
      throw new NotFoundException('Session not found');
    }

    await this.prisma.raw.session.update({
      where: { id: session.id },
      data: { revokedAt: new Date() },
    });

    await this.auditService.log({
      accountId: auth.accountId,
      actorUserId: auth.userId,
      action: 'auth.session.revoked',
      entityType: 'Session',
      entityId: session.id,
      ...meta,
    });

    return { revoked: true };
  }

  async getMe(auth: AuthPrincipal) {
    const user = await this.prisma.raw.user.findUnique({
      where: { id: auth.userId },
      select: {
        id: true,
        fullName: true,
        phone: true,
        email: true,
        avatarUrl: true,
        preferredLocale: true,
        isPlatformAdmin: true,
        twoFactorEnabled: true,
        accountId: true,
      },
    });

    const account = auth.accountId
      ? await this.prisma.raw.account.findUnique({
          where: { id: auth.accountId },
        })
      : null;

    const branches = auth.accountId
      ? await this.prisma.db.branch.findMany({
          where: {
            deletedAt: null,
            isActive: true,
            ...(auth.allBranches || auth.isPlatformAdmin ? {} : { id: { in: auth.branchIds } }),
          },
          orderBy: { createdAt: 'asc' },
        })
      : [];

    return {
      user,
      account,
      branches,
      roles: auth.roles,
      permissions: auth.permissions,
      allBranches: auth.allBranches,
    };
  }
}

