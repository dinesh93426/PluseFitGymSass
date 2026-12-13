import { createApp } from "./app";
import { env } from "./config/env";
import { prisma } from "./config/database";
import { closeAllQueues } from "./jobs/queue.manager";
import { assertRedisConfiguredForProduction, closeSharedRedisConnection } from "./jobs/redis";

assertRedisConfiguredForProduction();

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(
    `PulseFit OS Backend running on http://localhost:${env.PORT} (${env.NODE_ENV}) | Swagger: http://localhost:${env.PORT}/api/docs`
  );
});

async function shutdown(signal: string) {
  console.log(`Received ${signal}, shutting down gracefully...`);
  server.close(async () => {
    await closeAllQueues();
    await closeSharedRedisConnection();
    await prisma.$disconnect();
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
