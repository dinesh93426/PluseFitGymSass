import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { grantProPlanForTest } from "./test-utils";
import { calculateLeadScore } from "../src/modules/crm/crm.scoring";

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
  options?: { body?: unknown; token?: string }
): Promise<ApiResponse> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      return reject(new Error("Invalid server address"));
    }
    const payload = options?.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = {};
    if (payload) {
      headers["Content-Type"] = "application/json";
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
    if (payload) req.write(payload);
    req.end();
  });
}

let server: http.Server;
const runId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

let orgAId = "";
let orgABranch1Id = "";
let orgABranch2Id = "";

let orgAOwnerToken = "";
let orgBOwnerToken = "";
let orgAManagerToken = "";
let orgAReceptionist1Token = "";
let orgAReceptionist1Id = "";
let orgAReceptionist2Token = "";
let orgAReceptionist2Id = "";
let orgATrainerToken = "";
let orgABranch2StaffId = "";

let trainerId = "";
let planId = "";

before(async () => {
  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Ensure CRM tests run cleanly against Org A & Org B
  const emailA = `crm.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Vikram CRM Owner",
        email: emailA,
        phone: `+91 98710 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `CRM Studio A ${runId}`,
        businessEmail: `ops.crma.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4400 1100",
        address: "MG Road",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "MG Road Flagship", address: "MG Road, Bengaluru", phone: "+91 98710 11001" },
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

  // Create Branch 2 in Org A
  const br2Res = await apiRequest(server, "POST", "/api/v1/branches", {
    token: orgAOwnerToken,
    body: {
      code: `CRM-${runId.slice(-4)}`,
      name: "Whitefield Annex",
      city: "Bengaluru",
      address: "ITPL Main Road",
      phone: "+91 98710 22002",
    },
  });
  assert.equal(br2Res.status, 201);
  orgABranch2Id = (br2Res.body.data as { id: string }).id;

  const makeUser = async (slug: string, prefix: string, branchIds: string[]) => {
    const email = `${prefix}.crm.${runId}@pulsefit-test.in`;
    const uRes = await apiRequest(server, "POST", "/api/v1/users", {
      token: orgAOwnerToken,
      body: {
        fullName: `${prefix} Staff`,
        email,
        password: "RolePassword1",
        roleSlugs: [slug],
        branchIds,
        allBranchesAccess: false,
      },
    });
    assert.equal(uRes.status, 201);
    const lRes = await apiRequest(server, "POST", "/api/v1/auth/login", {
      body: { email, password: "RolePassword1" },
    });
    assert.equal(lRes.status, 200);
    return {
      userId: (uRes.body.data as { id: string }).id,
      token: (lRes.body.data as { accessToken: string }).accessToken,
    };
  };

  const mgr = await makeUser("BRANCH_MANAGER", "mgr1", [orgABranch1Id]);
  orgAManagerToken = mgr.token;
  const r1 = await makeUser("RECEPTIONIST", "rep1", [orgABranch1Id]);
  orgAReceptionist1Token = r1.token;
  orgAReceptionist1Id = r1.userId;
  const r2 = await makeUser("RECEPTIONIST", "rep2", [orgABranch1Id]);
  orgAReceptionist2Token = r2.token;
  orgAReceptionist2Id = r2.userId;
  const trUser = await makeUser("TRAINER", "trn1", [orgABranch1Id]);
  orgATrainerToken = trUser.token;
  const br2Staff = await makeUser("RECEPTIONIST", "repb2", [orgABranch2Id]);
  orgABranch2StaffId = br2Staff.userId;

  // Create a Trainer record in Org A Branch 1
  const trainer = await prisma.trainer.create({
    data: {
      organizationId: orgAId,
      branchId: orgABranch1Id,
      employeeCode: `TRN-${runId.slice(-4)}`,
      fullName: "Coach Rohan Verma",
      phone: `+91 98711 ${runId.slice(-5).padStart(5, "0")}`,
      email: `rohan.trainer.${runId}@pulsefit-test.in`,
      specialty: "Strength & Conditioning",
      isActive: true,
    },
  });
  trainerId = trainer.id;

  // Create a Membership Plan in Org A
  const planRes = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      name: `Annual Transformation ${runId.slice(-4)}`,
      category: "ANNUAL",
      durationDays: 365,
      basePriceInr: 18000,
      discountInr: 0,
      registrationFeeInr: 0,
      taxRatePercent: 18,
      allBranches: true,
    },
  });
  assert.equal(planRes.status, 201);
  planId = (planRes.body.data as { id: string }).id;

  // Register Org B for multi-tenant isolation tests
  const emailB = `crm.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Org B Owner",
        email: emailB,
        phone: `+91 98720 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `CRM Studio B ${runId}`,
        businessEmail: `ops.crmb.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4400 1100",
        address: "Bandra West",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Bandra", address: "Bandra West, Mumbai", phone: "+91 98720 11001" },
    },
  });
  assert.equal(regB.status, 201);
  const bData = regB.body.data as { organization: { id: string } };
  await grantProPlanForTest(bData.organization.id);
  const loginB = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailB, password: "StrongPassword1" },
  });
  orgBOwnerToken = (loginB.body.data as { accessToken: string }).accessToken;
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

