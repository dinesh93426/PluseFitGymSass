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

let orgAOwnerToken = "";
let orgBOwnerToken = "";
let orgAManagerToken = "";
let orgAReceptionistToken = "";
let orgATrainerToken = "";

let activeMemberId = "";
let inactiveLowVisitMemberId = "";
let expiredMemberId = "";
let frozenMemberId = "";
let noPlanMemberId = "";
let branch2MemberId = "";
let singleBranchPlanId = "";
let allBranchPlanId = "";

before(async () => {
  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Ensure partial unique index exists on pulsefit_test schema
  try {
    const schema = new URL(process.env.DATABASE_URL || "").searchParams.get("schema") || "public";
    if (/^[a-zA-Z0-9_]+$/.test(schema)) {
      await prisma.$executeRawUnsafe(
        `CREATE UNIQUE INDEX IF NOT EXISTS "attendance_one_active_checkin_per_member_idx" ON "${schema}"."attendance"("organizationId", "memberId") WHERE "status" = 'CHECKED_IN'`
      );
    }
  } catch {
    // Non-fatal fallback: advisory lock still guarantees exclusivity
  }

  // Register Org A
  const emailA = `att.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Arjun Owner",
        email: emailA,
        phone: `+91 98600 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Attendance Gym A ${runId}`,
        businessEmail: `ops.ata.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4122 1100",
        address: "Church Street",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "Church Street", address: "Church Street, Bengaluru", phone: "+91 98600 11001" },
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

  // Branch 2 in Org A
  const br2Res = await apiRequest(server, "POST", "/api/v1/branches", {
    token: orgAOwnerToken,
    body: {
      code: `ATT-${runId.slice(-4)}`,
      name: "Jayanagar Studio",
      city: "Bengaluru",
      address: "11th Main Jayanagar",
      phone: "+91 98600 22002",
    },
  });
  assert.equal(br2Res.status, 201);
  orgABranch2Id = (br2Res.body.data as { id: string }).id;

  const makeUser = async (slug: string, prefix: string) => {
    const email = `${prefix}.att.${runId}@pulsefit-test.in`;
    const uRes = await apiRequest(server, "POST", "/api/v1/users", {
      token: orgAOwnerToken,
      body: {
        fullName: `${prefix} Attendance`,
        email,
        password: "RolePassword1",
        roleSlugs: [slug],
        branchIds: [orgABranch1Id],
        allBranchesAccess: false,
      },
    });
    assert.equal(uRes.status, 201);
    const lRes = await apiRequest(server, "POST", "/api/v1/auth/login", {
      body: { email, password: "RolePassword1" },
    });
    assert.equal(lRes.status, 200);
    return (lRes.body.data as { accessToken: string }).accessToken;
  };

  orgAManagerToken = await makeUser("BRANCH_MANAGER", "mgr");
  orgAReceptionistToken = await makeUser("RECEPTIONIST", "rec");
  orgATrainerToken = await makeUser("TRAINER", "trn");

  // Create Plans: Single Branch & All Branches
  const pSingle = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      code: `SNG-${runId.slice(-4)}`,
      name: "Single Branch Monthly",
      durationValue: 1,
      durationUnit: "MONTHS",
      basePriceInr: 1500,
      accessScope: "Single Branch",
      freezeLimitDays: 15,
    },
  });
  assert.equal(pSingle.status, 201);
  singleBranchPlanId = (pSingle.body.data as { id: string }).id;

  const pAll = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      code: `ALL-${runId.slice(-4)}`,
      name: "All Branches VIP",
      durationValue: 3,
      durationUnit: "MONTHS",
      basePriceInr: 5000,
      accessScope: "All Branches",
      freezeLimitDays: 30,
    },
  });
  assert.equal(pAll.status, 201);
  allBranchPlanId = (pAll.body.data as { id: string }).id;

  // Create Members
  const makeMember = async (name: string, branchId: string, suffix: string, joinDate?: string) => {
    const res = await apiRequest(server, "POST", "/api/v1/members", {
      token: orgAOwnerToken,
      body: {
        branchId,
        fullName: name,
        phone: `+91 9760${suffix} ${runId.slice(-5).padStart(5, suffix)}`,
        ...(joinDate ? { joinDate } : {}),
      },
    });
    assert.equal(res.status, 201);
    return (res.body.data as { id: string }).id;
  };

  activeMemberId = await makeMember("Raghav Active", orgABranch1Id, "1");
  inactiveLowVisitMemberId = await makeMember(
    "Siddhi Inactive",
    orgABranch1Id,
    "2",
    "2026-10-01T00:00:00.000Z"
  );
  expiredMemberId = await makeMember("Karan Expired", orgABranch1Id, "3");
  frozenMemberId = await makeMember("Pooja Frozen", orgABranch1Id, "4");
  noPlanMemberId = await makeMember("Dev NoPlan", orgABranch1Id, "5");
  branch2MemberId = await makeMember("Neha Branch2", orgABranch2Id, "6");

  // Assign Active Single-Branch plan to activeMemberId
  const msActive = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: { memberId: activeMemberId, membershipPlanId: singleBranchPlanId, paymentStatus: "PAID" },
  });
  assert.equal(msActive.status, 201);

  // Assign Active plan to inactiveLowVisitMemberId (joined Oct 1 -> zero visits!)
  const msLow = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: {
      memberId: inactiveLowVisitMemberId,
      membershipPlanId: singleBranchPlanId,
      paymentStatus: "PAID",
    },
  });
  assert.equal(msLow.status, 201);

  // Assign Expired membership to expiredMemberId (started in 2025-01-01)
  const msExpired = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: {
      memberId: expiredMemberId,
      membershipPlanId: singleBranchPlanId,
      startDate: "2025-01-01",
      paymentStatus: "PAID",
    },
  });
  assert.equal(msExpired.status, 201);

  // Assign & Freeze membership for frozenMemberId
  const msFrozen = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: { memberId: frozenMemberId, membershipPlanId: singleBranchPlanId, paymentStatus: "PAID" },
  });
  assert.equal(msFrozen.status, 201);
  const freezeRes = await apiRequest(
    server,
    "POST",
    `/api/v1/memberships/${(msFrozen.body.data as { id: string }).id}/freeze`,
    {
      token: orgAOwnerToken,
      body: { startDate: "2026-12-10", endDate: "2026-12-20", reason: "Vacation" },
    }
  );
  assert.equal(freezeRes.status, 200);

  // Assign All-Branches VIP plan to branch2MemberId
  const msB2 = await apiRequest(server, "POST", "/api/v1/memberships", {
    token: orgAOwnerToken,
    body: { memberId: branch2MemberId, membershipPlanId: allBranchPlanId, paymentStatus: "PAID" },
  });
  assert.equal(msB2.status, 201);

  // Register Org B for isolation tests
  const emailB = `att.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "OrgB Owner",
        email: emailB,
        phone: `+91 98700 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Attendance Gym B ${runId}`,
        businessEmail: `ops.atb.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4111 0000",
        address: "Powai",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Powai Hub", address: "Powai, Mumbai", phone: "+91 98700 11001" },
    },
  });
  assert.equal(regB.status, 201);
  orgBId = (regB.body.data as { organization: { id: string } }).organization.id;
  const loginB = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailB, password: "StrongPassword1" },
  });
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

