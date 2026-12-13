import crypto from "node:crypto";
import { CreditTransactionType, Prisma } from "@prisma/client";
import { prisma } from "../../config/database";
import { AppError } from "../../utils/apiResponse";
import { PlatformAdminContext } from "../../middleware/tenantContext";

type CreditAction = "ADD" | "DEDUCT" | "PROMOTIONAL";
type CreditMeta = { ipAddress?: string };

const DEFAULT_USAGE_RULES = [
  { featureCode: "AI_ASSISTANT", unitLabel: "AI assistant request" },
  { featureCode: "WHATSAPP_MESSAGE", unitLabel: "outbound WhatsApp message" },
];

async function ensureCreditAccount(tx: Prisma.TransactionClient, organizationId: string) {
  const account = await tx.organizationCreditAccount.upsert({
    where: { organizationId },
    create: { organizationId },
    update: {},
  });
  await tx.$queryRaw<Array<{ id: string }>>`
    SELECT "id"
    FROM "organization_credit_accounts"
    WHERE "id" = ${account.id}::uuid
    FOR UPDATE
  `;
  return tx.organizationCreditAccount.findUniqueOrThrow({ where: { id: account.id } });
}

async function expireCreditLots(
  tx: Prisma.TransactionClient,
  account: { id: string; organizationId: string; balance: number },
  actorUserId: string | null
) {
  const lots = await tx.creditLot.findMany({
    where: {
      creditAccountId: account.id,
      remaining: { gt: 0 },
      expiresAt: { lte: new Date() },
    },
    orderBy: [{ expiresAt: "asc" }, { createdAt: "asc" }],
  });

  let balance = account.balance;
  for (const lot of lots) {
    const idempotencyKey = `credit-expiry:${lot.id}`;
    const existing = await tx.creditTransaction.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: account.organizationId,
          idempotencyKey,
        },
      },
    });
    if (existing) {
      await tx.creditLot.update({ where: { id: lot.id }, data: { remaining: 0 } });
      continue;
    }
    if (lot.remaining > balance) {
      throw new AppError("Credit account ledger is inconsistent; balance cannot be expired safely", 409);
    }

    const newBalance = balance - lot.remaining;
    await tx.creditTransaction.create({
      data: {
        creditAccountId: account.id,
        organizationId: account.organizationId,
        actorUserId,
        type: CreditTransactionType.EXPIRED,
        amount: lot.remaining,
        previousBalance: balance,
        newBalance,
        reason: "Credit allocation expired",
        idempotencyKey,
      },
    });
    await tx.creditLot.update({ where: { id: lot.id }, data: { remaining: 0 } });
    balance = newBalance;
  }

  if (balance !== account.balance) {
    await tx.organizationCreditAccount.update({
      where: { id: account.id },
      data: { balance },
    });
  }
  return balance;
}

