import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { grantProPlanForTest } from "./test-utils";
import { env } from "../src/config/env";
import {
  computeExponentialBackoffMs,
  EnqueueJobInput,
  getQueueDispatcher,
  JobDispatchResult,
  QueueDispatcherAdapter,
  setQueueDispatcherAdapter,
} from "../src/jobs/queue.manager";
import { processAutomationExecutionJob } from "../src/modules/automations/automations.service";
import { setWhatsAppProviderAdapter, WhatsAppProviderAdapter } from "../src/modules/whatsapp/whatsapp.provider";
import { processWhatsAppDeliveryJob } from "../src/modules/whatsapp/whatsapp.service";
import {
  computeMetaWebhookSignature,
  decryptSecret,
  encryptSecret,
  maskSecret,
  verifyMetaWebhookSignature,
} from "../src/utils/encryption";

interface ApiResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  rawText: string;
  body: {
    success: boolean;
    message: string;
    data?: unknown;
    pagination?: { page: number; limit: number; total: number; totalPages: number };
    errors?: unknown[];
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
    if (!addr || typeof addr === "string") {
      return reject(new Error("Invalid server address"));
    }
    const payload =
      options?.rawBody !== undefined
        ? options.rawBody
        : options?.body !== undefined
          ? JSON.stringify(options.body)
          : undefined;
    const headers: Record<string, string> = { ...(options?.headers ?? {}) };
    if (payload !== undefined) {
      if (!headers["Content-Type"]) headers["Content-Type"] = "application/json";
      headers["Content-Length"] = String(Buffer.byteLength(payload));
    }
    if (options?.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    const req = http.request(
      { hostname: "127.0.0.1", port: addr.port, path, method, headers },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          const contentType = String(res.headers["content-type"] || "");
          try {
            const parsed =
              raw && contentType.includes("application/json")
                ? JSON.parse(raw)
                : { success: res.statusCode ? res.statusCode < 400 : false, message: raw || "OK" };
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              rawText: raw,
              body: parsed,
            });
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on("error", reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

let server: http.Server;
const runId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

let orgAId = "";
let orgBId = "";
let orgABranch1Id = "";
let orgBBranchId = "";
let orgAOwnerToken = "";
let orgBOwnerToken = "";
let orgATrainerToken = "";

let memberId = "";
let memberPhone = "";
let orgBMemberId = "";
let orgBMemberPhone = "";
let planId = "";

// Captured queue dispatches & Meta mock state
const enqueuedJobs: Array<{ input: EnqueueJobInput; result: JobDispatchResult }> = [];
let shouldFailNextProviderSend = false;
let providerSendCounter = 0;
const sentPhoneNumberIds: string[] = [];

const TEST_META_APP_SECRET = "test_meta_app_secret_key_for_hmac_verification_32";
const TEST_VERIFY_TOKEN = "pulsefit_meta_verify_token_test";
const PHONE_NUMBER_ID_A = `100555${runId.slice(-6)}`;
const WABA_ID_A = `200777${runId.slice(-6)}`;
const PHONE_NUMBER_ID_B = `300888${runId.slice(-6)}`;
const WABA_ID_B = `400999${runId.slice(-6)}`;

const mockMetaProvider: WhatsAppProviderAdapter = {
  providerName: "META_CLOUD",
  async fetchPhoneNumbers(input) {
    assert.ok(input.accessToken.length > 10);
    const isOrgB = input.wabaId === WABA_ID_B;
    return [
      {
        phoneNumberId: isOrgB ? PHONE_NUMBER_ID_B : PHONE_NUMBER_ID_A,
        displayPhoneNumber: isOrgB ? "+91 97700 66221" : "+91 98800 55443",
        verifiedName: isOrgB ? "PulseFit Test Studio B" : "PulseFit Test Studio A",
        qualityRating: "GREEN",
        status: "VERIFIED",
      },
    ];
  },
  async testConnection(input) {
    if (input.accessToken === "BAD_TOKEN_1234567890") {
      throw new Error("Invalid OAuth access token");
    }
    const isOrgB = input.phoneNumberId === PHONE_NUMBER_ID_B;
    return {
      ok: true,
      phoneNumberId: input.phoneNumberId,
      displayPhoneNumber: isOrgB ? "+91 97700 66221" : "+91 98800 55443",
      verifiedName: isOrgB ? "PulseFit Test Studio B" : "PulseFit Test Studio A",
      qualityRating: "GREEN",
    };
  },
  async sendMessage(input) {
    if (shouldFailNextProviderSend) {
      shouldFailNextProviderSend = false;
      throw new Error("Transient Meta Graph 503 timeout");
    }
    providerSendCounter += 1;
    sentPhoneNumberIds.push(input.phoneNumberId);
    return {
      metaMessageId: `wamid.HBgL${runId}_${providerSendCounter}`,
      status: "SENT",
      rawResponse: { messaging_product: "whatsapp", to: input.toPhone },
    };
  },
  async fetchTemplates() {
    return [
      {
        metaTemplateId: `meta_tpl_renewal_${runId}`,
        name: "gym_membership_renewal_reminder",
        language: "en",
        category: "UTILITY",
        status: "APPROVED",
      },
      {
        metaTemplateId: `meta_tpl_bday_${runId}`,
        name: "gym_birthday_greeting",
        language: "en",
        category: "MARKETING",
        status: "APPROVED",
      },
      {
        metaTemplateId: `meta_tpl_followup_${runId}`,
        name: "gym_lead_followup",
        language: "en",
        category: "UTILITY",
        status: "APPROVED",
      },
    ];
  },
};

before(async () => {
  (env as { META_APP_SECRET: string }).META_APP_SECRET = TEST_VERIFY_TOKEN ? TEST_META_APP_SECRET : "";
  (env as { META_WEBHOOK_VERIFY_TOKEN: string }).META_WEBHOOK_VERIFY_TOKEN = TEST_VERIFY_TOKEN;

  setWhatsAppProviderAdapter(mockMetaProvider);

  // Spy QueueDispatcher wrapping default Prisma job tracking while avoiding external Redis dependency in unit/API tests
  const defaultDispatcher = getQueueDispatcher();
  const spyDispatcher: QueueDispatcherAdapter = {
    async enqueue(input) {
      const res = await defaultDispatcher.enqueue(input);
      enqueuedJobs.push({ input, result: res });
      return res;
    },
    cancel: (id) => defaultDispatcher.cancel(id),
    close: () => defaultDispatcher.close(),
  };
  setQueueDispatcherAdapter(spyDispatcher);

  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Register Org A
  const emailA = `wa.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Ananya Owner",
        email: emailA,
        phone: `+91 98810 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `WhatsApp Studio A ${runId}`,
        businessEmail: `ops.waa.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4900 1100",
        address: "Lavelle Road",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "Lavelle Flagship", address: "Lavelle Road, Bengaluru", phone: "+91 98810 11001" },
    },
  });
  assert.equal(regA.status, 201);
  const aData = regA.body.data as { organization: { id: string }; branch: { id: string } };
  orgAId = aData.organization.id;
  await grantProPlanForTest(orgAId);
  orgABranch1Id = aData.branch.id;

  const loginA = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "StrongPassword1" },
  });
  assert.equal(loginA.status, 200);
  orgAOwnerToken = (loginA.body.data as { accessToken: string }).accessToken;

  // Trainer user in Org A (to test restricted permissions)
  const trainerEmail = `trn.wa.${runId}@pulsefit-test.in`;
  const trCreate = await apiRequest(server, "POST", "/api/v1/users", {
    token: orgAOwnerToken,
    body: {
      fullName: "Trainer WA",
      email: trainerEmail,
      password: "RolePassword1",
      roleSlugs: ["TRAINER"],
      branchIds: [orgABranch1Id],
      allBranchesAccess: false,
    },
  });
  assert.equal(trCreate.status, 201);
  const trLogin = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: trainerEmail, password: "RolePassword1" },
  });
  orgATrainerToken = (trLogin.body.data as { accessToken: string }).accessToken;

  // Member & Plan expiring in exactly 7 days in Org A
  memberPhone = `+9198815${runId.slice(-5).padStart(5, "0")}`;
  const memRes = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Devika Rao",
      phone: memberPhone,
      email: `devika.${runId}@example.com`,
      gender: "FEMALE",
    },
  });
  assert.equal(memRes.status, 201);
  memberId = (memRes.body.data as { id: string }).id;

  const planRes = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      name: `Gold Plan ${runId.slice(-4)}`,
      category: "STANDARD",
      durationDays: 7,
      basePriceInr: 2500,
      discountInr: 0,
      registrationFeeInr: 0,
      taxRatePercent: 18,
      allBranches: true,
    },
  });
  assert.equal(planRes.status, 201);
  planId = (planRes.body.data as { id: string }).id;

  // Assign an active membership expiring 7 days from today
  const sevenDaysAhead = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  await prisma.membership.create({
    data: {
      organizationId: orgAId,
      branchId: orgABranch1Id,
      memberId,
      membershipPlanId: planId,
      startDate: new Date(),
      endDate: sevenDaysAhead,
      basePriceInr: 2500,
      finalAmountInr: 2950,
      paymentStatus: "PAID",
      status: "ACTIVE",
    },
  });

  // Register Org B
  const emailB = `wa.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Org B Owner",
        email: emailB,
        phone: `+91 98820 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `WhatsApp Studio B ${runId}`,
        businessEmail: `ops.wab.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4900 1100",
        address: "Colaba",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Colaba", address: "Colaba, Mumbai", phone: "+91 98820 11001" },
    },
  });
  assert.equal(regB.status, 201);
  const bData = regB.body.data as { organization: { id: string }; branch: { id: string } };
  orgBId = bData.organization.id;
  await grantProPlanForTest(orgBId);
  orgBBranchId = bData.branch.id;
  const loginB = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailB, password: "StrongPassword1" },
  });
  orgBOwnerToken = (loginB.body.data as { accessToken: string }).accessToken;
  orgBMemberPhone = `+9197700${runId.slice(-5).padStart(5, "0")}`;
  const memberBRes = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgBOwnerToken,
    body: {
      branchId: orgBBranchId,
      fullName: "Mira Shah",
      phone: orgBMemberPhone,
      email: `mira.${runId}@example.com`,
      gender: "FEMALE",
    },
  });
  assert.equal(memberBRes.status, 201);
  orgBMemberId = (memberBRes.body.data as { id: string }).id;
});

