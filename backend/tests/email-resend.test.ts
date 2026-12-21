import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import { env } from "../src/config/env";
import {
  resolveEmailProvider,
  resolveResendFromEmail,
  sendWithBrevo,
  sendWithGmailSmtp,
  sendWithResend,
} from "../src/services/email.service";
import {
  buildMembershipRenewalEmailTemplate,
  resolveRenewalStage,
} from "../src/services/renewal-email.service";

test("resolveEmailProvider switches cleanly between gmail and resend", () => {
  const originalProvider = env.EMAIL_PROVIDER;
  const originalUser = env.GMAIL_USER;
  const originalPass = env.GMAIL_APP_PASSWORD;

  try {
    env.EMAIL_PROVIDER = "gmail";
    assert.equal(resolveEmailProvider(), "gmail");

    env.EMAIL_PROVIDER = "resend";
    assert.equal(resolveEmailProvider(), "resend");

    env.EMAIL_PROVIDER = undefined;
    env.GMAIL_USER = "owner@gmail.com";
    env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";
    assert.equal(resolveEmailProvider(), "gmail");

    env.GMAIL_USER = "";
    env.GMAIL_APP_PASSWORD = "";
    assert.equal(resolveEmailProvider(), "resend");
  } finally {
    env.EMAIL_PROVIDER = originalProvider;
    env.GMAIL_USER = originalUser;
    env.GMAIL_APP_PASSWORD = originalPass;
  }
});

test("resolveResendFromEmail prefers RESEND_FROM_EMAIL and falls back to onboarding@resend.dev outside production", () => {
  const originalFrom = env.RESEND_FROM_EMAIL;
  const originalLegacyFrom = env.EMAIL_FROM;
  const originalNodeEnv = env.NODE_ENV;

  try {
    env.RESEND_FROM_EMAIL = "FitBoat <hello@vyqora.in>";
    env.EMAIL_FROM = "Legacy <legacy@vyqora.in>";
    assert.equal(resolveResendFromEmail(), "FitBoat <hello@vyqora.in>");

    env.RESEND_FROM_EMAIL = "";
    assert.equal(resolveResendFromEmail(), "Legacy <legacy@vyqora.in>");

    env.EMAIL_FROM = "";
    env.NODE_ENV = "test";
    assert.equal(resolveResendFromEmail(), "FitBoat <onboarding@resend.dev>");
  } finally {
    env.RESEND_FROM_EMAIL = originalFrom;
    env.EMAIL_FROM = originalLegacyFrom;
    env.NODE_ENV = originalNodeEnv;
  }
});

test("sendWithGmailSmtp sends to a different customer email address via Nodemailer", async () => {
  const originalCreateTransport = nodemailer.createTransport;
  const originalUser = env.GMAIL_USER;
  const originalPass = env.GMAIL_APP_PASSWORD;
  const originalFrom = env.RESEND_FROM_EMAIL;

  env.GMAIL_USER = "vyqora.sender@gmail.com";
  env.GMAIL_APP_PASSWORD = "abcd efgh ijkl mnop";
  env.RESEND_FROM_EMAIL = "";

  let capturedMail: Record<string, unknown> | undefined;
  (nodemailer as unknown as { createTransport: unknown }).createTransport = () => ({
    sendMail: async (mail: Record<string, unknown>) => {
      capturedMail = mail;
      return { messageId: "gmail_smtp_customer_001" };
    },
  });

  try {
    const messageId = await sendWithGmailSmtp({
      to: "different.customer@externalgym.com",
      subject: "Subscription Renewal Reminder",
      html: "<p>Please renew your gym subscription.</p>",
      text: "Please renew your gym subscription.",
    });
    assert.equal(messageId, "gmail_smtp_customer_001");
    assert.equal(capturedMail?.from, "VYQORA <vyqora.sender@gmail.com>");
    assert.equal(capturedMail?.to, "different.customer@externalgym.com");
  } finally {
    (nodemailer as unknown as { createTransport: unknown }).createTransport =
      originalCreateTransport;
    env.GMAIL_USER = originalUser;
    env.GMAIL_APP_PASSWORD = originalPass;
    env.RESEND_FROM_EMAIL = originalFrom;
  }
});

