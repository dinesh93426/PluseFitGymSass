import assert from "node:assert/strict";
import crypto from "node:crypto";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { env } from "../src/config/env";
import {
  EnqueueJobInput,
  getQueueDispatcher,
  JobDispatchResult,
  QueueDispatcherAdapter,
  setQueueDispatcherAdapter,
} from "../src/jobs/queue.manager";
import { processAutomationExecutionJob, runAutomationSweeps } from "../src/modules/automations/automations.service";
import { setWhatsAppProviderAdapter, WhatsAppProviderAdapter } from "../src/modules/whatsapp/whatsapp.provider";
import { processWhatsAppDeliveryJob } from "../src/modules/whatsapp/whatsapp.service";
import { computeMetaWebhookSignature, decryptSecret } from "../src/utils/encryption";

interface ApiResponse {
  status: number;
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
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        try {
          resolve({
            status: res.statusCode ?? 0,
            body: raw ? JSON.parse(raw) : { success: false, message: "Empty" },
          });
        } catch (err) {
          reject(err);
        }
      });
    });
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

let server: http.Server;
const runId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

let superAdminToken = "";
const gyms: Array<{
  name: string;
  orgId: string;
  branchId: string;
  ownerToken: string;
  wabaId: string;
  phoneNumberId: string;
  displayPhone: string;
  memberId: string;
  memberPhone: string;
  planId: string;
}> = [];

const deliveries: Array<{ phoneNumberId: string; toPhone: string; templateName?: string }> = [];
let failNextSend = false;
let sendSeq = 0;

const TEST_APP_SECRET = "vyqora_meta_app_secret_3gym_test_2026";
const TEST_VERIFY_TOKEN = "vyqora_meta_verify_token_test";

const mockMetaProvider: WhatsAppProviderAdapter = {
  providerName: "META_CLOUD",
  async fetchPhoneNumbers(input) {
    const match = gyms.find((g) => g.wabaId === input.wabaId);
    const pId = match?.phoneNumberId ?? `PH-${input.wabaId.slice(-6)}`;
    return [
      {
        phoneNumberId: pId,
        displayPhoneNumber: match?.displayPhone ?? "+91 98111 00001",
        verifiedName: match?.name ?? "VYQORA Test Gym",
        qualityRating: "GREEN",
        status: "VERIFIED",
      },
    ];
  },
  async testConnection(input) {
    const match = gyms.find((g) => g.phoneNumberId === input.phoneNumberId);
    return {
      ok: true,
      phoneNumberId: input.phoneNumberId,
      displayPhoneNumber: match?.displayPhone ?? "+91 98111 00001",
      verifiedName: match?.name ?? "VYQORA Test Gym",
      qualityRating: "GREEN",
    };
  },
  async requestVerificationCode() {},
  async verifyCode(input) {
    return { verified: input.code === "123456" };
  },
  async sendMessage(input) {
    if (failNextSend) {
      failNextSend = false;
      throw new Error("Simulated Meta 503 downstream failure");
    }
    sendSeq += 1;
    deliveries.push({
      phoneNumberId: input.phoneNumberId,
      toPhone: input.toPhone,
      templateName: input.templateName,
    });
    return {
      metaMessageId: `wamid.3GYM.${runId}.${sendSeq}`,
      status: "SENT",
      rawResponse: { messaging_product: "whatsapp" },
    };
  },
  async fetchTemplates() {
    return [
      { metaTemplateId: `mt1_${runId}`, name: "gym_renewal_reminder_7d", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt2_${runId}`, name: "gym_renewal_reminder_3d", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt3_${runId}`, name: "gym_membership_expiring_notice", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt4_${runId}`, name: "gym_membership_expired_notice", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt5_${runId}`, name: "gym_post_expiry_followup_3d", language: "en", category: "UTILITY", status: "APPROVED" },
      { metaTemplateId: `mt6_${runId}`, name: "gym_birthday_greeting", language: "en", category: "MARKETING", status: "APPROVED" },
    ];
  },
};