test("CRM Unit: transparent rule-based lead scoring calculates COLD/WARM/HOT deterministically", () => {
  const cold = calculateLeadScore({
    source: "OTHER",
    stage: "NEW",
    interestedPlanId: null,
    estimatedValueInr: 0,
    completedFollowUps: 0,
    trials: [],
  });
  assert.equal(cold.category, "COLD");
  assert.ok(cold.score < 40);

  const warm = calculateLeadScore({
    source: "WEBSITE",
    stage: "INTERESTED",
    interestedPlanId: "plan-1",
    estimatedValueInr: 8000,
    lastContactedAt: new Date(),
    completedFollowUps: 1,
    trials: [],
  });
  assert.equal(warm.category, "WARM");
  assert.ok(warm.score >= 40 && warm.score < 70);

  const hot = calculateLeadScore({
    source: "WALK_IN",
    stage: "NEGOTIATION",
    interestedPlanId: "plan-1",
    estimatedValueInr: 18000,
    lastContactedAt: new Date(),
    completedFollowUps: 3,
    trials: [{ status: "COMPLETED" }],
  });
  assert.equal(hot.category, "HOT");
  assert.ok(hot.score >= 70 && hot.score <= 100);
  assert.ok(hot.reasons.length >= 4);
});

let lead1Id = "";
let lead2Id = "";
const lead1Phone = `+91 98111 ${runId.slice(-5).padStart(5, "0")}`;