test("1. Check-in validations: valid, no-membership, expired, frozen, duplicate, concurrent & check-out", async () => {
  // Invalid check-out before active check-in
  const noActiveCheckout = await apiRequest(server, "POST", "/api/v1/attendance/check-out", {
    token: orgAOwnerToken,
    body: { memberId: activeMemberId },
  });
  assert.equal(noActiveCheckout.status, 400);

  // Member without membership rejected (400)
  const noPlanRes = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAOwnerToken,
    body: { memberId: noPlanMemberId, method: "RFID" },
  });
  assert.equal(noPlanRes.status, 400);

  // Expired membership rejected (400) + generates WARNING notification
  const expRes = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAOwnerToken,
    body: { memberId: expiredMemberId, method: "BIOMETRIC" },
  });
  assert.equal(expRes.status, 400);

  // Frozen membership rejected (400)
  const frzRes = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAOwnerToken,
    body: { memberId: frozenMemberId, method: "RFID" },
  });
  assert.equal(frzRes.status, 400);

  // Single-Branch plan member blocked at Branch 2 (403)
  const wrongBranchRes = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAOwnerToken,
    body: { memberId: activeMemberId, branchId: orgABranch2Id, method: "RFID" },
  });
  assert.equal(wrongBranchRes.status, 403);

  // Concurrent check-ins for same member -> strictly ONE succeeds (201) and ONE gets 409!
  const [c1, c2] = await Promise.all([
    apiRequest(server, "POST", "/api/v1/attendance/check-in", {
      token: orgAOwnerToken,
      body: { memberId: activeMemberId, branchId: orgABranch1Id, method: "BIOMETRIC" },
    }),
    apiRequest(server, "POST", "/api/v1/attendance/check-in", {
      token: orgAOwnerToken,
      body: { memberId: activeMemberId, branchId: orgABranch1Id, method: "RFID" },
    }),
  ]);
  const statuses = [c1.status, c2.status].sort();
  assert.deepEqual(statuses, [201, 409]);

  const activeAttendanceId =
    c1.status === 201
      ? (c1.body.data as { id: string }).id
      : (c2.body.data as { id: string }).id;

  // Subsequent duplicate check-in while still CHECKED_IN -> 409
  const dupRes = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAOwnerToken,
    body: { memberId: activeMemberId, method: "MANUAL", manualReason: "Front desk" },
  });
  assert.equal(dupRes.status, 409);

  // Valid check-out with durationMinutes calculation
  const checkOutTime = new Date(Date.now() + 45 * 60 * 1000).toISOString();
  const outRes = await apiRequest(server, "POST", "/api/v1/attendance/check-out", {
    token: orgAOwnerToken,
    body: { attendanceId: activeAttendanceId, method: "BIOMETRIC", checkOutTime },
  });
  assert.equal(outRes.status, 200);
  const checkedOut = outRes.body.data as { status: string; durationMinutes: number };
  assert.equal(checkedOut.status, "CHECKED_OUT");
  assert.ok(checkedOut.durationMinutes >= 44);

  // Second check-out fails cleanly (400)
  const dupOut = await apiRequest(server, "POST", "/api/v1/attendance/check-out", {
    token: orgAOwnerToken,
    body: { memberId: activeMemberId },
  });
  assert.equal(dupOut.status, 400);

  // Edit & Cancel attendance audit trail check
  const editRes = await apiRequest(server, "PATCH", `/api/v1/attendance/${activeAttendanceId}`, {
    token: orgAOwnerToken,
    body: { notes: "Corrected workout notes", reason: "Verified exit time at turnstile" },
  });
  assert.equal(editRes.status, 200);

  // All-Branches VIP member (home branch 2) CAN check in at Branch 1!
  const allBrCheckin = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAOwnerToken,
    body: {
      memberId: branch2MemberId,
      branchId: orgABranch1Id,
      method: "MANUAL",
      manualReason: "Visiting Indiranagar/Church St branch",
    },
  });
  assert.equal(allBrCheckin.status, 201);
  const vipAttId = (allBrCheckin.body.data as { id: string }).id;

  // Cancel that attendance session
  const cancelRes = await apiRequest(server, "POST", `/api/v1/attendance/${vipAttId}/cancel`, {
    token: orgAOwnerToken,
    body: { reason: "Test check-in cancelled" },
  });
  assert.equal(cancelRes.status, 200);
  assert.equal((cancelRes.body.data as { status: string }).status, "CANCELLED");
});

