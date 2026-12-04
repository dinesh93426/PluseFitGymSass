import assert from 'node:assert/strict';
import test, { after, before } from 'node:test';
import {
  PrismaClient,
  TenantContextMissingError,
  TenantViolationError,
  createTenantScopedPrisma,
  runWithTenantContext,
} from '../index.js';

const dbUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const canRun = Boolean(dbUrl);

test('Multi-tenant isolation (Prisma extension + Postgres RLS + immutable audit logs)', { skip: !canRun }, async (t) => {
  const raw = new PrismaClient({ datasources: { db: { url: dbUrl } } });
  const db = createTenantScopedPrisma(raw);

  let accountAId = '';
  let accountBId = '';
  let branchAId = '';
  let branchBId = '';
  let auditLogId = '';

  before(async () => {
    const suffix = Date.now().toString(36);
    const accA = await raw.account.create({
      data: {
        slug: `iso-a-${suffix}`,
        businessName: 'Isolation Gym A',
        ownerName: 'Owner A',
        ownerPhone: `+91990001${Math.floor(1000 + Math.random() * 8999)}`,
      },
    });
    const accB = await raw.account.create({
      data: {
        slug: `iso-b-${suffix}`,
        businessName: 'Isolation Gym B',
        ownerName: 'Owner B',
        ownerPhone: `+91990002${Math.floor(1000 + Math.random() * 8999)}`,
      },
    });
    accountAId = accA.id;
    accountBId = accB.id;

    const brA = await raw.branch.create({
      data: { accountId: accountAId, code: 'BR-A', name: 'Branch Alpha' },
    });
    const brB = await raw.branch.create({
      data: { accountId: accountBId, code: 'BR-B', name: 'Branch Beta' },
    });
    branchAId = brA.id;
    branchBId = brB.id;

    const log = await raw.auditLog.create({
      data: {
        accountId: accountAId,
        branchId: branchAId,
        action: 'test.created',
        entityType: 'Branch',
        entityId: branchAId,
      },
    });
    auditLogId = log.id;
  });

  after(async () => {
    await raw.$transaction([
      raw.branch.deleteMany({ where: { accountId: { in: [accountAId, accountBId] } } }),
      raw.account.updateMany({
        where: { id: { in: [accountAId, accountBId] } },
        data: { deletedAt: new Date() },
      }),
    ]);
    await raw.$disconnect();
  });

  await t.test('Prisma extension rejects tenant-scoped queries without TenantContext', async () => {
    await assert.rejects(
      () => db.branch.findMany(),
      (err: unknown) => err instanceof TenantContextMissingError,
    );
  });

  await t.test('Prisma extension prevents reading or mutating another tenant via findMany/findUnique/update/delete/create', async () => {
    await runWithTenantContext({ accountId: accountAId }, async () => {
      const branches = await db.branch.findMany();
      assert.equal(branches.length, 1);
      assert.equal(branches[0]?.id, branchAId);

      // findUnique on Tenant B branch returns null
      const crossUnique = await db.branch.findUnique({ where: { id: branchBId } });
      assert.equal(crossUnique, null);

      // Explicit mismatched accountId in filter throws TenantViolationError
      await assert.rejects(
        () => db.branch.findMany({ where: { accountId: accountBId } }),
        (err: unknown) => err instanceof TenantViolationError,
      );

      // Cross-tenant update fails and leaves Tenant B untouched
      await assert.rejects(() =>
        db.branch.update({ where: { id: branchBId }, data: { name: 'Hacked' } }),
      );

      // Cross-tenant deleteMany deletes 0 rows
      const deleted = await db.branch.deleteMany({ where: { id: branchBId } });
      assert.equal(deleted.count, 0);

      // Cross-tenant create throws TenantViolationError
      await assert.rejects(
        () =>
          db.branch.create({
            data: { accountId: accountBId, code: 'HACK', name: 'Injected' },
          }),
        (err: unknown) => err instanceof TenantViolationError,
      );
    });

    const untouchedB = await raw.branch.findUnique({ where: { id: branchBId } });
    assert.equal(untouchedB?.name, 'Branch Beta');
  });

  await t.test('PostgreSQL RLS blocks cross-tenant raw SQL reads and writes under fitledger_app role', async () => {
    // 1. Unset app.current_account_id -> 0 rows visible
    const unsetCount = await raw.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE fitledger_app`);
      await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_account_id', '', true)`;
      return tx.$queryRaw<Array<{ cnt: bigint }>>`SELECT count(*)::bigint AS cnt FROM branches`;
    });
    assert.equal(Number(unsetCount[0]?.cnt ?? -1), 0);

    // 2. Set to Tenant A -> only Tenant A branches visible; Tenant B update affects 0 rows
    await raw.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL ROLE fitledger_app`);
      await tx.$executeRaw`SELECT set_config('app.bypass_rls', 'off', true), set_config('app.current_account_id', ${accountAId}, true)`;

      const visible = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM branches`;
      assert.deepEqual(
        visible.map((r) => r.id),
        [branchAId],
      );

      const updatedRows = await tx.$executeRaw`UPDATE branches SET name = 'HackedBySQL' WHERE id = ${branchBId}`;
      assert.equal(updatedRows, 0);

      await assert.rejects(() =>
        tx.$executeRaw`
          INSERT INTO branches (id, account_id, code, name, updated_at)
          VALUES (${`hack_${Date.now()}`}, ${accountBId}, 'HACKSQL', 'Injected', NOW())
        `,
      );
    });
  });

  await t.test('Audit logs are immutable at database trigger level', async () => {
    await assert.rejects(
      () => raw.$executeRaw`UPDATE audit_logs SET action = 'tampered' WHERE id = ${auditLogId}`,
    );
    await assert.rejects(
      () => raw.$executeRaw`DELETE FROM audit_logs WHERE id = ${auditLogId}`,
    );
  });
});