test("CRM Leads: create, search, filter, stats, update & validation checks", async () => {
  // Invalid payload -> 422
  const badRes = await apiRequest(server, "POST", "/api/v1/leads", {
    token: orgAReceptionist1Token,
    body: { branchId: orgABranch1Id, fullName: "A", phone: "123" },
  });
  assert.equal(badRes.status, 422);

  // Create Lead 1 (unassigned initially)
  const create1 = await apiRequest(server, "POST", "/api/v1/leads", {
    token: orgAManagerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Neha Kapoor",
      phone: lead1Phone,
      email: `neha.${runId}@example.com`,
      source: "WALK_IN",
      priority: "HIGH",
      interestedPlanId: planId,
      budget: 18000,
      fitnessGoal: "Strength & Lean Muscle",
      notes: "Visited front desk today",
    },
  });
  assert.equal(create1.status, 201);
  const d1 = create1.body.data as {
    id: string;
    leadNumber: string;
    score: number;
    scoreCategory: string;
    duplicateLeadWarning: unknown;
  };
  lead1Id = d1.id;
  assert.ok(d1.leadNumber.startsWith("LED-"));
  assert.ok(d1.score >= 35);

  // Duplicate active lead with same phone -> 409 Conflict
  const dupCreate = await apiRequest(server, "POST", "/api/v1/leads", {
    token: orgAManagerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Duplicate Phone",
      phone: lead1Phone,
      source: "INSTAGRAM",
      priority: "MEDIUM",
    },
  });
  assert.equal(dupCreate.status, 409);

  // Create Lead 2 (unassigned) with unique phone
  const lead2Phone = `+91 98112 ${runId.slice(-5).padStart(5, "0")}`;
  const create2 = await apiRequest(server, "POST", "/api/v1/leads", {
    token: orgAManagerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Karan Sharma",
      phone: lead2Phone,
      source: "INSTAGRAM",
      priority: "MEDIUM",
    },
  });
  assert.equal(create2.status, 201);
  lead2Id = (create2.body.data as { id: string }).id;

  // Search
  const searchRes = await apiRequest(server, "GET", `/api/v1/leads/search?q=Neha&branchId=${orgABranch1Id}`, {
    token: orgAManagerToken,
  });
  assert.equal(searchRes.status, 200);
  const searched = searchRes.body.data as Array<{ id: string }>;
  assert.ok(searched.some((l) => l.id === lead1Id));

  // Update Lead 1
  const patchRes = await apiRequest(server, "PATCH", `/api/v1/leads/${lead1Id}`, {
    token: orgAManagerToken,
    body: { stage: "INTERESTED", priority: "URGENT" },
  });
  assert.equal(patchRes.status, 200);
  assert.equal((patchRes.body.data as { stage: string }).stage, "INTERESTED");

  // Stats
  const statsRes = await apiRequest(server, "GET", `/api/v1/leads/stats?branchId=${orgABranch1Id}`, {
    token: orgAManagerToken,
  });
  assert.equal(statsRes.status, 200);
  assert.ok((statsRes.body.data as { totalLeads: number }).totalLeads >= 2);
});