test("2. QR Credential generation (no PII), verification, regeneration, revocation & manual permission checks", async () => {
  // Generate QR credential for activeMemberId restricted to Branch 1
  const genRes = await apiRequest(server, "POST", "/api/v1/attendance/qr/generate", {
    token: orgAReceptionistToken,
    body: { memberId: activeMemberId, branchId: orgABranch1Id },
  });
  assert.equal(genRes.status, 201);
  const qrData = genRes.body.data as { qrToken: string; memberId: string };
  assert.ok(qrData.qrToken.startsWith("PFQR:"));
  assert.ok(!qrData.qrToken.includes(activeMemberId), "QR payload must NOT expose memberId");
  assert.ok(!qrData.qrToken.includes("Raghav"), "QR payload must NOT expose member name");

  // Branch-restricted QR fails at Branch 2 (403)
  const qrWrongBranch = await apiRequest(server, "POST", "/api/v1/attendance/qr/verify", {
    token: orgAOwnerToken,
    body: { qrToken: qrData.qrToken, branchId: orgABranch2Id },
  });
  assert.equal(qrWrongBranch.status, 403);

  // Valid QR verify check-in at Branch 1 succeeds (201)
  const qrOk = await apiRequest(server, "POST", "/api/v1/attendance/qr/verify", {
    token: orgAReceptionistToken,
    body: { qrToken: qrData.qrToken, branchId: orgABranch1Id },
  });
  assert.equal(qrOk.status, 201);
  assert.equal((qrOk.body.data as { method: string }).method, "QR_CODE");

  // Replaying same QR while checked in fails (409)
  const qrReplay = await apiRequest(server, "POST", "/api/v1/attendance/qr/verify", {
    token: orgAReceptionistToken,
    body: { qrToken: qrData.qrToken, branchId: orgABranch1Id },
  });
  assert.equal(qrReplay.status, 409);

  // Check out before testing regeneration/revocation
  await apiRequest(server, "POST", "/api/v1/attendance/check-out", {
    token: orgAReceptionistToken,
    body: { memberId: activeMemberId },
  });

  // Regenerate QR -> old token revoked, new token works
  const regenRes = await apiRequest(server, "POST", "/api/v1/attendance/qr/regenerate", {
    token: orgAReceptionistToken,
    body: { memberId: activeMemberId, branchId: orgABranch1Id },
  });
  assert.equal(regenRes.status, 201);
  const newToken = (regenRes.body.data as { qrToken: string }).qrToken;
  assert.notEqual(newToken, qrData.qrToken);

  const oldVerify = await apiRequest(server, "POST", "/api/v1/attendance/qr/verify", {
    token: orgAReceptionistToken,
    body: { qrToken: qrData.qrToken, branchId: orgABranch1Id },
  });
  assert.equal(oldVerify.status, 401);

  // Explicit Revoke -> new token fails (401)
  const revokeRes = await apiRequest(server, "POST", "/api/v1/attendance/qr/revoke", {
    token: orgAReceptionistToken,
    body: { memberId: activeMemberId, reason: "Card lost" },
  });
  assert.equal(revokeRes.status, 200);

  const revokedVerify = await apiRequest(server, "POST", "/api/v1/attendance/qr/verify", {
    token: orgAReceptionistToken,
    body: { qrToken: newToken, branchId: orgABranch1Id },
  });
  assert.equal(revokedVerify.status, 401);

  // Manual check-in permission check: Trainer lacks attendance.checkin & attendance.manual -> 403
  const trnManual = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgATrainerToken,
    body: {
      memberId: activeMemberId,
      branchId: orgABranch1Id,
      method: "MANUAL",
      manualReason: "Trainer attempt",
    },
  });
  assert.equal(trnManual.status, 403);

  // Receptionist HAS attendance.manual -> 201
  const recManual = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgAReceptionistToken,
    body: {
      memberId: activeMemberId,
      branchId: orgABranch1Id,
      method: "MANUAL",
      manualReason: "Verified ID card at front desk",
    },
  });
  assert.equal(recManual.status, 201);
});

