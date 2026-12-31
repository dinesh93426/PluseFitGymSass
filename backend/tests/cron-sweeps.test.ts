import assert from "node:assert/strict";
import http from "node:http";
import test from "node:test";
import { createApp } from "../src/app";
import { env } from "../src/config/env";
import { prisma } from "../src/config/database";
import { executeCronSweeps, drainPendingDatabaseJobs, startAsyncCronSweeps } from "../src/services/cron-sweeps.service";
import { cancelPendingMembershipReminders, seedDefaultRenewalAutomations } from "../src/modules/automations/automations.service";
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

      const res401Bearer = await fetch(`${baseUrl}/api/v1/monitoring/cron/sweeps`, {
        method: "POST",
        headers: { Authorization: "Bearer wrong-token" },
      });
      assert.equal(res401Bearer.status, 401);
    });
  } finally {
    env.CRON_SECRET = originalSecret;
  }
});

test("POST /api/v1/monitoring/cron/sweeps supports Bearer auth and ?async=true for Render Free schedulers", async () => {
  const originalSecret = env.CRON_SECRET;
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
  let notifyReleased: (() => void) | null = null;
  let lockReleased = new Promise<void>((resolve) => {
    notifyReleased = resolve;
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "lock-row-async",
    status: lockHeld ? "PROCESSING" : "COMPLETED",
    startedAt: new Date(),
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = async () => {
    if (lockHeld) return { count: 0 };
    lockHeld = true;
    lockReleased = new Promise<void>((resolve) => {
      notifyReleased = resolve;
    });
    return { count: 1 };
  };
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = async () => {
    lockHeld = false;
    notifyReleased?.();
    return { id: "lock-row-async", status: "COMPLETED" };
  };
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.membership as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.automation as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.creditReservation as unknown as Record<string, unknown>).findMany = async () => [];

  try {
    await withServer(async (baseUrl) => {
      env.CRON_SECRET = "bearer-cron-secret";
      const res202 = await fetch(`${baseUrl}/api/v1/monitoring/cron/sweeps?async=true`, {
        method: "POST",
        headers: { Authorization: "Bearer bearer-cron-secret" },
      });
      assert.equal(res202.status, 202);
      const body = (await res202.json()) as { data: { locked: boolean; accepted: boolean; mode: string } };
      assert.equal(body.data.locked, true);
      assert.equal(body.data.accepted, true);
      assert.equal(body.data.mode, "async");
      await lockReleased;
      await new Promise((r) => setTimeout(r, 20));

      const res200 = await fetch(`${baseUrl}/api/v1/monitoring/cron/sweeps`, {
        method: "POST",
        headers: { "x-cron-secret": "bearer-cron-secret" },
      });
      assert.equal(res200.status, 200);
    });
  } finally {
    env.CRON_SECRET = originalSecret;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = origUpdateMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = origUpdate;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = origBgFindMany;
    (prisma.membership as unknown as Record<string, unknown>).findMany = origMembershipFindMany;
    (prisma.automation as unknown as Record<string, unknown>).findMany = origAutomationFindMany;
    (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = origSubFindMany;
    (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = origCreditFindMany;
    (prisma.creditReservation as unknown as Record<string, unknown>).findMany = origCreditReservationFindMany;
  }
});

test("startAsyncCronSweeps prevents concurrent overlap immediately with locked=false", async () => {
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
  let notifyReleased: (() => void) | null = null;
  let lockReleased = new Promise<void>((resolve) => {
    notifyReleased = resolve;
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "lock-row-concurrent",
    status: lockHeld ? "PROCESSING" : "COMPLETED",
    startedAt: new Date(),
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = async () => {
    if (lockHeld) return { count: 0 };
    lockHeld = true;
    lockReleased = new Promise<void>((resolve) => {
      notifyReleased = resolve;
    });
    return { count: 1 };
  };
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = async () => {
    lockHeld = false;
    notifyReleased?.();
    return { id: "lock-row-concurrent", status: "COMPLETED" };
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
      startAsyncCronSweeps({ drainDbJobs: false }),
      startAsyncCronSweeps({ drainDbJobs: false }),
    ]);
    assert.equal(first.locked, true);
    assert.equal(first.accepted, true);
    assert.equal(second.locked, false);
    assert.equal(second.skipped, true);
    await lockReleased;
    await new Promise((r) => setTimeout(r, 20));
  } finally {
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = origFindUnique;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = origUpdateMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = origUpdate;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = origBgFindMany;
    (prisma.membership as unknown as Record<string, unknown>).findMany = origMembershipFindMany;
    (prisma.automation as unknown as Record<string, unknown>).findMany = origAutomationFindMany;
    (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = origSubFindMany;
    (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = origCreditFindMany;
    (prisma.creditReservation as unknown as Record<string, unknown>).findMany = origCreditReservationFindMany;
  }
});

test("seedDefaultRenewalAutomations seeds 7d, 3d, 1d expiring & 0d expired rules idempotently and activates only approved templates", async () => {
  const origTplCreateMany = prisma.whatsAppTemplate.createMany;
  const origTplFindMany = prisma.whatsAppTemplate.findMany;
  const origAutoFindFirst = prisma.automation.findFirst;
  const origAutoCreate = prisma.automation.create;
  const origAuditCreate = prisma.auditLog.create;

  const createdRules: Array<{ name: string; triggerOffsetDays: number | null; status: string; triggerEvent: string }> = [];
  (prisma.whatsAppTemplate as unknown as Record<string, unknown>).createMany = async () => ({ count: 13 });
  (prisma.whatsAppTemplate as unknown as Record<string, unknown>).findMany = async () => [
    { id: "tpl-7d", name: "gym_renewal_reminder_7d", templateKey: "RENEWAL_REMINDER_7D", approvalStatus: "APPROVED" },
    { id: "tpl-3d", name: "gym_renewal_reminder_3d", templateKey: "RENEWAL_REMINDER_3D", approvalStatus: "DRAFT" },
    { id: "tpl-1d", name: "gym_membership_expiring_notice", templateKey: "MEMBERSHIP_EXPIRING_NOTICE", approvalStatus: "APPROVED" },
    { id: "tpl-0d", name: "gym_membership_expired_notice", templateKey: "MEMBERSHIP_EXPIRED_NOTICE", approvalStatus: "DRAFT" },
  ];
  (prisma.automation as unknown as Record<string, unknown>).findFirst = async (args: {
    where: { triggerEvent: string; triggerOffsetDays: number };
  }) => {
    const found = createdRules.find(
      (r) =>
        r.triggerEvent === args.where.triggerEvent &&
        r.triggerOffsetDays === args.where.triggerOffsetDays
    );
    return found ? { id: `auto-${found.triggerOffsetDays}`, name: found.name } : null;
  };
  (prisma.automation as unknown as Record<string, unknown>).create = async (args: {
    data: { name: string; triggerOffsetDays: number | null; status: string; triggerEvent: string };
  }) => {
    createdRules.push(args.data);
    return {
      id: `auto-${args.data.triggerOffsetDays}`,
      name: args.data.name,
      status: args.data.status,
    };
  };
  (prisma.auditLog as unknown as Record<string, unknown>).create = async () => ({ id: "audit-1" });

  try {
    const caller = {
      userId: "00000000-0000-0000-0000-000000000001",
      organizationId: "00000000-0000-0000-0000-000000000002",
      fullName: "Owner",
      branchIds: [],
      allBranchesAccess: true,
      roles: ["GYM_OWNER"],
      permissions: ["automations.create"],
      email: "owner@vyqora.test",
    };

    const firstRun = await seedDefaultRenewalAutomations(caller);
    assert.equal(firstRun.createdCount, 4);
    assert.equal(firstRun.skippedCount, 0);
    assert.deepEqual(
      createdRules.map((r) => [r.triggerEvent, r.triggerOffsetDays, r.status]),
      [
        ["MEMBERSHIP_EXPIRING", 7, "ACTIVE"],
        ["MEMBERSHIP_EXPIRING", 3, "DRAFT"],
        ["MEMBERSHIP_EXPIRING", 1, "ACTIVE"],
        ["MEMBERSHIP_EXPIRED", 0, "DRAFT"],
      ]
    );

    const secondRun = await seedDefaultRenewalAutomations(caller);
    assert.equal(secondRun.createdCount, 0);
    assert.equal(secondRun.skippedCount, 4);
  } finally {
    (prisma.whatsAppTemplate as unknown as Record<string, unknown>).createMany = origTplCreateMany;
    (prisma.whatsAppTemplate as unknown as Record<string, unknown>).findMany = origTplFindMany;
    (prisma.automation as unknown as Record<string, unknown>).findFirst = origAutoFindFirst;
    (prisma.automation as unknown as Record<string, unknown>).create = origAutoCreate;
    (prisma.auditLog as unknown as Record<string, unknown>).create = origAuditCreate;
  }
});

test("cancelPendingMembershipReminders cancels queued messages & delivery jobs even if execution already queued them", async () => {
  const origExecFindMany = prisma.automationExecution.findMany;
  const origExecUpdateMany = prisma.automationExecution.updateMany;
  const origNotifFindMany = prisma.scheduledNotification.findMany;
  const origNotifUpdateMany = prisma.scheduledNotification.updateMany;
  const origMsgFindMany = prisma.whatsAppMessage.findMany;
  const origMsgUpdateMany = prisma.whatsAppMessage.updateMany;
  const origBgFindMany = prisma.backgroundJobRecord.findMany;
  const origBgFindUnique = prisma.backgroundJobRecord.findUnique;
  const origBgUpdate = prisma.backgroundJobRecord.update;
  const origTransaction = prisma.$transaction;

  const cancelledMsgUpdateCalls: Array<Record<string, unknown>> = [];
  const cancelledJobIds: string[] = [];

  (prisma.automationExecution as unknown as Record<string, unknown>).findMany = async () => [
    { id: "exec-pending", status: "PENDING" },
    { id: "exec-completed-queued-msg", status: "COMPLETED" },
  ];
  (prisma.automationExecution as unknown as Record<string, unknown>).updateMany = async () => ({ count: 1 });
  (prisma.scheduledNotification as unknown as Record<string, unknown>).findMany = async () => [
    { jobRecordId: "job-exec-1" },
  ];
  (prisma.scheduledNotification as unknown as Record<string, unknown>).updateMany = async () => ({ count: 1 });
  (prisma.whatsAppMessage as unknown as Record<string, unknown>).findMany = async () => [
    { id: "msg-queued-1", dedupKey: "auto-exec:exec-completed-queued-msg" },
  ];
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = async () => [
    { id: "job-wa-delivery-1" },
  ];
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = async (args: {
    where: { id: string };
  }) => ({
    id: args.where.id,
    queueName: "whatsapp-delivery",
    bullJobId: null,
    status: "QUEUED",
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = async (args: {
    where: { id: string };
  }) => {
    cancelledJobIds.push(args.where.id);
    return { id: args.where.id, status: "CANCELLED" };
  };
  (prisma.whatsAppMessage as unknown as Record<string, unknown>).updateMany = (args: Record<string, unknown>) => {
    cancelledMsgUpdateCalls.push(args);
    return Promise.resolve({ count: 1 });
  };
  (prisma as unknown as Record<string, unknown>).$transaction = async (ops: Array<Promise<unknown>>) =>
    Promise.all(ops);

  try {
    const res = await cancelPendingMembershipReminders({
      organizationId: "org-1",
      memberId: "mem-1",
      previousMembershipId: "ms-old-1",
    });
    assert.equal(res.cancelledExecutions, 1);
    assert.equal(res.cancelledJobs, 2);
    assert.equal(cancelledMsgUpdateCalls.length, 1);
    assert.deepEqual(cancelledJobIds.sort(), ["job-exec-1", "job-wa-delivery-1"]);
  } finally {
    (prisma.automationExecution as unknown as Record<string, unknown>).findMany = origExecFindMany;
    (prisma.automationExecution as unknown as Record<string, unknown>).updateMany = origExecUpdateMany;
    (prisma.scheduledNotification as unknown as Record<string, unknown>).findMany = origNotifFindMany;
    (prisma.scheduledNotification as unknown as Record<string, unknown>).updateMany = origNotifUpdateMany;
    (prisma.whatsAppMessage as unknown as Record<string, unknown>).findMany = origMsgFindMany;
    (prisma.whatsAppMessage as unknown as Record<string, unknown>).updateMany = origMsgUpdateMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = origBgFindMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = origBgFindUnique;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = origBgUpdate;
    (prisma as unknown as { $transaction: typeof origTransaction }).$transaction = origTransaction;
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

test("drainPendingDatabaseJobs completes whatsapp-webhook-followup cleanly and executeCronSweeps drains jobs even when Redis env is set", async () => {
  const origBgFindMany = prisma.backgroundJobRecord.findMany;
  const origBgFindUnique = prisma.backgroundJobRecord.findUnique;
  const origBgUpdateMany = prisma.backgroundJobRecord.updateMany;
  const origBgUpdate = prisma.backgroundJobRecord.update;
  const origMembershipFindMany = prisma.membership.findMany;
  const origAutomationFindMany = prisma.automation.findMany;
  const origSubFindMany = prisma.organizationSubscription.findMany;
  const origCreditFindMany = prisma.organizationCreditAccount.findMany;
  const origCreditResFindMany = prisma.creditReservation.findMany;
  const origIsRedis = env.isRedisConfigured;

  const completedUpdates: Array<Record<string, unknown>> = [];
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = async () => ({
    id: "lock-row-drain-redis",
    status: "COMPLETED",
    startedAt: null,
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = async () => [
    {
      id: "job-webhook-followup",
      queueName: "whatsapp-delivery",
      jobName: "whatsapp-webhook-followup",
      payloadJson: { webhookEventId: "evt-1" },
      attempts: 1,
      maxAttempts: 2,
    },
  ];
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = async () => ({
    count: 1,
  });
  (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = async (args: {
    data: Record<string, unknown>;
  }) => {
    completedUpdates.push(args.data);
    return { id: "job-webhook-followup", ...args.data };
  };
  (prisma.membership as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.automation as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = async () => [];
  (prisma.creditReservation as unknown as Record<string, unknown>).findMany = async () => [];

  try {
    (env as { isRedisConfigured: boolean }).isRedisConfigured = true;
    const sweepRes = await executeCronSweeps();
    assert.equal(sweepRes.locked, true);
    assert.equal(sweepRes.dbFallbackJobs?.claimed, 1);
    assert.equal(sweepRes.dbFallbackJobs?.completed, 1);
    assert.equal(sweepRes.dbFallbackJobs?.retriedOrFailed, 0);
    assert.ok(completedUpdates.some((u) => u.status === "COMPLETED"));
  } finally {
    (env as { isRedisConfigured: boolean }).isRedisConfigured = origIsRedis;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findMany = origBgFindMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).findUnique = origBgFindUnique;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).updateMany = origBgUpdateMany;
    (prisma.backgroundJobRecord as unknown as Record<string, unknown>).update = origBgUpdate;
    (prisma.membership as unknown as Record<string, unknown>).findMany = origMembershipFindMany;
    (prisma.automation as unknown as Record<string, unknown>).findMany = origAutomationFindMany;
    (prisma.organizationSubscription as unknown as Record<string, unknown>).findMany = origSubFindMany;
    (prisma.organizationCreditAccount as unknown as Record<string, unknown>).findMany = origCreditFindMany;
    (prisma.creditReservation as unknown as Record<string, unknown>).findMany = origCreditResFindMany;
  }
});
