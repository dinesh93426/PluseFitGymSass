import { AsyncLocalStorage } from 'node:async_hooks';
import type { Prisma, PrismaClient } from '../generated/client';

export interface TenantContext {
  accountId: string | null;
  userId?: string;
  branchIds?: string[];
  allBranches?: boolean;
  isPlatformAdmin?: boolean;
  bypassTenantScope?: boolean;
}

export class TenantContextMissingError extends Error {
  constructor(model: string, operation: string) {
    super(`Tenant context is required for ${model}.${operation}`);
    this.name = 'TenantContextMissingError';
  }
}

export class TenantViolationError extends Error {
  constructor(message = 'Cross-tenant access denied') {
    super(message);
    this.name = 'TenantViolationError';
  }
}

export const tenantStorage = new AsyncLocalStorage<TenantContext>();

export function getTenantContext(): TenantContext | undefined {
  return tenantStorage.getStore();
}

export function runWithTenantContext<T>(ctx: TenantContext, fn: () => T): T {
  return tenantStorage.run(ctx, fn);
}

export function runWithSystemBypass<T>(fn: () => T): T {
  return tenantStorage.run({ accountId: null, bypassTenantScope: true }, fn);
}

export const TENANT_SCOPED_MODEL_SET = new Set<string>([
  'AccountSubscription',
  'SaasInvoice',
  'SupportTicket',
  'Branch',
  'Role',
  'RolePermission',
  'UserBranch',
  'Member',
  'MemberConsent',
  'MemberDocument',
  'MemberNote',
  'MemberTag',
  'MemberTagAssignment',
  'FamilyGroup',
  'FamilyGroupMember',
  'ReferralLink',
  'Staff',
  'StaffShift',
  'StaffLeave',
  'Plan',
  'PlanBranch',
  'Membership',
  'MembershipEvent',
  'Coupon',
  'CouponRedemption',
  'InvoiceSequence',
  'Invoice',
  'InvoiceItem',
  'Payment',
  'PaymentAllocation',
  'Refund',
  'CreditNote',
  'LedgerEntry',
  'Mandate',
  'PaymentLink',
  'CashRegister',
  'CashRegisterEntry',
  'ExpenseCategory',
  'Vendor',
  'Expense',
  'AccessDevice',
  'DeviceUserMap',
  'AccessRule',
  'Attendance',
  'StaffAttendance',
  'OccupancySnapshot',
  'Room',
  'ClassType',
  'ClassSchedule',
  'ClassSession',
  'Booking',
  'Waitlist',
  'TrainerAvailability',
  'PTSession',
  'EventWorkshop',
  'EventRegistration',
  'LeadSource',
  'LeadStage',
  'Lead',
  'LeadActivity',
  'LeadTask',
  'MessageTemplate',
  'Journey',
  'JourneyStep',
  'Campaign',
  'CampaignRecipient',
  'MessageLog',
  'Conversation',
  'ConversationMessage',
  'Notification',
  'CreditWallet',
  'CreditTransaction',
  'KnowledgeBaseItem',
  'WorkoutTemplate',
  'WorkoutProgram',
  'WorkoutAssignment',
  'WorkoutLog',
  'DietPlanTemplate',
  'DietAssignment',
  'BodyMeasurement',
  'ProgressPhoto',
  'Waiver',
  'WaiverSignature',
  'Challenge',
  'ChallengeEntry',
  'Badge',
  'MemberBadge',
  'Product',
  'ProductVariant',
  'StockMovement',
  'PurchaseOrder',
  'PurchaseOrderItem',
  'Sale',
  'SaleItem',
  'Locker',
  'LockerAssignment',
  'Equipment',
  'MaintenanceLog',
  'CommissionRule',
  'CommissionEntry',
  'PayrollRun',
  'Payslip',
  'ImportBatch',
  'ImportRow',
  'ExportJob',
  'WebhookEndpoint',
  'WebhookDelivery',
  'ApiKey',
  'Settings',
  'SavedReport',
]);

function assertNoMismatchedAccountId(
  record: Record<string, unknown> | undefined,
  expectedAccountId: string,
): void {
  if (!record) return;
  if ('accountId' in record && record.accountId !== undefined && record.accountId !== expectedAccountId) {
    throw new TenantViolationError(
      `Attempted cross-tenant operation for accountId=${String(record.accountId)} from tenant=${expectedAccountId}`,
    );
  }
}

function injectAccountWhere(where: unknown, accountId: string): Record<string, unknown> {
  const base = (where && typeof where === 'object' ? { ...where } : {}) as Record<string, unknown>;
  assertNoMismatchedAccountId(base, accountId);
  return {
    ...base,
    accountId,
  };
}

