import assert from "node:assert/strict";
import crypto from "node:crypto";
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
  };
}

function apiRequest(
  server: http.Server,
  method: string,
  path: string,
  options?: { body?: unknown; token?: string; extraHeaders?: Record<string, string> }
): Promise<ApiResponse> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      return reject(new Error("Invalid server address"));
    }
    const payload = options?.body !== undefined ? JSON.stringify(options.body) : undefined;
    const headers: Record<string, string> = {
      Connection: "close",
      ...(options?.extraHeaders ?? {}),
    };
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

function makeDescriptor(seed: number): number[] {
  // Deterministic Mulberry32 PRNG producing nearly orthogonal unit vectors per seed
  let s = (seed * 2654435761) >>> 0;
  const raw = Array.from({ length: 64 }, () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  });
  const mean = raw.reduce((sum, x) => sum + x, 0) / raw.length;
  const centered = raw.map((v) => v - mean);
  const norm = Math.sqrt(centered.reduce((sum, x) => sum + x * x, 0)) || 1;
  return centered.map((v) => Number((v / norm).toFixed(6)));
}

let server: http.Server;
const runId = `${Date.now()}${Math.floor(Math.random() * 900 + 100)}`;

let orgAId = "";
let orgBId = "";
let branch1Id = "";
let branch2Id = "";
let orgAOwnerToken = "";
let orgBOwnerToken = "";

let activeMemberId = "";
let expiredMemberId = "";
let inactiveMemberId = "";
let branch2MemberId = "";

let fpDeviceId = "";
let faceDeviceId = "";
const webhookDeviceIdentifier = `ZK-HOOK-${runId.slice(-5)}`;
const webhookSecret = "super_secret_biometric_device_key_2026";
const activeMemberFpRef = `FP-ACTIVE-${runId.slice(-6)}`;
const branch2MemberFpRef = `FP-BR2-${runId.slice(-6)}`;
const activeFaceDescriptor = makeDescriptor(3);
const branch2FaceDescriptor = makeDescriptor(9);
const unknownFaceDescriptor = makeDescriptor(27);