async function debitLots(
  tx: Prisma.TransactionClient,
  accountId: string,
  amount: number
) {
  const lots = await tx.creditLot.findMany({
    where: { creditAccountId: accountId, remaining: { gt: 0 } },
    orderBy: { createdAt: "asc" },
  });
  lots.sort(
    (left, right) =>
      (left.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
        (right.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
      left.createdAt.getTime() - right.createdAt.getTime()
  );
  let remainingToDebit = amount;
  for (const lot of lots) {
    if (!remainingToDebit) break;
    const debit = Math.min(lot.remaining, remainingToDebit);
    await tx.creditLot.update({
      where: { id: lot.id },
      data: { remaining: { decrement: debit } },
    });
    remainingToDebit -= debit;
  }
  if (remainingToDebit > 0) {
    throw new AppError("Insufficient available FitBoat credits", 409);
  }
}

async function appendTransaction(params: {
  tx: Prisma.TransactionClient;
  organizationId: string;
  accountId: string;
  actorUserId: string | null;
  type: CreditTransactionType;
  amount: number;
  reason: string;
  idempotencyKey: string;
  balance: number;
  addition: boolean;
  expiryAt?: Date | null;
}) {
  if (!Number.isSafeInteger(params.amount) || params.amount <= 0) {
    throw new AppError("Credit amount must be a positive integer", 400);
  }
  if (params.amount > 2_000_000_000) {
    throw new AppError("Credit amount exceeds the supported integer range", 400);
  }

  const previousBalance = params.balance;
  const newBalance = params.addition
    ? previousBalance + params.amount
    : previousBalance - params.amount;
  if (!Number.isSafeInteger(newBalance) || newBalance < 0 || newBalance > 2_000_000_000) {
    throw new AppError("Credit change would exceed the allowed account balance", 409);
  }

  const transaction = await params.tx.creditTransaction.create({
    data: {
      creditAccountId: params.accountId,
      organizationId: params.organizationId,
      actorUserId: params.actorUserId,
      type: params.type,
      amount: params.amount,
      previousBalance,
      newBalance,
      reason: params.reason,
      idempotencyKey: params.idempotencyKey,
    },
  });

  if (params.addition) {
    await params.tx.creditLot.create({
      data: {
        creditAccountId: params.accountId,
        sourceTransactionId: transaction.id,
        amount: params.amount,
        remaining: params.amount,
        expiresAt: params.expiryAt ?? null,
      },
    });
  } else {
    await debitLots(params.tx, params.accountId, params.amount);
  }

  await params.tx.organizationCreditAccount.update({
    where: { id: params.accountId },
    data: {
      balance: newBalance,
      ...(params.addition ? { totalAllocated: { increment: params.amount } } : {}),
      ...(params.type === CreditTransactionType.CONSUME
        ? { totalConsumed: { increment: params.amount } }
        : {}),
    },
  });

  return transaction;
}

export async function allocateSubscriptionCredits(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    amount: number;
    idempotencyKey: string;
    reason: string;
    expiresAt?: Date | null;
  }
) {
  if (!Number.isSafeInteger(params.amount) || params.amount < 0 || params.amount > 2_000_000_000) {
    throw new AppError("Included subscription credits must be a non-negative integer", 400);
  }
  if (params.amount === 0) return null;

  const account = await ensureCreditAccount(tx, params.organizationId);
  const existing = await tx.creditTransaction.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: params.organizationId,
        idempotencyKey: params.idempotencyKey,
      },
    },
  });
  if (existing) {
    if (existing.type !== CreditTransactionType.SUBSCRIPTION_ALLOCATION || existing.amount !== params.amount) {
      throw new AppError("Subscription credit allocation key was reused with different terms", 409);
    }
    return existing;
  }

  const balance = await expireCreditLots(tx, account, null);
  return appendTransaction({
    tx,
    organizationId: params.organizationId,
    accountId: account.id,
    actorUserId: null,
    type: CreditTransactionType.SUBSCRIPTION_ALLOCATION,
    amount: params.amount,
    reason: params.reason,
    idempotencyKey: params.idempotencyKey,
    balance,
    addition: true,
    expiryAt: params.expiresAt,
  });
}

export async function getCreditAccountSummary(organizationId: string) {
  return prisma.$transaction(async (tx) => {
    const locked = await ensureCreditAccount(tx, organizationId);
    await expireCreditLots(tx, locked, null);
    return tx.organizationCreditAccount.findUniqueOrThrow({
      where: { id: locked.id },
      include: {
        transactions: {
          orderBy: { createdAt: "desc" },
          take: 10,
          include: { actor: { select: { id: true, fullName: true, email: true } } },
        },
      },
    });
  });
}