before(async () => {
  (env as { META_APP_SECRET: string }).META_APP_SECRET = TEST_APP_SECRET;
  (env as { META_WEBHOOK_VERIFY_TOKEN: string }).META_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;
  setWhatsAppProviderAdapter(mockMetaProvider);

  const baseDispatcher = getQueueDispatcher();
  const testDispatcher: QueueDispatcherAdapter = {
    async enqueue(input: EnqueueJobInput): Promise<JobDispatchResult> {
      return baseDispatcher.enqueue(input);
    },
    cancel: (id) => baseDispatcher.cancel(id),
    close: () => baseDispatcher.close(),
  };
  setQueueDispatcherAdapter(testDispatcher);

  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Provision Super Admin user for testing admin wallet & monitoring endpoints
  const bcrypt = await import("bcrypt");
  const adminEmail = `sa.wa.${runId}@vyqora-test.in`;
  const adminUser = await prisma.user.create({
    data: {
      fullName: "VYQORA Platform Super Admin",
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
  assert.equal(adminLogin.status, 200, `adminLogin failed: ${JSON.stringify(adminLogin.body)}`);
  superAdminToken = (adminLogin.body.data as { accessToken: string }).accessToken;

  const proPlan = await prisma.subscriptionPlan.findUnique({ where: { code: "PRO" } });
  assert.ok(proPlan, "PRO SubscriptionPlan required");

  // Provision 3 Independent Demo Gyms (NOT granting credits yet so Gym 3 can test zero-balance pause!)
  for (let idx = 1; idx <= 3; idx += 1) {
    const email = `gym${idx}.wa.${runId}@vyqora-test.in`;
    const reg = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
      body: {
        owner: {
          fullName: `Owner Gym ${idx}`,
          email,
          phone: `+91 9820${idx} ${runId.slice(-5).padStart(5, "0")}`,
          password: "StrongPassword1",
          confirmPassword: "StrongPassword1",
        },
        gym: {
          name: `VYQORA Demo Gym ${idx} ${runId.slice(-4)}`,
          businessEmail: `ops.g${idx}.${runId}@vyqora-test.in`,
          businessPhone: `+91 80 410${idx} 1000`,
          address: `Sector ${idx * 10}`,
          city: "Bengaluru",
          state: "Karnataka",
        },
        branch: { name: `Main Club ${idx}`, address: `Road ${idx}`, phone: `+91 9821${idx} 1000${idx}` },
      },
    });
    assert.equal(reg.status, 201);
    const { organization, branch } = reg.body.data as {
      organization: { id: string };
      branch: { id: string };
    };

    await prisma.organization.update({ where: { id: organization.id }, data: { status: "ACTIVE" } });
    await prisma.organizationSubscription.updateMany({
      where: { organizationId: organization.id },
      data: { subscriptionPlanId: proPlan.id, status: "ACTIVE" },
    });

    const login = await apiRequest(server, "POST", "/api/v1/auth/login", {
      body: { email, password: "StrongPassword1" },
    });
    assert.equal(login.status, 200);
    const ownerToken = (login.body.data as { accessToken: string }).accessToken;

    const mPhone = `+919890${idx}${runId.slice(-5).padStart(5, "0")}`;
    const memRes = await apiRequest(server, "POST", "/api/v1/members", {
      token: ownerToken,
      body: {
        branchId: branch.id,
        fullName: `Member Gym${idx}`,
        phone: mPhone,
        gender: "MALE",
      },
    });
    assert.equal(memRes.status, 201);
    const memberId = (memRes.body.data as { id: string }).id;

    // Grant OPTED_IN WhatsApp consent cleanly
    const consentRes = await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
      token: ownerToken,
      body: {
        memberId,
        transactionalStatus: "OPTED_IN",
        promotionalStatus: "OPTED_IN",
      },
    });
    assert.equal(consentRes.status, 200);

    const planRes = await apiRequest(server, "POST", "/api/v1/membership-plans", {
      token: ownerToken,
      body: {
        code: `G${idx}-${runId.slice(-4)}`,
        name: `Gym ${idx} Monthly`,
        category: "STANDARD",
        durationValue: 1,
        durationUnit: "MONTHS",
        basePriceInr: 1500,
        accessScope: "All Branches",
      },
    });
    assert.equal(planRes.status, 201);
    const planId = (planRes.body.data as { id: string }).id;

    gyms.push({
      name: `VYQORA Demo Gym ${idx}`,
      orgId: organization.id,
      branchId: branch.id,
      ownerToken,
      wabaId: `WABA-${idx}-${runId.slice(-6)}`,
      phoneNumberId: `PHID-${idx}-${runId.slice(-6)}`,
      displayPhone: `+91 98100 1000${idx}`,
      memberId,
      memberPhone: mPhone,
      planId,
    });
  }
});

after(async () => {
  setWhatsAppProviderAdapter(null);
  if (server) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await prisma.$disconnect();
});