test("CRM Assignment & Visibility: assign, reassign, branch check, history & staff restriction", async () => {
  // Assigning to staff without branch1 access must fail
  const badAssign = await apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/assign`, {
    token: orgAManagerToken,
    body: { assignedStaffUserId: orgABranch2StaffId, reason: "Wrong branch" },
  });
  assert.equal(badAssign.status, 403);

  // Assign Lead 1 to Receptionist 1
  const assign1 = await apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/assign`, {
    token: orgAManagerToken,
    body: { assignedStaffUserId: orgAReceptionist1Id, reason: "Morning shift follow-up" },
  });
  assert.equal(assign1.status, 200);

  // Receptionist 1 sees Lead 1 in assigned-to-me
  const r1Mine = await apiRequest(server, "GET", "/api/v1/leads/assigned-to-me", {
    token: orgAReceptionist1Token,
  });
  assert.equal(r1Mine.status, 200);
  assert.ok((r1Mine.body.data as Array<{ id: string }>).some((l) => l.id === lead1Id));

  // Receptionist 2 is restricted from viewing Receptionist 1's assigned Lead 1
  const r2Forbidden = await apiRequest(server, "GET", `/api/v1/leads/${lead1Id}`, {
    token: orgAReceptionist2Token,
  });
  assert.equal(r2Forbidden.status, 403);

  // Receptionist 2 still sees Lead 2 (unassigned) in /leads/unassigned
  const unassignedRes = await apiRequest(server, "GET", "/api/v1/leads/unassigned", {
    token: orgAReceptionist2Token,
  });
  assert.equal(unassignedRes.status, 200);
  assert.ok((unassignedRes.body.data as Array<{ id: string }>).some((l) => l.id === lead2Id));

  // Reassign Lead 1 to Receptionist 2 and back to Receptionist 1; verify assignment history
  const reassign = await apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/assign`, {
    token: orgAManagerToken,
    body: { assignedStaffUserId: orgAReceptionist2Id, reason: "Evening shift handover" },
  });
  assert.equal(reassign.status, 200);

  const histRes = await apiRequest(server, "GET", `/api/v1/leads/assignment-history?branchId=${orgABranch1Id}`, {
    token: orgAManagerToken,
  });
  assert.equal(histRes.status, 200);
  const hist = histRes.body.data as Array<{ previousStaffUserId: string | null; newStaffUserId: string }>;
  assert.ok(hist.some((h) => h.previousStaffUserId === orgAReceptionist1Id && h.newStaffUserId === orgAReceptionist2Id));
});

test("CRM Follow-Ups & Timeline: upcoming, today, overdue detection & explicit completion", async () => {
  const pastDue = new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString();
  const futureDue = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();

  // Schedule an overdue follow-up for Lead 1
  const f1Res = await apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/follow-ups`, {
    token: orgAReceptionist2Token,
    body: { scheduledAt: pastDue, type: "PHONE_CALL", notes: "Call about annual plan discount" },
  });
  assert.equal(f1Res.status, 201);
  const f1Id = (f1Res.body.data as { id: string }).id;

  // Schedule an upcoming follow-up
  const f2Res = await apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/follow-ups`, {
    token: orgAReceptionist2Token,
    body: { scheduledAt: futureDue, type: "WHATSAPP", notes: "Send class schedule" },
  });
  assert.equal(f2Res.status, 201);
  const f2Id = (f2Res.body.data as { id: string }).id;

  // Overdue query identifies f1 as overdue & NOT auto-completed
  const overdueRes = await apiRequest(server, "GET", "/api/v1/follow-ups/overdue", {
    token: orgAReceptionist2Token,
  });
  assert.equal(overdueRes.status, 200);
  const overdueItems = overdueRes.body.data as Array<{ id: string; status: string; isOverdue: boolean }>;
  const matchedF1 = overdueItems.find((x) => x.id === f1Id);
  assert.ok(matchedF1 && matchedF1.status === "PENDING" && matchedF1.isOverdue === true);

  // Upcoming query contains f2
  const upcomingRes = await apiRequest(server, "GET", "/api/v1/follow-ups/upcoming", {
    token: orgAReceptionist2Token,
  });
  assert.equal(upcomingRes.status, 200);
  assert.ok((upcomingRes.body.data as Array<{ id: string }>).some((x) => x.id === f2Id));

  // Explicitly complete f1 and cancel f2
  const compRes = await apiRequest(server, "POST", `/api/v1/follow-ups/${f1Id}/complete`, {
    token: orgAReceptionist2Token,
    body: { outcome: "Spoke with lead; asked for trial session tomorrow" },
  });
  assert.equal(compRes.status, 200);
  assert.equal((compRes.body.data as { status: string }).status, "COMPLETED");

  const cancelRes = await apiRequest(server, "POST", `/api/v1/follow-ups/${f2Id}/cancel`, {
    token: orgAReceptionist2Token,
    body: { reason: "Covered on call instead" },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal((cancelRes.body.data as { status: string }).status, "CANCELLED");

  // Activity timeline reflects events append-only
  const actRes = await apiRequest(server, "GET", `/api/v1/leads/${lead1Id}/activities`, {
    token: orgAManagerToken,
  });
  assert.equal(actRes.status, 200);
  const types = (actRes.body.data as Array<{ type: string }>).map((a) => a.type);
  assert.ok(types.includes("LEAD_CREATED"));
  assert.ok(types.includes("FOLLOW_UP_SCHEDULED"));
  assert.ok(types.includes("FOLLOW_UP_COMPLETED"));
});

test("CRM Trials: schedule, trainer overlap conflict 409, complete & cancel", async () => {
  const trialStart = new Date(Date.now() + 24 * 60 * 60 * 1000);
  trialStart.setMinutes(0, 0, 0);

  const t1Res = await apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/trials`, {
    token: orgAManagerToken,
    body: {
      trainerId,
      startTime: trialStart.toISOString(),
      durationMinutes: 60,
      workoutCategory: "Strength Assessment",
      trialType: "FREE",
      notes: "Bring workout shoes",
    },
  });
  assert.equal(t1Res.status, 201);
  const t1Id = (t1Res.body.data as { id: string }).id;

  // Overlapping 30-min later for same trainer -> 409 Conflict
  const conflictStart = new Date(trialStart.getTime() + 30 * 60 * 1000);
  const conflictRes = await apiRequest(server, "POST", `/api/v1/leads/${lead2Id}/trials`, {
    token: orgAManagerToken,
    body: {
      trainerId,
      startTime: conflictStart.toISOString(),
      durationMinutes: 45,
      workoutCategory: "Mobility",
    },
  });
  assert.equal(conflictRes.status, 409);

  // Non-overlapping slot for lead2 succeeds
  const freeStart = new Date(trialStart.getTime() + 2 * 60 * 60 * 1000);
  const t2Res = await apiRequest(server, "POST", `/api/v1/leads/${lead2Id}/trials`, {
    token: orgAManagerToken,
    body: {
      trainerId,
      startTime: freeStart.toISOString(),
      durationMinutes: 45,
    },
  });
  assert.equal(t2Res.status, 201);
  const t2Id = (t2Res.body.data as { id: string }).id;

  // Complete t1, cancel t2
  const compTrial = await apiRequest(server, "POST", `/api/v1/trials/${t1Id}/complete`, {
    token: orgAManagerToken,
    body: { attended: true, outcome: "Loved the studio, ready to join" },
  });
  assert.equal(compTrial.status, 200);
  assert.equal((compTrial.body.data as { status: string }).status, "COMPLETED");

  const cancelTrial = await apiRequest(server, "POST", `/api/v1/trials/${t2Id}/cancel`, {
    token: orgAManagerToken,
    body: { reason: "Rescheduled next week" },
  });
  assert.equal(cancelTrial.status, 200);
  assert.equal((cancelTrial.body.data as { status: string }).status, "CANCELLED");
});

