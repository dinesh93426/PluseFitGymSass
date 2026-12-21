import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/database";
import { executeCronSweeps, drainPendingDatabaseJobs } from "../src/services/cron-sweeps.service";
import { emailService, getTestEmailOutbox, clearTestEmailOutbox } from "../src/services/email.service";

async function withServer(run: (baseUrl: string) => Promise<void>) {
  const app = createApp();
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  try {
    await run(`http://127.0.0.1:${port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
  }
}

test("POST /api/v1/monitoring/cron/sweeps enforces CRON_SECRET (503 when unset, 401 when invalid)", async () => {
  const originalSecret = env.CRON_SECRET;
  try {
    await withServer(async (baseUrl) => {
      env.CRON_SECRET = "";
      const res503 = await fetch(`${baseUrl}/api/v1/monitoring/cron/sweeps`, { method: "POST" });
      assert.equal(res503.status, 503);

      env.CRON_SECRET = "super-secret-cron-token";
      const res401 = await fetch(`${baseUrl}/api/v1/monitoring/cron/sweeps`, {
        method: "POST",
        headers: { "x-cron-secret": "wrong-token" },
      });
      assert.equal(res401.status, 401);
    });
  } finally {
    env.CRON_SECRET = originalSecret;
  }
});

test("executeCronSweeps prevents overlapping concurrent execution via lease lock", async () => {
  const origFindUnique = prisma.backgroundJobRecord.findUnique;
  const origUpdateMany = prisma.backgroundJobRecord.updateMany;
  const origUpdate = prisma.backgroundJobRecord.update;
  const origMembershipFindMany = prisma.membership.findMany;
  const origAutomationFindMany = prisma.automation.findMany;
  const origSubFindMany = prisma.organizationSubscription.findMany;
  const origCreditFindMany = prisma.organizationCreditAccount.findMany;
  const origCreditReservationFindMany = prisma.creditReservation.findMany;
  const origBgFindMany = prisma.backgroundJobRecord.findMany;

  let lockHeld = false;
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "lock-row-1",
    status: lockHeld ? "PROCESSING" : "COMPLETED",
    startedAt: new Date(),
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = async () => {
    if (lockHeld) return { count: 0 };
    lockHeld = true;
    return { count: 1 };
  };
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = async () => {
    lockHeld = false;
    return { id: "lock-row-1", status: "COMPLETED" };
  };
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.membership as unknown as Record<string, unknown>).findMany = async () => {
    await new Promise((r) => setTimeout(r, 40));
    return [];
  };
  (prisma.automation as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.creditReservation as unknown as Record<string, unknown>).findMany = async () => [];

  try {
    const [first, second] = await Promise.all([
      executeCronSweeps({ drainDbJobs: true }),
      executeCronSweeps({ drainDbJobs: true }),
    ]);

    assert.equal(first.locked, true);
    assert.equal(second.locked, false);
    assert.equal(second.skipped, true);
  } finally {
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = origUpdateMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = origUpdate;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = origBgFindMany;
    (prisma.membership as unknown as Record<string, unknown>).findMany = origMembershipFindMany;
    (prisma.automation as unknown as Record<string, unknown>).findMany = origAutomationFindMany;
    (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = origSubFindMany;
    (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = origCreditFindMany;
    (prisma.creditReservation as unknown as Record<string, unknown>).findMany =
      origCreditReservationFindMany;
  }
});

test("drainPendingDatabaseJobs executes queued jobs and marks failed jobs for retry when Redis is unavailable", async () => {
  const origFindMany = prisma.backgroundJobRecord.findMany;
  const origUpdateMany = prisma.backgroundJobRecord.updateMany;
  const origFindUnique = prisma.backgroundJobRecord.findUnique;
  const origUpdate = prisma.backgroundJobRecord.update;

  const updates: Array<Record<string, unknown>> = [];
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = async () => [
    {
      id: "job-missing-payload",
      queueName: "whatsapp-delivery",
      payloadJson: {},
      attempts: 1,
      maxAttempts: 4,
    },
  ];
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = async () => ({
    count: 1,
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "job-missing-payload",
    attempts: 1,
    maxAttempts: 4,
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = async (args: {
    data: Record<string, unknown>;
  }) => {
    updates.push(args.data);
    return { id: "job-missing-payload", ...args.data };
  };

  try {
    const res = await drainPendingDatabaseJobs(10);
    assert.equal(res.claimed, 1);
    assert.equal(res.completed, 0);
    assert.equal(res.retriedOrFailed, 1);
    assert.equal(updates[0]?.status, "RETRYING");
    assert.ok(updates[0]?.nextRetryAt instanceof Date);
  } finally {
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = origFindMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = origUpdateMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = origUpdate;
  }
});

test("Email delivery skips duplicate SENT dedupeKey in test outbox mode", async () => {
  const origFindUnique = prisma.emailDeliveryLog.findUnique;
  const origNodeEnv = env.NODE_ENV;
  env.NODE_ENV = "test";
  clearTestEmailOutbox();

  try {
    (prisma.emailDeliveryLog as unknown as Record<string, unknown>).findUnique = async () => null;
    const first = await emailService.sendTransactionalEmail({
      to: "member@example.com",
      subject: "7-day renewal",
      html: "<p>Renew</p>",
      kind: "RENEWAL_REMINDER_7D",
      dedupeKey: "renewal-email:m1:7d:2026-12-28",
    });
    assert.equal(first.delivered, true);
    assert.equal(getTestEmailOutbox().length, 1);

    (prisma.emailDeliveryLog as unknown as Record<string, unknown>).findUnique = async () => ({
      status: "SENT",
      providerMessageId: "re_already_sent",
    });
    const duplicate = await emailService.sendTransactionalEmail({
      to: "member@example.com",
      subject: "7-day renewal",
      html: "<p>Renew</p>",
      kind: "RENEWAL_REMINDER_7D",
      dedupeKey: "renewal-email:m1:7d:2026-12-28",
    });
    assert.equal(duplicate.delivered, true);
    assert.equal(duplicate.skippedDuplicate, true);
    assert.equal(getTestEmailOutbox().length, 1);
  } finally {
    env.NODE_ENV = origNodeEnv;
    (prisma.emailDeliveryLog as unknown as Record<string, unknown>).findUnique = origFindUnique;
    clearTestEmailOutbox();
  }
});