test("3. Attendance analytics, member history, low-attendance risk detection & cross-org/branch isolation", async () => {
  // Member attendance history & metrics
  const histRes = await apiRequest(server, "GET", `/api/v1/attendance/member/${activeMemberId}`, {
    token: orgAOwnerToken,
  });
  assert.equal(histRes.status, 200);
  const histData = histRes.body.data as {
    metrics: { totalVisits: number; currentMonthVisits: number; attendanceStreakDays: number };
  };
  assert.ok(histData.metrics.totalVisits >= 3);
  assert.ok(histData.metrics.attendanceStreakDays >= 1);

  // Today's attendance & stats & dashboard
  const todayRes = await apiRequest(server, "GET", "/api/v1/attendance/today", {
    token: orgAOwnerToken,
  });
  assert.equal(todayRes.status, 200);
  assert.ok((todayRes.body.data as { totalCheckInsToday: number }).totalCheckInsToday >= 3);

  const dashRes = await apiRequest(server, "GET", "/api/v1/attendance/dashboard", {
    token: orgAOwnerToken,
  });
  assert.equal(dashRes.status, 200);
  const dash = dashRes.body.data as {
    peakAttendanceHours: unknown[];
    membersWithDecliningAttendance: Array<{ memberId: string; riskCategory: string; reasons: string[] }>;
  };
  assert.ok(dash.peakAttendanceHours.length >= 1);

  // Low-attendance risk detection flags inactiveLowVisitMemberId (joined Oct 1, 0 visits)
  const flaggedLow = dash.membersWithDecliningAttendance.find(
    (m) => m.memberId === inactiveLowVisitMemberId
  );
  assert.ok(flaggedLow, "Inactive active-plan member should be flagged by low-attendance detection");
  assert.ok(["MEDIUM", "HIGH"].includes(flaggedLow.riskCategory));
  assert.ok(flaggedLow.reasons.length >= 1);

  // Trainer & Receptionist CANNOT access analytics dashboard (403)
  const recDash = await apiRequest(server, "GET", "/api/v1/attendance/dashboard", {
    token: orgAReceptionistToken,
  });
  assert.equal(recDash.status, 403);

  // Branch 1 Manager CANNOT query Branch 2 attendance (403)
  const mgrBranch2 = await apiRequest(
    server,
    "GET",
    `/api/v1/attendance?branchId=${orgABranch2Id}`,
    { token: orgAManagerToken }
  );
  assert.equal(mgrBranch2.status, 403);

  // Org B CANNOT access Org A member attendance or check-in Org A member (404)
  const crossMemberHist = await apiRequest(
    server,
    "GET",
    `/api/v1/attendance/member/${activeMemberId}`,
    { token: orgBOwnerToken }
  );
  assert.equal(crossMemberHist.status, 404);

  const crossCheckin = await apiRequest(server, "POST", "/api/v1/attendance/check-in", {
    token: orgBOwnerToken,
    body: { memberId: activeMemberId, method: "RFID" },
  });
  assert.equal(crossCheckin.status, 404);
});
