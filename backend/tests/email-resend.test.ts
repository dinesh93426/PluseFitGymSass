import assert from "node:assert/strict";
import test from "node:test";
import { env } from "../src/config/env";
import { sendWithResend } from "../src/services/email.service";

test("Resend email requests use the configured sender and API key", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiKey = env.RESEND_API_KEY;
  const originalFrom = env.EMAIL_FROM;
  env.RESEND_API_KEY = "re_test_api_key";
  env.EMAIL_FROM = "FitBoat <sender@example.com>";

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), "https://api.resend.com/emails");
    assert.equal(init?.method, "POST");
    assert.equal(
      (init?.headers as Record<string, string>).Authorization,
      "Bearer re_test_api_key"
    );
    assert.deepEqual(JSON.parse(String(init?.body)), {
      from: "FitBoat <sender@example.com>",
      to: "member@example.com",
      subject: "Welcome",
      text: "Welcome to FitBoat",
      html: "<p>Welcome to FitBoat</p>",
    });
    return new Response(JSON.stringify({ id: "resend_message_123" }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  }) as typeof fetch;

  try {
    assert.equal(
      await sendWithResend({
        to: "member@example.com",
        subject: "Welcome",
        text: "Welcome to FitBoat",
        html: "<p>Welcome to FitBoat</p>",
      }),
      "resend_message_123"
    );
  } finally {
    globalThis.fetch = originalFetch;
    env.RESEND_API_KEY = originalApiKey;
    env.EMAIL_FROM = originalFrom;
  }
});

test("Resend API failures are surfaced to the caller", async () => {
  const originalFetch = globalThis.fetch;
  const originalApiKey = env.RESEND_API_KEY;
  const originalFrom = env.EMAIL_FROM;
  env.RESEND_API_KEY = "re_test_api_key";
  env.EMAIL_FROM = "FitBoat <sender@example.com>";
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ message: "Invalid sender domain" }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    })) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        sendWithResend({
          to: "member@example.com",
          subject: "Welcome",
          html: "<p>Welcome</p>",
        }),
      /Invalid sender domain/
    );
  } finally {
    globalThis.fetch = originalFetch;
    env.RESEND_API_KEY = originalApiKey;
    env.EMAIL_FROM = originalFrom;
  }
});