test("1. Three-gym independent onboarding (Coexistence + New Number), encryption, OTP verify, and disconnect/reconnect", async () => {
  // Connect Gym 1 with Existing Business App Coexistence, Gym 2 with New Cloud API Number, Gym 3 with Existing Number
  const modes = ["COEXISTENCE", "NEW_NUMBER", "EXISTING_NUMBER"] as const;
  for (let i = 0; i < gyms.length; i += 1) {
    const gym = gyms[i]!;
    const rawToken = `EAAG_SECRET_TOKEN_GYM_${i + 1}_${runId}`;
    const connRes = await apiRequest(server, "POST", "/api/v1/whatsapp/connect", {
      token: gym.ownerToken,
      body: {
        businessId: `BIZ-${i + 1}-${runId.slice(-5)}`,
        wabaId: gym.wabaId,
        phoneNumberId: gym.phoneNumberId,
        onboardingMode: modes[i],
        coexistenceEnabled: modes[i] === "COEXISTENCE",
        accessToken: rawToken,
        verifyWithProvider: true,
      },
    });
    assert.equal(connRes.status, 201);
    const data = connRes.body.data as Record<string, unknown>;
    assert.equal(data.wabaId, gym.wabaId);
    assert.equal(data.phoneNumberId, gym.phoneNumberId);
    assert.equal(data.coexistenceEnabled, modes[i] === "COEXISTENCE");
    assert.equal(data.encryptedAccessToken, undefined, "Token must never leak in API response");

    // Verify encrypted at rest in DB
    const dbConn = await prisma.whatsAppConnection.findUniqueOrThrow({
      where: { organizationId: gym.orgId },
    });
    assert.notEqual(dbConn.encryptedAccessToken, rawToken);
    assert.equal(decryptSecret(dbConn.encryptedAccessToken), rawToken);

    // Sync approved mock templates per gym
    const syncRes = await apiRequest(server, "POST", "/api/v1/whatsapp/templates/sync", {
      token: gym.ownerToken,
    });
    assert.equal(syncRes.status, 200);
  }

  // Phone verification + Disconnect & Reconnect on Gym 1
  const gym1 = gyms[0]!;
  const otpReq = await apiRequest(server, "POST", "/api/v1/whatsapp/verify-phone/request", {
    token: gym1.ownerToken,
    body: { codeMethod: "SMS" },
  });
  assert.equal(otpReq.status, 200);
  const otpConfirm = await apiRequest(server, "POST", "/api/v1/whatsapp/verify-phone/confirm", {
    token: gym1.ownerToken,
    body: { code: "123456" },
  });
  assert.equal(otpConfirm.status, 200);
  assert.equal((otpConfirm.body.data as { phoneVerified: boolean }).phoneVerified, true);

  const discRes = await apiRequest(server, "POST", "/api/v1/whatsapp/disconnect", {
    token: gym1.ownerToken,
  });
  assert.equal(discRes.status, 200);
  assert.equal((discRes.body.data as { status: string }).status, "DISCONNECTED");

  const reconRes = await apiRequest(server, "POST", "/api/v1/whatsapp/connect", {
    token: gym1.ownerToken,
    body: {
      businessId: `BIZ-1-${runId.slice(-5)}`,
      wabaId: gym1.wabaId,
      phoneNumberId: gym1.phoneNumberId,
      onboardingMode: "COEXISTENCE",
      coexistenceEnabled: true,
      accessToken: `EAAG_RECONNECTED_GYM1_${runId}`,
      verifyWithProvider: true,
    },
  });
  assert.equal(reconRes.status, 201);
});