after(async () => {
  setWhatsAppProviderAdapter(null);
  setQueueDispatcherAdapter(null);
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

test("Unit: AES-256-GCM credential encryption, Meta HMAC-SHA256 verification & exponential backoff", () => {
  const secret = "EAAGm0PX4ZCpsBA_real_secret_token_value_1234";
  const enc1 = encryptSecret(secret);
  const enc2 = encryptSecret(secret);
  assert.notEqual(enc1, secret);
  assert.notEqual(enc1, enc2); // unique IV per call
  assert.equal(decryptSecret(enc1), secret);
  assert.equal(decryptSecret(enc2), secret);
  assert.equal(maskSecret(secret).endsWith("1234"), true);
  assert.equal(maskSecret(secret).includes("EAAG"), false);

  const rawBody = Buffer.from('{"object":"whatsapp_business_account"}', "utf8");
  const validSig = computeMetaWebhookSignature(rawBody, TEST_META_APP_SECRET);
  assert.equal(verifyMetaWebhookSignature(rawBody, validSig, TEST_META_APP_SECRET), true);
  assert.equal(verifyMetaWebhookSignature(rawBody, "sha256=deadbeef", TEST_META_APP_SECRET), false);

  assert.equal(computeExponentialBackoffMs(1, 60000), 60000);
  assert.equal(computeExponentialBackoffMs(2, 60000), 120000);
  assert.equal(computeExponentialBackoffMs(3, 60000), 240000);
});

let approvedRenewalTplId = "";
let approvedRenewalTplBId = "";
let approvedBdayTplId = "";
let approvedFollowUpTplId = "";
let queuedMsgId = "";
let sentMetaMessageId = "";

test("WhatsApp Connection & Templates: encrypts tokens, redacts responses, validates approval status", async () => {
  const rawAccessToken = `EAAB_MOCK_META_TOKEN_${runId}`;

  // Trainer lacks whatsapp.connect -> 403
  const trForbidden = await apiRequest(server, "POST", "/api/v1/whatsapp/connect", {
    token: orgATrainerToken,
    body: { wabaId: WABA_ID_A, phoneNumberId: PHONE_NUMBER_ID_A, accessToken: rawAccessToken },
  });
  assert.equal(trForbidden.status, 403);

  // Connect WhatsApp Business account for Org A
  const connRes = await apiRequest(server, "POST", "/api/v1/whatsapp/connect", {
    token: orgAOwnerToken,
    body: {
      wabaId: WABA_ID_A,
      phoneNumberId: PHONE_NUMBER_ID_A,
      accessToken: rawAccessToken,
      tokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  assert.equal(connRes.status, 201);
  assert.equal(connRes.rawText.includes(rawAccessToken), false); // never exposed in API response

  // Verify DB row stores encrypted ciphertext, not plaintext
  const dbConn = await prisma.whatsAppConnection.findUniqueOrThrow({
    where: { organizationId: orgAId },
  });
  assert.notEqual(dbConn.encryptedAccessToken, rawAccessToken);
  assert.equal(decryptSecret(dbConn.encryptedAccessToken), rawAccessToken);

  const rawAccessTokenB = `EAAB_MOCK_META_TOKEN_B_${runId}`;
  const connBRes = await apiRequest(server, "POST", "/api/v1/whatsapp/connect", {
    token: orgBOwnerToken,
    body: {
      wabaId: WABA_ID_B,
      phoneNumberId: PHONE_NUMBER_ID_B,
      accessToken: rawAccessTokenB,
      tokenExpiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
    },
  });
  assert.equal(connBRes.status, 201);
  assert.equal(connBRes.rawText.includes(rawAccessTokenB), false);
  const dbConnB = await prisma.whatsAppConnection.findUniqueOrThrow({
    where: { organizationId: orgBId },
  });
  assert.notEqual(dbConnB.encryptedAccessToken, rawAccessTokenB);
  assert.equal(decryptSecret(dbConnB.encryptedAccessToken), rawAccessTokenB);

  // Get connection, test connection, list phone numbers
  const getConn = await apiRequest(server, "GET", "/api/v1/whatsapp/connection", { token: orgAOwnerToken });
  assert.equal(getConn.status, 200);
  assert.equal((getConn.body.data as { connected: boolean }).connected, true);
  assert.equal(getConn.rawText.includes(rawAccessToken), false);

  const testConn = await apiRequest(server, "POST", "/api/v1/whatsapp/test-connection", { token: orgAOwnerToken });
  assert.equal(testConn.status, 200);
  assert.equal((testConn.body.data as { ok: boolean }).ok, true);

  const numsRes = await apiRequest(server, "GET", "/api/v1/whatsapp/phone-numbers", { token: orgAOwnerToken });
  assert.equal(numsRes.status, 200);
  assert.equal((numsRes.body.data as { phoneNumbers: unknown[] }).phoneNumbers.length, 1);

  // Each organization sees only its own connection.
  const orgBConn = await apiRequest(server, "GET", "/api/v1/whatsapp/connection", { token: orgBOwnerToken });
  assert.equal((orgBConn.body.data as { connected: boolean }).connected, true);
  assert.equal(
    (orgBConn.body.data as { connection: { phoneNumberId: string } }).connection.phoneNumberId,
    PHONE_NUMBER_ID_B
  );

  // Seeded default templates must start as DRAFT (not auto-approved)
  const listBeforeSync = await apiRequest(server, "GET", "/api/v1/whatsapp/templates", { token: orgAOwnerToken });
  assert.equal(listBeforeSync.status, 200);
  const templatesBefore = listBeforeSync.body.data as Array<{ id: string; name: string; approvalStatus: string }>;
  assert.ok(templatesBefore.length >= 10);
  const draftRenewal = templatesBefore.find((t) => t.name === "gym_membership_renewal_reminder")!;
  assert.equal(draftRenewal.approvalStatus, "DRAFT");

  // Ensure transactional opt-in is recorded before testing DRAFT template rejection
  await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
    token: orgAOwnerToken,
    body: {
      memberId,
      transactionalStatus: "OPTED_IN",
      optInSource: "MEMBER_PORTAL",
    },
  });

  // Sending DRAFT template must fail (400) -> never bypass Meta approval
  const sendDraftFail = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: {
      memberId,
      messageType: "TEMPLATE",
      templateId: draftRenewal.id,
      templateParameters: ["Devika", "Gold", "Studio", "2026-12-20"],
    },
  });
  assert.equal(sendDraftFail.status, 400);

  // Sync template statuses from Meta provider -> updates approved templates
  const syncRes = await apiRequest(server, "POST", "/api/v1/whatsapp/templates/sync", { token: orgAOwnerToken });
  assert.equal(syncRes.status, 200);

  const listAfterSync = await apiRequest(server, "GET", "/api/v1/whatsapp/templates", { token: orgAOwnerToken });
  const templatesAfter = listAfterSync.body.data as Array<{ id: string; name: string; approvalStatus: string }>;
  approvedRenewalTplId = templatesAfter.find((t) => t.name === "gym_membership_renewal_reminder")!.id;
  approvedBdayTplId = templatesAfter.find((t) => t.name === "gym_birthday_greeting")!.id;
  approvedFollowUpTplId = templatesAfter.find((t) => t.name === "gym_lead_followup")!.id;
  assert.equal(
    templatesAfter.find((t) => t.id === approvedRenewalTplId)!.approvalStatus,
    "APPROVED"
  );

  const crossTenantTemplate = await apiRequest(
    server,
    "GET",
    `/api/v1/whatsapp/templates/${approvedRenewalTplId}`,
    { token: orgBOwnerToken }
  );
  assert.equal(crossTenantTemplate.status, 404);
  await apiRequest(server, "POST", "/api/v1/whatsapp/templates/sync", { token: orgBOwnerToken });
  const templatesB = await apiRequest(server, "GET", "/api/v1/whatsapp/templates", {
    token: orgBOwnerToken,
  });
  approvedRenewalTplBId = (
    templatesB.body.data as Array<{ id: string; name: string; approvalStatus: string }>
  ).find((template) => template.name === "gym_membership_renewal_reminder")!.id;
  await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
    token: orgBOwnerToken,
    body: {
      memberId: orgBMemberId,
      transactionalStatus: "OPTED_IN",
      promotionalStatus: "OPTED_IN",
      optInSource: "MEMBER_PORTAL",
    },
  });
});