before(async () => {
  console.error("[bio-test] starting server");
  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  console.error("[bio-test] registering org A");

  // Register Org A
  const emailA = `bio.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Vikram Owner",
        email: emailA,
        phone: `+91 98710 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `VYQORA Biometric Test A ${runId}`,
        businessEmail: `ops.ba.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4122 8800",
        address: "Indiranagar 100ft Rd",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "Indiranagar Main", address: "100ft Rd", phone: "+91 98710 11001" },
    },
  });
  assert.equal(regA.status, 201);
  const aData = regA.body.data as { organization: { id: string }; branch: { id: string } };
  orgAId = aData.organization.id;
  branch1Id = aData.branch.id;
  console.error("[bio-test] granting pro plan A", orgAId);
  await grantProPlanForTest(orgAId);
  console.error("[bio-test] logging in A");

  const loginA = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "StrongPassword1" },
  });
  console.error("[bio-test] loginA status", loginA.status);
  assert.equal(loginA.status, 200);
  orgAOwnerToken = (loginA.body.data as { accessToken: string }).accessToken;

  // Create Branch 2 in Org A
  console.error("[bio-test] creating branch 2");
  const br2Res = await apiRequest(server, "POST", "/api/v1/branches", {
    token: orgAOwnerToken,
    body: {
      code: `BIO-${runId.slice(-4)}`,
      name: "Koramangala Studio",
      city: "Bengaluru",
      address: "80ft Rd",
      phone: "+91 98710 22002",
    },
  });
  console.error("[bio-test] br2 status", br2Res.status, JSON.stringify(br2Res.body));
  assert.equal(br2Res.status, 201);
  branch2Id = (br2Res.body.data as { id: string }).id;

  // Register Org B for strict tenant isolation checks
  console.error("[bio-test] registering org B");
  const emailB = `bio.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Rohan Other",
        email: emailB,
        phone: `+91 98720 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `VYQORA Biometric Test B ${runId}`,
        businessEmail: `ops.bb.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4122 9900",
        address: "MG Road",
        city: "Pune",
        state: "Maharashtra",
      },
      branch: { name: "MG Branch", address: "MG Rd", phone: "+91 98720 11001" },
    },
  });
  console.error("[bio-test] regB status", regB.status);
  assert.equal(regB.status, 201);
  orgBId = (regB.body.data as { organization: { id: string } }).organization.id;
  await grantProPlanForTest(orgBId);
  const loginB = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailB, password: "StrongPassword1" },
  });
  console.error("[bio-test] loginB status", loginB.status);
  orgBOwnerToken = (loginB.body.data as { accessToken: string }).accessToken;

  // Membership Plan in Org A
  console.error("[bio-test] creating membership plan");
  const planRes = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      code: `BIO-${runId.slice(-5)}`,
      name: "Biometric Pro Pass",
      category: "STANDARD",
      durationValue: 1,
      durationUnit: "MONTHS",
      basePriceInr: 2000,
      registrationFeeInr: 0,
      defaultDiscountInr: 0,
      accessScope: "All Branches",
    },
  });
  assert.equal(planRes.status, 201, `planRes failed: ${JSON.stringify(planRes.body)}`);
  const planId = (planRes.body.data as { id: string }).id;
  console.error("[bio-test] creating members");

  // Create Members (active with photo, expired, inactive, branch 2 member)
  const createMem = async (name: string, branch: string, status = "ACTIVE", withPhoto = false) => {
    const res = await apiRequest(server, "POST", "/api/v1/members", {
      token: orgAOwnerToken,
      body: {
        branchId: branch,
        fullName: name,
        avatarUrl: withPhoto
          ? "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
          : undefined,
        phone: `+91 97${Math.floor(10000000 + Math.random() * 89999999)}`,
        gender: "MALE",
        status,
      },
    });
    assert.equal(res.status, 201);
    return (res.body.data as { id: string }).id;
  };

  activeMemberId = await createMem("Aarav Active", branch1Id, "ACTIVE", true);
  expiredMemberId = await createMem("Karan Expired", branch1Id, "ACTIVE", false);
  inactiveMemberId = await createMem("Suresh Inactive", branch1Id, "INACTIVE", false);
  branch2MemberId = await createMem("Neha BranchTwo", branch2Id, "ACTIVE", false);

  // Assign active membership to activeMember & branch2Member
  for (const [mId, brId] of [
    [activeMemberId, branch1Id],
    [branch2MemberId, branch2Id],
  ]) {
    const msRes = await apiRequest(server, "POST", "/api/v1/memberships", {
      token: orgAOwnerToken,
      body: {
        memberId: mId,
        branchId: brId,
        membershipPlanId: planId,
        startDate: new Date().toISOString(),
        paymentStatus: "PAID",
      },
    });
    assert.equal(msRes.status, 201);
  }

  // Assign expired membership cleanly directly in DB for expiredMemberId
  const pastStart = new Date(Date.now() - 60 * 86400000);
  const pastEnd = new Date(Date.now() - 10 * 86400000);
  await prisma.membership.create({
    data: {
      organizationId: orgAId,
      branchId: branch1Id,
      memberId: expiredMemberId,
      membershipPlanId: planId,
      startDate: pastStart,
      endDate: pastEnd,
      basePriceInr: 2000,
      finalAmountInr: 2000,
      status: "EXPIRED",
      paymentStatus: "PAID",
    },
  });
  console.error("[bio-test] before() setup complete");
});

