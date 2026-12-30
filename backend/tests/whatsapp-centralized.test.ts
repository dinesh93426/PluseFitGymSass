import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { env } from "../src/config/env";
import { setWhatsAppProviderAdapter, WhatsAppProviderAdapter } from "../src/modules/whatsapp/whatsapp.provider";
import { processWhatsAppDeliveryJob } from "../src/modules/whatsapp/whatsapp.service";
import { computeMetaWebhookSignature } from "../src/utils/encryption";

interface ApiResponse {
  status: number;
  rawText: string;
  body: {
    success: boolean;
    message: string;
    data?: unknown;
  };
}

function apiRequest(
  server: http.Server,
  method: string,
  path: string,
  options?: { body?: unknown; rawBody?: string; headers?: Record<string, string>; token?: string }
): Promise<ApiResponse> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") return reject(new Error("Invalid server address"));
    const payload =
      options?.rawBody !== undefined
        ? options.rawBody
        : options?.body !== undefined
          ? JSON.stringify(options.body)
          : undefined;
    const headers: Record<string, string> = {
      Connection: "close",
      ...(options?.headers ?? {}),
    };
    if (payload !== undefined) {
      headers["Content-Type"] = headers["Content-Type"] ?? "application/json";
      headers["Content-Length"] = String(Buffer.byteLength(payload));
    }
    if (options?.token) headers.Authorization = `Bearer ${options.token}`;

    const req = http.request({ hostname: "127.0.0.1", port: addr.port, path, method, headers }, (res) => {
      let raw = "";
      res.on("data", (c) => {
        raw += c;
      });
      res.on("end", () => {
        resolve({
          status: res.statusCode ?? 0,
          rawText: raw,
          body: raw ? JSON.parse(raw) : { success: false, message: "Empty" },
        });
      });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

let server: http.Server;
const runId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

const CENTRAL_ACCESS_TOKEN = `EAAG_CENTRAL_VYQORA_SECRET_${runId}`;
const CENTRAL_PHONE_ID = `554433${runId.slice(-6)}`;
const CENTRAL_WABA_ID = `667788${runId.slice(-6)}`;
const CENTRAL_APP_SECRET = "vyqora_central_app_secret_test_2026";

let superAdminToken = "";
let gymA = { orgId: "", branchId: "", ownerToken: "", memberId: "", memberPhone: "" };
let gymB = { orgId: "", branchId: "", ownerToken: "", memberId: "", memberPhone: "" };

const sentCalls: Array<{ phoneNumberId: string; toPhone: string; templateName?: string; accessToken: string }> = [];
let failNextMetaSend = false;
let metaSeq = 0;

const mockCentralProvider: WhatsAppProviderAdapter = {
  providerName: "META_CLOUD",
  async fetchPhoneNumbers() {
    return [
      {
        phoneNumberId: CENTRAL_PHONE_ID,
        displayPhoneNumber: "+91 80000 11223",
        verifiedName: "VYQORA Official WhatsApp",
        qualityRating: "GREEN",
      },
    ];
  },
  async testConnection(input) {
    assert.equal(input.phoneNumberId, CENTRAL_PHONE_ID);
    assert.equal(input.accessToken, CENTRAL_ACCESS_TOKEN);
    return {
      ok: true,
      phoneNumberId: CENTRAL_PHONE_ID,
      displayPhoneNumber: "+91 80000 11223",
      verifiedName: "VYQORA Official WhatsApp",
      qualityRating: "GREEN",
    };
  },
  async sendMessage(input) {
    if (failNextMetaSend) {
      failNextMetaSend = false;
      throw new Error("Meta Graph transient 500 error");
    }
    metaSeq += 1;
    sentCalls.push({
      phoneNumberId: input.phoneNumberId,
      toPhone: input.toPhone,
      templateName: input.templateName,
      accessToken: input.accessToken,
    });
    return {
      metaMessageId: `wamid.CENTRAL.${runId}.${metaSeq}`,
      status: "SENT",
      rawResponse: { messaging_product: "whatsapp", to: input.toPhone },
    };
  },
  async fetchTemplates() {
    return [
      { metaTemplateId: `mt_7d_${runId}`, name: "gym_renewal_reminder_7d", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt_3d_${runId}`, name: "gym_renewal_reminder_3d", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt_1d_${runId}`, name: "gym_membership_expiring_notice", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt_0d_${runId}`, name: "gym_membership_expired_notice", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt_bd_${runId}`, name: "gym_birthday_greeting", language: "en", category: "MARKETING", status: "APPROVED" },
    ];
  },
};

before(async () => {
  (env as { WHATSAPP_ACCESS_TOKEN: string }).WHATSAPP_ACCESS_TOKEN = CENTRAL_ACCESS_TOKEN;
  (env as { WHATSAPP_PHONE_NUMBER_ID: string }).WHATSAPP_PHONE_NUMBER_ID = CENTRAL_PHONE_ID;
  (env as { WHATSAPP_BUSINESS_ACCOUNT_ID: string }).WHATSAPP_BUSINESS_ACCOUNT_ID = CENTRAL_WABA_ID;
  (env as { WHATSAPP_APP_SECRET: string }).WHATSAPP_APP_SECRET = CENTRAL_APP_SECRET;
  (env as { META_APP_SECRET: string }).META_APP_SECRET = CENTRAL_APP_SECRET;

  setWhatsAppProviderAdapter(mockCentralProvider);

  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  const bcrypt = await import("bcrypt");
  const adminEmail = `sa.central.${runId}@vyqora-test.in`;
  const adminUser = await prisma.user.create({
    data: {
      fullName: "VYQORA Central Super Admin",
      email: adminEmail,
      passwordHash: await bcrypt.hash("SuperAdminStrong123!", 10),
      status: "ACTIVE",
    },
  });
  await prisma.platformAdminGrant.create({
    data: {
      userId: adminUser.id,
      role: "SUPER_ADMIN",
    },
  });
  const adminLogin = await apiRequest(server, "POST", "/api/v1/admin/auth/login", {
    body: { email: adminEmail, password: "SuperAdminStrong123!" },
  });
  assert.equal(adminLogin.status, 200);
  superAdminToken = (adminLogin.body.data as { accessToken: string }).accessToken;

  const proPlan = await prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: "PRO" } });

  const createGym = async (tag: string, name: string, phoneSuffix: string) => {
    const email = `central.${tag}.${runId}@vyqora-test.in`;
    const reg = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
      body: {
        owner: {
          fullName: `Owner ${tag}`,
          email,
          phone: `+91 99100 ${phoneSuffix}`,
          password: "StrongPassword1",
          confirmPassword: "StrongPassword1",
        },
        gym: {
          name,
          businessEmail: `ops.${tag}.${runId}@vyqora-test.in`,
          businessPhone: `+91 80 3300 ${phoneSuffix.slice(-4)}`,
          address: "MG Road",
          city: "Bengaluru",
          state: "Karnataka",
        },
        branch: { name: "Main Branch", address: "MG Road", phone: `+91 99101 ${phoneSuffix}` },
      },
    });
    assert.equal(reg.status, 201);
    const data = reg.body.data as { organization: { id: string }; branch: { id: string } };
    // Upgrade to PRO plan without granting free wallet credits so Super Admin allocation starts from 0
    await prisma.organization.update({ where: { id: data.organization.id }, data: { status: "ACTIVE" } });
    await prisma.organizationSubscription.updateMany({
      where: { organizationId: data.organization.id },
      data: { subscriptionPlanId: proPlan.id, status: "ACTIVE" },
    });
    const login = await apiRequest(server, "POST", "/api/v1/auth/login", {
      body: { email, password: "StrongPassword1" },
    });
    assert.equal(login.status, 200);
    const ownerToken = (login.body.data as { accessToken: string }).accessToken;
    const memberPhone = `+9198222${phoneSuffix}`;
    const memberPayload = {
      branchId: data.branch.id,
      fullName: `Member ${tag}`,
      phone: memberPhone,
      email: `member.${tag}.${runId}@example.com`,
      gender: "OTHER",
    };
    let mem = await apiRequest(server, "POST", "/api/v1/members", {
      token: ownerToken,
      body: memberPayload,
    });
    if (mem.status !== 201) {
      mem = await apiRequest(server, "POST", "/api/v1/members", {
        token: ownerToken,
        body: memberPayload,
      });
    }
    assert.equal(mem.status, 201, `Member create failed: ${mem.rawText}`);
    return {
      orgId: data.organization.id,
      branchId: data.branch.id,
      ownerToken,
      memberId: (mem.body.data as { id: string }).id,
      memberPhone,
    };
  };

  gymA = await createGym("ga", `Central Gym A ${runId.slice(-4)}`, runId.slice(-5).padStart(5, "1"));
  gymB = await createGym("gb", `Central Gym B ${runId.slice(-4)}`, String(Number(runId.slice(-5)) + 1).slice(-5).padStart(5, "2"));
});

