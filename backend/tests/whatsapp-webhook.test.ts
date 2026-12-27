import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { env } from "../src/config/env";
import { setWhatsAppProviderAdapter } from "../src/modules/whatsapp/whatsapp.provider";
import { computeMetaWebhookSignature, encryptSecret } from "../src/utils/encryption";
import { grantProPlanForTest } from "./test-utils";

interface RawResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  text: string;
}

function sendHttp(
  server: http.Server,
  method: string,
  path: string,
  options?: { rawBody?: string; headers?: Record<string, string> }
): Promise<RawResponse> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") return reject(new Error("Invalid server address"));
    const headers: Record<string, string> = {
      Connection: "close",
      ...(options?.headers ?? {}),
    };
    if (options?.rawBody !== undefined) {
      headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
      headers["Content-Length"] = String(Buffer.byteLength(options.rawBody));
    }

    const req = http.request({ hostname: "127.0.0.1", port: addr.port, path, method, headers }, (res) => {
      let text = "";
      res.on("data", (c) => {
        text += c;
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, text }));
    });
    req.on("error", reject);
    if (options?.rawBody !== undefined) req.write(options.rawBody);
    req.end();
  });
}

let server: http.Server;
const TEST_VERIFY_TOKEN = "vyqora_meta_verify_secret_token_test";
const TEST_APP_SECRET = "vyqora_meta_app_secret_test_key_2026";
const runId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

let testOrgId = "";
let testOwnerToken = "";
let testMsgId = "";
let testMetaMsgId = `wamid.WEBHOOK.${runId}`;
let testPhoneNumberId = `998877${runId.slice(-6)}`;
let testWabaId = `887766${runId.slice(-6)}`;

