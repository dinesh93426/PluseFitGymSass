import assert from "node:assert/strict";
import test from "node:test";
import { env } from "../src/config/env";
import { resolveResendFromEmail, sendWithResend } from "../src/services/email.service";
import {
  buildMembershipRenewalEmailTemplate,
  resolveRenewalStage,
} from "../src/services/renewal-email.service";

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

test("sendWithResend sends via Resend SDK and retries transient 429/500 responses", async () => {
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
  assert.match(rendered.html, /https:\/\/example\.com\/logo\.png/);
  assert.match(rendered.html, /Arun Kumar/);
  assert.match(rendered.html, /Quarterly Pro/);
  assert.match(rendered.html, /24 Dec 2026/);
  assert.match(rendered.html, /₹3,500/);
  assert.match(rendered.html, /desk@irongrid\.test/);
  assert.match(rendered.text, /Arun Kumar/);
});