test("WhatsApp Policy, Queueing, Retries & Delayed Scheduling: enforces consent, idempotency & backoff", async () => {
  // 1. MARKETING template blocked without promotional opt-in (403)
  const mktBlocked = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: {
      memberId,
      messageType: "TEMPLATE",
      templateId: approvedBdayTplId,
      templateParameters: ["Devika", "WhatsApp Studio A"],
    },
  });
  assert.equal(mktBlocked.status, 403);

  // Opt member in for promotional messages -> succeeds
  const consentRes = await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
    token: orgAOwnerToken,
    body: { memberId, promotionalStatus: "OPTED_IN", optInSource: "MEMBER_PORTAL" },
  });
  assert.equal(consentRes.status, 200);

  // 2. Free-form TEXT blocked outside 24h inbound window -> 400
  const textBlocked = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: { memberId, messageType: "TEXT", textBody: "Hello!" },
  });
  assert.equal(textBlocked.status, 400);

  // 3. Delayed scheduled UTILITY template send + idempotency key
  const scheduledAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const idemKey = `msg-idem-${runId}`;
  const sendScheduled = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: {
      memberId,
      messageType: "TEMPLATE",
      templateId: approvedRenewalTplId,
      templateParameters: ["Devika Rao", "Gold Plan", "Studio A", "2026-12-19"],
      scheduledFor: scheduledAt,
      idempotencyKey: idemKey,
    },
  });
  assert.equal(sendScheduled.status, 202);
  const sendData = sendScheduled.body.data as {
    message: { id: string; status: string };
    job: { jobRecordId: string; status: string };
  };
  queuedMsgId = sendData.message.id;
  assert.equal(sendData.message.status, "SCHEDULED");
  assert.equal(sendData.job.status, "DELAYED");

  // Replay with same idempotencyKey -> returns 200 without creating duplicate job
  const replayRes = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: {
      memberId,
      messageType: "TEMPLATE",
      templateId: approvedRenewalTplId,
      templateParameters: ["Devika Rao", "Gold Plan", "Studio A", "2026-12-19"],
      idempotencyKey: idemKey,
    },
  });
  assert.equal(replayRes.status, 200);
  assert.equal((replayRes.body.data as { idempotentReplay: boolean }).idempotentReplay, true);

  // 4. Simulate transient Meta failure + exponential backoff retry + eventual success
  shouldFailNextProviderSend = true;
  await assert.rejects(() => processWhatsAppDeliveryJob(queuedMsgId, sendData.job.jobRecordId));

  const retryJob = await prisma.backgroundJobRecord.findUniqueOrThrow({
    where: { id: sendData.job.jobRecordId },
  });
  assert.equal(retryJob.status, "RETRYING");
  assert.ok(retryJob.nextRetryAt && retryJob.nextRetryAt.getTime() > Date.now());

  const retryDeliver = await processWhatsAppDeliveryJob(queuedMsgId, sendData.job.jobRecordId);
  assert.equal(retryDeliver.status, "SENT");
  assert.ok(retryDeliver.metaMessageId);
  sentMetaMessageId = retryDeliver.metaMessageId!;
});

