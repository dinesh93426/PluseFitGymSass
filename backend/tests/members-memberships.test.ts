import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { grantProPlanForTest } from "./test-utils";

interface ApiResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: {
    success: boolean;
    message: string;
    data?: unknown;
    pagination?: { page: number; limit: number; total: number; totalPages: number };
    summary?: Record<string, number>;
    errors?: unknown[];
  };
}

function apiRequest(
  server: http.Server,
  method: string,
  path: string,
  options?: { body?: unknown; token?: string; headers?: Record<string, string> }
): Promise<ApiResponse> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      return reject(new Error("Invalid server address"));
    }

    const payload = options?.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = { ...(options?.headers ?? {}) };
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
          try {
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: raw ? JSON.parse(raw) : { success: false, message: "Empty response" },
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
let orgBId = "";
let orgABranch1Id = "";
let orgABranch2Id = "";
let orgBBranch1Id = "";

let orgAOwnerToken = "";
let orgBOwnerToken = "";
let orgAManagerToken = "";
let orgAReceptionistToken = "";
let orgATrainerToken = "";

let orgATrainerId = "";
let assignedMemberId = "";
let unassignedMemberId = "";
let noEmailMemberId = "";
let planId = "";
let transferDeniedPlanId = "";
let activeMembershipId = "";

before(async () => {
  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Register Org A
  const emailA = `step18.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Aarav Owner",
        email: emailA,
        phone: `+91 98111 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Step18 Alpha ${runId}`,
        businessEmail: `ops.s18a.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4111 0000",
        address: "MG Road",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "Alpha Main", address: "MG Road, Bengaluru", phone: "+91 98111 11001" },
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
      code: `S18-${runId.slice(-4)}`,
      name: "Whitefield Hub",
      city: "Bengaluru",
      address: "ITPL Main Rd",
      phone: "+91 98111 22002",
    },
  });
  assert.equal(br2Res.status, 201);
  orgABranch2Id = (br2Res.body.data as { id: string }).id;

  // Create scoped users in Org A (Branch Manager in Branch 1, Receptionist in Branch 1, Trainer in Branch 1)
  const makeUser = async (slug: string, prefix: string, emailOverride?: string) => {
    const email = emailOverride ?? `${prefix}.s18.${runId}@pulsefit-test.in`;
    const res = await apiRequest(server, "POST", "/api/v1/users", {
      token: orgAOwnerToken,
      body: {
        fullName: `${prefix} S18`,
        email,
        password: "RolePassword1",
        roleSlugs: [slug],
        branchIds: [orgABranch1Id],
        allBranchesAccess: false,
      },
    });
    assert.equal(res.status, 201);
    const login = await apiRequest(server, "POST", "/api/v1/auth/login", {
      body: { email, password: "RolePassword1" },
    });
    assert.equal(login.status, 200);
    return (login.body.data as { accessToken: string }).accessToken;
  };

  const trainerEmail = `coach.s18.${runId}@pulsefit-test.in`;
  orgAManagerToken = await makeUser("BRANCH_MANAGER", "mgr");
  orgAReceptionistToken = await makeUser("RECEPTIONIST", "rec");
  orgATrainerToken = await makeUser("TRAINER", "trn", trainerEmail);

  // Create matching Trainer entity for coach.s18 so trainer-level isolation is enforced
  const trainer = await prisma.trainer.create({
    data: {
      organizationId: orgAId,
      branchId: orgABranch1Id,
      employeeCode: `TRN-${runId.slice(-5)}`,
      fullName: "Coach Vikram",
      phone: `+91 98222 ${runId.slice(-5).padStart(5, "0")}`,
      email: trainerEmail,
      specialty: "Strength & Mobility",
    },
  });
  orgATrainerId = trainer.id;

  // Register Org B
  const emailB = `step18.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Vikram Owner B",
        email: emailB,
        phone: `+91 98333 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Step18 Beta ${runId}`,
        businessEmail: `ops.s18b.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4400 9900",
        address: "Bandra West",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Beta Bandra", address: "Bandra West, Mumbai", phone: "+91 98333 11001" },
    },
  });
  assert.equal(regB.status, 201);
  const bData = regB.body.data as { organization: { id: string }; branch: { id: string } };
  orgBId = bData.organization.id;
  orgBBranch1Id = bData.branch.id;

  const loginB = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailB, password: "StrongPassword1" },
  });
  assert.equal(loginB.status, 200);
  orgBOwnerToken = (loginB.body.data as { accessToken: string }).accessToken;
});