test("2. Wallet credit allocation, auto-pause on zero balance, low-balance alert, refund on provider failure & Meta reconciliation", async () => {
  const gym1 = gyms[0]!;
  const gym3 = gyms[2]!;

  // Gym 3 starts with 0 credits -> sending is blocked (402) and wallet auto-pauses
  const zeroRes = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gym3.ownerToken,
    body: {
      memberId: gym3.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_7d",
      templateParameters: ["Member Gym3", "Plan", "Gym 3", "2027-01-01"],
    },
  });
  assert.equal(zeroRes.status, 402);

  const gym3WalletZero = await prisma.whatsAppWallet.findUniqueOrThrow({
    where: { organizationId: gym3.orgId },
  });
  assert.equal(gym3WalletZero.balanceCredits, 0);
  assert.equal(gym3WalletZero.autoPaused, true);

  // Super Admin adds 3 credits to Gym 1 (threshold 25 -> triggers low-balance notification after deduction)
  const addRes1 = await apiRequest(
    server,
    "POST",
    `/api/v1/admin/whatsapp/wallets/${gym1.orgId}/credits`,
    {
      token: superAdminToken,
      body: { action: "ADD", amountCredits: 3, reason: "Initial starter wallet topup" },
    }
  );
  assert.equal(addRes1.status, 201);

  // Deduct 1 credit cleanly via Super Admin (remaining = 2)
  const deductRes1 = await apiRequest(
    server,
    "POST",
    `/api/v1/admin/whatsapp/wallets/${gym1.orgId}/credits`,
    {
      token: superAdminToken,
      body: { action: "DEDUCT", amountCredits: 1, reason: "Manual balance audit adjustment" },
    }
  );
  assert.equal(deductRes1.status, 201);

  // Cannot deduct more than balance (prevent negative wallet)
  const negRes = await apiRequest(
    server,
    "POST",
    `/api/v1/admin/whatsapp/wallets/${gym1.orgId}/credits`,
    {
      token: superAdminToken,
      body: { action: "DEDUCT", amountCredits: 50, reason: "Attempt negative balance" },
    }
  );
  assert.equal(negRes.status, 409);

  // Send 1 Utility template from Gym 1 (remaining becomes 1)
  const sendOk = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gym1.ownerToken,
    body: {
      memberId: gym1.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_7d",
      templateParameters: ["Member Gym1", "Monthly", gym1.name, "2027-01-10"],
    },
  });
  assert.equal(sendOk.status, 202);
  const msgId1 = (sendOk.body.data as { message: { id: string } }).message.id;
  await processWhatsAppDeliveryJob(msgId1);

  // Verify correct gym phoneNumberId used & 1 credit deducted
  const sentMsg1 = await prisma.whatsAppMessage.findUniqueOrThrow({ where: { id: msgId1 } });
  assert.equal(sentMsg1.status, "SENT");
  assert.equal(sentMsg1.creditsCharged, 1);
  assert.ok(deliveries.some((d) => d.phoneNumberId === gym1.phoneNumberId && d.toPhone === gym1.memberPhone));

  // Verify Low Balance notification generated for Gym 1
  const lowNote = await prisma.notification.findFirst({
    where: { organizationId: gym1.orgId, title: { contains: "Low WhatsApp Credit Balance" } },
  });
  assert.ok(lowNote, "Low balance notification should be created");

  // Simulate provider failure on next send -> credits must refund safely to 1!
  const sendFailQueue = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gym1.ownerToken,
    body: {
      memberId: gym1.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_3d",
      templateParameters: ["Member Gym1", "Monthly", gym1.name, "2027-01-10"],
    },
  });
  assert.equal(sendFailQueue.status, 202);
  const msgIdFail = (sendFailQueue.body.data as { message: { id: string } }).message.id;
  failNextSend = true;
  await assert.rejects(() => processWhatsAppDeliveryJob(msgIdFail));
  const walletAfterRefund = await prisma.whatsAppWallet.findUniqueOrThrow({
    where: { organizationId: gym1.orgId },
  });
  assert.equal(walletAfterRefund.balanceCredits, 1, "Failed provider send must refund credit");

  // Reconcile Meta webhook delivery & pricing on sentMsg1
  const webhookPayload = {
    object: "whatsapp_business_account",
    entry: [
      {
        id: gym1.wabaId,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: gym1.phoneNumberId },
              statuses: [
                {
                  id: sentMsg1.metaMessageId,
                  status: "delivered",
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  pricing: { billable: true, pricing_model: "CBP", category: "utility" },
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const rawWebhook = JSON.stringify(webhookPayload);
  const badWebhook = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: rawWebhook,
    headers: { "x-hub-signature-256": "sha256=deadbeef" },
  });
  assert.equal(badWebhook.status, 401);

  const validSig = computeMetaWebhookSignature(Buffer.from(rawWebhook), TEST_APP_SECRET);
  const goodWebhook = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: rawWebhook,
    headers: { "x-hub-signature-256": validSig },
  });
  assert.equal(goodWebhook.status, 200);

  const ledgerRow = await prisma.whatsAppUsageLedger.findUniqueOrThrow({
    where: { whatsappMessageId: msgId1 },
  });
  assert.equal(ledgerRow.reconciliationStatus, "MATCHED");
  assert.equal(ledgerRow.billable, true);
});

