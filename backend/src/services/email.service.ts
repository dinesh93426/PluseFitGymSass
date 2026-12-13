import nodemailer, { type Transporter } from "nodemailer";
import { prisma } from "../config/database";
import { env } from "../config/env";
import { logger } from "../utils/logger";

export interface OutboundEmail {
  to: string;
  subject: string;
  actionUrl: string;
  token?: string;
  kind: "EMAIL_VERIFICATION" | "PASSWORD_RESET" | "INVOICE_NOTIFICATION" | "TEST_EMAIL" | "SYSTEM_NOTIFICATION";
  sentAt: Date;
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
  }): Promise<{ delivered: boolean; messageId?: string; error?: string }>;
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
  private readonly smtpConfigured = Boolean(env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS);
  private transporter: Transporter | null = null;

  isConfigured(): boolean {
    return this.smtpConfigured;
  }

  private getTransporter(): Transporter {
    if (!this.transporter) {
      this.transporter = nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        secure: env.SMTP_PORT === 465,
        auth: {
          user: env.SMTP_USER,
          pass: env.SMTP_PASS,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
      });
    }
    return this.transporter;
  }

  async sendTransactionalEmail(params: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    kind: OutboundEmail["kind"];
    organizationId?: string;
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

    if (!this.smtpConfigured) {
      logger.warn("Email skipped because SMTP is not configured", { kind: params.kind });
      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "FAILED",
            errorMessage: "SMTP not configured",
          },
        })
        .catch(() => undefined);
      return { delivered: false, error: "SMTP is not configured" };
    }

    try {
      const info = await this.getTransporter().sendMail({
        from: env.EMAIL_FROM,
        to: params.to,
        subject: params.subject,
        text: params.text,
        html: params.html,
      });

      await prisma.emailDeliveryLog
        .create({
          data: {
            organizationId: params.organizationId ?? null,
            toEmail: params.to,
            kind: params.kind,
            subject: params.subject,
            status: "SENT",
            providerMessageId: info.messageId,
            sentAt: new Date(),
          },
        })
        .catch(() => undefined);

      logger.info("Transactional email sent", { kind: params.kind, messageId: info.messageId });
      return { delivered: true, messageId: info.messageId };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "SMTP send failed";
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