after(async () => {
  setWhatsAppProviderAdapter(null);
  if (server) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await prisma.$disconnect();
});

test("Centralized Mode: Gym A (500 cr) & Gym B (200 cr) operate with zero per-gym Meta setup, zero credential exposure & strict isolation", async () => {
  // Verify NO per-gym WhatsAppConnection rows exist for Gym A or Gym B
  const perGymConns = await prisma.whatsAppConnection.count({
    where: { organizationId: { in: [gymA.orgId, gymB.orgId] } },
  });
  assert.equal(perGymConns, 0);

  // Super Admin tests centralized Meta Cloud API and syncs templates to gyms
  const centralTest = await apiRequest(server, "POST", "/api/v1/admin/whatsapp/centralized/test", {
    token: superAdminToken,
  });
  assert.equal(centralTest.status, 200);
  assert.equal((centralTest.body.data as { ok: boolean }).ok, true);

  const centralSync = await apiRequest(server, "POST", "/api/v1/admin/whatsapp/centralized/sync-templates", {
    token: superAdminToken,
  });
  assert.equal(centralSync.status, 200);

  // Super Admin allocates 500 credits to Gym A (+ 25 bonus? prompt asks 500 & 200; test exact 500 & 200!)
  const allocA = await apiRequest(server, "POST", `/api/v1/admin/whatsapp/wallets/${gymA.orgId}/credits`, {
    token: superAdminToken,
    body: { action: "ADD", creditKind: "ALLOCATE", amountCredits: 500, reason: "Gym A 500 credit allocation" },
  });
  assert.equal(allocA.status, 201);

  const allocB = await apiRequest(server, "POST", `/api/v1/admin/whatsapp/wallets/${gymB.orgId}/credits`, {
    token: superAdminToken,
    body: { action: "ADD", creditKind: "ALLOCATE", amountCredits: 200, reason: "Gym B 200 credit allocation" },
  });
  assert.equal(allocB.status, 201);

  // Gym A toggles schedules cleanly and sees ZERO Meta credentials
  const ovA = await apiRequest(server, "GET", "/api/v1/whatsapp/centralized/overview", {
    token: gymA.ownerToken,
  });
  assert.equal(ovA.status, 200);
  assert.equal(ovA.rawText.includes(CENTRAL_ACCESS_TOKEN), false);
  assert.equal(ovA.rawText.includes(CENTRAL_PHONE_ID), false);
  assert.equal(ovA.rawText.includes(CENTRAL_WABA_ID), false);
  const ovAData = ovA.body.data as {
    service: { mode: string; connected: boolean };
    wallet: { availableCredits: number };
  };
  assert.equal(ovAData.service.mode, "CENTRALIZED");
  assert.equal(ovAData.service.connected, true);
  assert.equal(ovAData.wallet.availableCredits, 500);

  const toggleAllA = await apiRequest(server, "POST", "/api/v1/whatsapp/centralized/schedules/toggle", {
    token: gymA.ownerToken,
    body: { scheduleKey: "ALL", enabled: true },
  });
  assert.equal(toggleAllA.status, 200);
  const toggleDataA = toggleAllA.body.data as {
    schedules: Array<{ scheduleKey: string; enabled: boolean }>;
  };
  assert.equal(toggleDataA.schedules.filter((s) => s.enabled).length, 5);

  // Consent opt-in for Gym A & Gym B members
  await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
    token: gymA.ownerToken,
    body: { memberId: gymA.memberId, transactionalStatus: "OPTED_IN", promotionalStatus: "OPTED_IN" },
  });
  await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
    token: gymB.ownerToken,
    body: { memberId: gymB.memberId, transactionalStatus: "OPTED_IN", promotionalStatus: "OPTED_IN" },
  });

  // Queue + deliver Utility message for Gym A (1 credit) with idempotency check
  const idemA = `central-a-${runId}`;
  const sendA1 = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gymA.ownerToken,
    body: {
      memberId: gymA.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_7d",
      language: "en",
      templateParameters: ["Member GA", "Gold", "Central Gym A", "2027-01-03"],
      idempotencyKey: idemA,
    },
  });
  assert.equal(sendA1.status, 202);
  const msgAId = (sendA1.body.data as { message: { id: string; connectionId: string | null } }).message.id;
  assert.equal((sendA1.body.data as { message: { connectionId: string | null } }).message.connectionId, null);

  // Duplicate idempotency key does NOT create duplicate message or charge
  const sendADup = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gymA.ownerToken,
    body: {
      memberId: gymA.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_7d",
      language: "en",
      templateParameters: ["Member GA", "Gold", "Central Gym A", "2027-01-03"],
      idempotencyKey: idemA,
    },
  });
  assert.equal(sendADup.status, 200);

  const deliverA = await processWhatsAppDeliveryJob(msgAId);
  assert.equal(deliverA.status, "SENT");
  assert.ok(deliverA.metaMessageId);

  // Send message for Gym B (1 credit)
  const sendB1 = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gymB.ownerToken,
    body: {
      memberId: gymB.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_3d",
      language: "en",
      templateParameters: ["Member GB", "Starter", "Central Gym B", "2026-12-30"],
    },
  });
  assert.equal(sendB1.status, 202);
  const msgBId = (sendB1.body.data as { message: { id: string } }).message.id;
  await processWhatsAppDeliveryJob(msgBId);

  // Verify separate balances: Gym A = 499, Gym B = 199
  const [walA, walB] = await Promise.all([
    prisma.whatsAppWallet.findUniqueOrThrow({ where: { organizationId: gymA.orgId } }),
    prisma.whatsAppWallet.findUniqueOrThrow({ where: { organizationId: gymB.orgId } }),
  ]);
  assert.equal(walA.balanceCredits, 499);
  assert.equal(walB.balanceCredits, 199);

  // Failed delivery triggers refund so Gym A stays 499
  const sendAFail = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gymA.ownerToken,
    body: {
      memberId: gymA.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_membership_expiring_notice",
      language: "en",
      templateParameters: ["Member GA", "Gold", "Central Gym A", "2026-12-28"],
    },
  });
  assert.equal(sendAFail.status, 202, `Expected 202 on sendAFail: ${sendAFail.rawText}`);
  const msgAFailId = (sendAFail.body.data as { message: { id: string } }).message.id;
  failNextMetaSend = true;
  await assert.rejects(() => processWhatsAppDeliveryJob(msgAFailId));
  const walAAfterFail = await prisma.whatsAppWallet.findUniqueOrThrow({
    where: { organizationId: gymA.orgId },
  });
  assert.equal(walAAfterFail.balanceCredits, 499);

  // Centralized Webhook delivery status updates ONLY Gym A's message via metaMessageId
  const webhookPayload = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: CENTRAL_WABA_ID,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: CENTRAL_PHONE_ID },
              statuses: [{ id: deliverA.metaMessageId, status: "delivered" }],
            },
          },
        ],
      },
    ],
  });
  const sig = computeMetaWebhookSignature(Buffer.from(webhookPayload), CENTRAL_APP_SECRET);
  const whRes = await apiRequest(server, "POST", "/api/whatsapp/webhook", {
    rawBody: webhookPayload,
    headers: { "x-hub-signature-256": sig, "Content-Type": "application/json" },
  });
  assert.equal(whRes.status, 200);
  const updatedMsgA = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: msgAId } });
  const untouchedMsgB = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: msgBId } });
  assert.equal(updatedMsgA.status, "DELIVERED");
  assert.equal(untouchedMsgB.status, "SENT");

  // Cross-tenant security: Gym B cannot view Gym A's message
  const crossGet = await apiRequest(server, "GET", `/api/v1/whatsapp/messages/${msgAId}`, {
    token: gymB.ownerToken,
  });
  assert.equal(crossGet.status, 404);

  // Zero-credit handling: deduct remaining 199 credits from Gym B -> blocked with exact notice, Gym A unaffected
  const zeroOutB = await apiRequest(server, "POST", `/api/v1/admin/whatsapp/wallets/${gymB.orgId}/credits`, {
    token: superAdminToken,
    body: { action: "DEDUCT", creditKind: "DEDUCT", amountCredits: 199, reason: "Zero credit test" },
  });
  assert.equal(zeroOutB.status, 201);

  const blockedB = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gymB.ownerToken,
    body: {
      memberId: gymB.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_7d",
      language: "en",
      templateParameters: ["Member GB", "Starter", "Central Gym B", "2027-01-03"],
    },
  });
  assert.equal(blockedB.status, 402);
  assert.match(
    blockedB.body.message,
    /Your WhatsApp credits have been exhausted\. Contact VYQORA Admin to recharge\./
  );

  // Gym A continues sending normally while Gym B is exhausted
  const sendA2 = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gymA.ownerToken,
    body: {
      memberId: gymA.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_birthday_greeting",
      language: "en",
      templateParameters: ["Member GA", "Central Gym A"],
    },
  });
  assert.equal(sendA2.status, 202);
  const msgA2Id = (sendA2.body.data as { message: { id: string } }).message.id;
  await processWhatsAppDeliveryJob(msgA2Id);

  const walAFinal = await prisma.whatsAppWallet.findUniqueOrThrow({ where: { organizationId: gymA.orgId } });
  const walBFinal = await prisma.whatsAppWallet.findUniqueOrThrow({ where: { organizationId: gymB.orgId } });
  assert.equal(walAFinal.balanceCredits, 498); // 499 - 1 (1 credit per message)
  assert.equal(walBFinal.balanceCredits, 0);
  assert.equal(walBFinal.autoPaused, true);

  // Offer Image + Text broadcast to ALL_MEMBERS reduces 1 credit per member cleanly
  const offerTpl = await prisma.whatsAppTemplate.upsert({
    where: {
      organizationId_name_language: {
        organizationId: gymA.orgId,
        name: "gym_special_offer_promo",
        language: "en",
      },
    },
    create: {
      organizationId: gymA.orgId,
      name: "gym_special_offer_promo",
      displayName: "Special Offer Image + Text",
      templateKey: "PROMOTIONAL_OFFER",
      category: "MARKETING",
      language: "en",
      headerType: "IMAGE",
      bodyText: "Hi {{1}}, special offer at {{2}}! {{3}} Offer valid till {{4}}.",
      variables: ["member_name", "gym_name", "offer_details", "offer_valid_till"],
      approvalStatus: "APPROVED",
    },
    update: {
      headerType: "IMAGE",
      approvalStatus: "APPROVED",
      variables: ["member_name", "gym_name", "offer_details", "offer_valid_till"],
    },
  });

  const offerCampaignRes = await apiRequest(server, "POST", "/api/v1/whatsapp/campaigns", {
    token: gymA.ownerToken,
    body: {
      name: "New Year Offer Image Blast",
      templateId: offerTpl.id,
      audienceType: "ALL_MEMBERS",
      mediaUrl: "https://example.com/vyqora-offer.jpg",
      offerDetails: "Flat 25% off annual renewal this weekend!",
      offerValidTill: "31 Dec 2026",
      autoOptInMembers: true,
      idempotencyKey: `offer-blast-${runId}`,
    },
  });
  assert.equal(offerCampaignRes.status, 202);
  const walAfterOffer = await prisma.whatsAppWallet.findUniqueOrThrow({ where: { organizationId: gymA.orgId } });
  assert.equal(walAfterOffer.balanceCredits, 497);
});