test("3. Five-stage expiry reminders (7d/3d/1d/0d/+3d), duplicate prevention, cancellation upon renewal & multi-tenant isolation", async () => {
  const gym2 = gyms[1]!;
  // Top up Gym 2 with 50 credits
  await apiRequest(server, "POST", `/api/v1/admin/whatsapp/wallets/${gym2.orgId}/credits`, {
    token: superAdminToken,
    body: { action: "ADD", amountCredits: 50, reason: "Gym 2 automation campaign pack" },
  });

  // Create active automations on Gym 2 for 7d, 3d, 1d pre-expiry, 0d expiry, +3d post-expiry
  const templates = await prisma.whatsAppTemplate.findMany({
    where: { organizationId: gym2.orgId },
  });
  const tplByName = new Map(templates.map((t) => [t.name, t.id]));

  const ruleSpecs = [
    { name: "7d Reminder", triggerEvent: "MEMBERSHIP_EXPIRING", triggerOffsetDays: 7, tpl: "gym_renewal_reminder_7d" },
    { name: "3d Reminder", triggerEvent: "MEMBERSHIP_EXPIRING", triggerOffsetDays: 3, tpl: "gym_renewal_reminder_3d" },
    { name: "1d Reminder", triggerEvent: "MEMBERSHIP_EXPIRING", triggerOffsetDays: 1, tpl: "gym_membership_expiring_notice" },
    { name: "0d Expiry", triggerEvent: "MEMBERSHIP_EXPIRED", triggerOffsetDays: 0, tpl: "gym_membership_expired_notice" },
    { name: "+3d Post Expiry", triggerEvent: "MEMBERSHIP_EXPIRED", triggerOffsetDays: 3, tpl: "gym_post_expiry_followup_3d" },
  ] as const;

  for (const spec of ruleSpecs) {
    const rRes = await apiRequest(server, "POST", "/api/v1/automations", {
      token: gym2.ownerToken,
      body: {
        name: spec.name,
        triggerEvent: spec.triggerEvent,
        targetAudience: "MEMBERS",
        templateId: tplByName.get(spec.tpl),
        triggerOffsetDays: spec.triggerOffsetDays,
        activateImmediately: true,
      },
    });
    assert.equal(rRes.status, 201);
  }

  // Create membership in Gym 2 expiring in +7 days
  const sevenDaysOut = new Date(Date.now() + 7 * 86400000);
  const ms7 = await prisma.membership.create({
    data: {
      organizationId: gym2.orgId,
      branchId: gym2.branchId,
      memberId: gym2.memberId,
      membershipPlanId: gym2.planId,
      startDate: new Date(),
      endDate: sevenDaysOut,
      basePriceInr: 1500,
      finalAmountInr: 1500,
      status: "ACTIVE",
      paymentStatus: "PAID",
    },
  });

  // First sweep triggers 7d reminder; second sweep MUST NOT create duplicate
  const sweep1 = await runAutomationSweeps({ sweepType: "MEMBERSHIP_EXPIRY" }, gym2.orgId);
  assert.equal(sweep1.queuedExecutions, 1);
  const sweep2 = await runAutomationSweeps({ sweepType: "MEMBERSHIP_EXPIRY" }, gym2.orgId);
  assert.equal(sweep2.queuedExecutions, 0, "Duplicate 7d reminder must be blocked");

  // Pending 3d/1d pre-seeded execution gets cancelled cleanly when member renews!
  const rule3d = await prisma.automation.findFirstOrThrow({
    where: { organizationId: gym2.orgId, triggerOffsetDays: 3, triggerEvent: "MEMBERSHIP_EXPIRING" },
  });
  const pending3d = await prisma.automationExecution.create({
    data: {
      organizationId: gym2.orgId,
      branchId: gym2.branchId,
      automationId: rule3d.id,
      memberId: gym2.memberId,
      membershipId: ms7.id,
      dedupKey: `pending-3d-${ms7.id}`,
      status: "SCHEDULED",
      scheduledFor: new Date(Date.now() + 4 * 86400000),
    },
  });

  const renewRes = await apiRequest(server, "POST", `/api/v1/memberships/${ms7.id}/renew`, {
    token: gym2.ownerToken,
    body: { membershipPlanId: gym2.planId, paymentStatus: "PAID" },
  });
  assert.equal(renewRes.status, 201);

  const cancelledCheck = await prisma.automationExecution.findUniqueOrThrow({
    where: { id: pending3d.id },
  });
  assert.equal(cancelledCheck.status, "CANCELLED");

  // Also test +3d post-expiry sweep on a separate expired member in Gym 2
  const memPost = await prisma.member.create({
    data: {
      organizationId: gym2.orgId,
      branchId: gym2.branchId,
      memberCode: `POST-${runId.slice(-4)}`,
      fullName: "Post Expiry Member",
      phone: `+9198799${runId.slice(-5).padStart(5, "0")}`,
      status: "EXPIRED",
    },
  });
  await prisma.whatsAppConsent.create({
    data: {
      organizationId: gym2.orgId,
      memberId: memPost.id,
      phone: memPost.phone,
      transactionalStatus: "OPTED_IN",
      promotionalStatus: "OPTED_IN",
    },
  });
  const threeDaysAgo = new Date(Date.now() - 3 * 86400000);
  await prisma.membership.create({
    data: {
      organizationId: gym2.orgId,
      branchId: gym2.branchId,
      memberId: memPost.id,
      membershipPlanId: gym2.planId,
      startDate: new Date(Date.now() - 33 * 86400000),
      endDate: threeDaysAgo,
      basePriceInr: 1500,
      finalAmountInr: 1500,
      status: "EXPIRED",
      paymentStatus: "PAID",
    },
  });
  const postSweep = await runAutomationSweeps({ sweepType: "MEMBERSHIP_EXPIRY" }, gym2.orgId);
  assert.equal(postSweep.queuedExecutions, 1);

  const pendingPostExec = await prisma.automationExecution.findFirstOrThrow({
    where: { organizationId: gym2.orgId, memberId: memPost.id },
  });
  await processAutomationExecutionJob(pendingPostExec.id, undefined, { deliverImmediately: true });
  assert.ok(
    deliveries.some(
      (d) =>
        d.phoneNumberId === gym2.phoneNumberId &&
        d.toPhone === memPost.phone &&
        d.templateName === "gym_post_expiry_followup_3d"
    )
  );
});