after(async () => {
  if (server) {
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
  await prisma.$disconnect();
});

test("1. Hardware matrix & branch biometric device management (with redacted secrets)", async () => {
  const matrixRes = await apiRequest(server, "GET", "/api/v1/biometrics/hardware-matrix", {
    token: orgAOwnerToken,
  });
  assert.equal(matrixRes.status, 200);
  const matrix = matrixRes.body.data as Array<{ vendor: string }>;
  assert.ok(matrix.some((m) => m.vendor === "ZKTECO_ESSL"));
  assert.ok(matrix.some((m) => m.vendor === "EDGE_FACE_CAMERA"));

  const fpDevRes = await apiRequest(server, "POST", "/api/v1/biometrics/devices", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceName: "Branch 1 ZKTeco Gate",
      deviceType: "FINGERPRINT_SCANNER",
      vendor: "ZKTECO_ESSL",
      deviceIdentifier: webhookDeviceIdentifier,
      apiSecret: webhookSecret,
      connectionStatus: "ONLINE",
      isSimulationMode: false,
    },
  });
  assert.equal(fpDevRes.status, 201);
  const devData = fpDevRes.body.data as Record<string, unknown>;
  fpDeviceId = String(devData.id);
  assert.equal(devData.hasApiSecret, true);
  assert.equal(devData.encryptedApiSecret, undefined);

  const faceDevRes = await apiRequest(server, "POST", "/api/v1/biometrics/devices", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceName: "Branch 1 Face Camera",
      deviceType: "FACE_CAMERA",
      vendor: "EDGE_FACE_CAMERA",
      deviceIdentifier: `CAM-BR1-${runId.slice(-5)}`,
      connectionStatus: "ONLINE",
    },
  });
  assert.equal(faceDevRes.status, 201);
  faceDeviceId = (faceDevRes.body.data as { id: string }).id;
});

test("2. Consent gate, AES-256 encrypted fingerprint/face enrollment, and member biometric status", async () => {
  // Blocked without explicit consent
  const noConsentFp = await apiRequest(server, "POST", "/api/v1/biometrics/enroll/fingerprint", {
    token: orgAOwnerToken,
    body: {
      memberId: activeMemberId,
      branchId: branch1Id,
      deviceId: fpDeviceId,
      fingerIndex: 2,
      fingerLabel: "Right Index",
      biometricReference: activeMemberFpRef,
      consentGiven: false,
    },
  });
  assert.equal(noConsentFp.status, 400);

  // Poor face quality & failed liveness blocked
  const poorFace = await apiRequest(server, "POST", "/api/v1/biometrics/enroll/face", {
    token: orgAOwnerToken,
    body: {
      memberId: activeMemberId,
      branchId: branch1Id,
      descriptor: activeFaceDescriptor,
      qualityScore: 0.32,
      livenessScore: 0.4,
      livenessVerified: false,
      consentGiven: true,
    },
  });
  assert.equal(poorFace.status, 400);

  // Enroll Active Member fingerprint (Right Index) + consent
  const fpRes = await apiRequest(server, "POST", "/api/v1/biometrics/enroll/fingerprint", {
    token: orgAOwnerToken,
    body: {
      memberId: activeMemberId,
      branchId: branch1Id,
      deviceId: fpDeviceId,
      fingerIndex: 2,
      fingerLabel: "Right Index",
      biometricReference: activeMemberFpRef,
      sdkProvider: "ZKTECO_ESSL",
      qualityScore: 95,
      consentGiven: true,
    },
  });
  assert.equal(fpRes.status, 201);

  // Enroll Active Member face recognition template
  const faceRes = await apiRequest(server, "POST", "/api/v1/biometrics/enroll/face", {
    token: orgAOwnerToken,
    body: {
      memberId: activeMemberId,
      branchId: branch1Id,
      deviceId: faceDeviceId,
      descriptor: activeFaceDescriptor,
      sdkProvider: "EDGE_FACE_CAMERA",
      qualityScore: 0.91,
      livenessScore: 0.92,
      livenessVerified: true,
      lightingOk: true,
      faceCentered: true,
      consentGiven: true,
    },
  });
  assert.equal(faceRes.status, 201);

  // Enroll Branch 2 member + Expired member + Inactive member for edge/isolation scenarios
  for (const [mId, brId, fpToken, faceVec] of [
    [branch2MemberId, branch2Id, branch2MemberFpRef, branch2FaceDescriptor],
    [expiredMemberId, branch1Id, `FP-EXP-${runId.slice(-5)}`, makeDescriptor(15)],
    [inactiveMemberId, branch1Id, `FP-INACT-${runId.slice(-5)}`, makeDescriptor(19)],
  ] as const) {
    const fRes = await apiRequest(server, "POST", "/api/v1/biometrics/enroll/fingerprint", {
      token: orgAOwnerToken,
      body: {
        memberId: mId,
        branchId: brId,
        biometricReference: fpToken,
        consentGiven: true,
      },
    });
    assert.equal(fRes.status, 201);
    const fcRes = await apiRequest(server, "POST", "/api/v1/biometrics/enroll/face", {
      token: orgAOwnerToken,
      body: {
        memberId: mId,
        branchId: brId,
        descriptor: faceVec,
        qualityScore: 0.9,
        livenessScore: 0.9,
        livenessVerified: true,
        consentGiven: true,
      },
    });
    assert.equal(fcRes.status, 201);
  }

  // Verify encrypted storage & redacted API output
  const statusRes = await apiRequest(
    server,
    "GET",
    `/api/v1/biometrics/members/${activeMemberId}/status`,
    { token: orgAOwnerToken }
  );
  assert.equal(statusRes.status, 200);
  const statusData = statusRes.body.data as Record<string, unknown>;
  assert.equal(statusData.photoRegistered, true);
  assert.equal(statusData.fingerprintRegistered, true);
  assert.equal(statusData.faceRegistered, true);
  assert.equal(statusData.consentGiven, true);
  const serializedEnrollments = JSON.stringify(statusData.enrollments);
  assert.ok(!serializedEnrollments.includes("encryptedTemplate"));
  assert.ok(!serializedEnrollments.includes(activeMemberFpRef));
});

