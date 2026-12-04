import { scryptSync, randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  PERMISSIONS,
  DEFAULT_ROLE_PERMISSIONS,
  type SystemRole,
} from '@fitledger/shared';
import { PrismaClient, CurrencyCode, TaxRegime, AccountStatus, SystemRoleType } from '../generated/client';

const rootEnv = resolve(import.meta.dirname, '../../../.env');
if (!process.env.DATABASE_URL && existsSync(rootEnv) && typeof process.loadEnvFile === 'function') {
  process.loadEnvFile(rootEnv);
}

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

async function seedSaasPlans() {
  const plans = [
    {
      code: 'STARTER_IN',
      name: 'Starter India',
      description: 'Single-branch gyms and studios in India',
      currency: CurrencyCode.INR,
      priceMinor: 199900,
      perBranchPriceMinor: 0,
      maxBranches: 1,
      maxMembers: 500,
      includedWaCredits: 500,
      aiEnabled: false,
      whiteLabelEnabled: false,
    },
    {
      code: 'GROWTH_IN',
      name: 'Growth Multi-Branch',
      description: 'Multi-branch fitness chains with AI insights & WhatsApp automation',
      currency: CurrencyCode.INR,
      priceMinor: 399900,
      perBranchPriceMinor: 149900,
      maxBranches: 10,
      maxMembers: null,
      includedWaCredits: 2500,
      aiEnabled: true,
      whiteLabelEnabled: false,
    },
    {
      code: 'GCC_PRO',
      name: 'GCC Enterprise',
      description: 'VAT-compliant, Arabic RTL, multi-currency gyms across UAE/KSA/GCC',
      currency: CurrencyCode.AED,
      priceMinor: 49900,
      perBranchPriceMinor: 24900,
      maxBranches: 25,
      maxMembers: null,
      includedWaCredits: 5000,
      aiEnabled: true,
      whiteLabelEnabled: true,
    },
  ];

  for (const plan of plans) {
    await prisma.saasPlan.upsert({
      where: { code: plan.code },
      update: plan,
      create: plan,
    });
  }
}

async function seedPermissions() {
  const permMap = new Map<string, string>();
  for (const code of PERMISSIONS) {
    const moduleName = code.split('.')[0] ?? 'core';
    const record = await prisma.permission.upsert({
      where: { code },
      update: { module: moduleName },
      create: {
        code,
        module: moduleName,
        description: `Permission ${code}`,
      },
    });
    permMap.set(code, record.id);
  }
  return permMap;
}