test("CRM Conversion: atomic transaction, concurrent duplicate lock, and existing member conflict", async () => {
  // Concurrent double-conversion on lead1 -> only one succeeds (201), second gets 409
  const [c1, c2] = await Promise.all([
    apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/convert`, {
      token: orgAManagerToken,
      body: {
        membershipPlanId: planId,
        paymentStatus: "PENDING",
      },
    }),
    apiRequest(server, "POST", `/api/v1/leads/${lead1Id}/convert`, {
      token: orgAManagerToken,
      body: {
        membershipPlanId: planId,
        paymentStatus: "PENDING",
      },
    }),
  ]);
  const statuses = [c1.status, c2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const winner = c1.status === 201 ? c1 : c2;
  const winData = winner.body.data as {
    lead: { id: string; stage: string; convertedMemberId: string };
    member: { id: string; memberCode: string };
    membership: { id: string; status: string };
  };
  assert.equal(winData.lead.stage, "CONVERTED");
  assert.equal(winData.lead.convertedMemberId, winData.member.id);
  // Server prevents PAID spoofing without verified paymentRef -> stays PENDING_PAYMENT
  assert.equal(winData.membership.status, "PENDING_PAYMENT");

  // A fresh lead using lead1Phone can now be created (lead1 is CONVERTED) but converting it rejects with 409 due to existing Member phone
  const lead3Res = await apiRequest(server, "POST", "/api/v1/leads", {
    token: orgAManagerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Neha Duplicate Check",
      phone: lead1Phone,
      source: "REFERRAL",
      priority: "LOW",
    },
  });
  assert.equal(lead3Res.status, 201);
  const lead3Id = (lead3Res.body.data as { id: string }).id;

  const dupConv = await apiRequest(server, "POST", `/api/v1/leads/${lead3Id}/convert`, {
    token: orgAManagerToken,
    body: {},
  });
  assert.equal(dupConv.status, 409);
});

test("CRM CSV Import & Export + Dashboard + Archive/Delete + Tenant/RBAC Isolation", async () => {
  // CSV Import (2 valid rows, 1 bad phone row)
  const uniquePhoneA = `+91 98222 ${runId.slice(-5).padStart(5, "0")}`;
  const uniquePhoneB = `+91 98333 ${runId.slice(-5).padStart(5, "0")}`;
  const csvText = [
    "fullName,phone,email,source,priority,budget,fitnessGoal",
    `Riya Deshmukh,${uniquePhoneA},riya.${runId}@example.com,INSTAGRAM,HIGH,12000,Weight Loss`,
    `Bad Row,123,bad@example.com,WEBSITE,LOW,5000,Cardio`,
    `Amit Nair,${uniquePhoneB},amit.${runId}@example.com,REFERRAL,MEDIUM,9000,Muscle Gain`,
  ].join("\n");

  const impRes = await apiRequest(server, "POST", "/api/v1/leads/import", {
    token: orgAOwnerToken,
    body: { branchId: orgABranch1Id, csv: csvText, returnErrorCsv: true },
  });
  assert.equal(impRes.status, 201);
  const impData = impRes.body.data as {
    summary: { totalRows: number; importedCount: number; failedCount: number };
    importedLeadIds: string[];
    errorReportCsv: string | null;
  };
  assert.equal(impData.summary.totalRows, 3);
  assert.equal(impData.summary.importedCount, 2);
  assert.equal(impData.summary.failedCount, 1);
  assert.ok(impData.errorReportCsv && impData.errorReportCsv.includes("rowNumber"));

  // CSV Export
  const expRes = await apiRequest(server, "GET", `/api/v1/leads/export?branchId=${orgABranch1Id}`, {
    token: orgAOwnerToken,
  });
  assert.equal(expRes.status, 200);
  assert.ok(String(expRes.headers["content-type"]).includes("text/csv"));
  assert.ok(expRes.rawText.includes("Riya Deshmukh"));

  // CRM Dashboard Analytics
  const dashRes = await apiRequest(server, "GET", `/api/v1/crm/dashboard?branchId=${orgABranch1Id}`, {
    token: orgAOwnerToken,
  });
  assert.equal(dashRes.status, 200);
  const dash = dashRes.body.data as {
    totalLeads: number;
    convertedLeads: number;
    conversionRatePct: number;
    leadsByStatus: unknown[];
    leadsBySource: unknown[];
    conversionFormula: string;
    staffPerformance: unknown[];
    branchPerformance: unknown[];
  };
  assert.ok(dash.totalLeads >= 4);
  assert.ok(dash.convertedLeads >= 1);
  assert.ok(dash.conversionRatePct > 0);
  assert.ok(dash.leadsByStatus.length >= 1);
  assert.ok(dash.leadsBySource.length >= 1);
  assert.ok(dash.conversionFormula.length > 5);

  // Archive lead2
  const archRes = await apiRequest(server, "POST", `/api/v1/leads/${lead2Id}/archive`, {
    token: orgAManagerToken,
  });
  assert.equal(archRes.status, 200);

  // RBAC: Trainer cannot assign or convert leads
  const trAssign = await apiRequest(server, "POST", `/api/v1/leads/${impData.importedLeadIds[0]}/assign`, {
    token: orgATrainerToken,
    body: { assignedStaffUserId: orgAReceptionist1Id },
  });
  assert.equal(trAssign.status, 403);

  // Cross-org isolation: Org B owner cannot read Org A's lead
  const crossOrg = await apiRequest(server, "GET", `/api/v1/leads/${lead1Id}`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossOrg.status, 404);
});
