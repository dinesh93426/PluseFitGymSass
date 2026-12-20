import assert from "node:assert/strict";
import test from "node:test";
import nodemailer from "nodemailer";
import { env } from "../src/config/env";
import { sendWithGmailSmtp } from "../src/services/email.service";

test("Gmail SMTP requests use the configured sender and credentials", async () => {
  const originalCreateTransport = nodemailer.createTransport;
  const originalUser = env.SMTP_USER;
  const originalPass = env.SMTP_PASS;
  const originalFrom = env.EMAIL_FROM;
  env.SMTP_USER = "sender@gmail.com";
  env.SMTP_PASS = "abcd efgh ijkl mnop";
  env.EMAIL_FROM = "VYQORA <sender@gmail.com>";

  let capturedOptions: Record<string, unknown> | undefined;
  let capturedMail: Record<string, unknown> | undefined;

  (nodemailer as unknown as { createTransport: unknown }).createTransport = (
    options: Record<string, unknown>
  ) => {
    capturedOptions = options;
    return {
      sendMail: async (mail: Record<string, unknown>) => {
        capturedMail = mail;
        return { messageId: "smtp_message_123" };
      },
    };
  };

  try {
    assert.equal(
      await sendWithGmailSmtp({
        to: "member@example.com",
        subject: "Welcome",
        text: "Welcome to VYQORA",
        html: "<p>Welcome to VYQORA</p>",
      }),
      "smtp_message_123"
    );
    assert.deepEqual(capturedOptions, {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_PORT === 465,
      auth: { user: "sender@gmail.com", pass: "abcdefghijklmnop" },
    });
    assert.deepEqual(capturedMail, {
      from: "VYQORA <sender@gmail.com>",
      to: "member@example.com",
      subject: "Welcome",
      text: "Welcome to VYQORA",
      html: "<p>Welcome to VYQORA</p>",
    });
  } finally {
    (nodemailer as unknown as { createTransport: unknown }).createTransport =
      originalCreateTransport;
    env.SMTP_USER = originalUser;
    env.SMTP_PASS = originalPass;
    env.EMAIL_FROM = originalFrom;
  }
});

test("Gmail SMTP failures are surfaced to the caller", async () => {
  const originalCreateTransport = nodemailer.createTransport;
  const originalUser = env.SMTP_USER;
  const originalPass = env.SMTP_PASS;
  env.SMTP_USER = "sender@gmail.com";
  env.SMTP_PASS = "bad-pass";

  (nodemailer as unknown as { createTransport: unknown }).createTransport = () => ({
    sendMail: async () => {
      throw new Error("Invalid login: 535-5.7.8 Username and Password not accepted");
    },
  });

  try {
    await assert.rejects(
      () =>
        sendWithGmailSmtp({
          to: "member@example.com",
          subject: "Welcome",
          html: "<p>Welcome</p>",
        }),
      /Invalid login/
    );
  } finally {
    (nodemailer as unknown as { createTransport: unknown }).createTransport =
      originalCreateTransport;
    env.SMTP_USER = originalUser;
    env.SMTP_PASS = originalPass;
  }
});
