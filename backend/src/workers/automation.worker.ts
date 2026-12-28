import "dotenv/config";
import { Queue, Worker } from "bullmq";
import { prisma } from "../config/database";
import { env } from "../config/env";
import {
  markJobCompleted,
  markJobFailedOrRetry,
  markJobProcessing,
  QUEUE_NAMES,
} from "../jobs/queue.manager";
import {
  assertRedisConfiguredForWorker,
  closeSharedRedisConnection,
  getSharedRedisConnection,
} from "../jobs/redis";
import { runScheduledAiInsightJob } from "../modules/ai/ai.insights.service";
import { runSubscriptionLifecycleSweep } from "../modules/saas/lifecycle.service";
import { runCreditMaintenanceSweep } from "../modules/platform-admin/credits.service";
import { TriggerAiJobInput } from "../modules/ai/ai.validation";
import {
  processAutomationExecutionJob,
  runAutomationSweeps,
} from "../modules/automations/automations.service";
import { runMembershipRenewalEmailSweep } from "../services/renewal-email.service";

assertRedisConfiguredForWorker();

const connection = getSharedRedisConnection();
const workers: Worker[] = [];

const executionWorker = new Worker(
  QUEUE_NAMES.AUTOMATION_EXECUTION,
  async (job) => {
    const data = job.data as { executionId: string; jobRecordId?: string };
    return processAutomationExecutionJob(data.executionId, data.jobRecordId);
  },
  {
    connection,
    prefix: env.QUEUE_PREFIX,
    concurrency: env.WORKER_CONCURRENCY,
    drainDelay: 30,
    stalledInterval: 60000,
    lockDuration: 60000,
  }
);

const scheduledRemindersWorker = new Worker(
  QUEUE_NAMES.SCHEDULED_REMINDERS,
  async (job) => {
    const data = job.data as { executionId?: string; jobRecordId?: string };
    if (data.executionId) {
      return processAutomationExecutionJob(data.executionId, data.jobRecordId);
    }
    return runAutomationSweeps({ sweepType: "ALL" });
  },
  {
    connection,
    prefix: env.QUEUE_PREFIX,
    concurrency: env.WORKER_CONCURRENCY,
    drainDelay: 30,
    stalledInterval: 60000,
    lockDuration: 60000,
  }
);

