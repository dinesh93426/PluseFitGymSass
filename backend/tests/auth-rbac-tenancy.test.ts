import assert from "node:assert/strict";
import test, { after, before } from "node:test";
import http from "node:http";
import jwt from "jsonwebtoken";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { env } from "../src/config/env";
import { clearTestEmailOutbox, getTestEmailOutbox } from "../src/services/email.service";

interface ApiResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  body: {
    success: boolean;
    message: string;
    data?: Record<string, unknown>;
    errors?: unknown[];
  };
}

function apiRequest(
  server: http.Server,
  method: string,
  path: string,
  options?: {
    body?: unknown;
    token?: string;
    cookie?: string;
  }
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
    if (options?.cookie) {
      headers.Cookie = options.cookie;
    }

    const req = http.request(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
        method,
        headers,
      },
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
              body: JSON.parse(raw),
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

function extractRefreshCookie(headers: http.IncomingHttpHeaders): string {
  const setCookie = headers["set-cookie"];
  assert.ok(Array.isArray(setCookie) && setCookie.length > 0, "Expected Set-Cookie header");
  const match = setCookie.find((c) => c.startsWith("pulsefit_refresh_token="));
  assert.ok(match, "Expected pulsefit_refresh_token cookie");
  assert.ok(match.toLowerCase().includes("httponly"), "Refresh cookie must be HttpOnly");
  return match.split(";")[0]!;
}

let server: http.Server;
const runId = Date.now().toString(36);

// Shared state across ordered integration suite
let orgAId = "";
let orgABranch1Id = "";
let orgABranch2Id = "";
let orgAOwnerToken = "";
let orgAOwnerCookie = "";
let orgAOwnerId = "";

let orgAManagerToken = "";
let orgAManagerId = "";
let orgATrainerToken = "";
let orgAReceptionistToken = "";
let orgAAccountantToken = "";

let orgBId = "";
let orgBBranch1Id = "";
let orgBOwnerToken = "";

let orgAMemberBranch1Id = "";

before(async () => {
  clearTestEmailOutbox();
  const app = createApp();
  server = app.listen(0);
});

after(async () => {
  // Clean up test-created organizations inside the isolated test schema
  if (orgAId || orgBId) {
    await prisma.organization.deleteMany({
      where: { id: { in: [orgAId, orgBId].filter(Boolean) } },
    });
  }
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await prisma.$disconnect();
});

test("1. Organization registration creates Org A + Branch + Owner, rejects duplicate email, and verifies email", async () => {
  const emailA = `owner.a.${runId}@pulsefit-test.in`;

  const regRes = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Aarav Mehta",
        email: emailA,
        phone: `+91 98100 ${runId.slice(-5).padStart(5, "1")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Alpha Barbell ${runId}`,
        businessEmail: `ops.a.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4400 1100",
        address: "12 MG Road",
        city: "Bengaluru",
        state: "Karnataka",
        country: "India",
        gstin: "29AABCA1111M1Z5",
      },
      branch: {
        name: "Indiranagar Main",
        address: "100 Ft Road, Indiranagar",
        phone: "+91 98100 22001",
      },
    },
  });

  assert.equal(regRes.status, 201);
  assert.equal(regRes.body.success, true);

  const data = regRes.body.data as {
    organization: { id: string };
    branch: { id: string };
    user: { id: string; emailVerified: boolean };
  };
  orgAId = data.organization.id;
  orgABranch1Id = data.branch.id;
  orgAOwnerId = data.user.id;
  assert.equal(data.user.emailVerified, false);

  // Duplicate email rejection
  const dupRes = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Duplicate User",
        email: emailA,
        phone: "+91 98100 99999",
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: "Dup Gym",
        businessEmail: "dup@pulsefit-test.in",
        businessPhone: "+91 80 4400 9999",
        address: "99 MG Road",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Main", address: "Main St", phone: "+91 98100 88888" },
    },
  });
  assert.equal(dupRes.status, 409);

  // Email verification from captured test outbox
  const verifyMail = getTestEmailOutbox().find((m) => m.to === emailA && m.kind === "EMAIL_VERIFICATION");
  assert.ok(verifyMail?.token, "Verification token should be sent via emailService");

  const verifyRes = await apiRequest(server, "POST", "/api/v1/auth/verify-email", {
    body: { token: verifyMail.token },
  });
  assert.equal(verifyRes.status, 200);

  // Token cannot be reused
  const replayVerify = await apiRequest(server, "POST", "/api/v1/auth/verify-email", {
    body: { token: verifyMail.token },
  });
  assert.equal(replayVerify.status, 400);
});

test("2. Login, incorrect password, expired access token, refresh rotation & reuse detection, logout", async () => {
  const emailA = `owner.a.${runId}@pulsefit-test.in`;

  // Wrong password
  const badLogin = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "WrongPassword9" },
  });
  assert.equal(badLogin.status, 401);

  // Valid login
  const loginRes = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "StrongPassword1" },
  });
  assert.equal(loginRes.status, 200);
  const data = loginRes.body.data as {
    accessToken: string;
    user: { id: string; emailVerified: boolean };
    organization: { id: string };
    roles: string[];
    permissions: string[];
    refreshToken?: string;
  };
  assert.equal(data.refreshToken, undefined, "Raw refresh token must not appear in JSON body");
  assert.equal(data.user.emailVerified, true);
  assert.ok(data.roles.includes("GYM_OWNER"));
  assert.ok(data.permissions.includes("members.view"));

  orgAOwnerToken = data.accessToken;
  orgAOwnerCookie = extractRefreshCookie(loginRes.headers);

  // Expired access token check
  const expiredToken = jwt.sign(
    { sub: orgAOwnerId, orgId: orgAId, type: "access" },
    env.jwtAccessSecret,
    { expiresIn: -10 }
  );
  const expiredRes = await apiRequest(server, "GET", "/api/v1/auth/me", {
    token: expiredToken,
  });
  assert.equal(expiredRes.status, 401);

  // Valid /me check
  const meRes = await apiRequest(server, "GET", "/api/v1/auth/me", {
    token: orgAOwnerToken,
  });
  assert.equal(meRes.status, 200);

  // Refresh token rotation
  const refreshRes = await apiRequest(server, "POST", "/api/v1/auth/refresh", {
    cookie: orgAOwnerCookie,
  });
  assert.equal(refreshRes.status, 200);
  const rotatedCookie = extractRefreshCookie(refreshRes.headers);
  assert.notEqual(rotatedCookie, orgAOwnerCookie, "Refresh token must rotate");

  // Replaying old cookie detects reuse & revokes family
  const reuseRes = await apiRequest(server, "POST", "/api/v1/auth/refresh", {
    cookie: orgAOwnerCookie,
  });
  assert.equal(reuseRes.status, 401);

  // New cookie from that revoked family is now also invalid
  const postRevokeRes = await apiRequest(server, "POST", "/api/v1/auth/refresh", {
    cookie: rotatedCookie,
  });
  assert.equal(postRevokeRes.status, 401);

  // Re-login + logout
  const login2 = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "StrongPassword1" },
  });
  orgAOwnerToken = (login2.body.data as { accessToken: string }).accessToken;
  const cookie2 = extractRefreshCookie(login2.headers);

  const logoutRes = await apiRequest(server, "POST", "/api/v1/auth/logout", {
    cookie: cookie2,
  });
  assert.equal(logoutRes.status, 200);

  const refreshAfterLogout = await apiRequest(server, "POST", "/api/v1/auth/refresh", {
    cookie: cookie2,
  });
  assert.equal(refreshAfterLogout.status, 401);
});

test("3. Password reset flow updates password, invalidates sessions, and blocks token reuse", async () => {
  const emailA = `owner.a.${runId}@pulsefit-test.in`;

  const loginRes = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "StrongPassword1" },
  });
  const preResetCookie = extractRefreshCookie(loginRes.headers);

  // Generic 200 even for non-existent email
  const unknownReset = await apiRequest(server, "POST", "/api/v1/auth/forgot-password", {
    body: { email: "nobody@pulsefit-test.in" },
  });
  assert.equal(unknownReset.status, 200);

  clearTestEmailOutbox();
  const forgotRes = await apiRequest(server, "POST", "/api/v1/auth/forgot-password", {
    body: { email: emailA },
  });
  assert.equal(forgotRes.status, 200);

  const resetMail = getTestEmailOutbox().find((m) => m.to === emailA && m.kind === "PASSWORD_RESET");
  assert.ok(resetMail?.token, "Reset token should be sent via emailService");

  const resetRes = await apiRequest(server, "POST", "/api/v1/auth/reset-password", {
    body: { token: resetMail.token, newPassword: "NewStrongPassword2" },
  });
  assert.equal(resetRes.status, 200);

  // Old refresh session invalidated
  const oldSessionRefresh = await apiRequest(server, "POST", "/api/v1/auth/refresh", {
    cookie: preResetCookie,
  });
  assert.equal(oldSessionRefresh.status, 401);

  // Token cannot be reused
  const replayReset = await apiRequest(server, "POST", "/api/v1/auth/reset-password", {
    body: { token: resetMail.token, newPassword: "AnotherPassword3" },
  });
  assert.equal(replayReset.status, 400);

  // Login with new password succeeds
  const loginNew = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: { email: emailA, password: "NewStrongPassword2" },
  });
  assert.equal(loginNew.status, 200);
  orgAOwnerToken = (loginNew.body.data as { accessToken: string }).accessToken;
});

test("4. Role-Based Access Control across Owner, Branch Manager, Trainer, Receptionist, Accountant", async () => {
  // Owner creates Branch 2 in Org A
  const br2Res = await apiRequest(server, "POST", "/api/v1/branches", {
    token: orgAOwnerToken,
    body: {
      code: `KOR-${runId.slice(-4)}`,
      name: "Koramangala Studio",
      city: "Bengaluru",
      address: "80 Ft Road, Koramangala",
      phone: "+91 98100 22002",
      openingDate: "2026-03-01",
      capacity: 320,
      monthlyRevenueTarget: 725000,
      openHours: "05:00 AM - 11:00 PM",
      status: "ACTIVE",
    },
  });
  assert.equal(br2Res.status, 201);
  const createdBranch = br2Res.body.data as {
    id: string;
    status: string;
    capacity: number;
    monthlyRevenueTarget: number | string;
    openHours: string;
  };
  orgABranch2Id = createdBranch.id;
  assert.equal(createdBranch.status, "ACTIVE");
  assert.equal(createdBranch.capacity, 320);
  assert.equal(Number(createdBranch.monthlyRevenueTarget), 725000);
  assert.equal(createdBranch.openHours, "05:00 AM - 11:00 PM");

  const duplicateBranch = await apiRequest(server, "POST", "/api/v1/branches", {
    token: orgAOwnerToken,
    body: {
      code: `KOR-${runId.slice(-4)}`,
      name: "Duplicate Branch",
      city: "Bengaluru",
      address: "80 Ft Road, Koramangala",
      phone: "+91 98100 22002",
    },
  });
  assert.equal(duplicateBranch.status, 409);

  const branchDetails = await apiRequest(
    server,
    "GET",
    `/api/v1/branches/${orgABranch2Id}`,
    { token: orgAOwnerToken }
  );
  assert.equal(branchDetails.status, 200);
  assert.equal((branchDetails.body.data as { id: string }).id, orgABranch2Id);

  const branchUpdate = await apiRequest(server, "PATCH", `/api/v1/branches/${orgABranch2Id}`, {
    token: orgAOwnerToken,
    body: { monthlyRevenueTarget: 800000 },
  });
  assert.equal(branchUpdate.status, 200);
  assert.equal(
    Number((branchUpdate.body.data as { monthlyRevenueTarget: number | string }).monthlyRevenueTarget),
    800000
  );

  const branchList = await apiRequest(server, "GET", "/api/v1/branches", {
    token: orgAOwnerToken,
  });
  assert.equal(branchList.status, 200);
  const persistedBranches = (branchList.body.data as { branches: Array<{ id: string; monthlyRevenueTarget: number | string }> }).branches;
  assert.equal(
    Number(persistedBranches.find((branch) => branch.id === orgABranch2Id)?.monthlyRevenueTarget),
    800000
  );

  const createRoleUser = async (slug: string, emailPrefix: string, branchIds: string[]) => {
    const email = `${emailPrefix}.${runId}@pulsefit-test.in`;
    const res = await apiRequest(server, "POST", "/api/v1/users", {
      token: orgAOwnerToken,
      body: {
        fullName: `${emailPrefix} User`,
        email,
        password: "RolePassword1",
        roleSlugs: [slug],
        branchIds,
        allBranchesAccess: false,
      },
    });
    assert.equal(res.status, 201);
    const id = (res.body.data as { id: string }).id;
    const login = await apiRequest(server, "POST", "/api/v1/auth/login", {
      body: { email, password: "RolePassword1" },
    });
    assert.equal(login.status, 200);
    return { id, token: (login.body.data as { accessToken: string }).accessToken };
  };

  const mgr = await createRoleUser("BRANCH_MANAGER", "mgr", [orgABranch1Id]);
  orgAManagerId = mgr.id;
  orgAManagerToken = mgr.token;

  const nonOwnerPasswordReset = await apiRequest(
    server,
    "PATCH",
    `/api/v1/users/${orgAManagerId}/password`,
    {
      token: orgAManagerToken,
      body: { password: "ManagerReset2" },
    }
  );
  assert.equal(nonOwnerPasswordReset.status, 403);

  const ownerPasswordReset = await apiRequest(
    server,
    "PATCH",
    `/api/v1/users/${orgAManagerId}/password`,
    {
      token: orgAOwnerToken,
      body: { password: "ManagerReset2" },
    }
  );
  assert.equal(ownerPasswordReset.status, 200);
  const oldManagerLogin = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: {
      email: `mgr.${runId}@pulsefit-test.in`,
      password: "RolePassword1",
    },
  });
  assert.equal(oldManagerLogin.status, 401);
  const newManagerLogin = await apiRequest(server, "POST", "/api/v1/auth/login", {
    body: {
      email: `mgr.${runId}@pulsefit-test.in`,
      password: "ManagerReset2",
    },
  });
  assert.equal(newManagerLogin.status, 200);
  orgAManagerToken = (newManagerLogin.body.data as { accessToken: string }).accessToken;

  const trn = await createRoleUser("TRAINER", "trn", [orgABranch1Id]);
  orgATrainerToken = trn.token;

  const branch2Trainer = await createRoleUser("TRAINER", "trn-b2", [orgABranch2Id]);
  const branchManagerAccessAttempt = await apiRequest(server, "POST", "/api/v1/users", {
    token: orgAOwnerToken,
    body: {
      fullName: "Unrestricted Branch Manager",
      email: `unrestricted-manager.${runId}@pulsefit-test.in`,
      password: "RolePassword1",
      roleSlugs: ["BRANCH_MANAGER"],
      branchIds: [orgABranch1Id],
      allBranchesAccess: true,
    },
  });
  assert.equal(branchManagerAccessAttempt.status, 400);

  const branchManagerWithoutBranch = await apiRequest(server, "POST", "/api/v1/users", {
    token: orgAOwnerToken,
    body: {
      fullName: "Unassigned Branch Manager",
      email: `unassigned-manager.${runId}@pulsefit-test.in`,
      password: "RolePassword1",
      roleSlugs: ["BRANCH_MANAGER"],
      branchIds: [],
    },
  });
  assert.equal(branchManagerWithoutBranch.status, 400);

  const scopedUsers = await apiRequest(server, "GET", "/api/v1/users", {
    token: orgAManagerToken,
  });
  assert.equal(scopedUsers.status, 200);
  const visibleUsers = (scopedUsers.body.data as { users: Array<{ id: string }> }).users;
  assert.equal(visibleUsers.some((user) => user.id === branch2Trainer.id), false);
  const hiddenBranchUser = await apiRequest(
    server,
    "GET",
    `/api/v1/users/${branch2Trainer.id}`,
    { token: orgAManagerToken }
  );
  assert.equal(hiddenBranchUser.status, 404);

  const rec = await createRoleUser("RECEPTIONIST", "rec", [orgABranch1Id]);
  orgAReceptionistToken = rec.token;

  const acc = await createRoleUser("ACCOUNTANT", "acc", [orgABranch1Id]);
  orgAAccountantToken = acc.token;

  // Owner creates member in Branch 1
  const mem1 = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      memberCode: `A-${runId}-1`,
      fullName: "Kiran Verma",
      email: `kiran.${runId}@example.in`,
      phone: `+91 99001 ${runId.slice(-5).padStart(5, "2")}`,
    },
  });
  assert.equal(mem1.status, 201);
  orgAMemberBranch1Id = (mem1.body.data as { id: string }).id;

  // Branch Manager CAN view/create members in assigned Branch 1, CANNOT create roles or view users in Org? (has users.view, lacks users.create)
  const mgrViewMem = await apiRequest(server, "GET", `/api/v1/members/${orgAMemberBranch1Id}`, {
    token: orgAManagerToken,
  });
  assert.equal(mgrViewMem.status, 200);

  const mgrCreateUser = await apiRequest(server, "POST", "/api/v1/users", {
    token: orgAManagerToken,
    body: {
      fullName: "Blocked",
      email: `blocked.${runId}@pulsefit-test.in`,
      password: "RolePassword1",
      roleSlugs: ["TRAINER"],
    },
  });
  assert.equal(mgrCreateUser.status, 403);

  // Branch Manager CANNOT access unauthorized Branch 2
  const mgrUnauthorizedBranch = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAManagerToken,
    body: {
      branchId: orgABranch2Id,
      memberCode: `A-${runId}-2`,
      fullName: "Unauthorized Branch Member",
      email: `unauth.${runId}@example.in`,
      phone: "+91 99001 55555",
    },
  });
  assert.equal(mgrUnauthorizedBranch.status, 403);

  // Trainer CAN view members, CANNOT create members
  const trnView = await apiRequest(server, "GET", "/api/v1/members", { token: orgATrainerToken });
  assert.equal(trnView.status, 200);
  const trnCreate = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgATrainerToken,
    body: {
      branchId: orgABranch1Id,
      memberCode: `A-${runId}-3`,
      fullName: "No Perm",
      email: `noperm.${runId}@example.in`,
      phone: "+91 99001 44444",
    },
  });
  assert.equal(trnCreate.status, 403);

  // Receptionist CAN create member in Branch 1, CANNOT view/manage users
  const recCreate = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAReceptionistToken,
    body: {
      branchId: orgABranch1Id,
      memberCode: `A-${runId}-4`,
      fullName: "Meera Reception",
      email: `meera.${runId}@example.in`,
      phone: `+91 99002 ${runId.slice(-5).padStart(5, "3")}`,
    },
  });
  assert.equal(recCreate.status, 201);
  const recUsers = await apiRequest(server, "GET", "/api/v1/users", { token: orgAReceptionistToken });
  assert.equal(recUsers.status, 403);

  // Accountant CAN view organization, CANNOT view/create members
  const accOrg = await apiRequest(server, "GET", "/api/v1/organizations/current", {
    token: orgAAccountantToken,
  });
  assert.equal(accOrg.status, 200);
  const accMembers = await apiRequest(server, "GET", "/api/v1/members", {
    token: orgAAccountantToken,
  });
  assert.equal(accMembers.status, 403);
});

test("5. Multi-tenancy isolation & anti-privilege-escalation across Org A and Org B", async () => {
  // Register Organization B
  const emailB = `owner.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Vikram Sethi",
        email: emailB,
        phone: `+91 98200 ${runId.slice(-5).padStart(5, "9")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Beta Iron ${runId}`,
        businessEmail: `ops.b.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4400 1100",
        address: "Linking Road",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Bandra West", address: "Linking Road, Bandra", phone: "+91 98200 11111" },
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

  // Org B owner cannot read Org A's member
  const crossMemberRead = await apiRequest(server, "GET", `/api/v1/members/${orgAMemberBranch1Id}`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossMemberRead.status, 404);

  // Org B owner cannot supply Org A's organizationId in query
  const crossOrgParam = await apiRequest(server, "GET", `/api/v1/members?organizationId=${orgAId}`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossOrgParam.status, 403);

  // Org B owner cannot modify Org A's Branch Manager user
  const crossUserPatch = await apiRequest(server, "PATCH", `/api/v1/users/${orgAManagerId}`, {
    token: orgBOwnerToken,
    body: { fullName: "Hacked Cross Org" },
  });
  assert.equal(crossUserPatch.status, 404);

  const crossBranchRead = await apiRequest(
    server,
    "GET",
    `/api/v1/branches/${orgABranch1Id}`,
    { token: orgBOwnerToken }
  );
  assert.equal(crossBranchRead.status, 404);

  // Org B owner cannot assign user to Org A's branch
  const crossBranchAssign = await apiRequest(server, "POST", `/api/v1/branches/${orgABranch1Id}/users`, {
    token: orgBOwnerToken,
    body: { userId: orgAManagerId },
  });
  assert.equal(crossBranchAssign.status, 404);

  // Org A's Branch Manager cannot elevate their own role or another user's role to GYM_OWNER
  const selfEscalate = await apiRequest(server, "PATCH", `/api/v1/users/${orgAManagerId}`, {
    token: orgAManagerToken,
    body: { roleSlugs: ["GYM_OWNER"] },
  });
  assert.equal(selfEscalate.status, 403);

  // Branch managers remain limited to their assigned branch.
  const assignB2 = await apiRequest(server, "POST", `/api/v1/branches/${orgABranch2Id}/users`, {
    token: orgAOwnerToken,
    body: { userId: orgAManagerId },
  });
  assert.equal(assignB2.status, 400);

  const mgrBranches = await apiRequest(server, "GET", "/api/v1/branches/accessible", {
    token: orgAManagerToken,
  });
  assert.equal(mgrBranches.status, 200);
  const branchesList = (mgrBranches.body.data as { branches: Array<{ id: string }> }).branches;
  assert.deepEqual(branchesList.map((branch) => branch.id), [orgABranch1Id]);

  // Verify Org B accessible branches only returns Org B's branch
  const orgBBranches = await apiRequest(server, "GET", "/api/v1/branches/accessible", {
    token: orgBOwnerToken,
  });
  const bBranchesList = (orgBBranches.body.data as { branches: Array<{ id: string }> }).branches;
  assert.deepEqual(
    bBranchesList.map((b) => b.id),
    [orgBBranch1Id]
  );
});
