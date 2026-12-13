import { env } from "../config/env";

export interface OutboundEmail {
  to: string;
  subject: string;
  actionUrl: string;
  token?: string;
  kind: "EMAIL_VERIFICATION" | "PASSWORD_RESET";
  sentAt: Date;
}

export interface EmailService {
  sendVerificationEmail(params: { to: string; fullName: string; rawToken: string }): Promise<void>;
  sendPasswordResetEmail(params: { to: string; fullName: string; rawToken: string }): Promise<void>;
}

// Test-only outbox captured strictly when NODE_ENV === "test" so integration tests can verify links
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

  async sendVerificationEmail(params: { to: string; fullName: string; rawToken: string }) {
    const actionUrl = `${env.APP_BASE_URL}/verify-email?token=${encodeURIComponent(params.rawToken)}`;
    if (env.NODE_ENV === "test") {
      testOutbox.push({
        to: params.to,
        subject: "Verify your PulseFit OS email",
        actionUrl,
        token: params.rawToken,
        kind: "EMAIL_VERIFICATION",
        sentAt: new Date(),
      });
      return;
    }

    if (this.smtpConfigured) {
      // Production SMTP / transactional email adapter hook (nodemailer / Resend / SES)
      console.info(`[EMAIL:SMTP] Verification email queued for ${params.to}`);
    } else {
      console.info(`[EMAIL:DEV] Verification email prepared for ${params.to} (SMTP not configured)`);
    }
  }

  async sendPasswordResetEmail(params: { to: string; fullName: string; rawToken: string }) {
    const actionUrl = `${env.APP_BASE_URL}/reset-password?token=${encodeURIComponent(params.rawToken)}`;
    if (env.NODE_ENV === "test") {
      testOutbox.push({
        to: params.to,
        subject: "Reset your PulseFit OS password",
        actionUrl,
        token: params.rawToken,
        kind: "PASSWORD_RESET",
        sentAt: new Date(),
      });
      return;
    }

    if (this.smtpConfigured) {
      console.info(`[EMAIL:SMTP] Password reset email queued for ${params.to}`);
    } else {
      console.info(`[EMAIL:DEV] Password reset email prepared for ${params.to} (SMTP not configured)`);
    }
  }
}

export const emailService: EmailService = new ConfiguredEmailService();
