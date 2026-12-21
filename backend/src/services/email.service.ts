import dns from "node:dns";
import nodemailer from "nodemailer";
import { Resend } from "resend";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { logger } from "../utils/logger";

export interface OutboundEmail {
  to: string;
  subject: string;
  actionUrl: string;
  token?: string;
  kind:
    | "EMAIL_VERIFICATION"
    | "PASSWORD_RESET"
    | "INVOICE_NOTIFICATION"
    | "PAYMENT_REMINDER"
    | "RENEWAL_REMINDER_7D"
    | "RENEWAL_REMINDER_3D"
    | "RENEWAL_REMINDER_1D"
    | "EXPIRY_NOTICE_0D"
    | "TEST_EMAIL"
    | "SYSTEM_NOTIFICATION";
  sentAt: Date;
}

export interface EmailAttachment {
  filename: string;
  content: string;
  contentType: string;
  contentId?: string;
}

export interface EmailService {
  isConfigured(): boolean;
  getFromAddress(): string;
  sendVerificationEmail(params: {
    to: string;
    fullName: string;
    rawToken: string;
    organizationId?: string;
  }): Promise<{ delivered: boolean; error?: string }>;
  sendPasswordResetEmail(params: {
    to: string;
    fullName: string;
    rawToken: string;
    organizationId?: string;
    portalUrl?: string;
  }): Promise<{ delivered: boolean; error?: string }>;
  sendTransactionalEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    kind: OutboundEmail["kind"];
    organizationId?: string;
    memberId?: string;
    membershipId?: string;
    dedupeKey?: string;
    attachments?: EmailAttachment[];
  }): Promise<{
    delivered: boolean;
    messageId?: string;
    skippedDuplicate?: boolean;
    error?: string;
  }>;
}

export type ActiveEmailProvider = "gmail" | "resend" | "brevo";

export function resolveEmailProvider(): ActiveEmailProvider {
  if (
    env.EMAIL_PROVIDER === "gmail" ||
    env.EMAIL_PROVIDER === "resend" ||
    env.EMAIL_PROVIDER === "brevo"
  ) {
    return env.EMAIL_PROVIDER;
  }
  if (env.BREVO_API_KEY.trim()) {
    return "brevo";
  }
  if (env.GMAIL_USER.trim() && env.GMAIL_APP_PASSWORD.trim()) {
    return "gmail";
  }
  return "resend";
}

function parseSenderAddress(rawFrom: string): { name?: string; email: string } {
  const match = rawFrom.trim().match(/^(.+?)\s*<([^>]+)>$/);
  if (match?.[1] && match[2]) {
    return { name: match[1].replace(/^"|"$/g, "").trim(), email: match[2].trim() };
  }
  return { email: rawFrom.trim() };
}

export async function sendWithBrevo(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}): Promise<string> {
  const apiKey = env.BREVO_API_KEY.trim();
  const from = (env.RESEND_FROM_EMAIL || env.EMAIL_FROM).trim();
  if (!apiKey || !from) {
    throw new Error("Brevo is not configured (set BREVO_API_KEY and RESEND_FROM_EMAIL)");
  }

  const sender = parseSenderAddress(from);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": apiKey,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      sender,
      to: [{ email: params.to }],
      subject: params.subject,
      htmlContent: params.html,
      ...(params.text !== undefined ? { textContent: params.text } : {}),
      ...(params.attachments?.length
        ? {
            attachment: params.attachments.map((attachment) => ({
              name: attachment.filename,
              content: attachment.content,
            })),
          }
        : {}),
    }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    messageId?: string;
    message?: string;
  };
  if (!response.ok || !result.messageId) {
    throw new Error(result.message ?? `Brevo API request failed with status ${response.status}`);
  }
  return result.messageId;
}