test("WhatsApp campaigns: both gyms send from separate WABAs and cannot read each other's data", async () => {
  const campaignAResponse = await apiRequest(server, "POST", "/api/v1/whatsapp/campaigns", {
    token: orgAOwnerToken,
    body: {
      name: "Gym A renewals",
      templateId: approvedRenewalTplId,
      audienceType: "SELECTED_MEMBERS",
      memberIds: [memberId],
      idempotencyKey: `campaign-a-${runId}`,
    },
  });
  assert.equal(campaignAResponse.status, 202);
  const campaignAId = (campaignAResponse.body.data as { campaign: { id: string } }).campaign.id;
  const campaignAMessage = await prisma.whatsAppMessage.findFirstOrThrow({
    where: { organizationId: orgAId, campaignId: campaignAId },
  });
  await processWhatsAppDeliveryJob(campaignAMessage.id);
  assert.equal(sentPhoneNumberIds.at(-1), PHONE_NUMBER_ID_A);

  const campaignBResponse = await apiRequest(server, "POST", "/api/v1/whatsapp/campaigns", {
    token: orgBOwnerToken,
    body: {
      name: "Gym B renewals",
      templateId: approvedRenewalTplBId,
      audienceType: "SELECTED_MEMBERS",
      memberIds: [orgBMemberId],
      idempotencyKey: `campaign-b-${runId}`,
    },
  });
  assert.equal(campaignBResponse.status, 202);
  const campaignBId = (campaignBResponse.body.data as { campaign: { id: string } }).campaign.id;
  const campaignBMessage = await prisma.whatsAppMessage.findFirstOrThrow({
    where: { organizationId: orgBId, campaignId: campaignBId },
  });
  await processWhatsAppDeliveryJob(campaignBMessage.id);
  assert.equal(sentPhoneNumberIds.at(-1), PHONE_NUMBER_ID_B);

  const listA = await apiRequest(server, "GET", "/api/v1/whatsapp/campaigns", {
    token: orgAOwnerToken,
  });
  const listB = await apiRequest(server, "GET", "/api/v1/whatsapp/campaigns", {
    token: orgBOwnerToken,
  });
  assert.equal(
    (listA.body.data as { items: Array<{ id: string }> }).items.some((item) => item.id === campaignBId),
    false
  );
  assert.equal(
    (listB.body.data as { items: Array<{ id: string }> }).items.some((item) => item.id === campaignAId),
    false
  );

  const crossTenantMessage = await apiRequest(
    server,
    "GET",
    `/api/v1/whatsapp/messages/${campaignBMessage.id}`,
    { token: orgAOwnerToken }
  );
  assert.equal(crossTenantMessage.status, 404);
  const crossTenantMemberSend = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgBOwnerToken,
    body: {
      memberId,
      templateId: approvedRenewalTplBId,
      messageType: "TEMPLATE",
    },
  });
  assert.equal(crossTenantMemberSend.status, 404);

  const webhookPayload = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: WABA_ID_B,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: PHONE_NUMBER_ID_B },
              statuses: [{ id: campaignBMessage.metaMessageId, status: "delivered" }],
            },
          },
        ],
      },
    ],
  });
  const webhookSignature = computeMetaWebhookSignature(
    Buffer.from(webhookPayload, "utf8"),
    TEST_META_APP_SECRET
  );
  const webhookRes = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: webhookPayload,
    headers: {
      "x-hub-signature-256": webhookSignature,
      "Content-Type": "application/json",
    },
  });
  assert.equal(webhookRes.status, 200);
  const eventId = (webhookRes.body.data as { eventId: string }).eventId;
  const tenantEvent = await prisma.whatsAppWebhookEvent.findUniqueOrThrow({ where: { id: eventId } });
  assert.equal(tenantEvent.organizationId, orgBId);
  const serializedEvent = JSON.stringify(tenantEvent.payloadJson);
  assert.ok(serializedEvent.includes(PHONE_NUMBER_ID_B));
  assert.equal(serializedEvent.includes(orgBMemberPhone), false);
  assert.equal(serializedEvent.includes("renewal"), false);
});