test("3. Simulation Mode edge scenarios (must NEVER create real Attendance records)", async () => {
  const beforeCount = await prisma.attendance.count({ where: { organizationId: orgAId } });

  // 3a. Successful simulated fingerprint & face
  const simFp = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceId: fpDeviceId,
      biometricReference: activeMemberFpRef,
      isSimulated: true,
    },
  });
  assert.equal(simFp.status, 200);
  assert.equal((simFp.body.data as { recognized: boolean; attendanceRecorded: boolean; isSimulated: boolean }).recognized, true);
  assert.equal((simFp.body.data as { attendanceRecorded: boolean }).attendanceRecorded, false);
  assert.equal((simFp.body.data as { isSimulated: boolean }).isSimulated, true);

  const simFace = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceId: faceDeviceId,
      descriptor: activeFaceDescriptor,
      qualityScore: 0.9,
      livenessScore: 0.9,
      livenessVerified: true,
      isSimulated: true,
    },
  });
  assert.equal(simFace.status, 200);
  assert.equal((simFace.body.data as { recognized: boolean; attendanceRecorded: boolean }).recognized, true);
  assert.equal((simFace.body.data as { attendanceRecorded: boolean }).attendanceRecorded, false);

  // 3b. Unknown fingerprint & unknown face
  const unknownFp = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: { branchId: branch1Id, biometricReference: "FP-UNKNOWN-XYZ", isSimulated: true },
  });
  assert.equal(unknownFp.status, 200);
  assert.equal((unknownFp.body.data as { recognized: boolean }).recognized, false);

  const unknownFace = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      descriptor: unknownFaceDescriptor,
      qualityScore: 0.9,
      livenessScore: 0.9,
      livenessVerified: true,
      isSimulated: true,
    },
  });
  assert.equal(unknownFace.status, 200);
  assert.equal((unknownFace.body.data as { recognized: boolean }).recognized, false);

  // 3c. Expired & Inactive member check-in rejection
  const expScan = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: { branchId: branch1Id, biometricReference: `FP-EXP-${runId.slice(-5)}`, isSimulated: true },
  });
  assert.equal((expScan.body.data as { processingStatus: string }).processingStatus, "REJECTED");

  const inactScan = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: { branchId: branch1Id, biometricReference: `FP-INACT-${runId.slice(-5)}`, isSimulated: true },
  });
  assert.equal((inactScan.body.data as { processingStatus: string }).processingStatus, "REJECTED");

  // 3d. Liveness failed & poor quality
  const livenessFail = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      descriptor: activeFaceDescriptor,
      qualityScore: 0.9,
      livenessScore: 0.4,
      livenessVerified: false,
      isSimulated: true,
    },
  });
  const livenessData = livenessFail.body.data as { processingStatus: string; message: string };
  assert.equal(livenessData.processingStatus, "REJECTED");
  assert.ok(livenessData.message.includes("Liveness verification failed"));

  const poorQualityFail = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      descriptor: activeFaceDescriptor,
      qualityScore: 0.35,
      livenessScore: 0.9,
      livenessVerified: true,
      lightingOk: false,
      isSimulated: true,
    },
  });
  const poorData = poorQualityFail.body.data as { processingStatus: string; message: string };
  assert.equal(poorData.processingStatus, "REJECTED");
  assert.ok(poorData.message.includes("Poor lighting"));

  // Confirm ZERO real attendance rows created by any simulation call
  const afterCount = await prisma.attendance.count({ where: { organizationId: orgAId } });
  assert.equal(afterCount, beforeCount);
});