after(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
  await prisma.organization.deleteMany({
    where: { id: { in: [orgAId, orgBId].filter(Boolean) } },
  });
  await prisma.$disconnect();
});

test("1. Member CRUD, email-less support, duplicate prevention, search/filter, profile sensitive redaction & trainer isolation", async () => {
  // 1a. Create member with auto-generated memberCode, split first/last name, tags, medicalNotes & assigned trainer
  const phone1 = `+91 97100 ${runId.slice(-5).padStart(5, "1")}`;
  const create1 = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      firstName: "Riya",
      lastName: "Kapoor",
      email: `riya.${runId}@example.in`,
      phone: phone1,
      gender: "FEMALE",
      city: "Bengaluru",
      emergencyContactName: "Sanjay Kapoor",
      emergencyContactRelation: "Father",
      emergencyContactPhone: "+91 97100 00001",
      assignedTrainerId: orgATrainerId,
      fitnessGoal: "Strength & Conditioning",
      medicalNotes: "Mild left knee meniscus sensitivity",
      tags: ["morning-batch", "vip"],
    },
  });
  assert.equal(create1.status, 201);
  const m1 = create1.body.data as Record<string, unknown>;
  assert.ok(typeof m1.memberCode === "string" && m1.memberCode.startsWith("MEM-"));
  assert.equal(m1.fullName, "Riya Kapoor");
  assert.equal(m1.medicalNotes, "Mild left knee meniscus sensitivity");
  assignedMemberId = String(m1.id);

  // 1b. Create member WITHOUT email address + in unassigned trainer slot
  const phone2 = `+91 97200 ${runId.slice(-5).padStart(5, "2")}`;
  const create2 = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Kabir Malhotra",
      email: "",
      phone: phone2,
      gender: "MALE",
      tags: ["evening-batch"],
    },
  });
  assert.equal(create2.status, 201);
  const m2 = create2.body.data as Record<string, unknown>;
  assert.equal(m2.email, null);
  noEmailMemberId = String(m2.id);
  unassignedMemberId = noEmailMemberId;

  // 1c. Duplicate phone/email prevented cleanly (409)
  const dupPhone = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Duplicate Phone",
      phone: phone1,
    },
  });
  assert.equal(dupPhone.status, 409);

  const dupEmail = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Duplicate Email",
      email: `riya.${runId}@example.in`,
      phone: "+91 97100 99998",
    },
  });
  assert.equal(dupEmail.status, 409);

  // 1d. Search & filter with pagination & sorting
  const searchRes = await apiRequest(
    server,
    "GET",
    "/api/v1/members/search?q=Riya&tags=vip&gender=FEMALE&page=1&limit=10&sortBy=fullName&sortOrder=asc",
    { token: orgAOwnerToken }
  );
  assert.equal(searchRes.status, 200);
  const searchList = searchRes.body.data as Array<{ id: string }>;
  assert.equal(searchList.length, 1);
  assert.equal(searchList[0]!.id, assignedMemberId);
  assert.equal(searchRes.body.pagination?.total, 1);

  // 1e. Sensitive medicalNotes redaction for Receptionist, full visibility for Owner
  const recProfile = await apiRequest(server, "GET", `/api/v1/members/${assignedMemberId}/profile`, {
    token: orgAReceptionistToken,
  });
  assert.equal(recProfile.status, 200);
  const recPersonal = (recProfile.body.data as { personalInformation: Record<string, unknown> })
    .personalInformation;
  assert.equal(recPersonal.medicalNotes, null);
  assert.equal(recPersonal.medicalNotesRestricted, true);

  const ownerProfile = await apiRequest(server, "GET", `/api/v1/members/${assignedMemberId}/profile`, {
    token: orgAOwnerToken,
  });
  assert.equal(ownerProfile.status, 200);
  const ownerPersonal = (ownerProfile.body.data as { personalInformation: Record<string, unknown> })
    .personalInformation;
  assert.equal(ownerPersonal.medicalNotes, "Mild left knee meniscus sensitivity");

  // 1f. Trainer can access assigned client, CANNOT access unassigned member
  const trnAllowed = await apiRequest(server, "GET", `/api/v1/members/${assignedMemberId}`, {
    token: orgATrainerToken,
  });
  assert.equal(trnAllowed.status, 200);
  assert.equal((trnAllowed.body.data as Record<string, unknown>).medicalNotes, null);

  const trnDenied = await apiRequest(server, "GET", `/api/v1/members/${unassignedMemberId}`, {
    token: orgATrainerToken,
  });
  assert.equal(trnDenied.status, 403);

  // 1g. Member Notes CRUD + sensitive medical note protection
  const addNote = await apiRequest(server, "POST", `/api/v1/members/${assignedMemberId}/notes`, {
    token: orgAOwnerToken,
    body: { category: "FOLLOW_UP", title: "Call after trial", content: "Check knee comfort" },
  });
  assert.equal(addNote.status, 201);
  const noteId = (addNote.body.data as { id: string }).id;

  const recMedicalNoteDenied = await apiRequest(
    server,
    "POST",
    `/api/v1/members/${assignedMemberId}/notes`,
    {
      token: orgAReceptionistToken,
      body: { category: "MEDICAL", title: "Blood pressure", content: "Sensitive info" },
    }
  );
  assert.equal(recMedicalNoteDenied.status, 403);

  const updNote = await apiRequest(
    server,
    "PATCH",
    `/api/v1/members/${assignedMemberId}/notes/${noteId}`,
    {
      token: orgAOwnerToken,
      body: { content: "Confirmed knee feels great during squats" },
    }
  );
  assert.equal(updNote.status, 200);

  const delNote = await apiRequest(
    server,
    "DELETE",
    `/api/v1/members/${assignedMemberId}/notes/${noteId}`,
    { token: orgAOwnerToken }
  );
  assert.equal(delNote.status, 200);

  // 1h. Member stats endpoint
  const stats = await apiRequest(server, "GET", "/api/v1/members/stats", {
    token: orgAOwnerToken,
  });
  assert.equal(stats.status, 200);
  assert.ok((stats.body.data as { totalMembers: number }).totalMembers >= 2);
});