test("WhatsApp Webhooks: challenge, signature validation, status updates, idempotency & STOP opt-out", async () => {
  // Challenge check
  const chOk = await apiRequest(
    server,
    "GET",
    `/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=${TEST_VERIFY_TOKEN}&hub.challenge=CHALLENGE_999`
  );
  assert.equal(chOk.status, 200);
  assert.equal(chOk.rawText, "CHALLENGE_999");

  const chBad = await apiRequest(
    server,
    "GET",
    "/api/v1/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=CHALLENGE_999"
  );
  assert.equal(chBad.status, 403);

  // Valid READ status webhook payload
  const statusPayloadStr = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: WABA_ID_A,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: PHONE_NUMBER_ID_A },
              statuses: [{ id: sentMetaMessageId, status: "read" }],
            },
          },
        ],
      },
    ],
  });

  // Bad signature -> 401
  const badSigRes = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: statusPayloadStr,
    headers: { "x-hub-signature-256": "sha256=invalid", "Content-Type": "application/json" },
  });
  assert.equal(badSigRes.status, 401);

  // Valid signature -> processes READ status
  const goodSig = computeMetaWebhookSignature(Buffer.from(statusPayloadStr, "utf8"), TEST_META_APP_SECRET);
  const okWebhook = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: statusPayloadStr,
    headers: { "x-hub-signature-256": goodSig, "Content-Type": "application/json" },
  });
  assert.equal(okWebhook.status, 200);
  assert.equal((okWebhook.body.data as { deduplicated: boolean }).deduplicated, false);

  const msgAfterWebhook = await apiRequest(server, "GET", `/api/v1/whatsapp/messages/${queuedMsgId}`, {
    token: orgAOwnerToken,
  });
  assert.equal((msgAfterWebhook.body.data as { status: string }).status, "READ");

  // Replaying exact same webhook event -> deduplicated = true
  const replayWebhook = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: statusPayloadStr,
    headers: { "x-hub-signature-256": goodSig, "Content-Type": "application/json" },
  });
  assert.equal(replayWebhook.status, 200);
  assert.equal((replayWebhook.body.data as { deduplicated: boolean }).deduplicated, true);

  // Inbound "HI" message opens 24h customer window -> TEXT send succeeds
  const inboundHelloStr = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: WABA_ID_A,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: PHONE_NUMBER_ID_A },
              messages: [
                {
                  id: `wamid.in_hello_${runId}`,
                  from: memberPhone.replace("+", ""),
                  text: { body: "Hi, what are morning batch timings?" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const sigHello = computeMetaWebhookSignature(Buffer.from(inboundHelloStr, "utf8"), TEST_META_APP_SECRET);
  const resHello = await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: inboundHelloStr,
    headers: { "x-hub-signature-256": sigHello, "Content-Type": "application/json" },
  });
  assert.equal(resHello.status, 200);

  const textNowAllowed = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: { memberId, messageType: "TEXT", textBody: "Morning batch starts at 6:00 AM!" },
  });
  assert.equal(textNowAllowed.status, 202);

  // Inbound "STOP" sets opt-out -> future sends blocked with 403
  const inboundStopStr = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        id: WABA_ID_A,
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: PHONE_NUMBER_ID_A },
              messages: [
                {
                  id: `wamid.in_stop_${runId}`,
                  from: memberPhone.replace("+", ""),
                  text: { body: "STOP" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const sigStop = computeMetaWebhookSignature(Buffer.from(inboundStopStr, "utf8"), TEST_META_APP_SECRET);
  await apiRequest(server, "POST", "/api/v1/webhooks/whatsapp", {
    rawBody: inboundStopStr,
    headers: { "x-hub-signature-256": sigStop, "Content-Type": "application/json" },
  });

  const blockedAfterStop = await apiRequest(server, "POST", "/api/v1/whatsapp/messages/send", {
    token: orgAOwnerToken,
    body: {
      memberId,
      messageType: "TEMPLATE",
      templateId: approvedRenewalTplId,
      templateParameters: ["Devika", "Gold", "Studio", "2026-12-19"],
    },
  });
  assert.equal(blockedAfterStop.status, 403);

  // Re-opt-in member for subsequent renewal sweep test
  await apiRequest(server, "POST", "/api/v1/whatsapp/consent", {
    token: orgAOwnerToken,
    body: { memberId, optedOut: false, transactionalStatus: "OPTED_IN" },
  });
});

test("Automations Engine: rules, activation guard, expiry sweeps, delayed CRM lead automation, skip on convert & dashboard", async () => {
  // Cannot activate automation with unapproved DRAFT template
  const draftTemplates = await prisma.whatsAppTemplate.findMany({
    where: { organizationId: orgAId, approvalStatus: "DRAFT" },
    take: 1,
  });
  const badAuto = await apiRequest(server, "POST", "/api/v1/automations", {
    token: orgAOwnerToken,
    body: {
      name: "Invalid Immediate Draft Rule",
      triggerEvent: "MEMBER_CREATED",
      templateId: draftTemplates[0]!.id,
      activateImmediately: true,
    },
  });
  assert.equal(badAuto.status, 400);

  // Create MEMBERSHIP_EXPIRING (7-day reminder) & activate
  const renewalRuleRes = await apiRequest(server, "POST", "/api/v1/automations", {
    token: orgAOwnerToken,
    body: {
      name: "7-Day Renewal Reminder",
      triggerEvent: "MEMBERSHIP_EXPIRING",
      targetAudience: "MEMBERS",
      triggerOffsetDays: 7,
      templateId: approvedRenewalTplId,
      delayMinutes: 0,
    },
  });
  assert.equal(renewalRuleRes.status, 201);
  const renewalRuleId = (renewalRuleRes.body.data as { id: string }).id;

  const actRenewal = await apiRequest(server, "POST", `/api/v1/automations/${renewalRuleId}/activate`, {
    token: orgAOwnerToken,
  });
  assert.equal(actRenewal.status, 200);
  assert.equal((actRenewal.body.data as { status: string }).status, "ACTIVE");

  // Run renewal sweep -> queues 1 execution; second run deduplicates cleanly (0 new)
  const sweep1 = await apiRequest(server, "POST", "/api/v1/automations/run-sweep", {
    token: orgAOwnerToken,
    body: { sweepType: "MEMBERSHIP_EXPIRY" },
  });
  assert.equal(sweep1.status, 200);
  assert.equal((sweep1.body.data as { queuedExecutions: number }).queuedExecutions, 1);

  const sweep2 = await apiRequest(server, "POST", "/api/v1/automations/run-sweep", {
    token: orgAOwnerToken,
    body: { sweepType: "MEMBERSHIP_EXPIRY" },
  });
  assert.equal((sweep2.body.data as { queuedExecutions: number }).queuedExecutions, 0);

  // Process the renewal execution -> sends WhatsApp message & increments executionCount
  const execRow = await prisma.automationExecution.findFirstOrThrow({
    where: { organizationId: orgAId, automationId: renewalRuleId },
  });
  const execResult = await processAutomationExecutionJob(execRow.id, undefined, {
    deliverImmediately: true,
  });
  assert.equal(execResult.status, "COMPLETED");

  // Pause & delete check + Create LEAD_CREATED automation (15-min delayed follow-up)
  const leadAutoRes = await apiRequest(server, "POST", "/api/v1/automations", {
    token: orgAOwnerToken,
    body: {
      name: "15-Min New Lead Follow-Up",
      triggerEvent: "LEAD_CREATED",
      targetAudience: "LEADS",
      templateId: approvedFollowUpTplId,
      delayMinutes: 15,
      activateImmediately: true,
    },
  });
  assert.equal(leadAutoRes.status, 201);
  const leadAutoId = (leadAutoRes.body.data as { id: string }).id;

  // Create Lead in CRM -> automatically schedules delayed job (delayMs = 15 * 60 * 1000)
  const leadPhone = `+9198899${runId.slice(-5).padStart(5, "0")}`;
  const leadCreate = await apiRequest(server, "POST", "/api/v1/leads", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Kabir Malhotra",
      phone: leadPhone,
      source: "WEBSITE",
      priority: "HIGH",
    },
  });
  assert.equal(leadCreate.status, 201);
  const createdLeadId = (leadCreate.body.data as { id: string }).id;

  const leadExec = await prisma.automationExecution.findFirstOrThrow({
    where: { organizationId: orgAId, automationId: leadAutoId, leadId: createdLeadId },
  });
  assert.equal(leadExec.status, "SCHEDULED");
  const delayedJob = enqueuedJobs.find(
    (j) => (j.input.payload as { executionId?: string }).executionId === leadExec.id
  );
  assert.ok(delayedJob && delayedJob.input.delayMs === 15 * 60 * 1000);

  // Convert Lead BEFORE delayed job executes -> job skips sending message cleanly
  const convRes = await apiRequest(server, "POST", `/api/v1/leads/${createdLeadId}/convert`, {
    token: orgAOwnerToken,
    body: {},
  });
  assert.equal(convRes.status, 201);

  const skippedResult = await processAutomationExecutionJob(leadExec.id, delayedJob.result.jobRecordId);
  assert.equal(skippedResult.status, "SKIPPED");

  // Logs & Dashboard & Pause
  const logsRes = await apiRequest(server, "GET", `/api/v1/automations/${renewalRuleId}/logs`, {
    token: orgAOwnerToken,
  });
  assert.equal(logsRes.status, 200);
  assert.ok((logsRes.body.data as unknown[]).length >= 3);

  const pauseRes = await apiRequest(server, "POST", `/api/v1/automations/${renewalRuleId}/pause`, {
    token: orgAOwnerToken,
  });
  assert.equal(pauseRes.status, 200);
  assert.equal((pauseRes.body.data as { status: string }).status, "PAUSED");

  const dashRes = await apiRequest(server, "GET", "/api/v1/automations/dashboard", {
    token: orgAOwnerToken,
  });
  assert.equal(dashRes.status, 200);
  const dash = dashRes.body.data as {
    totalActiveAutomations: number;
    messagesSentToday: number;
    readMessages: number;
    automationPerformance: unknown[];
  };
  assert.equal(dash.totalActiveAutomations, 1);
  assert.ok(dash.messagesSentToday >= 2);
  assert.ok(dash.readMessages >= 1);

  // Cross-org isolation: Org B gets 404 for Org A's automation
  const orgB404 = await apiRequest(server, "GET", `/api/v1/automations/${renewalRuleId}`, {
    token: orgBOwnerToken,
  });
  assert.equal(orgB404.status, 404);
});
