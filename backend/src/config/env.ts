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
  JWT_REFRESH_EXPIRES_IN: z.string().default("365d"),
  PLATFORM_ADMIN_ACCESS_SECRET: z.string().optional(),
  PLATFORM_ADMIN_REFRESH_SECRET: z.string().optional(),
  PLATFORM_ADMIN_ACCESS_EXPIRES_IN: z.string().default("15m"),
  PLATFORM_ADMIN_REFRESH_EXPIRES_IN: z.string().default("365d"),
  PLATFORM_ADMIN_PORTAL_ORIGIN: z.string().optional().default(""),
  MEMBER_PORTAL_URL: z.string().optional().default(""),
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
  EMAIL_PROVIDER: z.enum(["gmail", "resend", "brevo"]).optional(),
  BREVO_API_KEY: z.string().optional().default(""),
  CRON_SECRET: z.string().optional().default(""),
  GMAIL_USER: z.string().optional().default(""),
  GMAIL_APP_PASSWORD: z.string().optional().default(""),
  RESEND_API_KEY: z.string().optional().default(""),
  RESEND_FROM_EMAIL: z.string().optional().default(""),
  EMAIL_FROM: z.string().optional().default(""),
  WHATSAPP_PROVIDER: z.enum(["meta_cloud", "sandbox"]).default("meta_cloud"),
  META_APP_ID: z.string().optional().default(""),
  WHATSAPP_APP_ID: z.string().optional().default(""),
  META_EMBEDDED_SIGNUP_CONFIG_ID: z.string().optional().default(""),
  META_APP_SECRET: z.string().optional().default(""),
  WHATSAPP_APP_SECRET: z.string().optional().default(""),
  WHATSAPP_ACCESS_TOKEN: z.string().optional().default(""),
  WHATSAPP_PHONE_NUMBER_ID: z.string().optional().default(""),
  WHATSAPP_BUSINESS_ACCOUNT_ID: z.string().optional().default(""),
  META_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(""),
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: z.string().optional().default(""),
  WHATSAPP_VERIFY_TOKEN: z.string().optional().default(""),
  META_GRAPH_API_VERSION: z.string().default("v27.0"),
  WHATSAPP_API_VERSION: z.string().optional().default(""),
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
  AI_PROVIDER: z.enum(["groq", "openai_compatible", "local"]).optional(),
  GROQ_API_KEY: z.string().optional().default(""),
  AI_API_KEY: z.string().optional().default(""),
  AI_PROVIDER_API_KEY: z.string().optional().default(""),
  AI_BASE_URL: z.string().optional().default(""),
  AI_MODEL: z.string().optional().default(""),
  AI_FALLBACK_API_KEY: z.string().optional().default(""),
  AI_FALLBACK_BASE_URL: z.string().optional().default(""),
  AI_FALLBACK_MODEL: z.string().optional().default(""),
  AI_TEMPERATURE: z.coerce.number().min(0).max(2).default(0.2),
  AI_MAX_TOKENS: z.coerce.number().int().min(100).max(16000).default(1000),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(25000),
  AI_MAX_RETRIES: z.coerce.number().int().min(0).max(5).default(2),
  AI_DAILY_TOKEN_LIMIT_PER_ORG: z.coerce.number().int().min(1000).max(10000000).default(100000),
  RAZORPAY_KEY_ID: z.string().optional().default(""),
  RAZORPAY_KEY_SECRET: z.string().optional().default(""),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional().default(""),
  SAAS_TRIAL_DAYS: z.coerce.number().int().min(0).max(365).default(14),
  SAAS_GRACE_PERIOD_DAYS: z.coerce.number().int().min(0).max(90).default(7),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

const raw = parsed.data;
let platformAdminPortalOrigin = "";
if (raw.PLATFORM_ADMIN_PORTAL_ORIGIN.trim()) {    
  try {
    const url = new URL(raw.PLATFORM_ADMIN_PORTAL_ORIGIN);
    if (url.pathname !== "/" || url.search || url.hash) throw new Error("An origin cannot include a path or query");
    if (raw.NODE_ENV === "production" && url.protocol !== "https:") {
      throw new Error("HTTPS is required in production");
    }
    platformAdminPortalOrigin = url.origin;
  } catch (error) {
    console.error(
      "FATAL: PLATFORM_ADMIN_PORTAL_ORIGIN must be a valid origin without a path.",
      error instanceof Error ? error.message : ""
    );
    process.exit(1);
  }
}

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

