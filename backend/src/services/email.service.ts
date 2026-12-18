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
  private readonly resendConfigured = Boolean(env.RESEND_API_KEY && env.EMAIL_FROM);

  isConfigured(): boolean {
    return this.resendConfigured;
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

    if (!this.resendConfigured) {
      logger.warn("Email skipped because Resend is not configured", { kind: params.kind });
      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "FAILED",
            errorMessage: "Resend not configured",
          },
        })
        .catch(() => undefined);
      return { delivered: false, error: "Resend is not configured" };
    }

    try {
      const messageId = await sendWithResend(params);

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

      logger.info("Transactional email sent", { kind: params.kind, messageId });
      return { delivered: true, messageId };
    } catch (err) {
      const providerError = err instanceof Error ? err.message : "Resend send failed";
      const errorMessage = env.RESEND_API_KEY
        ? providerError.split(env.RESEND_API_KEY).join("[REDACTED]")
        : providerError;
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
        subject: "Verify your FitBoat / PulseFit OS email",
        actionUrl,
        token: params.rawToken,
        kind: "EMAIL_VERIFICATION",
        sentAt: new Date(),
      });
      return { delivered: true };
    }

    const result = await this.sendTransactionalEmail({
      to: params.to,
      subject: "Verify your FitBoat / PulseFit OS email",
      kind: "EMAIL_VERIFICATION",
      organizationId: params.organizationId,
      text: `Hi ${params.fullName}, verify your email by visiting: ${actionUrl}`,
      html: `<p>Hi ${params.fullName},</p><p>Welcome to FitBoat! Please verify your email address:</p><p><a href="${actionUrl}">Verify Email</a></p>`,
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
        subject: "Reset your FitBoat / PulseFit OS password",
        actionUrl,
        token: params.rawToken,
        kind: "PASSWORD_RESET",
        sentAt: new Date(),
      });
      return { delivered: true };
    }

    const result = await this.sendTransactionalEmail({
      to: params.to,
      subject: "Reset your FitBoat / PulseFit OS password",
      kind: "PASSWORD_RESET",
      organizationId: params.organizationId,
      text: `Hi ${params.fullName}, reset your password using this link: ${actionUrl}`,
      html: `<p>Hi ${params.fullName},</p><p>You requested a password reset. Click below to set a new password (valid for 30 minutes):</p><p><a href="${actionUrl}">Reset Password</a></p>`,
    });
    return { delivered: result.delivered, error: result.error };
  }
}

export const emailService: EmailService = new ConfiguredEmailService();