test("4. Complete live E2E biometric journey, duplicate prevention, branch/org isolation, offline sync & webhook", async () => {
  // 4a. Disconnected device returns 503
  await apiRequest(server, "PATCH", `/api/v1/biometrics/devices/${fpDeviceId}`, {
    token: orgAOwnerToken,
    body: { connectionStatus: "DISCONNECTED" },
  });
  const offlineRes = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: { branchId: branch1Id, deviceId: fpDeviceId, biometricReference: activeMemberFpRef },
  });
  assert.equal(offlineRes.status, 503);

  await apiRequest(server, "PATCH", `/api/v1/biometrics/devices/${fpDeviceId}`, {
    token: orgAOwnerToken,
    body: { connectionStatus: "ONLINE" },
  });

  // 4b. Cross-branch isolation: Branch 2 member NOT recognized on Branch 1 scanner
  const crossBrFp = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: { branchId: branch1Id, deviceId: fpDeviceId, biometricReference: branch2MemberFpRef },
  });
  assert.equal((crossBrFp.body.data as { recognized: boolean }).recognized, false);

  const crossBrFace = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceId: faceDeviceId,
      descriptor: branch2FaceDescriptor,
      qualityScore: 0.92,
      livenessScore: 0.92,
      livenessVerified: true,
    },
  });
  assert.equal((crossBrFace.body.data as { recognized: boolean }).recognized, false);

  // 4c. Live Fingerprint Check-In -> Recorded in PostgreSQL + confirmation screen
  const liveFp = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/fingerprint", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceId: fpDeviceId,
      biometricReference: activeMemberFpRef,
    },
  });
  assert.equal(liveFp.status, 200);
  const liveFpData = liveFp.body.data as {
    recognized: boolean;
    attendanceRecorded: boolean;
    attendanceId: string;
    confirmation: { memberName: string; attendanceMethod: string; branchName: string; membershipStatus: string };
  };
  assert.equal(liveFpData.recognized, true);
  assert.equal(liveFpData.attendanceRecorded, true);
  assert.equal(liveFpData.confirmation.attendanceMethod, "Fingerprint");
  assert.equal(liveFpData.confirmation.memberName, "Aarav Active");

  // 4d. Immediate second scan (face recognition) while checked-in hits duplicate check-in rule
  const dupScan = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceId: faceDeviceId,
      descriptor: activeFaceDescriptor,
      qualityScore: 0.92,
      livenessScore: 0.92,
      livenessVerified: true,
    },
  });
  assert.equal((dupScan.body.data as { processingStatus: string }).processingStatus, "DUPLICATE");

  // 4e. Member checks out -> scans Face Recognition -> Recorded with FACE_RECOGNITION
  const outRes = await apiRequest(server, "POST", "/api/v1/attendance/check-out", {
    token: orgAOwnerToken,
    body: { memberId: activeMemberId, branchId: branch1Id },
  });
  assert.equal(outRes.status, 200);

  const liveFace = await apiRequest(server, "POST", "/api/v1/biometrics/attendance/face", {
    token: orgAOwnerToken,
    body: {
      branchId: branch1Id,
      deviceId: faceDeviceId,
      descriptor: activeFaceDescriptor,
      qualityScore: 0.94,
      livenessScore: 0.91,
      livenessVerified: true,
    },
  });
  assert.equal(liveFace.status, 200);
  const liveFaceData = liveFace.body.data as {
    recognized: boolean;
    attendanceRecorded: boolean;
    confirmation: { attendanceMethod: string };
  };
  assert.equal(liveFaceData.recognized, true);
  assert.equal(liveFaceData.attendanceRecorded, true);
  assert.equal(liveFaceData.confirmation.attendanceMethod, "Face Recognition");

  // 4f. Attendance Dashboard reports Fingerprint + Face Recognition counts & Last Activity
  const dashRes = await apiRequest(server, "GET", "/api/v1/attendance/dashboard", {
    token: orgAOwnerToken,
  });
  assert.equal(dashRes.status, 200);
  const dash = dashRes.body.data as {
    fingerprintCheckInsToday: number;
    faceRecognitionCheckInsToday: number;
    lastAttendanceActivity: Array<{ memberId: string }>;
  };
  assert.ok(dash.fingerprintCheckInsToday >= 1);
  assert.ok(dash.faceRecognitionCheckInsToday >= 1);
  assert.ok(dash.lastAttendanceActivity.some((item) => item.memberId === activeMemberId));

  // 4g. Cross-organization tenant isolation
  const crossOrg = await apiRequest(
    server,
    "GET",
    `/api/v1/biometrics/members/${activeMemberId}/status`,
    { token: orgBOwnerToken }
  );
  assert.equal(crossOrg.status, 404);

  // 4h. Signed webhook verification (invalid HMAC rejected 401; valid HMAC processed)
  const webhookPayload = {
    deviceIdentifier: webhookDeviceIdentifier,
    branchId: branch1Id,
    eventType: "FINGERPRINT",
    eventIdentifier: `EVT-HOOK-${runId}`,
    biometricReference: branch2MemberFpRef,
    confidenceScore: 97,
  };
  const badHook = await apiRequest(server, "POST", "/api/v1/biometrics/webhooks/device-event", {
    body: webhookPayload,
    extraHeaders: { "x-biometric-signature": "sha256=deadbeef" },
  });
  assert.equal(badHook.status, 401);

  const rawHook = JSON.stringify(webhookPayload);
  const validSig =
    "sha256=" + crypto.createHmac("sha256", webhookSecret).update(rawHook).digest("hex");
  const goodHook = await apiRequest(server, "POST", "/api/v1/biometrics/webhooks/device-event", {
    body: webhookPayload,
    extraHeaders: { "x-biometric-signature": validSig },
  });
  assert.equal(goodHook.status, 200);

  // 4i. Secure removal of member biometrics
  const delRes = await apiRequest(
    server,
    "DELETE",
    `/api/v1/biometrics/members/${activeMemberId}`,
    {
      token: orgAOwnerToken,
      body: { reason: "Member opted out during E2E test" },
    }
  );
  assert.equal(delRes.status, 200);
  const afterDelScan = await apiRequest(
    server,
    "POST",
    "/api/v1/biometrics/attendance/fingerprint",
    {
      token: orgAOwnerToken,
      body: { branchId: branch1Id, biometricReference: activeMemberFpRef },
    }
  );
  assert.equal((afterDelScan.body.data as { recognized: boolean }).recognized, false);
});
