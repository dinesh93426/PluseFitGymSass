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
  if (!env.BREVO_API_KEY || !env.EMAIL_FROM) {
    throw new Error("Brevo is not configured");
  }

  const sender = parseSenderAddress(env.EMAIL_FROM);
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY,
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

export async function sendWithResend(params: {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: EmailAttachment[];
}): Promise<string> {
  if (!env.RESEND_API_KEY || !env.EMAIL_FROM) {
    throw new Error("Resend is not configured");
  }

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: params.to,
      subject: params.subject,
      ...(params.text !== undefined ? { text: params.text } : {}),
      html: params.html,
      ...(params.attachments?.length
        ? {
            attachments: params.attachments.map((attachment) => ({
              filename: attachment.filename,
              content: attachment.content,
              content_type: attachment.contentType,
              ...(attachment.contentId ? { content_id: attachment.contentId } : {}),
            })),
          }
        : {}),
    }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    id?: string;
    message?: string;
  };
  if (!response.ok || !result.id) {
    throw new Error(result.message ?? `Resend API request failed with status ${response.status}`);
  }
  return result.id;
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
  private readonly brevoConfigured = Boolean(env.BREVO_API_KEY && env.EMAIL_FROM);
  private readonly resendConfigured = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);
  private readonly emailConfigured = this.brevoConfigured || this.resendConfigured;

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
      logger.warn("Email skipped because Brevo/Resend is not configured", { kind: params.kind });
      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "FAILED",
            errorMessage: "Brevo not configured (set BREVO_API_KEY and EMAIL_FROM)",
          },
        })
        .catch(() => undefined);
      return { delivered: false, error: "Brevo is not configured (set BREVO_API_KEY and EMAIL_FROM)" };
    }

    try {
      const messageId = this.brevoConfigured
        ? await sendWithBrevo(params)
        : await sendWithResend(params);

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
        provider: this.brevoConfigured ? "brevo" : "resend",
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
