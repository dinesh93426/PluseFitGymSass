import IORedis, { RedisOptions } from "ioredis";
import { env } from "../config/env";

export function assertRedisConfiguredForProduction(): void {
  if (env.NODE_ENV === "production" && !env.isRedisConfigured) {
    throw new Error(
      "FATAL: Redis configuration (REDIS_URL or REDIS_HOST) is required in production to run BullMQ queues and background automation jobs."
    );
  }
}

export function assertRedisConfiguredForWorker(): void {
  if (!env.isRedisConfigured) {
    throw new Error(
      "FATAL: Worker requires Redis configuration (REDIS_URL or REDIS_HOST). Refusing to start without a Redis broker."
    );
  }
}

export function buildRedisOptions(): RedisOptions {
  const testOverrides: Partial<RedisOptions> =
    env.NODE_ENV === "test"
      ? {
          lazyConnect: true,
          enableOfflineQueue: false,
          retryStrategy: () => null,
          reconnectOnError: () => false,
          connectTimeout: 1000,
        }
      : {
          retryStrategy: (times) => Math.min(times * 500, 10000),
        };

  if (env.REDIS_URL && env.REDIS_URL.startsWith("redis")) {
    const parsed = new URL(env.REDIS_URL);
    return {
      host: parsed.hostname,
      port: Number(parsed.port || 6379),
      username: parsed.username || undefined,
      password: parsed.password || undefined,
      tls: parsed.protocol === "rediss:" || env.REDIS_TLS ? {} : undefined,
      connectTimeout: 3000,
      maxRetriesPerRequest: null,
      enableReadyCheck: false,
      ...testOverrides,
    };
  }

  return {
    host: env.REDIS_HOST || "127.0.0.1",
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD || undefined,
    tls: env.REDIS_TLS ? {} : undefined,
    connectTimeout: 3000,
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    ...testOverrides,
  };
}

let sharedRedisConnection: IORedis | null = null;
let lastRedisErrorLogAt = 0;

export function getSharedRedisConnection(): IORedis {
  if (!env.isRedisConfigured) {
    throw new Error("Redis is not configured");
  }
  if (!sharedRedisConnection) {
    sharedRedisConnection = new IORedis(buildRedisOptions());
    sharedRedisConnection.on("error", (err) => {
      const now = Date.now();
      if (env.NODE_ENV !== "test" && now - lastRedisErrorLogAt > 15000) {
        lastRedisErrorLogAt = now;
        console.error(
          JSON.stringify({
            timestamp: new Date().toISOString(),
            level: "error",
            service: "pulsefit-os-redis",
            message: err.message,
          })
        );
      }
    });
  }
  return sharedRedisConnection;
}

export async function closeSharedRedisConnection(): Promise<void> {
  if (sharedRedisConnection) {
    await sharedRedisConnection.quit().catch(() => {
      sharedRedisConnection?.disconnect();
    });
    sharedRedisConnection = null;
  }
}

export async function checkRedisHealth(): Promise<"connected" | "not_configured" | "unreachable"> {
  if (!env.isRedisConfigured) {
    return "not_configured";
  }
  try {
    const client = getSharedRedisConnection();
    const pong = await Promise.race([
      client.ping(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Redis ping timeout")), 2500)),
    ]);
    return pong === "PONG" ? "connected" : "unreachable";
  } catch {
    return "unreachable";
  }
}
