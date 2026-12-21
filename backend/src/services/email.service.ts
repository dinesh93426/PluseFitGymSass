import dns from "node:dns";
import nodemailer from "nodemailer";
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
    attachments?: EmailAttachment[];
  }): Promise<{ delivered: boolean; messageId?: string; error?: string }>;
}

export async function sendWithGmailWebhook(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}): Promise<string> {
  const webhookUrl = env.GMAIL_WEBHOOK_URL.trim();
  if (!webhookUrl) {
    throw new Error("Gmail webhook is not configured (set GMAIL_WEBHOOK_URL)");
  }

  let response = await fetch(webhookUrl, {
    method: "POST",
    headers: {
      "Content-Type": "text/plain;charset=utf-8",
    },
    redirect: "manual",
    body: JSON.stringify({
      ...(env.GMAIL_WEBHOOK_SECRET ? { secret: env.GMAIL_WEBHOOK_SECRET } : {}),
      to: params.to,
      subject: params.subject,
      html: params.html,
      ...(params.text !== undefined ? { text: params.text } : {}),
      fromName: "VYQORA",
      ...(params.attachments?.length
        ? {
            attachments: params.attachments.map((attachment) => ({
              filename: attachment.filename,
              content: attachment.content,
              contentType: attachment.contentType,
            })),
          }
        : {}),
    }),
  });

  if (response.status >= 300 && response.status < 400) {
    const location = response.headers.get("location");
    if (location) {
      if (location.includes("accounts.google.com")) {
        throw new Error(
          "Gmail webhook redirected to Google login. Ensure Apps Script 'Who has access' is set to 'Anyone' and URL ends with /exec.",
        );
      }
      response = await fetch(location, { method: "GET" });
    }
  }

  const rawText = await response.text();
  let parsed: { ok?: boolean; messageId?: string; error?: string } = {};
  try {
    parsed = JSON.parse(rawText) as { ok?: boolean; messageId?: string; error?: string };
  } catch {
    // Non-JSON response (e.g. HTML error page from Apps Script)
  }

  if (!response.ok || parsed.ok === false) {
    throw new Error(
      parsed.error ?? `Gmail webhook failed with status ${response.status}`,
    );
  }

  return parsed.messageId || `gmail-webhook-${Date.now()}`;
}

export async function sendWithGmailSmtp(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}): Promise<string> {
  if (!env.SMTP_USER || !env.SMTP_PASS) {
    throw new Error("Gmail SMTP is not configured (set SMTP_USER and SMTP_PASS)");
  }

  dns.setDefaultResultOrder("ipv4first");

  const transporter = nodemailer.createTransport({
    host: env.SMTP_HOST || "smtp.gmail.com",
    port: env.SMTP_PORT || 465,
    secure: (env.SMTP_PORT || 465) === 465,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
    auth: {
      user: env.SMTP_USER.trim(),
      pass: env.SMTP_PASS.replace(/\s+/g, ""),
    },
  });

  const fromAddress = env.EMAIL_FROM.trim() || `VYQORA <${env.SMTP_USER.trim()}>`;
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

  return info.messageId || `smtp-${Date.now()}`;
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
  private readonly webhookConfigured = Boolean(env.GMAIL_WEBHOOK_URL.trim());
  private readonly smtpConfigured = Boolean(env.SMTP_USER && env.SMTP_PASS);
  private readonly emailConfigured = this.webhookConfigured || this.smtpConfigured;

  isConfigured(): boolean {
    return this.emailConfigured;
  }

  async sendTransactionalEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    kind: OutboundEmail["kind"];
    organizationId?: string;
    attachments?: EmailAttachment[];
  }): Promise<{ delivered: boolean; messageId?: string; error?: string }> {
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

    if (!this.emailConfigured) {
      logger.warn("Email skipped because Gmail email delivery is not configured", { kind: params.kind });
      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "FAILED",
            errorMessage: "Email not configured (set GMAIL_WEBHOOK_URL)",
          },
        })
        .catch(() => undefined);
      return { delivered: false, error: "Email is not configured (set GMAIL_WEBHOOK_URL)" };
    }

    try {
      const messageId = this.webhookConfigured
        ? await sendWithGmailWebhook(params)
        : await sendWithGmailSmtp(params);

      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "SENT",
            providerMessageId: messageId,
            sentAt: new Date(),
          },
        })
        .catch(() => undefined);

      logger.info("Transactional email sent", {
        provider: this.webhookConfigured ? "gmail_webhook" : "gmail_smtp",
        kind: params.kind,
        messageId,
      });
      return { delivered: true, messageId };
    } catch (err) {
      const providerError = err instanceof Error ? err.message : "Gmail send failed";
      let errorMessage = providerError;
      if (env.SMTP_PASS) {
        errorMessage = errorMessage.split(env.SMTP_PASS).join("[REDACTED]");
      }
      if (env.GMAIL_WEBHOOK_SECRET) {
        errorMessage = errorMessage.split(env.GMAIL_WEBHOOK_SECRET).join("[REDACTED]");
      }
      logger.error("Transactional email failed", { kind: params.kind, error: errorMessage });
      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "FAILED",
            errorMessage: errorMessage.slice(0, 500),
          },
        })
        .catch(() => undefined);
      return { delivered: false, error: errorMessage };
    }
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
        subject: "Verify your VYQORA / PulseFit OS email",
        actionUrl,
        token: params.rawToken,
        kind: "EMAIL_VERIFICATION",
        sentAt: new Date(),
      });
      return { delivered: true };
    }

    const result = await this.sendTransactionalEmail({
      to: params.to,
      subject: "Verify your VYQORA / PulseFit OS email",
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
        subject: "Reset your VYQORA / PulseFit OS password",
        actionUrl,
        token: params.rawToken,
        kind: "PASSWORD_RESET",
        sentAt: new Date(),
      });
      return { delivered: true };
    }

    const result = await this.sendTransactionalEmail({
      to: params.to,
      subject: "Reset your VYQORA / PulseFit OS password",
      kind: "PASSWORD_RESET",
      organizationId: params.organizationId,
      text: `Hi ${params.fullName}, reset your password using this link: ${actionUrl}`,
      html: `<p>Hi ${params.fullName},</p><p>You requested a password reset. Click below to set a new password (valid for 30 minutes):</p><p><a href="${actionUrl}">Reset Password</a></p>`,
    });
    return { delivered: result.delivered, error: result.error };
  }
}

export const emailService: EmailService = new ConfiguredEmailService();