export function resolveResendFromEmail(): string {
  const configured = (env.RESEND_FROM_EMAIL || env.EMAIL_FROM).trim();
  if (configured) return configured;
  if (env.NODE_ENV !== "production") {
    return "FitBoat <onboarding@resend.dev>";
  }
  return "";
}

export async function sendWithGmailSmtp(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}): Promise<string> {
  const gmailUser = env.GMAIL_USER.trim();
  const gmailPass = env.GMAIL_APP_PASSWORD.replace(/\s+/g, "");
  if (!gmailUser || !gmailPass) {
    throw new Error("Gmail SMTP is not configured (set GMAIL_USER and GMAIL_APP_PASSWORD)");
  }

  dns.setDefaultResultOrder("ipv4first");

  const transporter = nodemailer.createTransport({
    host: "smtp.gmail.com",
    port: 465,
    secure: true,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth: {
      user: gmailUser,
      pass: gmailPass,
    },
  });

  const fromAddress = `VYQORA <${gmailUser}>`;
  const info = await transporter.sendMail({
    from: fromAddress,
    to: params.to,
    subject: params.subject,
    html: params.html,
    ...(params.text !== undefined ? { text: params.text } : {}),
    ...(params.attachments?.length
      ? {
          attachments: params.attachments.map((attachment) => ({
            filename: attachment.filename,
            content: Buffer.from(attachment.content, "base64"),
            contentType: attachment.contentType,
            ...(attachment.contentId ? { cid: attachment.contentId } : {}),
          })),
        }
      : {}),
  });

  return info.messageId || `gmail-smtp-${Date.now()}`;
}

function isRetryableResendError(statusCode: number | null | undefined, message: string): boolean {
  if (statusCode === 429 || (statusCode !== null && statusCode !== undefined && statusCode >= 500)) {
    return true;
  }
  const lower = message.toLowerCase();
  return (
    lower.includes("rate limit") ||
    lower.includes("timeout") ||
    lower.includes("network") ||
    lower.includes("temporarily unavailable") ||
    lower.includes("econnreset")
  );
}

