import { PrismaClient } from "@prisma/client";
import { env } from "./env";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

function normalizeCloudPgUrl(rawUrl: string): string | undefined {
  if (!rawUrl) return undefined;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.searchParams.get("channel_binding") === "require") {
      parsed.searchParams.delete("channel_binding");
    }
    if (!parsed.searchParams.has("connect_timeout")) {
      parsed.searchParams.set("connect_timeout", "30");
    }
    if (!parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", "30");
    }
    if (!parsed.searchParams.has("connection_limit")) {
      parsed.searchParams.set(
        "connection_limit",
        process.env.PRISMA_CONNECTION_LIMIT?.trim() || "12"
      );
    }
    if (parsed.hostname.includes("-pooler") && !parsed.searchParams.has("pgbouncer")) {
      parsed.searchParams.set("pgbouncer", "true");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const runtimeDbUrl = normalizeCloudPgUrl(env.DATABASE_URL);

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(runtimeDbUrl ? { datasources: { db: { url: runtimeDbUrl } } } : {}),
    transactionOptions: {
      maxWait: 20000,
      timeout: 35000,
    },
    log: env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

globalForPrisma.prisma = prisma;

/**
 * Verifies Cloud PostgreSQL connectivity without exposing connection strings or credentials.
 */
export async function checkDatabaseHealth(): Promise<"connected" | "not_configured" | "unreachable"> {
  if (!env.isDatabaseConfigured) {
    return "not_configured";
  }
  try {
    await prisma.$queryRaw`SELECT 1`;
    return "connected";
  } catch {
    return "unreachable";
  }
}

/**
 * Executes a Prisma transaction scoped to a verified organizationId for PostgreSQL RLS.
 */
export async function withTenantScope<T>(
  organizationId: string,
  fn: (tx: Omit<PrismaClient, "$connect" | "$disconnect" | "$on" | "$transaction" | "$use" | "$extends">) => Promise<T>
): Promise<T> {
  return prisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_organization_id', ${organizationId}, true)`;
      return fn(tx);
    },
    { timeout: 20000, maxWait: 10000 }
  );
}