test("2. Membership Plan backend pricing, Membership assignment (pending payment policy), expiry tracking, concurrent & idempotent renewals, freeze/resume, and branch transfer", async () => {
  // 2a. Create Membership Plan (backend ignores bogus client finalPriceInr & calculates 1000 + 200 - 100 = 1100 + 18% GST = 1298)
  const planRes = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      code: `PRO-${runId.slice(-4)}`,
      name: "Quarterly Pro Transform",
      category: "Transformation",
      durationValue: 3,
      durationUnit: "MONTHS",
      basePriceInr: 1000,
      registrationFeeInr: 200,
      discountInr: 100,
      taxPct: 18,
      finalPriceInr: 1, // tampered client value should be ignored
      freezeAvailable: true,
      freezeLimitDays: 20,
      transferAvailable: true,
      accessScope: "All Branches",
    },
  });
  assert.equal(planRes.status, 201);
  const plan = planRes.body.data as Record<string, unknown>;
  assert.equal(plan.finalPriceInr, 1298);
  assert.equal(plan.durationDays, 90);
  planId = String(plan.id);

  const persistedPlan = await prisma.membershipPlan.findFirst({
    where: { id: planId, organizationId: orgAId },
    select: { id: true, code: true, name: true, finalPriceInr: true },
  });
  assert.ok(persistedPlan);
  assert.equal(persistedPlan.name, "Quarterly Pro Transform");
  assert.equal(Number(persistedPlan.finalPriceInr), 1298);

  const refreshedPlanList = await apiRequest(
    server,
    "GET",
    "/api/v1/membership-plans?limit=100",
    { token: orgAOwnerToken }
  );
  assert.equal(refreshedPlanList.status, 200);
  assert.ok(
    (refreshedPlanList.body.data as Array<{ id: string }>).some((item) => item.id === planId)
  );

  const updatePlan = await apiRequest(server, "PATCH", `/api/v1/membership-plans/${planId}`, {
    token: orgAOwnerToken,
    body: {
      code: `PRO-EDIT-${runId.slice(-4)}`,
      name: "Quarterly Pro Transform Updated",
    },
  });
  assert.equal(updatePlan.status, 200);
  assert.equal(
    (updatePlan.body.data as { name: string }).name,
    "Quarterly Pro Transform Updated"
  );
  const persistedUpdatedPlan = await prisma.membershipPlan.findFirst({
    where: { id: planId, organizationId: orgAId },
    select: { code: true, name: true },
  });
  assert.deepEqual(persistedUpdatedPlan, {
    code: `PRO-EDIT-${runId.slice(-4)}`,
    name: "Quarterly Pro Transform Updated",
  });
  const reloadedUpdatedPlan = await apiRequest(
    server,
    "GET",
    `/api/v1/membership-plans/${planId}`,
    { token: orgAOwnerToken }
  );
  assert.equal(reloadedUpdatedPlan.status, 200);
  assert.equal(
    (reloadedUpdatedPlan.body.data as { name: string }).name,
    "Quarterly Pro Transform Updated"
  );

  // 2b. Assign membership with PENDING payment -> status must be PENDING_PAYMENT (not ACTIVE!)
  const pendingAssign = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: {
      memberId: noEmailMemberId,
      membershipPlanId: planId,
      startDate: "2026-12-01",
      paymentStatus: "PENDING",
    },
  });
  assert.equal(pendingAssign.status, 201);
  assert.equal((pendingAssign.body.data as { status: string }).status, "PENDING_PAYMENT");

  // 2c. Deleting a plan with existing memberships is blocked (409)
  const delInUsePlan = await apiRequest(server, "DELETE", `/api/v1/membership-plans/${planId}`, {
    token: orgAOwnerToken,
  });
  assert.equal(delInUsePlan.status, 409);

  // 2d. Assign PAID membership to assignedMemberId in Branch 1 + verify expiry date calculation
  const paidAssign = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: {
      memberId: assignedMemberId,
      membershipPlanId: planId,
      startDate: "2026-12-10",
      paymentStatus: "PAID",
      paymentReference: `UPI-${runId}`,
    },
  });
  assert.equal(paidAssign.status, 201);
  const ms = paidAssign.body.data as {
    id: string;
    status: string;
    finalAmountInr: number;
    endDate: string;
  };
  assert.equal(ms.status, "ACTIVE");
  assert.equal(ms.finalAmountInr, 1298);
  // 2026-12-10 + 3 months -> 2027-03-10 in Asia/Kolkata (UTC 2027-03-09T18:30:00Z)
  assert.ok(ms.endDate.startsWith("2027-03-09") || ms.endDate.startsWith("2027-03-10"));
  activeMembershipId = ms.id;

  // 2e. Expiry tracking & stats endpoints
  const expiring = await apiRequest(server, "GET", "/api/v1/memberships/expiring?bucket=30d", {
    token: orgAOwnerToken,
  });
  assert.equal(expiring.status, 200);
  assert.ok(expiring.body.summary && typeof expiring.body.summary.within30Days === "number");

  const msStats = await apiRequest(server, "GET", "/api/v1/memberships/stats", {
    token: orgAOwnerToken,
  });
  assert.equal(msStats.status, 200);
  assert.ok((msStats.body.data as { activeMemberships: number }).activeMemberships >= 1);

  // 2f. Concurrent renewal test: fire two simultaneous renewal requests with DIFFERENT keys!
  // Row lock MUST serialize them so ONLY ONE succeeds (201) and the second fails (409)
  const [r1, r2] = await Promise.all([
    apiRequest(server, "POST", `/api/v1/memberships/${activeMembershipId}/renew`, {
      token: orgAOwnerToken,
      headers: { "Idempotency-Key": `concur-1-${runId}` },
      body: { paymentStatus: "PAID", paymentReference: `REN1-${runId}` },
    }),
    apiRequest(server, "POST", `/api/v1/memberships/${activeMembershipId}/renew`, {
      token: orgAOwnerToken,
      headers: { "Idempotency-Key": `concur-2-${runId}` },
      body: { paymentStatus: "PAID", paymentReference: `REN2-${runId}` },
    }),
  ]);
  const statuses = [r1.status, r2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  // 2g. Retrying with the SAME idempotency key returns 200 replay without creating duplicate row
  const winnerKey = r1.status === 201 ? `concur-1-${runId}` : `concur-2-${runId}`;
  const idempotentRetry = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/renew`,
    {
      token: orgAOwnerToken,
      headers: { "Idempotency-Key": winnerKey },
      body: { paymentStatus: "PAID" },
    }
  );
  assert.equal(idempotentRetry.status, 200);
  assert.equal(
    (idempotentRetry.body.data as { idempotentReplay: boolean }).idempotentReplay,
    true
  );

  // Confirm DB only has 1 renewal chained from activeMembershipId
  const renewalCount = await prisma.membership.count({
    where: { organizationId: orgAId, renewedFromId: activeMembershipId },
  });
  assert.equal(renewalCount, 1);

  // 2h. Freeze & Resume Membership
  // Over-limit freeze (25 > 20 allowance) rejected
  const badFreeze = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/freeze`,
    {
      token: orgAOwnerToken,
      body: { startDate: "2026-12-12", endDate: "2027-01-06", reason: "Too long" },
    }
  );
  assert.equal(badFreeze.status, 400);

  // Valid 10-day freeze
  const freezeOk = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/freeze`,
    {
      token: orgAOwnerToken,
      body: { startDate: "2026-12-12", endDate: "2026-12-22", reason: "Travel out of town" },
    }
  );
  assert.equal(freezeOk.status, 200);
  const frozenMs = (freezeOk.body.data as { membership: { status: string; freezeDaysUsed: number } })
    .membership;
  assert.equal(frozenMs.status, "FROZEN");
  assert.equal(frozenMs.freezeDaysUsed, 10);

  const freezeHist = await apiRequest(
    server,
    "GET",
    `/api/v1/memberships/${activeMembershipId}/freeze-history`,
    { token: orgAOwnerToken }
  );
  assert.equal(freezeHist.status, 200);
  assert.equal((freezeHist.body.data as unknown[]).length, 1);

  // Resume early (2026-12-15 -> 3 freeze days used, 7 refunded!)
  const resumeOk = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/resume`,
    {
      token: orgAOwnerToken,
      body: { resumeDate: "2026-12-15", reason: "Returned early" },
    }
  );
  assert.equal(resumeOk.status, 200);
  const resumedMs = resumeOk.body.data as { status: string; freezeDaysUsed: number };
  assert.equal(resumedMs.status, "ACTIVE");
  assert.equal(resumedMs.freezeDaysUsed, 3);

  // 2i. Transfer rules: cannot transfer when plan restricts branch / transferAvailable=false
  const noTransferPlan = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      code: `NTR-${runId.slice(-4)}`,
      name: "Branch-Locked Starter",
      durationValue: 1,
      durationUnit: "MONTHS",
      basePriceInr: 1500,
      transferAvailable: false,
      allowedBranchIds: [orgABranch1Id],
    },
  });
  assert.equal(noTransferPlan.status, 201);
  transferDeniedPlanId = (noTransferPlan.body.data as { id: string }).id;

  const branchLockedAssign = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: {
      memberId: noEmailMemberId,
      membershipPlanId: transferDeniedPlanId,
      paymentStatus: "PAID",
    },
  });
  assert.equal(branchLockedAssign.status, 201);
  const lockedMsId = (branchLockedAssign.body.data as { id: string }).id;

  const transferDenied = await apiRequest(server, "POST", `/api/v1/memberships/${lockedMsId}/transfer`, {
    token: orgAOwnerToken,
    body: { destinationBranchId: orgABranch2Id, reason: "Denied by plan" },
  });
  assert.equal(transferDenied.status, 400);

  // Cross-organization transfer MUST fail (404)
  const crossOrgTransfer = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/transfer`,
    {
      token: orgAOwnerToken,
      body: { destinationBranchId: orgBBranch1Id, reason: "Cross-org attack" },
    }
  );
  assert.equal(crossOrgTransfer.status, 404);

  // Valid transfer from Branch 1 -> Branch 2 inside Org A
  const transferOk = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/transfer`,
    {
      token: orgAOwnerToken,
      body: { destinationBranchId: orgABranch2Id, reason: "Member relocated closer to Whitefield" },
    }
  );
  assert.equal(transferOk.status, 200);
  const transferredMs = (transferOk.body.data as { membership: { branchId: string } }).membership;
  assert.equal(transferredMs.branchId, orgABranch2Id);

  // Branch 1 manager can NO LONGER access the transferred membership/member (403)
  const mgrAfterTransfer = await apiRequest(
    server,
    "GET",
    `/api/v1/members/${assignedMemberId}`,
    { token: orgAManagerToken }
  );
  assert.equal(mgrAfterTransfer.status, 403);
});