const expiryWorker = new Worker(
  QUEUE_NAMES.MEMBERSHIP_EXPIRY_CHECKS,
  async () => {
    const automationResult = await runAutomationSweeps({ sweepType: "MEMBERSHIP_EXPIRY" });
    const emailResult = await runMembershipRenewalEmailSweep();
    return { automationResult, emailResult };
  },
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 2, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

const paymentDueWorker = new Worker(
  QUEUE_NAMES.PAYMENT_REMINDER_CHECKS,
  async () => runAutomationSweeps({ sweepType: "PAYMENT_REMINDER" }),
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 2, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

const birthdayWorker = new Worker(
  QUEUE_NAMES.BIRTHDAY_MESSAGES,
  async () => runAutomationSweeps({ sweepType: "BIRTHDAY" }),
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 2, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

const leadFollowUpWorker = new Worker(
  QUEUE_NAMES.LEAD_FOLLOWUPS,
  async () => runAutomationSweeps({ sweepType: "LEAD_FOLLOWUP" }),
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 2, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

const aiInsightsWorker = new Worker(
  QUEUE_NAMES.AI_INSIGHTS,
  async (job) => {
    const data = (job.data ?? {}) as {
      organizationId?: string;
      jobType?: TriggerAiJobInput["jobType"];
      branchId?: string;
      jobRecordId?: string;
    };
    const jobType = data.jobType ?? "ALL";

    if (data.organizationId) {
      if (data.jobRecordId) {
        await markJobProcessing(data.jobRecordId);
      }
      try {
        const result = await runScheduledAiInsightJob({
          organizationId: data.organizationId,
          jobType,
          branchId: data.branchId,
        });
        if (data.jobRecordId) {
          await markJobCompleted(data.jobRecordId, result);
        }
        return result;
      } catch (err) {
        if (data.jobRecordId) {
          await markJobFailedOrRetry(
            data.jobRecordId,
            err instanceof Error ? err.message : "AI insight job failed"
          );
        }
        throw err;
      }
    }

    const orgs = await prisma.organization.findMany({
      where: { deletedAt: null, status: "ACTIVE" },
      select: { id: true },
    });
    const results: Array<{ organizationId: string; status: string }> = [];
    for (const org of orgs) {
      await runScheduledAiInsightJob({ organizationId: org.id, jobType });
      results.push({ organizationId: org.id, status: "COMPLETED" });
    }
    return { processedOrganizations: results.length, results };
  },
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 2, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

const saasLifecycleWorker = new Worker(
  QUEUE_NAMES.SAAS_LIFECYCLE,
  async () => runSubscriptionLifecycleSweep(),
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 1, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

const creditMaintenanceWorker = new Worker(
  QUEUE_NAMES.CREDIT_MAINTENANCE,
  async () => runCreditMaintenanceSweep(),
  { connection, prefix: env.QUEUE_PREFIX, concurrency: 1, drainDelay: 30, stalledInterval: 60000, lockDuration: 60000 }
);

workers.push(
  executionWorker,
  scheduledRemindersWorker,
  expiryWorker,
  paymentDueWorker,
  birthdayWorker,
  leadFollowUpWorker,
  aiInsightsWorker,
  saasLifecycleWorker,
  creditMaintenanceWorker
);

for (const w of workers) {
  w.on("completed", (job) => {
    console.log(`[AUTOMATION_WORKER] [${w.name}] Job ${job.name} (${job.id}) completed`);
  });
  w.on("failed", (job, err) => {
    console.error(`[AUTOMATION_WORKER] [${w.name}] Job ${job?.name} (${job?.id}) failed:`, err.message);
  });
}

async function registerRecurringSchedulers() {
  const schedulers: Array<{ queue: string; jobName: string; pattern: string }> = [
    { queue: QUEUE_NAMES.MEMBERSHIP_EXPIRY_CHECKS, jobName: "daily-expiry-sweep", pattern: "0 */4 * * *" },
    { queue: QUEUE_NAMES.PAYMENT_REMINDER_CHECKS, jobName: "daily-payment-due-sweep", pattern: "15 */4 * * *" },
    { queue: QUEUE_NAMES.BIRTHDAY_MESSAGES, jobName: "daily-birthday-sweep", pattern: "0 9 * * *" },
    { queue: QUEUE_NAMES.LEAD_FOLLOWUPS, jobName: "hourly-lead-followup-sweep", pattern: "*/30 * * * *" },
    { queue: QUEUE_NAMES.AI_INSIGHTS, jobName: "daily-ai-summary-and-insights", pattern: "0 7 * * *" },
    { queue: QUEUE_NAMES.AI_INSIGHTS, jobName: "daily-churn-risk-refresh", pattern: "0 2 * * *" },
    { queue: QUEUE_NAMES.SAAS_LIFECYCLE, jobName: "saas-subscription-lifecycle-sweep", pattern: "*/30 * * * *" },
    { queue: QUEUE_NAMES.CREDIT_MAINTENANCE, jobName: "credit-expiry-and-reservation-sweep", pattern: "*/15 * * * *" },
  ];

  for (const s of schedulers) {
    const q = new Queue(s.queue, { connection, prefix: env.QUEUE_PREFIX });
    await q.upsertJobScheduler(s.jobName, { pattern: s.pattern }, { name: s.jobName, data: {} });
    await q.close();
  }
}

void registerRecurringSchedulers()
  .then(() => {
    console.log(
      `[AUTOMATION_WORKER] Active on ${workers.length} queues & recurring schedulers registered (concurrency=${env.WORKER_CONCURRENCY})`
    );
  })
  .catch((err) => {
    console.error("[AUTOMATION_WORKER] Scheduler registration failed:", err);
  });

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[AUTOMATION_WORKER] Received ${signal}, draining active jobs...`);
  await Promise.all(workers.map((w) => w.close()));
  await closeSharedRedisConnection();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