function injectUniqueAccountWhere(where: unknown, accountId: string): Record<string, unknown> {
  const base = (where && typeof where === 'object' ? { ...where } : {}) as Record<string, unknown>;
  assertNoMismatchedAccountId(base, accountId);
  const existingAnd = Array.isArray(base.AND)
    ? (base.AND as unknown[])
    : base.AND
      ? [base.AND]
      : [];
  return {
    ...base,
    AND: [...existingAnd, { accountId }],
  };
}

function enforceCreateData(data: unknown, accountId: string): unknown {
  if (Array.isArray(data)) {
    return data.map((row) => enforceCreateData(row, accountId));
  }
  if (data && typeof data === 'object') {
    const record = data as Record<string, unknown>;
    assertNoMismatchedAccountId(record, accountId);
    // If relation `account: { connect: { id } }` is provided without scalar accountId, validate/keep scalar
    if ('account' in record && record.account !== undefined) {
      return record;
    }
    return {
      ...record,
      accountId,
    };
  }
  return data;
}

export function createTenantScopedPrisma(baseClient: PrismaClient): PrismaClient {
  const extClient = baseClient as unknown as {
    $extends: (ext: {
      name: string;
      query: {
        $allModels: {
          $allOperations: (params: {
            model?: string;
            operation: string;
            args: unknown;
            query: (args: unknown) => Promise<unknown>;
          }) => Promise<unknown>;
        };
      };
    }) => PrismaClient;
  };

  return extClient.$extends({
    name: 'fitledger-tenant-isolation',
    query: {
      $allModels: {
        async $allOperations({ model, operation, args, query }) {
          const exec = query;
          if (!model || !TENANT_SCOPED_MODEL_SET.has(model)) {
            return exec(args);
          }

          const ctx = getTenantContext();
          if (ctx?.bypassTenantScope) {
            return exec(args);
          }

          if (!ctx?.accountId) {
            throw new TenantContextMissingError(model, operation);
          }

          const accountId = ctx.accountId;
          const mutableArgs = (args && typeof args === 'object' ? { ...args } : {}) as Record<
            string,
            unknown
          >;

          switch (operation) {
            case 'findMany':
            case 'findFirst':
            case 'findFirstOrThrow':
            case 'count':
            case 'aggregate':
            case 'groupBy':
            case 'updateMany':
            case 'deleteMany': {
              mutableArgs.where = injectAccountWhere(mutableArgs.where, accountId);
              return exec(mutableArgs);
            }

            case 'findUnique':
            case 'findUniqueOrThrow': {
              mutableArgs.where = injectUniqueAccountWhere(mutableArgs.where, accountId);
              const result = (await exec(mutableArgs)) as Record<string, unknown> | null;
              if (result && 'accountId' in result && result.accountId !== accountId) {
                throw new TenantViolationError();
              }
              return result;
            }

            case 'update':
            case 'delete': {
              mutableArgs.where = injectUniqueAccountWhere(mutableArgs.where, accountId);
              if (operation === 'update' && mutableArgs.data && typeof mutableArgs.data === 'object') {
                assertNoMismatchedAccountId(
                  mutableArgs.data as Record<string, unknown>,
                  accountId,
                );
              }
              return exec(mutableArgs);
            }

            case 'create':
            case 'createMany':
            case 'createManyAndReturn': {
              mutableArgs.data = enforceCreateData(mutableArgs.data, accountId);
              return exec(mutableArgs);
            }

            case 'upsert': {
              mutableArgs.where = injectUniqueAccountWhere(mutableArgs.where, accountId);
              mutableArgs.create = enforceCreateData(mutableArgs.create, accountId);
              if (mutableArgs.update && typeof mutableArgs.update === 'object') {
                assertNoMismatchedAccountId(
                  mutableArgs.update as Record<string, unknown>,
                  accountId,
                );
              }
              return exec(mutableArgs);
            }

            default:
              return exec(mutableArgs);
          }
        },
      },
    },
  });
}

export type TenantPrismaClient = PrismaClient;

/**
 * Runs a callback inside a PostgreSQL transaction with session-local RLS GUC variables set,
 * ensuring defense-in-depth enforcement at both Prisma extension and Postgres RLS layers.
 */
export async function runWithTenantRlsTransaction<T>(
  baseClient: PrismaClient,
  ctx: TenantContext,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return runWithTenantContext(ctx, () =>
    baseClient.$transaction(async (tx) => {
      if (ctx.bypassTenantScope) {
        await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'on', true), set_config('app.current_account_id', '', true)`;
      } else if (ctx.accountId) {
        await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_account_id', ${ctx.accountId}, true)`;
      } else {
        await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_account_id', '', true)`;
      }
      return fn(tx);
    }),
  );
}