test("3. Multi-tenancy isolation across Org A & Org B plus soft-delete archival", async () => {
  // Org B cannot view/modify Org A members, profiles, plans, or memberships
  const crossPlanRead = await apiRequest(server, "GET", `/api/v1/membership-plans/${planId}`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossPlanRead.status, 404);
  const orgBPlans = await apiRequest(server, "GET", "/api/v1/membership-plans?limit=100", {
    token: orgBOwnerToken,
  });
  assert.equal(orgBPlans.status, 200);
  assert.equal(
    (orgBPlans.body.data as Array<{ id: string }>).some((item) => item.id === planId),
    false
  );

  const crossProfile = await apiRequest(
    server,
    "GET",
    `/api/v1/members/${assignedMemberId}/profile`,
    { token: orgBOwnerToken }
  );
  assert.equal(crossProfile.status, 404);

  const crossPlanPatch = await apiRequest(server, "PATCH", `/api/v1/membership-plans/${planId}`, {
    token: orgBOwnerToken,
    body: { name: "Tampered by Org B" },
  });
  assert.equal(crossPlanPatch.status, 404);

  const crossRenew = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${activeMembershipId}/renew`,
    { token: orgBOwnerToken, body: { paymentStatus: "PAID" } }
  );
  assert.equal(crossRenew.status, 404);

  // Soft-delete member with financial/membership history archives instead of hard deleting
  const archiveRes = await apiRequest(server, "DELETE", `/api/v1/members/${assignedMemberId}`, {
    token: orgAOwnerToken,
  });
  assert.equal(archiveRes.status, 200);
  assert.equal((archiveRes.body.data as { archived: boolean; preservedHistory: boolean }).archived, true);
  assert.equal((archiveRes.body.data as { preservedHistory: boolean }).preservedHistory, true);

  // Archived member hidden from default search, visible only when includeArchived=true
  const defaultSearch = await apiRequest(
    server,
    "GET",
    `/api/v1/members/search?q=Riya`,
    { token: orgAOwnerToken }
  );
  assert.equal(defaultSearch.status, 200);
  assert.equal((defaultSearch.body.data as unknown[]).length, 0);

  const archivedSearch = await apiRequest(
    server,
    "GET",
    `/api/v1/members/search?q=Riya&includeArchived=true`,
    { token: orgAOwnerToken }
  );
  assert.equal(archivedSearch.status, 200);
  assert.equal((archivedSearch.body.data as unknown[]).length, 1);
});
