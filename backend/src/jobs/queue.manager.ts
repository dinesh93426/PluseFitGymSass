import { BackgroundJobStatus, Prisma } from "@prisma/client";
import { JobsOptions, Queue } from "bullmq";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { getSharedRedisConnection } from "./redis";

export const QUEUE_NAMES = {
  WHATSAPP_DELIVERY: "whatsapp-delivery",
  SCHEDULED_REMINDERS: "scheduled-reminders",
  MEMBERSHIP_EXPIRY_CHECKS: "membership-expiry-checks",
  PAYMENT_REMINDER_CHECKS: "payment-reminder-checks",
  BIRTHDAY_MESSAGES: "birthday-messages",
  LEAD_FOLLOWUPS: "lead-followups",
  AUTOMATION_EXECUTION: "automation-execution",
  FAILED_MESSAGE_RETRIES: "failed-message-retries",
  AI_INSIGHTS: "ai-insights",
  SAAS_LIFECYCLE: "saas-lifecycle",
  CREDIT_MAINTENANCE: "credit-maintenance",
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

export interface EnqueueJobInput {
  queueName: QueueName;
  jobName: string;
  organizationId?: string | null;
  dedupKey?: string;
  payload: Record<string, unknown>;
  delayMs?: number;
  maxAttempts?: number;
  backoffDelayMs?: number;
}

export interface JobDispatchResult {
  jobRecordId: string;
  bullJobId: string;
  deduplicated: boolean;
  status: BackgroundJobStatus;
  scheduledFor: Date;
}

export interface QueueDispatcherAdapter {
  enqueue(input: EnqueueJobInput): Promise<JobDispatchResult>;
  cancel(jobRecordId: string): Promise<{ cancelled: boolean }>;
  close(): Promise<void>;
}

const bullQueues = new Map<QueueName, Queue>();

function getOrCreateQueue(queueName: QueueName): Queue {
  let queue = bullQueues.get(queueName);
  if (!queue) {
    queue = new Queue(queueName, {
      connection: getSharedRedisConnection(),
      prefix: env.QUEUE_PREFIX,
      defaultJobOptions: {
        attempts: 4,
        backoff: {
          type: "exponential",
          delay: 60000,
        },
        removeOnComplete: { count: 500 },
        removeOnFail: { count: 1000 },
      },
    });
    bullQueues.set(queueName, queue);
  }
  return queue;
}

function sanitizeBullJobId(raw: string): string {
  // BullMQ forbids ":" in custom jobIds
  return raw.replace(/:/g, "__").slice(0, 180);
}

/**
 * Persists a BackgroundJobRecord row for observability/dedup and dispatches to BullMQ when Redis is active.
 */
class BullMqDispatcher implements QueueDispatcherAdapter {
  async enqueue(input: EnqueueJobInput): Promise<JobDispatchResult> {
    const delayMs = Math.max(0, input.delayMs ?? 0);
    const maxAttempts = input.maxAttempts ?? 4;
    const scheduledFor = new Date(Date.now() + delayMs);
    const status: BackgroundJobStatus = delayMs > 0 ? "DELAYED" : "QUEUED";

    // Prevent duplicate jobs via BackgroundJobRecord unique (queueName, dedupKey)
    if (input.dedupKey) {
      const existing = await prisma.backgroundJobRecord.findUnique({
        where: {
          queueName_dedupKey: {
            queueName: input.queueName,
            dedupKey: input.dedupKey,
          },
        },
      });
      if (existing && existing.status !== "CANCELLED") {
        return {
          jobRecordId: existing.id,
          bullJobId: existing.bullJobId ?? existing.id,
          deduplicated: true,
          status: existing.status,
          scheduledFor: existing.scheduledFor ?? existing.createdAt,
        };
      }
    }

    const record = await prisma.backgroundJobRecord.create({
      data: {
        organizationId: input.organizationId ?? null,
        queueName: input.queueName,
        jobName: input.jobName,
        dedupKey: input.dedupKey ?? null,
        payloadJson: input.payload as Prisma.InputJsonValue,
        status,
        maxAttempts,
        delayMs,
        scheduledFor,
      },
    });

    const customBullId = sanitizeBullJobId(input.dedupKey ? `${input.queueName}-${input.dedupKey}` : record.id);

    if (env.isRedisConfigured) {
      try {
        const queue = getOrCreateQueue(input.queueName);
        const opts: JobsOptions = {
          jobId: customBullId,
          delay: delayMs,
          attempts: maxAttempts,
          backoff: {
            type: "exponential",
            delay: input.backoffDelayMs ?? 60000,
          },
        };
        await Promise.race([
          queue.add(input.jobName, { jobRecordId: record.id, ...input.payload }, opts),
          new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Redis queue.add timed out")), 2000)
          ),
        ]);
      } catch (redisErr) {
        console.warn(
          "[queue.manager] BullMQ enqueue skipped/fallback to PostgreSQL job record:",
          redisErr instanceof Error ? redisErr.message : redisErr
        );
      }
    }

    const updated = await prisma.backgroundJobRecord.update({
      where: { id: record.id },
      data: { bullJobId: customBullId },
    });

    return {
      jobRecordId: updated.id,
      bullJobId: customBullId,
      deduplicated: false,
      status: updated.status,
      scheduledFor,
    };
  }

  async cancel(jobRecordId: string): Promise<{ cancelled: boolean }> {
    const record = await prisma.backgroundJobRecord.findUnique({
      where: { id: jobRecordId },
    });
    if (!record) return { cancelled: false };
    if (record.status === "COMPLETED" || record.status === "CANCELLED") {
      return { cancelled: false };
    }

    if (env.isRedisConfigured && record.bullJobId) {
      const queue = getOrCreateQueue(record.queueName as QueueName);
      const bullJob = await queue.getJob(record.bullJobId);
      if (bullJob) {
        await bullJob.remove().catch(() => undefined);
      }
    }

    await prisma.backgroundJobRecord.update({
      where: { id: record.id },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    return { cancelled: true };
  }

  async close(): Promise<void> {
    await Promise.all(Array.from(bullQueues.values()).map((q) => q.close().catch(() => undefined)));
    bullQueues.clear();
  }
}

let activeDispatcher: QueueDispatcherAdapter = new BullMqDispatcher();

export function setQueueDispatcherAdapter(adapter: QueueDispatcherAdapter | null) {
  activeDispatcher = adapter ?? new BullMqDispatcher();
}

export function getQueueDispatcher(): QueueDispatcherAdapter {
  return activeDispatcher;
}

export async function enqueueBackgroundJob(input: EnqueueJobInput): Promise<JobDispatchResult> {
  return activeDispatcher.enqueue(input);
}

export async function cancelBackgroundJob(jobRecordId: string): Promise<{ cancelled: boolean }> {
  return activeDispatcher.cancel(jobRecordId);
}

export async function closeAllQueues(): Promise<void> {
  await activeDispatcher.close();
}

/**
 * Exponential backoff helper matching BullMQ retry curve (baseDelay * 2^(attempt-1)).
 */
export function computeExponentialBackoffMs(attempt: number, baseDelayMs = 60000): number {
  const safeAttempt = Math.max(1, attempt);
  return Math.min(24 * 60 * 60 * 1000, baseDelayMs * Math.pow(2, safeAttempt - 1));
}

export async function markJobProcessing(jobRecordId: string) {
  return prisma.backgroundJobRecord.update({
    where: { id: jobRecordId },
    data: {
      status: "PROCESSING",
      startedAt: new Date(),
      attempts: { increment: 1 },
    },
  });
}

export async function markJobCompleted(jobRecordId: string, result?: Record<string, unknown>) {
  return prisma.backgroundJobRecord.update({
    where: { id: jobRecordId },
    data: {
      status: "COMPLETED",
      completedAt: new Date(),
      resultJson: (result ?? {}) as Prisma.InputJsonValue,
    },
  });
}

export async function markJobFailedOrRetry(
  jobRecordId: string,
  errorMessage: string,
  baseBackoffMs = 60000
): Promise<{ willRetry: boolean; nextRetryAt: Date | null; attempts: number; maxAttempts: number }> {
  const record = await prisma.backgroundJobRecord.findUnique({ where: { id: jobRecordId } });
  if (!record) {
    return { willRetry: false, nextRetryAt: null, attempts: 0, maxAttempts: 0 };
  }

  const willRetry = record.attempts < record.maxAttempts;
  const nextRetryAt = willRetry
    ? new Date(Date.now() + computeExponentialBackoffMs(record.attempts, baseBackoffMs))
    : null;

  await prisma.backgroundJobRecord.update({
    where: { id: jobRecordId },
    data: {
      status: willRetry ? "RETRYING" : "FAILED",
      failedAt: willRetry ? null : new Date(),
      nextRetryAt,
      lastError: errorMessage.slice(0, 1000),
    },
  });

  return {
    willRetry,
    nextRetryAt,
    attempts: record.attempts,
    maxAttempts: record.maxAttempts,
  };
}