export async function listCreditAccounts(params: {
  page: number;
  limit: number;
  search?: string;
  status?: "ACTIVE" | "LOW" | "EXPIRED";
}) {
  const where: Prisma.OrganizationWhereInput = {
    deletedAt: null,
    ...(params.search
      ? {
          OR: [
            { name: { contains: params.search, mode: "insensitive" } },
            { email: { contains: params.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [total, organizations] = await Promise.all([
    prisma.organization.count({ where }),
    prisma.organization.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
      select: {
        id: true,
        name: true,
      },
    }),
  ]);
  await Promise.all(organizations.map((organization) => getCreditAccountSummary(organization.id)));
  const accounts = await prisma.organizationCreditAccount.findMany({
    where: { organizationId: { in: organizations.map((organization) => organization.id) } },
    select: {
      organizationId: true,
      balance: true,
      totalAllocated: true,
      totalConsumed: true,
      transactions: {
        orderBy: { createdAt: "desc" },
        take: 1,
        select: { type: true, createdAt: true },
      },
    },
  });
  const accountMap = new Map(accounts.map((account) => [account.organizationId, account]));
  const items = organizations.map((organization) => {
    const account = accountMap.get(organization.id);
    const balance = account?.balance ?? 0;
    const lastTransaction = account?.transactions[0];
    return {
      organizationId: organization.id,
      organizationName: organization.name,
      balance,
      totalAllocated: account?.totalAllocated ?? 0,
      totalConsumed: account?.totalConsumed ?? 0,
      lastTransactionAt: lastTransaction?.createdAt ?? null,
      creditStatus: lastTransaction?.type === CreditTransactionType.EXPIRED
        ? "EXPIRED"
        : balance === 0
          ? "LOW"
          : "ACTIVE",
    };
  }).filter((item) => !params.status || item.creditStatus === params.status);
  return {
    items,
    pagination: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) },
  };
}

export async function adjustOrganizationCredits(
  admin: PlatformAdminContext,
  input: {
    organizationId: string;
    action: CreditAction;
    amount: number;
    reason: string;
    idempotencyKey: string;
    expiresAt?: Date;
  },
  meta: CreditMeta
) {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) {
    throw new AppError("Credit amount must be a positive integer", 400);
  }
  if (input.expiresAt && input.expiresAt <= new Date()) {
    throw new AppError("Credit expiry must be in the future", 400);
  }

  return prisma.$transaction(async (tx) => {
    const account = await ensureCreditAccount(tx, input.organizationId);
    const existing = await tx.creditTransaction.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: input.organizationId,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    const transactionType =
      input.action === "ADD"
        ? CreditTransactionType.ADMIN_ADD
        : input.action === "PROMOTIONAL"
          ? CreditTransactionType.PROMOTIONAL
          : CreditTransactionType.ADMIN_DEDUCT;
    if (existing) {
      if (existing.type !== transactionType || existing.amount !== input.amount) {
        throw new AppError("Idempotency key was already used for a different credit change", 409);
      }
      return existing;
    }

    const currentBalance = await expireCreditLots(tx, account, admin.userId);
    const transaction = await appendTransaction({
      tx,
      organizationId: input.organizationId,
      accountId: account.id,
      actorUserId: admin.userId,
      type: transactionType,
      amount: input.amount,
      reason: input.reason,
      idempotencyKey: input.idempotencyKey,
      balance: currentBalance,
      addition: input.action !== "DEDUCT",
      expiryAt: input.expiresAt,
    });
    await tx.platformAuditLog.create({
      data: {
        actorUserId: admin.userId,
        action: `CREDITS_${input.action}`,
        targetType: "CreditTransaction",
        targetId: transaction.id,
        metadata: {
          organizationId: input.organizationId,
          amount: input.amount,
          reason: input.reason,
          previousBalance: transaction.previousBalance,
          newBalance: transaction.newBalance,
          expiresAt: input.expiresAt?.toISOString() ?? null,
        },
        ipAddress: meta.ipAddress?.slice(0, 64),
      },
    });
    return transaction;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function listCreditTransactions(params: {
  page: number;
  limit: number;
  organizationId?: string;
  type?: CreditTransactionType;
  from?: Date;
  to?: Date;
}) {
  const where: Prisma.CreditTransactionWhereInput = {
    ...(params.organizationId ? { organizationId: params.organizationId } : {}),
    ...(params.type ? { type: params.type } : {}),
    ...(params.from || params.to
      ? { createdAt: { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } }
      : {}),
  };
  const [total, items] = await Promise.all([
    prisma.creditTransaction.count({ where }),
    prisma.creditTransaction.findMany({
      where,
      include: {
        organization: { select: { id: true, name: true } },
        actor: { select: { id: true, fullName: true, email: true } },
      },
      orderBy: { createdAt: "desc" },
      skip: (params.page - 1) * params.limit,
      take: params.limit,
    }),
  ]);
  return {
    items,
    pagination: { page: params.page, limit: params.limit, total, totalPages: Math.ceil(total / params.limit) },
  };
}

export async function exportCreditTransactions(params: {
  organizationId?: string;
  type?: CreditTransactionType;
  from?: Date;
  to?: Date;
}) {
  const where: Prisma.CreditTransactionWhereInput = {
    ...(params.organizationId ? { organizationId: params.organizationId } : {}),
    ...(params.type ? { type: params.type } : {}),
    ...(params.from || params.to
      ? { createdAt: { ...(params.from ? { gte: params.from } : {}), ...(params.to ? { lte: params.to } : {}) } }
      : {}),
  };
  return prisma.creditTransaction.findMany({
    where,
    include: {
      organization: { select: { id: true, name: true } },
      actor: { select: { id: true, fullName: true, email: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 10000,
  });
}

export async function getCreditUsageRules() {
  for (const rule of DEFAULT_USAGE_RULES) {
    await prisma.creditUsageRule.upsert({
      where: { featureCode: rule.featureCode },
      create: {
        featureCode: rule.featureCode,
        unitLabel: rule.unitLabel,
        enabled: false,
        creditUnitsPerUse: 0,
      },
      update: {},
    });
  }
  return prisma.creditUsageRule.findMany({ orderBy: { featureCode: "asc" } });
}

export async function updateCreditUsageRule(
  admin: PlatformAdminContext,
  featureCode: string,
  input: { enabled: boolean; creditUnitsPerUse: number; unitLabel: string },
  meta: CreditMeta
) {
  if (!Number.isSafeInteger(input.creditUnitsPerUse) || input.creditUnitsPerUse < 0) {
    throw new AppError("Credit units per use must be a non-negative integer", 400);
  }
  if (input.enabled && input.creditUnitsPerUse < 1) {
    throw new AppError("An enabled usage rule must charge at least one credit", 400);
  }
  const rule = await prisma.$transaction(async (tx) => {
    const saved = await tx.creditUsageRule.upsert({
      where: { featureCode },
      create: {
        featureCode,
        unitLabel: input.unitLabel,
        enabled: input.enabled,
        creditUnitsPerUse: input.creditUnitsPerUse,
        updatedByUserId: admin.userId,
      },
      update: {
        enabled: input.enabled,
        creditUnitsPerUse: input.creditUnitsPerUse,
        unitLabel: input.unitLabel,
        updatedByUserId: admin.userId,
      },
    });
    await tx.platformAuditLog.create({
      data: {
        actorUserId: admin.userId,
        action: "CREDIT_USAGE_RULE_UPDATED",
        targetType: "CreditUsageRule",
        targetId: saved.id,
        metadata: {
          featureCode,
          enabled: input.enabled,
          creditUnitsPerUse: input.creditUnitsPerUse,
          unitLabel: input.unitLabel,
        },
        ipAddress: meta.ipAddress?.slice(0, 64),
      },
    });
    return saved;
  });
  return rule;
}

export async function consumeCredits(params: {
  organizationId: string;
  featureCode: string;
  usageUnits: number;
  idempotencyKey: string;
}) {
  const reservation = await reserveCredits(params);
  if (!reservation.reservationId) {
    return { charged: false, credits: 0, transaction: null };
  }
  const result = await finalizeCreditReservation(
    params.organizationId,
    reservation.idempotencyKey
  );
  return {
    charged: result.charged,
    credits: result.credits,
    transaction: result.transaction,
  };
}

export async function reserveCredits(params: {
  organizationId: string;
  featureCode: string;
  usageUnits: number;
  idempotencyKey: string;
  expiresAt?: Date;
}) {
  if (!Number.isSafeInteger(params.usageUnits) || params.usageUnits <= 0) {
    throw new AppError("Credit usage units must be a positive integer", 400);
  }

  const rule = await prisma.creditUsageRule.findUnique({
    where: { featureCode: params.featureCode },
  });
  if (!rule?.enabled || rule.creditUnitsPerUse < 1) {
    return { reservationId: null, idempotencyKey: params.idempotencyKey, credits: 0 };
  }
  const amount = rule.creditUnitsPerUse * params.usageUnits;
  if (!Number.isSafeInteger(amount) || amount > 2_000_000_000) {
    throw new AppError("Calculated credit usage exceeds the supported integer range", 400);
  }
  const reservationExpiresAt = params.expiresAt ?? new Date(Date.now() + 30 * 60 * 1000);
  if (reservationExpiresAt <= new Date()) {
    throw new AppError("Credit reservation expiry must be in the future", 400);
  }

  return prisma.$transaction(async (tx) => {
    const account = await ensureCreditAccount(tx, params.organizationId);
    const existing = await tx.creditReservation.findUnique({
      where: {
        organizationId_idempotencyKey: {
          organizationId: params.organizationId,
          idempotencyKey: params.idempotencyKey,
        },
      },
    });
    if (existing) {
      if (existing.featureCode !== params.featureCode || existing.amount !== amount) {
        throw new AppError("Idempotency key was already used for a different credit reservation", 409);
      }
      if (existing.status === "RELEASED") {
        throw new AppError("Released credit reservation cannot be reused", 409);
      }
      return {
        reservationId: existing.id,
        idempotencyKey: existing.idempotencyKey,
        credits: existing.amount,
        alreadyConsumed: existing.status === "CONSUMED",
      };
    }

    const balance = await expireCreditLots(tx, account, null);
    if (balance < amount) throw new AppError("Insufficient available FitBoat credits", 409);

    const reservationId = crypto.randomUUID();
    const reservation = await tx.creditReservation.create({
      data: {
        id: reservationId,
        creditAccountId: account.id,
        organizationId: params.organizationId,
        featureCode: params.featureCode,
        amount,
        idempotencyKey: params.idempotencyKey,
        expiresAt: reservationExpiresAt,
      },
    });

    const lots = await tx.creditLot.findMany({
      where: { creditAccountId: account.id, remaining: { gt: 0 } },
      orderBy: { createdAt: "asc" },
    });
    lots.sort(
      (left, right) =>
        (left.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER) -
          (right.expiresAt?.getTime() ?? Number.MAX_SAFE_INTEGER) ||
        left.createdAt.getTime() - right.createdAt.getTime()
    );
    let remainingToReserve = amount;
    for (const lot of lots) {
      if (!remainingToReserve) break;
      const reserved = Math.min(lot.remaining, remainingToReserve);
      await tx.creditLot.update({
        where: { id: lot.id },
        data: { remaining: { decrement: reserved } },
      });
      await tx.creditReservationAllocation.create({
        data: { reservationId, creditLotId: lot.id, amount: reserved },
      });
      remainingToReserve -= reserved;
    }
    if (remainingToReserve > 0) {
      throw new AppError("Credit account ledger is inconsistent; reservation cannot be allocated safely", 409);
    }

    const newBalance = balance - amount;
    const transaction = await tx.creditTransaction.create({
      data: {
        creditAccountId: account.id,
        organizationId: params.organizationId,
        type: CreditTransactionType.RESERVED,
        amount,
        previousBalance: balance,
        newBalance,
        reason: `${rule.featureCode}: ${params.usageUnits} ${rule.unitLabel}${params.usageUnits === 1 ? "" : "s"} reserved`,
        idempotencyKey: `reserve:${reservation.id}`,
      },
    });
    await tx.organizationCreditAccount.update({
      where: { id: account.id },
      data: { balance: newBalance },
    });
    return {
      reservationId: reservation.id,
      idempotencyKey: reservation.idempotencyKey,
      credits: amount,
      alreadyConsumed: false,
      transaction,
    };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function finalizeCreditReservation(
  organizationId: string,
  idempotencyKey: string
) {
  return prisma.$transaction(async (tx) => {
    const account = await ensureCreditAccount(tx, organizationId);
    const reservation = await tx.creditReservation.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
    });
    if (!reservation) return { charged: false, credits: 0, transaction: null };
    if (reservation.status === "RELEASED") {
      throw new AppError("Credit reservation was already released", 409);
    }
    if (reservation.status === "CONSUMED") {
      const transaction = await tx.creditTransaction.findUnique({
        where: {
          organizationId_idempotencyKey: {
            organizationId,
            idempotencyKey: `consume:${reservation.id}`,
          },
        },
      });
      return { charged: true, credits: reservation.amount, transaction };
    }

    const transaction = await tx.creditTransaction.create({
      data: {
        creditAccountId: account.id,
        organizationId,
        type: CreditTransactionType.CONSUME,
        amount: reservation.amount,
        previousBalance: account.balance,
        newBalance: account.balance,
        reason: `${reservation.featureCode} usage completed`,
        idempotencyKey: `consume:${reservation.id}`,
      },
    });
    await tx.creditReservation.update({
      where: { id: reservation.id },
      data: { status: "CONSUMED" },
    });
    await tx.organizationCreditAccount.update({
      where: { id: account.id },
      data: { totalConsumed: { increment: reservation.amount } },
    });
    return { charged: true, credits: reservation.amount, transaction };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function releaseCreditReservation(
  organizationId: string,
  idempotencyKey: string
) {
  return prisma.$transaction(async (tx) => {
    const account = await ensureCreditAccount(tx, organizationId);
    const reservation = await tx.creditReservation.findUnique({
      where: { organizationId_idempotencyKey: { organizationId, idempotencyKey } },
      include: { allocations: true },
    });
    if (!reservation || reservation.status === "RELEASED") return false;
    if (reservation.status === "CONSUMED") return false;

    const newBalance = account.balance + reservation.amount;
    if (!Number.isSafeInteger(newBalance) || newBalance > 2_000_000_000) {
      throw new AppError("Credit reservation release exceeds the supported account balance", 409);
    }
    for (const allocation of reservation.allocations) {
      await tx.creditLot.update({
        where: { id: allocation.creditLotId },
        data: { remaining: { increment: allocation.amount } },
      });
    }
    await tx.creditTransaction.create({
      data: {
        creditAccountId: account.id,
        organizationId,
        type: CreditTransactionType.RELEASED,
        amount: reservation.amount,
        previousBalance: account.balance,
        newBalance,
        reason: `${reservation.featureCode} usage was not completed; reserved credits returned`,
        idempotencyKey: `release:${reservation.id}`,
      },
    });
    await tx.creditReservation.update({
      where: { id: reservation.id },
      data: { status: "RELEASED" },
    });
    await tx.organizationCreditAccount.update({
      where: { id: account.id },
      data: { balance: newBalance },
    });
    const releasedAccount = await tx.organizationCreditAccount.findUniqueOrThrow({
      where: { id: account.id },
    });
    await expireCreditLots(tx, releasedAccount, null);
    return true;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function releaseExpiredCreditReservations() {
  const expired = await prisma.creditReservation.findMany({
    where: { status: "RESERVED", expiresAt: { lte: new Date() } },
    select: { organizationId: true, idempotencyKey: true },
    take: 500,
    orderBy: { expiresAt: "asc" },
  });
  let released = 0;
  for (const reservation of expired) {
    if (await releaseCreditReservation(reservation.organizationId, reservation.idempotencyKey)) {
      released += 1;
    }
  }
  return { released, scanned: expired.length };
}

export async function runCreditMaintenanceSweep() {
  const [accounts, reservations] = await Promise.all([
    prisma.organizationCreditAccount.findMany({
      where: {
        lots: {
          some: { remaining: { gt: 0 }, expiresAt: { lte: new Date() } },
        },
      },
      select: { organizationId: true },
      take: 1000,
    }),
    releaseExpiredCreditReservations(),
  ]);
  for (const account of accounts) {
    await getCreditAccountSummary(account.organizationId);
  }
  return {
    expiredOrganizationsProcessed: accounts.length,
    expiredReservationsReleased: reservations.released,
    expiredReservationsScanned: reservations.scanned,
  };
}
