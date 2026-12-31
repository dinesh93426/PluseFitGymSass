import { BackgroundJobStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/database";
import { env } from "../config/env";
import {
  markJobCompleted,
  markJobFailedOrRetry,
  QUEUE_NAMES,
} from "../jobs/queue.manager";
import { runAutomationSweeps, processAutomationExecutionJob } from "../modules/automations/automations.service";
import { processWhatsAppDeliveryJob } from "../modules/whatsapp/whatsapp.service";
import { runSubscriptionLifecycleSweep } from "../modules/saas/lifecycle.service";
import { runCreditMaintenanceSweep } from "../modules/platform-admin/credits.service";
import { logger } from "../utils/logger";
import { runMembershipRenewalEmailSweep } from "./renewal-email.service";

const LOCK_QUEUE = "cron-sweeps";
const LOCK_DEDUP_KEY = "global-sweep-lock";
const LOCK_LEASE_MS = 5 * 60 * 1000;

let inProcessSweepRunning = false;

export async function drainPendingDatabaseJobs(limit = 50): Promise<{
  claimed: number;
  completed: number;
  retriedOrFailed: number;
}> {
  const now = new Date();
  const candidates = await prisma.backgroundJobRecord.findMany({
    where: {
      queueName: {
        in: [
          QUEUE_NAMES.AUTOMATION_EXECUTION,
          QUEUE_NAMES.WHATSAPP_DELIVERY,
          QUEUE_NAMES.FAILED_MESSAGE_RETRIES,
        ],
      },
      status: {
        in: [
          BackgroundJobStatus.QUEUED,
          BackgroundJobStatus.DELAYED,
          BackgroundJobStatus.RETRYING,
        ],
      },
      OR: [{ scheduledFor: null }, { scheduledFor: { lte: now } }],
      AND: [{ OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }] }],
    },
    orderBy: { createdAt: "asc" },
    take: limit,
  });

  let claimed = 0;
  let completed = 0;
  let retriedOrFailed = 0;

  for (const job of candidates) {
    const claim = await prisma.backgroundJobRecord.updateMany({
      where: {
        id: job.id,
        status: {
          in: [
            BackgroundJobStatus.QUEUED,
            BackgroundJobStatus.DELAYED,
            BackgroundJobStatus.RETRYING,
          ],
        },
      },
      data: {
        status: BackgroundJobStatus.PROCESSING,
        startedAt: new Date(),
        attempts: { increment: 1 },
      },
    });
    if (claim.count === 0) continue;
    claimed++;

    const payload =
      job.payloadJson && typeof job.payloadJson === "object" && !Array.isArray(job.payloadJson)
        ? (job.payloadJson as Record<string, unknown>)
        : {};

    try {
      let result: Record<string, unknown> = {};
      if (job.queueName === QUEUE_NAMES.AUTOMATION_EXECUTION) {
        const executionId = typeof payload.executionId === "string" ? payload.executionId : "";
        if (!executionId) throw new Error("Missing executionId in automation job payload");
        const execResult = await processAutomationExecutionJob(executionId, job.id, {
          deliverImmediately: true,
        });
        result = { execResult };
      } else if (job.jobName === "whatsapp-webhook-followup") {
        // Webhook status updates & inbound processing already executed synchronously on webhook POST
        result = { acknowledged: true, jobName: job.jobName };
      } else {
        const whatsappMessageId =
          typeof payload.whatsappMessageId === "string" ? payload.whatsappMessageId : "";
        if (!whatsappMessageId) throw new Error("Missing whatsappMessageId in WhatsApp job payload");
        const waResult = await processWhatsAppDeliveryJob(whatsappMessageId, job.id);
        result = { waResult };
      }
      await markJobCompleted(job.id, result);
      completed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Background job failed";
      await markJobFailedOrRetry(job.id, msg);
      retriedOrFailed++;
      logger.warn("DB fallback job execution failed", {
        jobId: job.id,
        queueName: job.queueName,
        error: msg,
      });
    }
  }

  return { claimed, completed, retriedOrFailed };
}