test("4. Super Admin dashboard overview, suspension control, logs & billing transactions", async () => {
  const gym2 = gyms[1]!;

  // Suspend Gym 2 WhatsApp automation via Super Admin
  const suspRes = await apiRequest(
    server,
    "PATCH",
    `/api/v1/admin/whatsapp/connections/${gym2.orgId}/suspension`,
    {
      token: superAdminToken,
      body: { suspended: true, reason: "Compliance hold for QA verification" },
    }
  );
  assert.equal(suspRes.status, 200);

  // Gym 2 send now fails with 403 while suspended
  const blockedSend = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: gym2.ownerToken,
    body: {
      memberId: gym2.memberId,
      messageType: "TEMPLATE",
      templateName: "gym_renewal_reminder_7d",
      templateParameters: ["Member Gym2", "Monthly", gym2.name, "2027-01-10"],
    },
  });
  assert.equal(blockedSend.status, 403);

  // Resume Gym 2
  const resumeRes = await apiRequest(
    server,
    "PATCH",
    `/api/v1/admin/whatsapp/connections/${gym2.orgId}/suspension`,
    {
      token: superAdminToken,
      body: { suspended: false, reason: "Compliance verified" },
    }
  );
  assert.equal(resumeRes.status, 200);

  // Super Admin Overview + Messages + Transactions endpoints
  const [ovRes, msgsRes, txnsRes] = await Promise.all([
    apiRequest(server, "GET", "/api/v1/admin/whatsapp/overview", { token: superAdminToken }),
    apiRequest(server, "GET", "/api/v1/admin/whatsapp/messages", { token: superAdminToken }),
    apiRequest(server, "GET", "/api/v1/admin/whatsapp/transactions", { token: superAdminToken }),
  ]);
  assert.equal(ovRes.status, 200);
  const ov = ovRes.body.data as {
    summary: {
      totalConnectedGyms: number;
      activeWhatsappNumbers: number;
      totalMessagesSent: number;
      successfulMessages: number;
      totalCreditsCollected: number;
    };
    gyms: Array<Record<string, unknown>>;
  };
  assert.ok(ov.summary.totalConnectedGyms >= 3);
  assert.ok(ov.summary.activeWhatsappNumbers >= 3);
  assert.ok(ov.summary.totalMessagesSent >= 2);
  assert.ok(ov.summary.totalCreditsCollected >= 53);
  assert.ok(!JSON.stringify(ov).includes("EAAG_SECRET_TOKEN"), "Admin overview must never leak raw tokens");

  assert.equal(msgsRes.status, 200);
  assert.equal(txnsRes.status, 200);
});
