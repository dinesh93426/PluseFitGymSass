import { prisma } from "../config/database";
import { env } from "../config/env";
import { checkRedisHealth } from "../jobs/redis";
import { logger } from "../utils/logger";

interface ApiSample {
  timestamp: number;
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
}

interface ErrorEventRecord {
  timestamp: string;
  source: "backend" | "frontend";
  code: string;
  message: string;
  path?: string;
  statusCode?: number;
  requestId?: string | null;
}

const MAX_SAMPLES = 500;
const MAX_ERRORS = 100;

const apiSamples: ApiSample[] = [];
const recentErrors: ErrorEventRecord[] = [];

export function recordApiMetric(sample: Omit<ApiSample, "timestamp">) {
  apiSamples.push({ ...sample, timestamp: Date.now() });
  if (apiSamples.length > MAX_SAMPLES) {
    apiSamples.shift();
  }
}

export function recordMonitoringError(event: Omit<ErrorEventRecord, "timestamp">) {
  recentErrors.unshift({
    ...event,
    timestamp: new Date().toISOString(),
    message: event.message.slice(0, 300),
  });
  if (recentErrors.length > MAX_ERRORS) {
    recentErrors.pop();
  }
}

export async function getMonitoringSummary(organizationId?: string) {
  const dbStart = Date.now();
  let databaseStatus: "connected" | "not_configured" | "unreachable" = "not_configured";
  let dbLatencyMs = 0;
  if (env.isDatabaseConfigured) {
    try {
      await prisma.$queryRaw`SELECT 1`;
      databaseStatus = "connected";
    } catch {
      databaseStatus = "unreachable";
    }
    dbLatencyMs = Date.now() - dbStart;
  }

  const redisStart = Date.now();
  const redisStatus = await checkRedisHealth();
  const redisLatencyMs = Date.now() - redisStart;

  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const orgFilter = organizationId ? { organizationId } : {};

  const [jobCountsRaw, failedWa24h, failedEmail24h] = await Promise.all([
    prisma.backgroundJobRecord
      .groupBy({
        by: ["status"],
        where: orgFilter,
        _count: { _all: true },
      })
      .catch((err) => {
        logger.warn("Failed to query backgroundJobRecord counts", { error: err });
        return [];
      }),
    prisma.whatsAppMessage
      .count({
        where: {
          ...orgFilter,
          status: "FAILED",
          updatedAt: { gte: since24h },
        },
      })
      .catch(() => 0),
    prisma.emailDeliveryLog
      .count({
        where: {
          ...(organizationId ? { organizationId } : {}),
          status: "FAILED",
          createdAt: { gte: since24h },
        },
      })
      .catch(() => 0),
  ]);

  const queueCounts: Record<string, number> = {
    QUEUED: 0,
    DELAYED: 0,
    PROCESSING: 0,
    RETRYING: 0,
    COMPLETED: 0,
    FAILED: 0,
    CANCELLED: 0,
  };
  for (const row of jobCountsRaw) {
    queueCounts[row.status] = row._count._all;
  }

  const totalRequests = apiSamples.length;
  const durations = apiSamples.map((s) => s.durationMs).sort((a, b) => a - b);
  const avgResponseMs =
    durations.length > 0 ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length) : 0;
  const p95ResponseMs =
    durations.length > 0 ? durations[Math.min(durations.length - 1, Math.floor(durations.length * 0.95))] ?? 0 : 0;
  const error5xxCount = apiSamples.filter((s) => s.statusCode >= 500).length;
  const slowRequestsCount = apiSamples.filter((s) => s.durationMs > 1000).length;
  const errorRatePct = totalRequests > 0 ? Number(((error5xxCount / totalRequests) * 100).toFixed(2)) : 0;

  const alerts: Array<{ severity: "critical" | "warning"; code: string; message: string }> = [];
  if (databaseStatus !== "connected") {
    alerts.push({ severity: "critical", code: "DB_UNHEALTHY", message: `Database status is ${databaseStatus}` });
  } else if (dbLatencyMs > 1500) {
    alerts.push({ severity: "warning", code: "DB_HIGH_LATENCY", message: `Database latency ${dbLatencyMs}ms > 1500ms` });
  }
  if (env.NODE_ENV === "production" && redisStatus !== "connected") {
    alerts.push({ severity: "critical", code: "REDIS_UNHEALTHY", message: `Redis status is ${redisStatus}` });
  }
  const queueBacklog = (queueCounts.QUEUED ?? 0) + (queueCounts.RETRYING ?? 0);
  if (queueBacklog > 100) {
    alerts.push({ severity: "warning", code: "QUEUE_BACKLOG", message: `${queueBacklog} jobs queued/retrying` });
  }
  if ((queueCounts.FAILED ?? 0) > 10) {
    alerts.push({ severity: "warning", code: "JOB_FAILURES", message: `${queueCounts.FAILED} failed background jobs` });
  }
  if (failedWa24h > 10) {
    alerts.push({ severity: "warning", code: "WHATSAPP_FAILURES", message: `${failedWa24h} failed WhatsApp messages in 24h` });
  }
  if (failedEmail24h > 5) {
    alerts.push({ severity: "warning", code: "EMAIL_FAILURES", message: `${failedEmail24h} failed emails in 24h` });
  }
  if (errorRatePct > 5 && totalRequests >= 20) {
    alerts.push({ severity: "critical", code: "HIGH_API_ERROR_RATE", message: `5xx error rate at ${errorRatePct}%` });
  }

  return {
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.round(process.uptime()),
    database: { status: databaseStatus, latencyMs: dbLatencyMs },
    redis: { status: redisStatus, latencyMs: redisLatencyMs },
    api: {
      sampleSize: totalRequests,
      avgResponseMs,
      p95ResponseMs,
      slowRequestsCount,
      error5xxCount,
      errorRatePct,
    },
    queues: queueCounts,
    deliverability24h: {
      failedWhatsAppMessages: failedWa24h,
      failedEmails: failedEmail24h,
    },
    alerts,
    recentErrors: recentErrors.slice(0, 20),
  };
}
