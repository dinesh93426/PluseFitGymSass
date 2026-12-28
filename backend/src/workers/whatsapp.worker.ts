import "dotenv/config";
import { Worker } from "bullmq";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { QUEUE_NAMES } from "../jobs/queue.manager";
import {
  assertRedisConfiguredForWorker,
  closeSharedRedisConnection,
  getSharedRedisConnection,
} from "../jobs/redis";
import { processWhatsAppDeliveryJob } from "../modules/whatsapp/whatsapp.service";

assertRedisConfiguredForWorker();

const connection = getSharedRedisConnection();
const workers: Worker[] = [];

const deliveryWorker = new Worker(
  QUEUE_NAMES.WHATSAPP_DELIVERY,
  async (job) => {
    const data = job.data as { whatsappMessageId: string; jobRecordId?: string };
    return processWhatsAppDeliveryJob(data.whatsappMessageId, data.jobRecordId);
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

const retryWorker = new Worker(
  QUEUE_NAMES.FAILED_MESSAGE_RETRIES,
  async (job) => {
    const data = job.data as { whatsappMessageId: string; jobRecordId?: string };
    return processWhatsAppDeliveryJob(data.whatsappMessageId, data.jobRecordId);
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

workers.push(deliveryWorker, retryWorker);

for (const w of workers) {
  w.on("completed", (job) => {
    console.log(`[WHATSAPP_WORKER] Job ${job.name} (${job.id}) completed`);
  });
  w.on("failed", (job, err) => {
    console.error(`[WHATSAPP_WORKER] Job ${job?.name} (${job?.id}) failed:`, err.message);
  });
}

console.log(
  `[WHATSAPP_WORKER] Listening on queues [${QUEUE_NAMES.WHATSAPP_DELIVERY}, ${QUEUE_NAMES.FAILED_MESSAGE_RETRIES}] (concurrency=${env.WORKER_CONCURRENCY})`
);

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[WHATSAPP_WORKER] Received ${signal}, draining active jobs...`);
  await Promise.all(workers.map((w) => w.close()));
  await closeSharedRedisConnection();
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