const platformAdminAccessSecret =
  raw.PLATFORM_ADMIN_ACCESS_SECRET && raw.PLATFORM_ADMIN_ACCESS_SECRET.length >= 16
    ? raw.PLATFORM_ADMIN_ACCESS_SECRET
    : raw.NODE_ENV === "production"
      ? ""
      : `${devFallbackSeed}-platform-admin-access-secret`;

const platformAdminRefreshSecret =
  raw.PLATFORM_ADMIN_REFRESH_SECRET && raw.PLATFORM_ADMIN_REFRESH_SECRET.length >= 16
    ? raw.PLATFORM_ADMIN_REFRESH_SECRET
    : raw.NODE_ENV === "production"
      ? ""
      : `${devFallbackSeed}-platform-admin-refresh-secret`;

if (raw.NODE_ENV === "production" && (jwtAccessSecret.length < 32 || jwtRefreshSecret.length < 32)) {
  console.error("FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be >= 32 characters in production.");
  process.exit(1);
}

if (
  raw.NODE_ENV === "production" &&
  (platformAdminAccessSecret.length < 32 || platformAdminRefreshSecret.length < 32)
) {
  console.error(
    "FATAL: PLATFORM_ADMIN_ACCESS_SECRET and PLATFORM_ADMIN_REFRESH_SECRET must be >= 32 characters in production."
  );
  process.exit(1);
}

if (raw.NODE_ENV === "production" && !platformAdminPortalOrigin) {
  console.error("FATAL: PLATFORM_ADMIN_PORTAL_ORIGIN must be set to the HTTPS origin of the admin app in production.");
  process.exit(1);
}

if (jwtAccessSecret === jwtRefreshSecret) {
  console.error("FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct.");
  process.exit(1);
}