export async function sendWithResend(
  params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    attachments?: EmailAttachment[];
  },
  options?: { maxAttempts?: number; retryDelayMs?: number }
): Promise<string> {
  const apiKey = env.RESEND_API_KEY.trim();
  const from = resolveResendFromEmail();
  if (!apiKey || !from) {
    throw new Error(
      "Resend is not configured (set RESEND_API_KEY and RESEND_FROM_EMAIL)"
    );
  }

  const resend = new Resend(apiKey);
  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const baseDelayMs = Math.max(0, options?.retryDelayMs ?? 500);

  let lastError: Error | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const { data, error } = await resend.emails.send({
        from,
        to: params.to,
        subject: params.subject,
        html: params.html,
        ...(params.text !== undefined ? { text: params.text } : {}),
        ...(params.attachments?.length
          ? {
              attachments: params.attachments.map((attachment) => ({
                filename: attachment.filename,
                content: Buffer.from(attachment.content, "base64"),
                contentType: attachment.contentType,
                ...(attachment.contentId ? { contentId: attachment.contentId } : {}),
              })),
            }
          : {}),
      });

      if (error || !data?.id) {
        const errObj = error as { message?: string; statusCode?: number | null } | null;
        const msg = errObj?.message || "Resend email delivery failed";
        const err = new Error(msg);
        if (attempt < maxAttempts && isRetryableResendError(errObj?.statusCode, msg)) {
          lastError = err;
          await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
          continue;
        }
        throw err;
      }

      return data.id;
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Resend email delivery failed";
      lastError = err instanceof Error ? err : new Error(msg);
      if (attempt < maxAttempts && isRetryableResendError(null, msg)) {
        await new Promise((resolve) => setTimeout(resolve, baseDelayMs * attempt));
        continue;
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error("Resend email delivery failed");
}

const testOutbox: OutboundEmail[] = [];

export function getTestEmailOutbox(): ReadonlyArray<OutboundEmail> {
  return env.NODE_ENV === "test" ? testOutbox : [];
}

export function clearTestEmailOutbox() {
  if (env.NODE_ENV === "test") {
    testOutbox.length = 0;
  }
}

class ConfiguredEmailService implements EmailService {
  isConfigured(): boolean {
    const provider = resolveEmailProvider();
    if (provider === "brevo") {
      return Boolean(env.BREVO_API_KEY.trim() && (env.RESEND_FROM_EMAIL || env.EMAIL_FROM).trim());
    }
    if (provider === "gmail") {
      return Boolean(env.GMAIL_USER.trim() && env.GMAIL_APP_PASSWORD.trim());
    }
    return Boolean(env.RESEND_API_KEY.trim() && resolveResendFromEmail());
  }

  getFromAddress(): string {
    const provider = resolveEmailProvider();
    if (provider === "brevo") {
      return (env.RESEND_FROM_EMAIL || env.EMAIL_FROM).trim();
    }
    if (provider === "gmail") {
      return env.GMAIL_USER.trim() ? `VYQORA <${env.GMAIL_USER.trim()}>` : "";
    }
    return resolveResendFromEmail();
  }

  async sendTransactionalEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    kind: OutboundEmail["kind"];
    organizationId?: string;
    memberId?: string;
    membershipId?: string;
    dedupeKey?: string;
    attachments?: EmailAttachment[];
  }): Promise<{
    delivered: boolean;
    messageId?: string;
    skippedDuplicate?: boolean;
    error?: string;
  }> {
    if (params.dedupeKey) {
      const existingSent = await prisma.emailDeliveryLog
        .findUnique({
          where: { dedupeKey: params.dedupeKey },
          select: { status: true, providerMessageId: true },
        })
        .catch(() => null);
      if (existingSent?.status === "SENT") {
        return {
          delivered: true,
          skippedDuplicate: true,
          messageId: existingSent.providerMessageId ?? undefined,
        };
      }
    }

    if (env.NODE_ENV === "test") {
      testOutbox.push({
        to: params.to,
        subject: params.subject,
        actionUrl: "",
        kind: params.kind,
        sentAt: new Date(),
      });
      return { delivered: true, messageId: "test-outbox" };
    }

    const provider = resolveEmailProvider();

    if (!this.isConfigured()) {
      const errorMsg =
        provider === "brevo"
          ? "Brevo is not configured (set BREVO_API_KEY and RESEND_FROM_EMAIL)"
          : provider === "gmail"
            ? "Gmail SMTP is not configured (set GMAIL_USER and GMAIL_APP_PASSWORD)"
            : "Resend is not configured (set RESEND_API_KEY and RESEND_FROM_EMAIL)";
      logger.warn("Email skipped because provider is not configured", {
        provider,
        kind: params.kind,
      });
      await this.recordLog({
        ...params,
        status: "FAILED",
        errorMessage: errorMsg,
      });
      return { delivered: false, error: errorMsg };
    }

    try {
      const messageId =
        provider === "brevo"
          ? await sendWithBrevo(params)
          : provider === "gmail"
            ? await sendWithGmailSmtp(params)
            : await sendWithResend(params);

      await this.recordLog({
        ...params,
        status: "SENT",
        providerMessageId: messageId,
        sentAt: new Date(),
      });

      logger.info("Transactional email sent", {
        provider,
        kind: params.kind,
        messageId,
      });
      return { delivered: true, messageId };
    } catch (err) {
      const providerError = err instanceof Error ? err.message : "Email send failed";
      let errorMessage = providerError;
      if (env.BREVO_API_KEY) {
        errorMessage = errorMessage.split(env.BREVO_API_KEY).join("[REDACTED]");
      }
      if (env.RESEND_API_KEY) {
        errorMessage = errorMessage.split(env.RESEND_API_KEY).join("[REDACTED]");
      }
      if (env.GMAIL_APP_PASSWORD) {
        errorMessage = errorMessage.split(env.GMAIL_APP_PASSWORD).join("[REDACTED]");
      }
      logger.error("Transactional email failed", { provider, kind: params.kind, error: errorMessage });
      await this.recordLog({
        ...params,
        status: "FAILED",
        errorMessage: errorMessage.slice(0, 500),
      });
      return { delivered: false, error: errorMessage };
    }
  }

  private async recordLog(params: {
    to: string;
    subject: string;
    kind: OutboundEmail["kind"];
    organizationId?: string;
    memberId?: string;
    membershipId?: string;
    dedupeKey?: string;
    status: "SENT" | "FAILED";
    providerMessageId?: string;
    errorMessage?: string;
    sentAt?: Date;
  }) {
    const payload = {
      organizationId: params.organizationId ?? null,
      memberId: params.memberId ?? null,
      membershipId: params.membershipId ?? null,
      toEmail: params.to,
      kind: params.kind,
      subject: params.subject,
      status: params.status,
      providerMessageId: params.providerMessageId ?? null,
      errorMessage: params.errorMessage ?? null,
      sentAt: params.sentAt ?? null,
    };

    if (params.dedupeKey) {
      await prisma.emailDeliveryLog
        .upsert({
          where: { dedupeKey: params.dedupeKey },
          create: { ...payload, dedupeKey: params.dedupeKey },
          update: payload,
        })
        .catch(() => undefined);
      return;
    }

    await prisma.emailDeliveryLog.create({ data: payload }).catch(() => undefined);
  }

  async sendVerificationEmail(params: {
    to: string;
    fullName: string;
    rawToken: string;
    organizationId?: string;
  }) {
    const actionUrl = `${env.APP_BASE_URL}/verify-email?token=${encodeURIComponent(params.rawToken)}`;
    if (env.NODE_ENV === "test") {
      testOutbox.push({
        to: params.to,
        subject: "Verify your VYQORA email",
        actionUrl,
        token: params.rawToken,
        kind: "EMAIL_VERIFICATION",
        sentAt: new Date(),
      });
      return { delivered: true };
    }

    const result = await this.sendTransactionalEmail({
      to: params.to,
      subject: "Verify your VYQORA email",
      kind: "EMAIL_VERIFICATION",
      organizationId: params.organizationId,
      text: `Hi ${params.fullName}, verify your email by visiting: ${actionUrl}`,
      html: `<p>Hi ${params.fullName},</p><p>Welcome to VYQORA! Please verify your email address:</p><p><a href="${actionUrl}">Verify Email</a></p>`,
    });
    return { delivered: result.delivered, error: result.error };
  }

  async sendPasswordResetEmail(params: {
    to: string;
    fullName: string;
    rawToken: string;
    organizationId?: string;
    portalUrl?: string;
  }) {
    const baseUrl = params.portalUrl?.replace(/\/+$/, "") || env.APP_BASE_URL;
    const actionUrl = `${baseUrl}/reset-password?token=${encodeURIComponent(params.rawToken)}`;
    if (env.NODE_ENV === "test") {
      testOutbox.push({
        to: params.to,
        subject: "Reset your VYQORA password",
        actionUrl,
        token: params.rawToken,
        kind: "PASSWORD_RESET",
        sentAt: new Date(),
      });
      return { delivered: true };
    }

    const result = await this.sendTransactionalEmail({
      to: params.to,
      subject: "Reset your VYQORA password",
      kind: "PASSWORD_RESET",
      organizationId: params.organizationId,
      text: `Hi ${params.fullName}, reset your password using this link (expires in 1 hour): ${actionUrl}`,
      html: `<p>Hi ${params.fullName},</p><p>Reset your password (link expires in 1 hour):</p><p><a href="${actionUrl}">Reset Password</a></p>`,
    });
    return { delivered: result.delivered, error: result.error };
  }
}

export const emailService: EmailService = new ConfiguredEmailService();