async function seedDemoGym(
  permMap: Map<string, string>,
  config: {
    slug: string;
    businessName: string;
    ownerName: string;
    ownerPhone: string;
    ownerEmail: string;
    countryCode: string;
    currency: CurrencyCode;
    timezone: string;
    locale: string;
    taxRegime: TaxRegime;
    taxRegistrationNo: string;
    branches: Array<{ code: string; name: string; city: string; state?: string; stateCode?: string }>;
  },
) {
  const trialEndsAt = new Date(Date.now() + 15 * 24 * 60 * 60 * 1000);
  const account = await prisma.account.upsert({
    where: { slug: config.slug },
    update: {
      businessName: config.businessName,
      ownerName: config.ownerName,
      ownerPhone: config.ownerPhone,
      ownerEmail: config.ownerEmail,
      countryCode: config.countryCode,
      currency: config.currency,
      defaultTimezone: config.timezone,
      defaultLocale: config.locale,
      taxRegime: config.taxRegime,
      taxRegistrationNo: config.taxRegistrationNo,
      status: AccountStatus.ACTIVE,
      onboardingCompleted: true,
      onboardingStep: 6,
    },
    create: {
      slug: config.slug,
      businessName: config.businessName,
      ownerName: config.ownerName,
      ownerPhone: config.ownerPhone,
      ownerEmail: config.ownerEmail,
      countryCode: config.countryCode,
      currency: config.currency,
      defaultTimezone: config.timezone,
      defaultLocale: config.locale,
      taxRegime: config.taxRegime,
      taxRegistrationNo: config.taxRegistrationNo,
      status: AccountStatus.ACTIVE,
      trialEndsAt,
      onboardingCompleted: true,
      onboardingStep: 6,
    },
  });

  // Credit Wallet
  await prisma.creditWallet.upsert({
    where: { accountId: account.id },
    update: {},
    create: {
      accountId: account.id,
      balanceMinor: 50000,
    },
  });

  // Default Roles & Permissions
  const roleEntries = Object.entries(DEFAULT_ROLE_PERMISSIONS) as Array<
    [Exclude<SystemRole, 'PLATFORM_ADMIN'>, readonly string[]]
  >;
  const roleIdByType = new Map<SystemRoleType, string>();

  for (const [roleKey, permCodes] of roleEntries) {
    const sysType = roleKey as SystemRoleType;
    const role = await prisma.role.upsert({
      where: {
        accountId_name: {
          accountId: account.id,
          name: roleKey,
        },
      },
      update: { systemRole: sysType, isSystem: true },
      create: {
        accountId: account.id,
        name: roleKey,
        systemRole: sysType,
        isSystem: true,
        description: `Default ${roleKey} role`,
      },
    });
    roleIdByType.set(sysType, role.id);

    for (const code of permCodes) {
      const permissionId = permMap.get(code);
      if (!permissionId) continue;
      await prisma.rolePermission.upsert({
        where: {
          roleId_permissionId: {
            roleId: role.id,
            permissionId,
          },
        },
        update: {},
        create: {
          accountId: account.id,
          roleId: role.id,
          permissionId,
        },
      });
    }
  }

  // Branches
  const branches = [];
  for (const b of config.branches) {
    const branch = await prisma.branch.upsert({
      where: {
        accountId_code: {
          accountId: account.id,
          code: b.code,
        },
      },
      update: {
        name: b.name,
        city: b.city,
        state: b.state,
        stateCode: b.stateCode,
        countryCode: config.countryCode,
        timezone: config.timezone,
        taxRegistrationNo: config.taxRegistrationNo,
      },
      create: {
        accountId: account.id,
        code: b.code,
        name: b.name,
        city: b.city,
        state: b.state,
        stateCode: b.stateCode,
        countryCode: config.countryCode,
        timezone: config.timezone,
        taxRegistrationNo: config.taxRegistrationNo,
        invoicePrefix: b.code.toUpperCase(),
        memberCodePrefix: b.code.toUpperCase(),
      },
    });
    branches.push(branch);
  }

  const primaryBranch = branches[0]!;
  const ownerRoleId = roleIdByType.get(SystemRoleType.OWNER)!;
  const managerRoleId = roleIdByType.get(SystemRoleType.BRANCH_MANAGER)!;
  const receptionistRoleId = roleIdByType.get(SystemRoleType.RECEPTIONIST)!;

  // Owner User
  const ownerUser = await prisma.user.upsert({
    where: {
      accountId_phone: {
        accountId: account.id,
        phone: config.ownerPhone,
      },
    },
    update: {
      fullName: config.ownerName,
      email: config.ownerEmail,
      preferredLocale: config.locale,
    },
    create: {
      accountId: account.id,
      phone: config.ownerPhone,
      email: config.ownerEmail,
      fullName: config.ownerName,
      passwordHash: hashPassword('DemoPass@123'),
      preferredLocale: config.locale,
    },
  });

  await prisma.userBranch.upsert({
    where: {
      userId_branchId: {
        userId: ownerUser.id,
        branchId: primaryBranch.id,
      },
    },
    update: { roleId: ownerRoleId, allBranches: true },
    create: {
      accountId: account.id,
      userId: ownerUser.id,
      branchId: primaryBranch.id,
      roleId: ownerRoleId,
      allBranches: true,
    },
  });

  // Branch Manager & Receptionist sample staff
  const managerPhone = config.ownerPhone.replace(/\d{2}$/, '88');
  const managerUser = await prisma.user.upsert({
    where: {
      accountId_phone: {
        accountId: account.id,
        phone: managerPhone,
      },
    },
    update: { fullName: `${config.businessName} Manager` },
    create: {
      accountId: account.id,
      phone: managerPhone,
      fullName: `${config.businessName} Manager`,
      passwordHash: hashPassword('DemoPass@123'),
      preferredLocale: config.locale,
    },
  });

  await prisma.userBranch.upsert({
    where: {
      userId_branchId: {
        userId: managerUser.id,
        branchId: primaryBranch.id,
      },
    },
    update: { roleId: managerRoleId, allBranches: false },
    create: {
      accountId: account.id,
      userId: managerUser.id,
      branchId: primaryBranch.id,
      roleId: managerRoleId,
      allBranches: false,
    },
  });

  const deskPhone = config.ownerPhone.replace(/\d{2}$/, '77');
  const deskUser = await prisma.user.upsert({
    where: {
      accountId_phone: {
        accountId: account.id,
        phone: deskPhone,
      },
    },
    update: { fullName: `${config.businessName} Front Desk` },
    create: {
      accountId: account.id,
      phone: deskPhone,
      fullName: `${config.businessName} Front Desk`,
      passwordHash: hashPassword('DemoPass@123'),
      preferredLocale: config.locale,
    },
  });

  await prisma.userBranch.upsert({
    where: {
      userId_branchId: {
        userId: deskUser.id,
        branchId: primaryBranch.id,
      },
    },
    update: { roleId: receptionistRoleId, allBranches: false },
    create: {
      accountId: account.id,
      userId: deskUser.id,
      branchId: primaryBranch.id,
      roleId: receptionistRoleId,
      allBranches: false,
    },
  });

  // Default account-level settings namespaces
  const defaultNamespaces: Array<{ namespace: string; dataJson: Record<string, unknown> }> = [
    {
      namespace: 'billing',
      dataJson: {
        taxRegime: config.taxRegime,
        defaultTaxRateBps: config.taxRegime === TaxRegime.INDIA_GST ? 1800 : 500,
        financialYearStartMonth: config.countryCode === 'IN' ? 4 : 1,
        allowPartialPayments: true,
      },
    },
    {
      namespace: 'policies',
      dataJson: {
        defaultGraceDays: 3,
        maxFreezeDaysPerYear: 30,
        requireManagerApprovalOverDiscountPct: 15,
      },
    },
  ];

  for (const ns of defaultNamespaces) {
    const existing = await prisma.settings.findFirst({
      where: { accountId: account.id, branchId: null, namespace: ns.namespace },
    });
    if (!existing) {
      await prisma.settings.create({
        data: {
          accountId: account.id,
          branchId: null,
          namespace: ns.namespace,
          dataJson: ns.dataJson as object,
        },
      });
    }
  }

  // Seed default Plans & sample Members (idempotent)
  const existingPlans = await prisma.plan.count({ where: { accountId: account.id } });
  if (existingPlans === 0) {
    const monthly = await prisma.plan.create({
      data: {
        accountId: account.id,
        name: 'Monthly All-Access',
        planType: 'DURATION',
        priceMinor: config.currency === CurrencyCode.INR ? 249900 : 39900,
        durationMonths: 1,
        taxInclusive: true,
        taxRateBps: config.taxRegime === TaxRegime.INDIA_GST ? 1800 : 500,
        hsnSac: '999723',
        graceDays: 3,
        maxFreezes: 1,
        maxFreezeDays: 7,
      },
    });
    await prisma.plan.create({
      data: {
        accountId: account.id,
        name: 'Quarterly Pro',
        planType: 'DURATION',
        priceMinor: config.currency === CurrencyCode.INR ? 599900 : 99900,
        durationMonths: 3,
        taxInclusive: true,
        taxRateBps: config.taxRegime === TaxRegime.INDIA_GST ? 1800 : 500,
        hsnSac: '999723',
        graceDays: 5,
        maxFreezes: 2,
        maxFreezeDays: 21,
      },
    });

    const sampleMemberPhone = config.ownerPhone.replace(/\d{2}$/, '55');
    const existingMember = await prisma.member.findFirst({
      where: { accountId: account.id, phone: sampleMemberPhone },
    });
    if (!existingMember) {
      const member = await prisma.member.create({
        data: {
          accountId: account.id,
          branchId: primaryBranch.id,
          memberCode: `${primaryBranch.memberCodePrefix}-1000`,
          fullName: `${config.businessName.split(' ')[0]} Sample Member`,
          phone: sampleMemberPhone,
          status: 'ACTIVE',
          qrSecret: randomBytes(16).toString('hex'),
          lastVisitAt: new Date(),
        },
      });
      await prisma.membership.create({
        data: {
          accountId: account.id,
          branchId: primaryBranch.id,
          memberId: member.id,
          planId: monthly.id,
          status: 'ACTIVE',
          startDate: new Date(),
          endDate: new Date(Date.now() + 28 * 86_400_000),
          graceEndDate: new Date(Date.now() + 31 * 86_400_000),
          allowedBranchIds: [primaryBranch.id],
        },
      });
    }
  }

  return account;
}

