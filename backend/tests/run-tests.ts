import { spawnSync } from "node:child_process";
import "dotenv/config";

function toTestSchemaUrl(rawUrl: string | undefined): string {
  if (!rawUrl) return "";
  try {
    const parsed = new URL(rawUrl);
    parsed.searchParams.set("schema", "pulsefit_test");
    if (parsed.searchParams.get("channel_binding") === "require") {
      parsed.searchParams.delete("channel_binding");
    }
    if (!parsed.searchParams.has("connect_timeout")) {
      parsed.searchParams.set("connect_timeout", "30");
    }
    if (!parsed.searchParams.has("pool_timeout")) {
      parsed.searchParams.set("pool_timeout", "30");
    }
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

const testDbUrl = toTestSchemaUrl(process.env.DATABASE_URL);
const testDirectUrl = toTestSchemaUrl(process.env.DIRECT_URL || process.env.DATABASE_URL);

if (!testDbUrl.includes("schema=pulsefit_test")) {
  throw new Error("Refusing to sync non-test schema in run-tests.ts");
}

const syncRes = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["prisma", "db", "push", "--skip-generate", "--accept-data-loss"],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      DATABASE_URL: testDbUrl,
      DIRECT_URL: testDirectUrl,
    },
  }
);
if (syncRes.status !== 0) {
  process.exit(syncRes.status ?? 1);
}

const seedRes = spawnSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  ["tsx", "prisma/seed.ts"],
  {
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      DATABASE_URL: testDbUrl,
      DIRECT_URL: testDirectUrl,
    },
  }
);
if (seedRes.status !== 0) {
  process.exit(seedRes.status ?? 1);
}

const res = spawnSync(
  process.execPath,
  [
    "--import",
    "tsx",
    "--test",
    "--test-concurrency=1",
    "tests/api.test.ts",
    "tests/error-handler.test.ts",
    "tests/platform-admin-authorization.test.ts",
    "tests/auth-rbac-tenancy.test.ts",
    "tests/members-memberships.test.ts",
    "tests/payments-billing.test.ts",
    "tests/attendance.test.ts",
    "tests/crm.test.ts",
    "tests/whatsapp-automation.test.ts",
    "tests/staff-fitness-classes.test.ts",
    "tests/ai-analytics.test.ts",
    "tests/pilot-launch.test.ts",
    "tests/member-portal.test.ts",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "test",
      JWT_ACCESS_EXPIRES_IN: "60m",
      DATABASE_URL: testDbUrl,
      DIRECT_URL: testDirectUrl,
    },
  }
);

process.exit(res.status ?? 1);
