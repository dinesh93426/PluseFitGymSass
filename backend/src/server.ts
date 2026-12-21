import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/database";
import { closeAllQueues } from "./jobs/queue.manager";
import { assertRedisConfiguredForProduction, closeSharedRedisConnection } from "./jobs/redis";
import { logger } from "./utils/logger";

if (env.NODE_ENV === "production" && !env.isRedisConfigured) {
  logger.warn(
    "REDIS_URL not configured — running in API-only mode (use /api/v1/monitoring/cron/sweeps for scheduled jobs)."
  );
}

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info("PulseFit OS Backend started", {
    port: env.PORT,
    environment: env.NODE_ENV,
    docsPath: "/api/docs",
  });
});

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info("Graceful shutdown initiated", { signal });

  const forceTimer = setTimeout(() => {
    logger.error("Graceful shutdown timed out; forcing exit");
    process.exit(1);
  }, 10000);
  forceTimer.unref();

  server.close(async () => {
    try {
      await closeAllQueues();
      await closeSharedRedisConnection();
      await prisma.$disconnect();
      logger.info("Graceful shutdown complete");
      process.exit(0);
    } catch (err) {
      logger.error("Error during graceful shutdown", { error: err });
      process.exit(1);
    }
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("unhandledRejection", (reason) => {
  logger.error("Unhandled promise rejection", { reason });
});
process.on("uncaughtException", (err) => {
  logger.error("Uncaught exception", { error: err });
  void shutdown("UNCAUGHT_EXCEPTION");
});