test("sendWithResend sends via Resend SDK, retries 429, and surfaces 403 errors", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.RESEND_API_KEY;
  const originalFrom = env.RESEND_FROM_EMAIL;
  env.RESEND_API_KEY = "re_test_sdk_key";
  env.RESEND_FROM_EMAIL = "FitBoat <onboarding@resend.dev>";

  let calls = 0;
  globalThis.fetch = (async () => {
    calls++;
    if (calls === 1) {
      return new Response(JSON.stringify({ message: "Rate limit exceeded" }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      });
    }
    return new Response(JSON.stringify({ id: "re_msg_12345" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const id = await sendWithResend(
      {
        to: "member@example.com",
        subject: "Renewal Reminder",
        html: "<p>Hello</p>",
        text: "Hello",
      },
      { maxAttempts: 2, retryDelayMs: 1 }
    );
    assert.equal(id, "re_msg_12345");
    assert.equal(calls, 2);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          message: "You can only send testing emails to your own email address",
        }),
        { status: 403, headers: { "Content-Type": "application/json" } }
      )) as typeof fetch;

    await assert.rejects(
      () =>
        sendWithResend({
          to: "other@example.com",
          subject: "Test",
          html: "<p>Test</p>",
        }),
      /only send testing emails to your own email address/
    );
  } finally {
    globalThis.fetch = originalFetch;
    env.RESEND_API_KEY = originalKey;
    env.RESEND_FROM_EMAIL = originalFrom;
  }
});

test("resolveRenewalStage maps 7, 3, 1, 0 days and template renders all required fields", () => {
  assert.equal(resolveRenewalStage(7), "RENEWAL_REMINDER_7D");
  assert.equal(resolveRenewalStage(3), "RENEWAL_REMINDER_3D");
  assert.equal(resolveRenewalStage(1), "RENEWAL_REMINDER_1D");
  assert.equal(resolveRenewalStage(0), "EXPIRY_NOTICE_0D");
  assert.equal(resolveRenewalStage(5), null);

  const rendered = buildMembershipRenewalEmailTemplate({
    stage: "RENEWAL_REMINDER_3D",
    gymName: "IronGrid Fitness",
    gymLogoUrl: "https://example.com/logo.png",
    gymEmail: "desk@irongrid.test",
    gymPhone: "9876543210",
    branchName: "Indiranagar",
    customerName: "Arun Kumar",
    planName: "Quarterly Pro",
    expiryDateFormatted: "24 Dec 2026",
    renewalAmountFormatted: "₹3,500",
  });

  assert.match(rendered.subject, /Upcoming Membership Expiration/);
  assert.match(rendered.html, /IronGrid Fitness/);
  assert.match(rendered.html, /Arun Kumar/);
  assert.match(rendered.html, /Quarterly Pro/);
  assert.match(rendered.html, /24 Dec 2026/);
  assert.match(rendered.html, /₹3,500/);
});

test("sendWithBrevo posts over HTTPS to Brevo API with xkeysib API key", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = env.BREVO_API_KEY;
  const originalFrom = env.RESEND_FROM_EMAIL;
  env.BREVO_API_KEY = "xkeysib-test-brevo-key";
  env.RESEND_FROM_EMAIL = "VYQORA <owner@gmail.com>";

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), "https://api.brevo.com/v3/smtp/email");
    assert.equal(init?.method, "POST");
    assert.equal((init?.headers as Record<string, string>)["api-key"], "xkeysib-test-brevo-key");
    const parsed = JSON.parse(String(init?.body)) as Record<string, unknown>;
    assert.deepEqual(parsed.sender, { name: "VYQORA", email: "owner@gmail.com" });
    assert.deepEqual(parsed.to, [{ email: "customer@externalgym.com" }]);
    return new Response(JSON.stringify({ messageId: "<brevo-msg-1@brevo.com>" }), {
      status: 201,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const id = await sendWithBrevo({
      to: "customer@externalgym.com",
      subject: "Renewal",
      html: "<p>Renew</p>",
      text: "Renew",
    });
    assert.equal(id, "<brevo-msg-1@brevo.com>");
  } finally {
    globalThis.fetch = originalFetch;
    env.BREVO_API_KEY = originalKey;
    env.RESEND_FROM_EMAIL = originalFrom;
  }
});