if (
  platformAdminAccessSecret === platformAdminRefreshSecret ||
  platformAdminAccessSecret === jwtAccessSecret ||
  platformAdminAccessSecret === jwtRefreshSecret ||
  platformAdminRefreshSecret === jwtAccessSecret ||
  platformAdminRefreshSecret === jwtRefreshSecret
) {
  console.error("FATAL: Platform administrator JWT secrets must all be distinct from each other and gym JWT secrets.");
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

const isHostedRuntime =
  raw.NODE_ENV === "production" ||
  Boolean(process.env.RENDER) ||
  Boolean(process.env.RENDER_EXTERNAL_URL) ||
  Boolean(process.env.VERCEL);

const isLocalRedisUrl = (url: string) =>
  /redis(s)?:\/\/(127\.0\.0\.1|localhost|0\.0\.0\.0)(:|\/|$)/i.test(url.trim());

const isLocalRedisHost = (host: string) =>
  ["127.0.0.1", "localhost", "0.0.0.0"].includes(host.trim().toLowerCase());

const isPlaceholderAiKey = (key: string) =>
  !key || key.includes("REPLACE_WITH") || key.includes("YOUR_OPENAI") || key.includes("YOUR_GROQ");

const isRedisConfigured =
  (!isPlaceholderRedis(raw.REDIS_URL) &&
    raw.REDIS_URL.startsWith("redis") &&
    !(isHostedRuntime && isLocalRedisUrl(raw.REDIS_URL))) ||
  Boolean(
    raw.REDIS_HOST &&
      !raw.REDIS_HOST.includes("YOUR_REDIS") &&
      !(isHostedRuntime && isLocalRedisHost(raw.REDIS_HOST))
  );

const resolvedAiProvider = raw.AI_PROVIDER ?? (raw.GROQ_API_KEY ? "groq" : "openai_compatible");
const resolvedAiApiKey =
  resolvedAiProvider === "groq"
    ? raw.GROQ_API_KEY || raw.AI_API_KEY || raw.AI_PROVIDER_API_KEY
    : raw.AI_API_KEY || raw.AI_PROVIDER_API_KEY;
const resolvedAiBaseUrl =
  raw.AI_BASE_URL ||
  (resolvedAiProvider === "groq" ? "https://api.groq.com/openai/v1" : "https://api.openai.com/v1");
const resolvedAiModel =
  raw.AI_MODEL || (resolvedAiProvider === "groq" ? "openai/gpt-oss-120b" : "gpt-4o-mini");
const cleanMetaSecret = (val: string) => {
  const trimmed = val.trim();
  if (
    !trimmed ||
    trimmed.includes("REPLACE_WITH") ||
    trimmed.includes("YOUR_") ||
    trimmed.startsWith("your_")
  ) {
    return "";
  }
  return trimmed;
};

const resolvedMetaAppId =
  cleanMetaSecret(raw.WHATSAPP_APP_ID) || cleanMetaSecret(raw.META_APP_ID);
const resolvedMetaAppSecret =
  cleanMetaSecret(raw.WHATSAPP_APP_SECRET) || cleanMetaSecret(raw.META_APP_SECRET);
const resolvedWebhookVerifyToken =
  cleanMetaSecret(raw.WHATSAPP_WEBHOOK_VERIFY_TOKEN) ||
  cleanMetaSecret(raw.META_WEBHOOK_VERIFY_TOKEN) ||
  cleanMetaSecret(raw.WHATSAPP_VERIFY_TOKEN);
const resolvedMetaGraphApiVersion =
  raw.WHATSAPP_API_VERSION.trim() || raw.META_GRAPH_API_VERSION.trim();
const resolvedCorsOrigins = Array.from(
  new Set([
    ...[...raw.CORS_ORIGIN.split(","), ...raw.FRONTEND_URL.split(",")]
      .map((value) => {
        try {
          return new URL(value.trim()).origin;
        } catch {
          return "";
        }
      })
      .filter(Boolean),
    ...(platformAdminPortalOrigin ? [platformAdminPortalOrigin] : []),
    ...(raw.MEMBER_PORTAL_URL
      ? (() => {
          try {
            return [new URL(raw.MEMBER_PORTAL_URL.trim()).origin];
          } catch {
            return [];
          }
        })()
      : []),
    ...(raw.NODE_ENV !== "production"
      ? [
          "http://localhost:3000",
          "http://127.0.0.1:3000",
          "http://localhost:3001",
          "http://127.0.0.1:3001",
          "http://localhost:3002",
          "http://127.0.0.1:3002",
        ]
      : []),
  ])
);

export const env = {
  ...raw,
  PLATFORM_ADMIN_PORTAL_ORIGIN: platformAdminPortalOrigin,
  MEMBER_PORTAL_URL: (raw.MEMBER_PORTAL_URL || "http://localhost:3002").trim().replace(/\/+$/, ""),
  APP_BASE_URL: raw.FRONTEND_URL || raw.APP_BASE_URL,
  AI_PROVIDER: resolvedAiProvider,
  AI_API_KEY: resolvedAiApiKey,
  AI_BASE_URL: resolvedAiBaseUrl,
  AI_MODEL: resolvedAiModel,
  META_APP_ID: resolvedMetaAppId,
  WHATSAPP_APP_ID: resolvedMetaAppId,
  META_APP_SECRET: resolvedMetaAppSecret,
  META_WEBHOOK_VERIFY_TOKEN: resolvedWebhookVerifyToken,
  META_GRAPH_API_VERSION: resolvedMetaGraphApiVersion,
  WHATSAPP_APP_SECRET: resolvedMetaAppSecret,
  WHATSAPP_WEBHOOK_VERIFY_TOKEN: resolvedWebhookVerifyToken,
  WHATSAPP_API_VERSION: resolvedMetaGraphApiVersion,
  jwtAccessSecret,
  jwtRefreshSecret,
  platformAdminAccessSecret,
  platformAdminRefreshSecret,
  encryptionKey,
  corsOrigins: resolvedCorsOrigins,
  isDatabaseConfigured: !isPlaceholderUrl(raw.DATABASE_URL),
  isRedisConfigured,
  isAiConfigured: !isPlaceholderAiKey(resolvedAiApiKey) || (!isPlaceholderAiKey(raw.AI_FALLBACK_API_KEY) && Boolean(raw.AI_FALLBACK_MODEL)),
  cookieSecure: raw.NODE_ENV === "production" ? true : raw.COOKIE_SECURE,
  isRazorpayConfigured:
    Boolean(raw.RAZORPAY_KEY_ID && raw.RAZORPAY_KEY_SECRET && !raw.RAZORPAY_KEY_ID.includes("REPLACE_WITH")),
  isRazorpayWebhookConfigured:
    Boolean(raw.RAZORPAY_WEBHOOK_SECRET && raw.RAZORPAY_KEY_ID && raw.RAZORPAY_KEY_SECRET),
};