async function main() {
  await seedSaasPlans();
  const permMap = await seedPermissions();

  // Platform Super Admin
  await prisma.user.upsert({
    where: { id: 'platform-admin-seed' },
    update: {
      phone: '+919000000000',
      email: 'admin@fitledger.io',
      fullName: 'Platform Super Admin',
      isPlatformAdmin: true,
    },
    create: {
      id: 'platform-admin-seed',
      accountId: null,
      phone: '+919000000000',
      email: 'admin@fitledger.io',
      fullName: 'Platform Super Admin',
      passwordHash: hashPassword('AdminPass@123'),
      isPlatformAdmin: true,
    },
  });

  // Gym 1: Single-branch India (Bengaluru)
  await seedDemoGym(permMap, {
    slug: 'ironpulse-blr',
    businessName: 'IronPulse Fitness Indiranagar',
    ownerName: 'Vikram Menon',
    ownerPhone: '+919845011101',
    ownerEmail: 'vikram@ironpulse.in',
    countryCode: 'IN',
    currency: CurrencyCode.INR,
    timezone: 'Asia/Kolkata',
    locale: 'en',
    taxRegime: TaxRegime.INDIA_GST,
    taxRegistrationNo: '29AABCI1234F1Z5',
    branches: [{ code: 'IND', name: 'Indiranagar Flagship', city: 'Bengaluru', state: 'Karnataka', stateCode: '29' }],
  });

  // Gym 2: Multi-branch India (Mumbai 3 branches)
  await seedDemoGym(permMap, {
    slug: 'apex-mumbai',
    businessName: 'Apex Strength & Conditioning',
    ownerName: 'Rohan Deshmukh',
    ownerPhone: '+919820022201',
    ownerEmail: 'rohan@apexfit.in',
    countryCode: 'IN',
    currency: CurrencyCode.INR,
    timezone: 'Asia/Kolkata',
    locale: 'hi',
    taxRegime: TaxRegime.INDIA_GST,
    taxRegistrationNo: '27AABCA9999M1Z2',
    branches: [
      { code: 'BAN', name: 'Bandra West', city: 'Mumbai', state: 'Maharashtra', stateCode: '27' },
      { code: 'AND', name: 'Andheri Lokhandwala', city: 'Mumbai', state: 'Maharashtra', stateCode: '27' },
      { code: 'POW', name: 'Powai Hiranandani', city: 'Mumbai', state: 'Maharashtra', stateCode: '27' },
    ],
  });

  // Gym 3: GCC / Arabic (Dubai)
  await seedDemoGym(permMap, {
    slug: 'qamar-dubai',
    businessName: 'Qamar Athletic Club',
    ownerName: 'Tariq Al Mansoori',
    ownerPhone: '+971501234501',
    ownerEmail: 'tariq@qamarclub.ae',
    countryCode: 'AE',
    currency: CurrencyCode.AED,
    timezone: 'Asia/Dubai',
    locale: 'ar',
    taxRegime: TaxRegime.GCC_VAT,
    taxRegistrationNo: '100234567800003',
    branches: [
      { code: 'DXB1', name: 'Dubai Marina', city: 'Dubai', state: 'Dubai' },
      { code: 'DXB2', name: 'Downtown DIFC', city: 'Dubai', state: 'Dubai' },
    ],
  });

  console.warn('Seeded SaaS plans, permissions, platform admin, and 3 demo gyms.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