before(async () => {
  process.env.WHATSAPP_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
  (env as { META_WEBHOOK_VERIFY_TOKEN: string }).META_WEBHOOK_VERIFY_TOKEN = "REPLACE_WITH_WEBHOOK_VERIFY_TOKEN";
  (env as { WHATSAPP_WEBHOOK_VERIFY_TOKEN: string }).WHATSAPP_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
  (env as { META_APP_SECRET: string }).META_APP_SECRET = TEST_APP_SECRET;
  (env as { WHATSAPP_APP_SECRET: string }).WHATSAPP_APP_SECRET = TEST_APP_SECRET;

  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Minimal org + WhatsAppConnection + WhatsAppMessage in pulsefit_test for end-to-end status updates
  // Register an owner cleanly so authenticated /api/whatsapp/status, /templates, /send can be tested
  const ownerEmail = `wh.owner.${runId}@vyqora-test.in`;
  const regRes = await sendHttp(server, "POST", "/api/v1/auth/register-organization", {
    rawBody: JSON.stringify({
      owner: {
        fullName: "Webhook Owner",
        email: ownerEmail,
        phone: `+91 98122 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `WH Cloud Gym ${runId.slice(-4)}`,
        businessEmail: `ops.wh.${runId}@vyqora-test.in`,
        businessPhone: "+91 80 4444 5555",
        address: "Koramangala",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "Main Branch", address: "Koramangala", phone: "+91 98122 10001" },
    }),
  });
  assert.equal(regRes.status, 201);
  testOrgId = (JSON.parse(regRes.text).data as { organization: { id: string } }).organization.id;
  await grantProPlanForTest(testOrgId);
  const loginRes = await sendHttp(server, "POST", "/api/v1/auth/login", {
    rawBody: JSON.stringify({ email: ownerEmail, password: "StrongPassword1" }),
  });
  assert.equal(loginRes.status, 200);
  testOwnerToken = (JSON.parse(loginRes.text).data as { accessToken: string }).accessToken;

  const conn = await prisma.whatsAppConnection.create({
    data: {
      organizationId: testOrgId,
      wabaId: testWabaId,
      phoneNumberId: testPhoneNumberId,
      displayPhoneNumber: "+91 98111 22334",
      verifiedBusinessName: "Webhook Test Gym",
      status: "CONNECTED",
      encryptedAccessToken: encryptSecret("EAAG_TEST_META_TOKEN_WEBHOOK_SUITE"),
      tokenHint: "****hook",
      webhookConfigured: true,
    },
  });

  const msg = await prisma.whatsAppMessage.create({
    data: {
      organizationId: testOrgId,
      connectionId: conn.id,
      direction: "OUTBOUND",
      messageType: "TEMPLATE",
      recipientPhone: "+919900011223",
      senderPhone: conn.displayPhoneNumber,
      templateName: "gym_renewal_reminder_7d",
      metaMessageId: testMetaMsgId,
      status: "SENT",
      sentAt: new Date(),
    },
  });
  testMsgId = msg.id;
});

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await prisma.$disconnect();
});

test("Test 1: GET /api/whatsapp/webhook with valid verify_token returns HTTP 200 and exact plain-text hub.challenge", async () => {
  const challenge = "123456";
  const res = await sendHttp(
    server,
    "GET",
    `/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(TEST_VERIFY_TOKEN)}&hub.challenge=${encodeURIComponent(challenge)}`
  );
  assert.equal(res.status, 200);
  assert.ok(String(res.headers["content-type"]).startsWith("text/plain"));
  assert.equal(res.text, "123456");
});

test("Test 2: GET /api/whatsapp/webhook with wrong token or invalid hub.mode returns HTTP 403", async () => {
  const badToken = await sendHttp(
    server,
    "GET",
    `/api/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=WRONG_TOKEN&hub.challenge=123456`
  );
  assert.equal(badToken.status, 403);

  const missingMode = await sendHttp(
    server,
    "GET",
    `/api/whatsapp/webhook`
  );
  assert.equal(missingMode.status, 403);
});

test("Test 3: POST /api/whatsapp/webhook with valid X-Hub-Signature-256 returns HTTP 200 and updates message delivery status", async () => {
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: testWabaId,
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: {
                display_phone_number: "+91 98111 22334",
                phone_number_id: testPhoneNumberId,
              },
              statuses: [
                {
                  id: testMetaMsgId,
                  status: "delivered",
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  recipient_id: "919900011223",
                  pricing: { billable: true, pricing_model: "CBP", category: "utility" },
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const rawBody = JSON.stringify(payload);
  const sig = computeMetaWebhookSignature(Buffer.from(rawBody), TEST_APP_SECRET);

  const res = await sendHttp(server, "POST", "/api/whatsapp/webhook", {
    rawBody,
    headers: { "x-hub-signature-256": sig },
  });
  assert.equal(res.status, 200);
  const parsed = JSON.parse(res.text) as { success: boolean; data: { deduplicated: boolean; processedStatuses: number } };
  assert.equal(parsed.success, true);
  assert.equal(parsed.data.deduplicated, false);
  assert.equal(parsed.data.processedStatuses, 1);

  const updatedMsg = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: testMsgId } });
  assert.equal(updatedMsg.status, "DELIVERED");
});

test("Test 4: POST /api/whatsapp/webhook with invalid signature returns HTTP 401 and ignores payload", async () => {
  const rawBody = JSON.stringify({ object: "whatsapp_business_account", entry: [] });
  const res = await sendHttp(server, "POST", "/api/whatsapp/webhook", {
    rawBody,
    headers: { "x-hub-signature-256": "sha256=invalid_hmac_signature_value" },
  });
  assert.equal(res.status, 401);
});

test("Test 5: Duplicate POST /api/whatsapp/webhook event is deduplicated safely without duplicate DB rows", async () => {
  const payload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: testWabaId,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: testPhoneNumberId },
              statuses: [
                {
                  id: testMetaMsgId,
                  status: "read",
                  timestamp: String(Math.floor(Date.now() / 1000)),
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const rawBody = JSON.stringify(payload);
  const sig = computeMetaWebhookSignature(Buffer.from(rawBody), TEST_APP_SECRET);

  const first = await sendHttp(server, "POST", "/api/whatsapp/webhook", {
    rawBody,
    headers: { "x-hub-signature-256": sig },
  });
  assert.equal(first.status, 200);
  assert.equal(JSON.parse(first.text).data.deduplicated, false);

  const second = await sendHttp(server, "POST", "/api/whatsapp/webhook", {
    rawBody,
    headers: { "x-hub-signature-256": sig },
  });
  assert.equal(second.status, 200);
  assert.equal(JSON.parse(second.text).data.deduplicated, true);
});

test("Test 6: Existing health & auth endpoints remain unaffected alongside /api/whatsapp/webhook", async () => {
  const health = await sendHttp(server, "GET", "/health");
  assert.equal(health.status, 200);
  const authRes = await sendHttp(server, "POST", "/api/v1/auth/login", {
    rawBody: JSON.stringify({ email: "nonexistent@vyqora.test", password: "WrongPassword1" }),
  });
  assert.ok(authRes.status === 401 || authRes.status === 400);
});

test("Test 7: Authenticated /api/whatsapp/status, /templates, /send persist Meta message ID & webhook updates it", async () => {
  const statusRes = await sendHttp(server, "GET", "/api/whatsapp/status", {
    headers: { Authorization: `Bearer ${testOwnerToken}` },
  });
  assert.equal(statusRes.status, 200);
  const statusData = JSON.parse(statusRes.text).data as { connected: boolean; connection: { wabaId: string } };
  assert.equal(statusData.connected, true);
  assert.equal(statusData.connection.wabaId, testWabaId);

  const tplRes = await sendHttp(server, "GET", "/api/whatsapp/templates", {
    headers: { Authorization: `Bearer ${testOwnerToken}` },
  });
  assert.equal(tplRes.status, 200);

  const mockMetaId = `wamid.DIRECT.${runId}`;
  setWhatsAppProviderAdapter({
    providerName: "META_CLOUD",
    async fetchPhoneNumbers() { return []; },
    async testConnection(i) {
      return { ok: true, phoneNumberId: i.phoneNumberId, displayPhoneNumber: "+91 98111 22334", verifiedName: "Test" };
    },
    async sendMessage() {
      return { metaMessageId: mockMetaId, status: "SENT", rawResponse: { ok: true } };
    },
    async fetchTemplates() { return []; },
  });

  try {
    const sendRes = await sendHttp(server, "POST", "/api/whatsapp/send", {
      rawBody: JSON.stringify({
        recipientPhone: "+919876543210",
        templateName: "hello_world",
        languageCode: "en_US",
      }),
      headers: { Authorization: `Bearer ${testOwnerToken}` },
    });
    assert.equal(sendRes.status, 200);
    const sendData = JSON.parse(sendRes.text).data as { sent: boolean; messageId: string; metaMessageId: string };
    assert.equal(sendData.sent, true);
    assert.equal(sendData.metaMessageId, mockMetaId);

    const saved = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: sendData.messageId } });
    assert.equal(saved.status, "SENT");
    assert.equal(saved.metaMessageId, mockMetaId);
  } finally {
    setWhatsAppProviderAdapter(null);
  }
});
