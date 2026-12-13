import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(5000),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DATABASE_URL: z.string().optional().default(""),
  DIRECT_URL: z.string().optional().default(""),
  JWT_SECRET: z.string().optional(),
  JWT_ACCESS_SECRET: z.string().optional(),
  JWT_REFRESH_SECRET: z.string().optional(),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
  ENCRYPTION_KEY: z.string().optional().default(""),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  COOKIE_SAME_SITE: z.enum(["lax", "strict", "none"]).default("lax"),
  BCRYPT_ROUNDS: z.coerce.number().int().min(10).max(14).default(12),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(200),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(25),
  REQUEST_BODY_LIMIT: z.string().default("1mb"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),
  APP_BASE_URL: z.string().default("http://localhost:3000"),
  FRONTEND_URL: z.string().optional().default(""),
  BACKEND_URL: z.string().optional().default(""),
  SMTP_HOST: z.string().optional().default(""),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional().default(""),
  SMTP_PASS: z.string().optional().default(""),
  EMAIL_FROM: z.string().default("no-reply@pulsefit.local"),
  WHATSAPP_PROVIDER: z.enum(["meta_cloud", "sandbox"]).default("meta_cloud"),
  META_APP_ID: z.string().optional().default(""),
  META_APP_SECRET: z.string().optional().default(""),
  WHATSAPP_APP_SECRET: z.string().optional().default(""),
  META_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(""),
  WHATSAPP_VERIFY_TOKEN: z.string().optional().default(""),
  META_GRAPH_API_VERSION: z.string().default("v21.0"),
  META_GRAPH_BASE_URL: z.string().default("https://graph.facebook.com"),
  REDIS_URL: z.string().optional().default(""),
  REDIS_HOST: z.string().optional().default(""),
  REDIS_PORT: z.coerce.number().int().positive().default(6379),
  REDIS_PASSWORD: z.string().optional().default(""),
  REDIS_TLS: z
    .string()
    .optional()
    .transform((v) => v === "true"),
  QUEUE_PREFIX: z.string().default("pulsefit"),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
  AI_PROVIDER: z.enum(["openai_compatible", "local"]).default("openai_compatible"),
  AI_API_KEY: z.string().optional().default(""),
  AI_PROVIDER_API_KEY: z.string().optional().default(""),
  AI_BASE_URL: z.string().default("https://api.openai.com/v1"),
  AI_MODEL: z.string().default("gpt-4o-mini"),
  AI_FALLBACK_API_KEY: z.string().optional().default(""),
  AI_FALLBACK_BASE_URL: z.string().optional().default(""),
  AI_FALLBACK_MODEL: z.string().optional().default(""),
  AI_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.2),
  AI_MAX_TOKENS: z.coerce.number().int().min(100).max(16000).default(1000),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  AI_DAILY_TOKEN_LIMIT_PER_ORG: z.coerce.number().int().min(1000).max(10000000).default(100000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;

const isPlaceholderUrl = (url: string) =>
  !url || url.includes("YOUR-POOLER-HOST") || url.includes("YOUR-DIRECT-HOST") || url.includes("USER:PASSWORD");

// In production, require explicit strong JWT secrets.
// In development/test, derive distinct process-ephemeral fallbacks if not yet configured.
const devFallbackSeed = `${raw.JWT_SECRET ?? "pulsefit-dev-only"}-ephemeral`;
const jwtAccessSecret =
  raw.JWT_ACCESS_SECRET && raw.JWT_ACCESS_SECRET.length >= 16
    ? raw.JWT_ACCESS_SECRET
    : raw.NODE_ENV === "production"
      ? ""
      : `${devFallbackSeed}-access-secret-key`;

const jwtRefreshSecret =
  raw.JWT_REFRESH_SECRET && raw.JWT_REFRESH_SECRET.length >= 16
    ? raw.JWT_REFRESH_SECRET
    : raw.NODE_ENV === "production"
      ? ""
      : `${devFallbackSeed}-refresh-secret-key`;

if (raw.NODE_ENV === "production" && (jwtAccessSecret.length < 32 || jwtRefreshSecret.length < 32)) {
  console.error("FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be >= 32 characters in production.");
  process.exit(1);
}

if (jwtAccessSecret === jwtRefreshSecret) {
  console.error("FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct.");
  process.exit(1);
}

const encryptionKey =
  raw.ENCRYPTION_KEY && raw.ENCRYPTION_KEY.length >= 32
    ? raw.ENCRYPTION_KEY
    : raw.NODE_ENV === "production"
      ? ""
      : `${devFallbackSeed}-aes256-encryption-key`;

if (raw.NODE_ENV === "production" && encryptionKey.length < 32) {
  console.error("FATAL: ENCRYPTION_KEY (>= 32 chars) is required in production to encrypt provider credentials.");
  process.exit(1);
}

const isPlaceholderRedis = (url: string) =>
  !url || url.includes("REPLACE_WITH") || url.includes("YOUR_REDIS");

const isPlaceholderAiKey = (key: string) =>
  !key || key.includes("REPLACE_WITH") || key.includes("YOUR_OPENAI");

const isRedisConfigured =
  (!isPlaceholderRedis(raw.REDIS_URL) && raw.REDIS_URL.startsWith("redis")) ||
  Boolean(raw.REDIS_HOST && !raw.REDIS_HOST.includes("YOUR_REDIS"));

const resolvedAiApiKey = raw.AI_API_KEY || raw.AI_PROVIDER_API_KEY;
const resolvedMetaAppSecret = raw.META_APP_SECRET || raw.WHATSAPP_APP_SECRET;
const resolvedWebhookVerifyToken = raw.META_WEBHOOK_VERIFY_TOKEN || raw.WHATSAPP_VERIFY_TOKEN;
const resolvedCorsOrigins = Array.from(
  new Set([
    ...[...raw.CORS_ORIGIN.split(","), ...raw.FRONTEND_URL.split(",")]
      .map((s) => s.trim())
      .filter(Boolean),
    ...(raw.NODE_ENV !== "production"
      ? ["http://localhost:3000", "http://127.0.0.1:3000"]
      : []),
  ])
);

export const env = {
  ...raw,
  APP_BASE_URL: raw.FRONTEND_URL || raw.APP_BASE_URL,
  AI_API_KEY: resolvedAiApiKey,
  META_APP_SECRET: resolvedMetaAppSecret,
  META_WEBHOOK_VERIFY_TOKEN: resolvedWebhookVerifyToken,
  jwtAccessSecret,
  jwtRefreshSecret,
  encryptionKey,
  corsOrigins: resolvedCorsOrigins,
  isDatabaseConfigured: !isPlaceholderUrl(raw.DATABASE_URL),
  isRedisConfigured,
  isAiConfigured: !isPlaceholderAiKey(resolvedAiApiKey) || (!isPlaceholderAiKey(raw.AI_FALLBACK_API_KEY) && Boolean(raw.AI_FALLBACK_MODEL)),
  cookieSecure: raw.NODE_ENV === "production" ? true : raw.COOKIE_SECURE,
};
