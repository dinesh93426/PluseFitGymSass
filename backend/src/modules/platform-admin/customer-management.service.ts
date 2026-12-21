import crypto from "node:crypto";
import {
  CreditTransactionType,
  Prisma,
  SubscriptionCycle,
  SubscriptionStatus,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { PlatformAdminContext } from "../../middleware/tenantContext";
import { AppError } from "../../utils/apiResponse";
import { emailService } from "../../services/email.service";
import { generateOpaqueToken, hashPassword, hashToken } from "../../utils/crypto";
import { provisionOrganizationRbac, SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import { requestPasswordReset } from "../auth/auth.service";

type RequestMeta = { ipAddress?: string };

const FEATURE_OVERRIDE_KEYS = new Set([
  "crm",
  "whatsappAutomation",
  "staffManagement",
  "workoutDiet",
  "aiAssistant",
  "predictiveInsights",
  "advancedAnalytics",
  "multiBranch",
  "advancedAutomation",
  "dataExport",
]);

export interface CreateCustomerInput {
  ownerFullName: string;
  ownerEmail: string;
  ownerPhone: string;
  ownerAlternatePhone?: string;
  businessName: string;
  legalName?: string;
  businessType?: string;
  businessEmail: string;
  businessPhone: string;
  businessAlternatePhone?: string;
  website?: string;
  logoUrl?: string;
  address: string;
  city: string;
  state?: string;
  country: string;
  postalCode?: string;
  gstin?: string;
  businessDescription?: string;
  initialBranchName: string;
  initialBranchAddress: string;
  initialBranchCity: string;
  initialBranchPhone: string;
  initialBranchManager?: string;
  planId: string;
  cycle: SubscriptionCycle;
  subscriptionStatus: SubscriptionStatus;
  startsAt: Date;
  expiresAt: Date;
  trialDays: number;
  billingArrangement: "MANUALLY_PROVISIONED" | "COMPLIMENTARY";
  internalNotes?: string;
  maxBranches?: number;
  maxMembers?: number;
  maxStaff?: number;
  maxWhatsappMessages?: number;
  maxAiTokensPerMonth?: number;
  storageGb?: number;
  featureOverrides: Record<string, boolean>;
  initialCredits: number;
  creditExpiresAt?: Date;
}

function slugify(name: string) {
  const stem = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return `${stem || "gym"}-${crypto.randomBytes(4).toString("hex")}`;
}

async function writeCustomerAudit(
  tx: Prisma.TransactionClient,
  admin: PlatformAdminContext,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Prisma.InputJsonValue,
  meta: RequestMeta
) {
  await tx.platformAuditLog.create({
    data: {
      actorUserId: admin.userId,
      action,
      targetType,
      targetId,
      metadata,
      ipAddress: meta.ipAddress?.slice(0, 64),
    },
  });
}

export async function createCustomer(
  admin: PlatformAdminContext,
  input: CreateCustomerInput,
  meta: RequestMeta
) {
  const ownerEmail = input.ownerEmail.trim().toLowerCase();
  const businessEmail = input.businessEmail.trim().toLowerCase();
  const passwordHash = await hashPassword(crypto.randomBytes(48).toString("base64url"));

  const created = await prisma.$transaction(async (tx) => {
    const [existingOwner, plan] = await Promise.all([
      tx.user.findUnique({ where: { email: ownerEmail }, select: { id: true } }),
      tx.subscriptionPlan.findFirst({
        where: { id: input.planId, isActive: true },
        select: {
          id: true,
          maxBranches: true,
          maxMembers: true,
          maxStaff: true,
          maxWhatsappMessages: true,
          maxAiTokensPerMonth: true,
          storageGb: true,
        },
      }),
    ]);
    if (existingOwner) throw new AppError("An account with the owner email already exists", 409);
    if (!plan) throw new AppError("Select an active subscription plan", 404);

    const organization = await tx.organization.create({
      data: {
        name: input.businessName.trim(),
        legalName: input.legalName?.trim() || input.businessName.trim(),
        slug: slugify(input.businessName),
        businessType: input.businessType?.trim() || null,
        email: businessEmail,
        phone: input.businessPhone.trim(),
        alternatePhone: input.businessAlternatePhone?.trim() || null,
        website: input.website?.trim() || null,
        logoUrl: input.logoUrl?.trim() || null,
        address: input.address.trim(),
        city: input.city.trim(),
        state: input.state?.trim() || null,
        country: input.country.trim(),
        postalCode: input.postalCode?.trim() || null,
        gstin: input.gstin?.trim() || null,
        tagline: input.businessDescription?.trim() || null,
        status: "ACTIVE",
      },
    });

    const branch = await tx.branch.create({
      data: {
        organizationId: organization.id,
        code: "MAIN",
        name: input.initialBranchName.trim(),
        address: input.initialBranchAddress.trim(),
        city: input.initialBranchCity.trim(),
        phone: input.initialBranchPhone.trim(),
        managerName: input.initialBranchManager?.trim() || null,
      },
    });

    const roles = await provisionOrganizationRbac(tx, organization.id);
    const ownerRoleId = roles.get(SYSTEM_ROLE_SLUGS.GYM_OWNER);
    if (!ownerRoleId) throw new AppError("Could not provision the gym-owner role", 500);

    const owner = await tx.user.create({
      data: {
        organizationId: organization.id,
        branchId: branch.id,
        roleId: ownerRoleId,
        fullName: input.ownerFullName.trim(),
        email: ownerEmail,
        phone: input.ownerPhone.trim(),
        alternatePhone: input.ownerAlternatePhone?.trim() || null,
        passwordHash,
        emailVerifiedAt: null,
        allBranchesAccess: true,
        status: "ACTIVE",
      },
    });
    await tx.userRole.create({ data: { userId: owner.id, roleId: ownerRoleId } });
    await tx.userBranch.create({ data: { userId: owner.id, branchId: branch.id } });

    const start = input.startsAt;
    const end = input.expiresAt;
    const overrideLimits: Record<string, unknown> = {
      maxBranches: input.maxBranches ?? plan.maxBranches,
      maxMembers: input.maxMembers ?? plan.maxMembers,
      maxStaff: input.maxStaff ?? plan.maxStaff,
      maxWhatsappMessages: input.maxWhatsappMessages ?? plan.maxWhatsappMessages,
      maxAiTokensPerMonth: input.maxAiTokensPerMonth ?? plan.maxAiTokensPerMonth,
      storageGb: input.storageGb ?? plan.storageGb,
      ...Object.fromEntries(
        Object.entries(input.featureOverrides).filter(([key]) => FEATURE_OVERRIDE_KEYS.has(key))
      ),
    };
    const trialEnd =
      input.subscriptionStatus === "TRIALING"
        ? new Date(start.getTime() + input.trialDays * 86400000)
        : null;

    const subscription = await tx.organizationSubscription.create({
      data: {
        organizationId: organization.id,
        subscriptionPlanId: plan.id,
        cycle: input.cycle,
        status: input.subscriptionStatus,
        currentPeriodStart: start,
        currentPeriodEnd: end,
        trialStart: trialEnd ? start : null,
        trialEnd,
        nextBillingAt: input.subscriptionStatus === "TRIALING" ? trialEnd : end,
        billingEmail: ownerEmail,
        billingName: input.ownerFullName.trim(),
        provider: "NONE",
        overrideLimits: overrideLimits as Prisma.InputJsonValue,
        metadata: {
          billingArrangement: input.billingArrangement,
          internalNotes: input.internalNotes?.trim() || null,
        } as Prisma.InputJsonValue,
      },
    });

    const account = await tx.organizationCreditAccount.create({
      data: {
        organizationId: organization.id,
        balance: input.initialCredits,
        totalAllocated: input.initialCredits,
      },
    });
    if (input.initialCredits > 0) {
      const transaction = await tx.creditTransaction.create({
        data: {
          creditAccountId: account.id,
          organizationId: organization.id,
          actorUserId: admin.userId,
          type: CreditTransactionType.ADMIN_ADD,
          amount: input.initialCredits,
          previousBalance: 0,
          newBalance: input.initialCredits,
          reason: "Initial credits assigned during customer provisioning",
          idempotencyKey: `customer-create:${organization.id}`,
        },
      });
      await tx.creditLot.create({
        data: {
          creditAccountId: account.id,
          sourceTransactionId: transaction.id,
          amount: input.initialCredits,
          remaining: input.initialCredits,
          expiresAt: input.creditExpiresAt ?? null,
        },
      });
    }

    await writeCustomerAudit(
      tx,
      admin,
      "CUSTOMER_CREATED",
      "Organization",
      organization.id,
      {
        ownerEmail,
        planId: plan.id,
        subscriptionStatus: subscription.status,
        billingArrangement: input.billingArrangement,
        initialCredits: input.initialCredits,
      },
      meta
    );
    return { organization, owner, branch, subscription };
  }, { maxWait: 20000, timeout: 45000 });

  let invitationSent = false;
  let invitationMessage = "Customer created, but the password setup email could not be sent.";
  try {
    const delivered = await requestPasswordReset(created.owner.email, { ipAddress: meta.ipAddress });
    if (!delivered) throw new Error("Email delivery is not configured or failed.");
    invitationSent = true;
    invitationMessage = "Customer created and a secure password-setup link was sent.";
  } catch (error) {
    await prisma.platformAuditLog.create({
      data: {
        actorUserId: admin.userId,
        action: "CUSTOMER_INVITATION_FAILED",
        targetType: "User",
        targetId: created.owner.id,
        metadata: { message: error instanceof Error ? error.message.slice(0, 200) : "email delivery failed" },
        ipAddress: meta.ipAddress?.slice(0, 64),
      },
    });
  }

  return {
    organization: created.organization,
    owner: { id: created.owner.id, fullName: created.owner.fullName, email: created.owner.email },
    branch: created.branch,
    subscription: created.subscription,
    invitationSent,
    invitationMessage,
  };
}

export async function setCustomerTemporaryPassword(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { password: string; forcePasswordChange: boolean },
  meta: RequestMeta
) {
  return prisma.$transaction(async (tx) => {
    let owner = await tx.user.findFirst({
      where: {
        organizationId,
        deletedAt: null,
        userRoles: { some: { role: { slug: SYSTEM_ROLE_SLUGS.GYM_OWNER } } },
      },
      orderBy: { createdAt: "asc" },
    });
    if (!owner) {
      owner = await tx.user.findFirst({
        where: { organizationId, deletedAt: null },
        orderBy: { createdAt: "asc" },
      });
    }
    if (!owner) throw new AppError("Gym owner account not found", 404);

    const passwordHash = await hashPassword(input.password);
    await tx.user.update({
      where: { id: owner.id },
      data: {
        passwordHash,
        mustChangePassword: input.forcePasswordChange,
        failedLoginAttempts: 0,
        lockedUntil: null,
        status: "ACTIVE",
      },
    });
    await tx.passwordResetToken.updateMany({
      where: { userId: owner.id, usedAt: null },
      data: { usedAt: new Date() },
    });
    await tx.session.updateMany({
      where: { userId: owner.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await tx.platformAuditLog.create({
      data: {
        actorUserId: admin.userId,
        action: "CUSTOMER_TEMPORARY_PASSWORD_SET",
        targetType: "User",
        targetId: owner.id,
        metadata: { forcePasswordChange: input.forcePasswordChange, sessionsRevoked: true },
        ipAddress: meta.ipAddress?.slice(0, 64),
      },
    });
    return {
      ownerId: owner.id,
      email: owner.email,
      fullName: owner.fullName,
      forcePasswordChange: input.forcePasswordChange,
    };
  });
}

export async function archiveCustomer(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { reason: string },
  meta: RequestMeta
) {
  return prisma.$transaction(async (tx) => {
    const organization = await tx.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      select: { id: true, name: true, status: true },
    });
    if (!organization) throw new AppError("Gym organization not found", 404);

    await tx.organization.update({
      where: { id: organization.id },
      data: {
        deletedAt: new Date(),
        status: "SUSPENDED",
        suspendedAt: new Date(),
        suspendedReason: input.reason,
      },
    });
    const users = await tx.user.findMany({
      where: { organizationId: organization.id, deletedAt: null },
      select: { id: true },
    });
    const userIds = users.map((user) => user.id);
    if (userIds.length) {
      await tx.user.updateMany({
        where: { id: { in: userIds } },
        data: { status: "INACTIVE" },
      });
      await tx.session.updateMany({
        where: { userId: { in: userIds }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    }
    await writeCustomerAudit(
      tx,
      admin,
      "CUSTOMER_ARCHIVED",
      "Organization",
      organization.id,
      { previousStatus: organization.status, reason: input.reason },
      meta
    );
    return { id: organization.id, name: organization.name, archived: true };
  });
}

export async function getCustomerDeletionPreview(organizationId: string) {
  const organization = await prisma.organization.findFirst({
    where: { id: organizationId },
    select: { id: true, name: true, status: true, deletedAt: true },
  });
  if (!organization) throw new AppError("Gym organization not found", 404);

  const [
    branches,
    members,
    staff,
    subscriptions,
    invoices,
    payments,
    creditTransactions,
    auditLogs,
  ] = await Promise.all([
    prisma.branch.count({ where: { organizationId, deletedAt: null } }),
    prisma.member.count({ where: { organizationId, deletedAt: null } }),
    prisma.staff.count({ where: { organizationId, deletedAt: null } }),
    prisma.organizationSubscription.count({ where: { organizationId } }),
    prisma.invoice.count({ where: { organizationId } }),
    prisma.payment.count({ where: { organizationId } }),
    prisma.creditTransaction.count({ where: { organizationId } }),
    prisma.auditLog.count({ where: { organizationId } }),
  ]);
  const dependencies = {
    branches,
    members,
    staff,
    subscriptions,
    invoices,
    payments,
    creditTransactions,
    auditLogs,
  };
  return {
    organization,
    dependencies,
    eligible: Object.values(dependencies).every((count) => count === 0),
  };
}

export async function permanentlyDeleteCustomer(
  admin: PlatformAdminContext,
  organizationId: string,
  input: { confirmName: string; force?: boolean },
  meta: RequestMeta
) {
  return prisma.$transaction(async (tx) => {
    const organization = await tx.organization.findFirst({
      where: { id: organizationId },
      select: { id: true, name: true, deletedAt: true },
    });
    if (!organization) throw new AppError("Gym organization not found", 404);
    if (input.confirmName.trim() !== organization.name) {
      throw new AppError("Organization name confirmation does not match", 400);
    }

    const [
      branchCount,
      memberCount,
      staffCount,
      subscriptionCount,
      invoiceCount,
      paymentCount,
      creditTransactionCount,
      auditLogCount,
    ] = await Promise.all([
      tx.branch.count({ where: { organizationId, deletedAt: null } }),
      tx.member.count({ where: { organizationId, deletedAt: null } }),
      tx.staff.count({ where: { organizationId, deletedAt: null } }),
      tx.organizationSubscription.count({ where: { organizationId } }),
      tx.invoice.count({ where: { organizationId } }),
      tx.payment.count({ where: { organizationId } }),
      tx.creditTransaction.count({ where: { organizationId } }),
      tx.auditLog.count({ where: { organizationId } }),
    ]);
    const dependencyCounts = {
      branches: branchCount,
      members: memberCount,
      staff: staffCount,
      subscriptions: subscriptionCount,
      invoices: invoiceCount,
      payments: paymentCount,
      creditTransactions: creditTransactionCount,
      auditLogs: auditLogCount,
    };
    if (Object.values(dependencyCounts).some((count) => count > 0) && !input.force) {
      throw new AppError(
        "Permanent deletion is blocked by retained dependencies",
        409
      );
    }

    await writeCustomerAudit(
      tx,
      admin,
      "CUSTOMER_PERMANENTLY_DELETED",
      "Organization",
      organization.id,
      { name: organization.name, dependencyCounts },
      meta
    );
    await tx.organization.delete({ where: { id: organization.id } });
    return { id: organization.id, name: organization.name, deleted: true, dependencyCounts };
  });
}

export async function updateCustomer(
  admin: PlatformAdminContext,
  organizationId: string,
  input: {
    businessName?: string;
    legalName?: string;
    businessType?: string | null;
    businessEmail?: string;
    businessPhone?: string;
    businessAlternatePhone?: string | null;
    website?: string | null;
    logoUrl?: string | null;
    address?: string | null;
    city?: string | null;
    state?: string | null;
    country?: string | null;
    postalCode?: string | null;
    gstin?: string | null;
    businessDescription?: string | null;
    ownerFullName?: string;
    ownerEmail?: string;
    ownerPhone?: string | null;
    ownerAlternatePhone?: string | null;
    maxBranches?: number;
    maxMembers?: number;
    maxStaff?: number;
    maxWhatsappMessages?: number;
    maxAiTokensPerMonth?: number;
    storageGb?: number;
    featureOverrides?: Record<string, boolean>;
    planId?: string;
    cycle?: SubscriptionCycle;
    subscriptionStartsAt?: Date;
    subscriptionExpiresAt?: Date;
  },
  meta: RequestMeta
) {
  const rawEmailVerificationToken = input.ownerEmail ? generateOpaqueToken(32) : null;
  const result = await prisma.$transaction(async (tx) => {
    const organization = await tx.organization.findFirst({
      where: { id: organizationId, deletedAt: null },
      include: {
        users: {
          where: { deletedAt: null, userRoles: { some: { role: { slug: SYSTEM_ROLE_SLUGS.GYM_OWNER } } } },
          orderBy: { createdAt: "asc" },
          take: 1,
        },
        subscriptions: { orderBy: { createdAt: "desc" }, take: 1 },
      },
    });
    if (!organization) throw new AppError("Gym organization not found", 404);
    const owner = organization.users[0];
    if (!owner) throw new AppError("Organization owner account not found", 409);

    const changed: Record<string, { before: unknown; after: unknown }> = {};
    const organizationData: Prisma.OrganizationUpdateInput = {};
    const orgMappings = {
      businessName: "name",
      legalName: "legalName",
      businessType: "businessType",
      businessEmail: "email",
      businessPhone: "phone",
      businessAlternatePhone: "alternatePhone",
      website: "website",
      logoUrl: "logoUrl",
      address: "address",
      city: "city",
      state: "state",
      country: "country",
      postalCode: "postalCode",
      gstin: "gstin",
      businessDescription: "tagline",
    } as const;
    for (const [inputKey, field] of Object.entries(orgMappings) as Array<[keyof typeof orgMappings, (typeof orgMappings)[keyof typeof orgMappings]]>) {
      const value = input[inputKey];
      if (value !== undefined) {
        const before = organization[field as keyof typeof organization];
        if (before !== value) {
          changed[field] = { before, after: value };
          (organizationData as Record<string, unknown>)[field] = value;
        }
      }
    }

    const normalizedEmail = input.ownerEmail?.trim().toLowerCase();
    if (normalizedEmail && normalizedEmail !== owner.email) {
      const conflict = await tx.user.findUnique({ where: { email: normalizedEmail }, select: { id: true } });
      if (conflict) throw new AppError("A user with the new owner email already exists", 409);
    }
    const userData: Prisma.UserUpdateInput = {};
    const userChanges: Record<string, { before: unknown; after: unknown }> = {};
    const userValues = {
      fullName: input.ownerFullName,
      email: normalizedEmail,
      phone: input.ownerPhone,
      alternatePhone: input.ownerAlternatePhone,
    };
    for (const [field, value] of Object.entries(userValues)) {
      if (value !== undefined && owner[field as keyof typeof owner] !== value) {
        userChanges[field] = { before: owner[field as keyof typeof owner], after: value };
        (userData as Record<string, unknown>)[field] = value;
        if (field === "email") userData.emailVerifiedAt = null;
      }
    }
    if (Object.keys(organizationData).length) {
      await tx.organization.update({ where: { id: organization.id }, data: organizationData });
    }
    if (Object.keys(userData).length) {
      await tx.user.update({ where: { id: owner.id }, data: userData });
      if (normalizedEmail && normalizedEmail !== owner.email) {
        if (!rawEmailVerificationToken) {
          throw new AppError("Could not create an owner email verification request", 500);
        }
        await tx.session.updateMany({ where: { userId: owner.id, revokedAt: null }, data: { revokedAt: new Date() } });
        await tx.emailVerificationToken.updateMany({
          where: { userId: owner.id, usedAt: null },
          data: { usedAt: new Date() },
        });
        await tx.emailVerificationToken.create({
          data: {
            userId: owner.id,
            tokenHash: hashToken(rawEmailVerificationToken),
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      }
    }

    if (Object.keys(userChanges).length || input.planId || input.cycle || input.subscriptionExpiresAt || input.subscriptionStartsAt ||
      input.maxBranches !== undefined || input.maxMembers !== undefined || input.maxStaff !== undefined ||
      input.maxWhatsappMessages !== undefined || input.maxAiTokensPerMonth !== undefined || input.storageGb !== undefined ||
      input.featureOverrides) {
      const subscription = organization.subscriptions[0];
      if (!subscription) throw new AppError("Organization has no subscription to update", 409);
      const overrides =
        subscription.overrideLimits && typeof subscription.overrideLimits === "object" && !Array.isArray(subscription.overrideLimits)
          ? subscription.overrideLimits as Record<string, unknown>
          : {};
      const nextOverrides = {
        ...overrides,
        ...(input.maxBranches !== undefined ? { maxBranches: input.maxBranches } : {}),
        ...(input.maxMembers !== undefined ? { maxMembers: input.maxMembers } : {}),
        ...(input.maxStaff !== undefined ? { maxStaff: input.maxStaff } : {}),
        ...(input.maxWhatsappMessages !== undefined ? { maxWhatsappMessages: input.maxWhatsappMessages } : {}),
        ...(input.maxAiTokensPerMonth !== undefined ? { maxAiTokensPerMonth: input.maxAiTokensPerMonth } : {}),
        ...(input.storageGb !== undefined ? { storageGb: input.storageGb } : {}),
        ...Object.fromEntries(
          Object.entries(input.featureOverrides ?? {}).filter(([key]) => FEATURE_OVERRIDE_KEYS.has(key))
        ),
      };
      const plan = input.planId
        ? await tx.subscriptionPlan.findFirst({ where: { id: input.planId, isActive: true } })
        : null;
      if (input.planId && !plan) throw new AppError("Select an active subscription plan", 404);
      await tx.organizationSubscription.update({
        where: { id: subscription.id },
        data: {
          ...(plan ? { subscriptionPlanId: plan.id } : {}),
          ...(input.cycle ? { cycle: input.cycle } : {}),
          ...(input.subscriptionStartsAt ? { currentPeriodStart: input.subscriptionStartsAt } : {}),
          ...(input.subscriptionExpiresAt
            ? { currentPeriodEnd: input.subscriptionExpiresAt, nextBillingAt: input.subscriptionExpiresAt }
            : {}),
          overrideLimits: nextOverrides as Prisma.InputJsonValue,
        },
      });
      changed.subscription = {
        before: {
          planId: subscription.subscriptionPlanId,
          cycle: subscription.cycle,
          currentPeriodStart: subscription.currentPeriodStart,
          currentPeriodEnd: subscription.currentPeriodEnd,
          overrideLimits: overrides,
        },
        after: {
          planId: plan?.id ?? subscription.subscriptionPlanId,
          cycle: input.cycle ?? subscription.cycle,
          currentPeriodStart: input.subscriptionStartsAt ?? subscription.currentPeriodStart,
          currentPeriodEnd: input.subscriptionExpiresAt ?? subscription.currentPeriodEnd,
          overrideLimits: nextOverrides,
        },
      };
    }

    const auditSnapshot = JSON.parse(
      JSON.stringify({ changes: { ...changed, ...userChanges } })
    ) as Prisma.InputJsonValue;
    await writeCustomerAudit(
      tx,
      admin,
      "CUSTOMER_UPDATED",
      "Organization",
      organization.id,
      auditSnapshot,
      meta
    );
    const updatedOrganization = await tx.organization.findUnique({
      where: { id: organization.id },
      include: { users: { where: { id: owner.id }, select: { id: true, fullName: true, email: true, phone: true, alternatePhone: true } } },
    });
    return {
      organization: updatedOrganization,
      emailChanged: Boolean(normalizedEmail && normalizedEmail !== owner.email),
      owner: { id: owner.id, fullName: input.ownerFullName ?? owner.fullName, email: normalizedEmail ?? owner.email },
    };
  });

  let emailVerificationSent = false;
  if (result.emailChanged && rawEmailVerificationToken) {
    const delivery = await emailService.sendVerificationEmail({
      to: result.owner.email,
      fullName: result.owner.fullName,
      rawToken: rawEmailVerificationToken,
      organizationId,
    });
    emailVerificationSent = delivery.delivered;
    if (!delivery.delivered) {
      await prisma.platformAuditLog.create({
        data: {
          actorUserId: admin.userId,
          action: "CUSTOMER_EMAIL_VERIFICATION_FAILED",
          targetType: "User",
          targetId: result.owner.id,
          metadata: { message: delivery.error?.slice(0, 200) ?? "Email delivery failed" },
          ipAddress: meta.ipAddress?.slice(0, 64),
        },
      });
    }
  }
  return { ...result.organization, emailChanged: result.emailChanged, emailVerificationSent };
}