async function acquireSweepLease(): Promise<string | null> {
  if (inProcessSweepRunning) return null;
  inProcessSweepRunning = true;

  const now = new Date();
  const staleBefore = new Date(now.getTime() - LOCK_LEASE_MS);

  try {
    const existing = await prisma.backgroundJobRecord.findUnique({
      where: {
        queueName_dedupKey: { queueName: LOCK_QUEUE, dedupKey: LOCK_DEDUP_KEY },
      },
      select: { id: true, status: true, startedAt: true },
    });

    if (!existing) {
      const created = await prisma.backgroundJobRecord.create({
        data: {
          queueName: LOCK_QUEUE,
          jobName: "scheduled-sweeps",
          dedupKey: LOCK_DEDUP_KEY,
          payloadJson: {} as Prisma.InputJsonValue,
          status: BackgroundJobStatus.PROCESSING,
          startedAt: now,
        },
        select: { id: true },
      });
      return created.id;
    }

    const updated = await prisma.backgroundJobRecord.updateMany({
      where: {
        id: existing.id,
        OR: [
          { status: { not: BackgroundJobStatus.PROCESSING } },
          { startedAt: { lt: staleBefore } },
          { startedAt: null },
        ],
      },
      data: {
        status: BackgroundJobStatus.PROCESSING,
        startedAt: now,
        lastError: null,
      },
    });

    if (updated.count === 0) {
      inProcessSweepRunning = false;
      return null;
    }

    return existing.id;
  } catch (err) {
    inProcessSweepRunning = false;
    throw err;
  }
}

async function releaseSweepLease(lockId: string, error?: string) {
  try {
    await prisma.backgroundJobRecord.update({
      where: { id: lockId },
      data: {
        status: error ? BackgroundJobStatus.FAILED : BackgroundJobStatus.COMPLETED,
        completedAt: error ? null : new Date(),
        failedAt: error ? new Date() : null,
        lastError: error ? error.slice(0, 500) : null,
      },
    });
  } catch {
    // Best-effort lease release
  } finally {
    inProcessSweepRunning = false;
  }
}

export interface CronSweepExecutionResult {
  locked: boolean;
  accepted?: boolean;
  mode?: "sync" | "async";
  skipped?: boolean;
  reason?: string;
  renewalEmails?: Awaited<ReturnType<typeof runMembershipRenewalEmailSweep>>;
  automations?: Awaited<ReturnType<typeof runAutomationSweeps>>;
  saasLifecycle?: Awaited<ReturnType<typeof runSubscriptionLifecycleSweep>>;
  creditMaintenance?: Awaited<ReturnType<typeof runCreditMaintenanceSweep>>;
  dbFallbackJobs?: Awaited<ReturnType<typeof drainPendingDatabaseJobs>>;
}

async function runLockedCronSweepBody(
  lockId: string,
  options?: { drainDbJobs?: boolean }
): Promise<CronSweepExecutionResult> {
  try {
    const [renewalEmails, automations, saasLifecycle, creditMaintenance] = await Promise.all([
      runMembershipRenewalEmailSweep(),
      runAutomationSweeps({ sweepType: "ALL" }),
      runSubscriptionLifecycleSweep(),
      runCreditMaintenanceSweep(),
    ]);

    const shouldDrain =
      options?.drainDbJobs ?? (process.env.DEDICATED_WORKER_ACTIVE !== "true");
    const dbFallbackJobs = shouldDrain ? await drainPendingDatabaseJobs() : undefined;

    await releaseSweepLease(lockId);
    return {
      locked: true,
      mode: "sync",
      renewalEmails,
      automations,
      saasLifecycle,
      creditMaintenance,
      ...(dbFallbackJobs ? { dbFallbackJobs } : {}),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cron sweep failed";
    await releaseSweepLease(lockId, message);
    throw err;
  }
}

export async function executeCronSweeps(options?: {
  drainDbJobs?: boolean;
}): Promise<CronSweepExecutionResult> {
  const lockId = await acquireSweepLease();
  if (!lockId) {
    return {
      locked: false,
      skipped: true,
      reason: "Another cron sweep is currently in progress",
    };
  }

  return runLockedCronSweepBody(lockId, options);
}

/**
 * Acquires the distributed sweep lease synchronously and runs the sweep in the background.
 * Prevents 30s external scheduler timeouts (e.g. cron-job.org) during Render Free cold starts.
 */
export async function startAsyncCronSweeps(options?: {
  drainDbJobs?: boolean;
}): Promise<CronSweepExecutionResult> {
  const lockId = await acquireSweepLease();
  if (!lockId) {
    return {
      locked: false,
      skipped: true,
      reason: "Another cron sweep is currently in progress",
    };
  }

  void runLockedCronSweepBody(lockId, options).catch((err) => {
    logger.error("Background async cron sweep failed", {
      error: err instanceof Error ? err.message : String(err),
    });
  });

  return {
    locked: true,
    accepted: true,
    mode: "async",
  };
}
