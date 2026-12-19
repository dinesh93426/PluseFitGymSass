import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";

async function reqJson(
  server: http.Server,
  method: string,
  path: string,
  options?: { token?: string; body?: unknown }
) {
  const addr = server.address();
  if (!addr || typeof addr === "string") throw new Error("Invalid server address");
  const url = `http://127.0.0.1:${addr.port}${path}`;
  const res = await fetch(url, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(options?.token ? { Authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    json = { raw: text };
  }
  return { status: res.status, body: json };
}

test("Standalone Member Portal: branch-wise QR, mobile-only login, isolation, WhatsApp payment & owner verification", async () => {
  const app = createApp();
  const server = app.listen(0);
  const stamp = Date.now();

  try {
    // 1. Register Gym Owner + Branch A
    const reg = await reqJson(server, "POST", "/api/v1/auth/register-organization", {
      body: {
        owner: {
          fullName: "Portal Test Owner",
          email: `mp-owner-${stamp}@fitboat.test`,
          phone: `99110${String(stamp).slice(-5)}`,
          password: "PortalOwner@123",
          confirmPassword: "PortalOwner@123",
        },
        gym: {
          name: `FitBoat Test Gym ${stamp}`,
          businessEmail: `mp-gym-${stamp}@fitboat.test`,
          businessPhone: `99111${String(stamp).slice(-5)}`,
          address: "100 Indiranagar",
          city: "Bengaluru",
          state: "Karnataka",
          country: "India",
        },
        branch: {
          name: "Main Branch",
          address: "100 Indiranagar",
          phone: `99111${String(stamp).slice(-5)}`,
        },
      },
    });
    assert.equal(reg.status, 201);

    const login = await reqJson(server, "POST", "/api/v1/auth/login", {
      body: { email: `mp-owner-${stamp}@fitboat.test`, password: "PortalOwner@123" },
    });
    assert.equal(login.status, 200);
    const ownerToken = (login.body.data as { accessToken: string }).accessToken;
    const orgId = (login.body.data as { organization: { id: string } }).organization.id;

    // Allow multiple branches in test org subscription
    await prisma.organizationSubscription.updateMany({
      where: { organizationId: orgId },
      data: { overrideLimits: { maxBranches: 5 } },
    });

    // Fetch Branch A
    const branchesRes = await reqJson(server, "GET", "/api/v1/branches", { token: ownerToken });
    assert.equal(branchesRes.status, 200);
    const branchA = (branchesRes.body.data as { branches: Array<{ id: string; name: string }> }).branches[0]!;

    // Create Branch B
    const branchBRes = await reqJson(server, "POST", "/api/v1/branches", {
      token: ownerToken,
      body: {
        code: `BRB${String(stamp).slice(-4)}`,
        name: "Downtown Branch",
        city: "Bengaluru",
        address: "200 Koramangala",
        phone: `99112${String(stamp).slice(-5)}`,
      },
    });
    assert.equal(branchBRes.status, 201);
    const branchB = branchBRes.body.data as { id: string; name: string };

    // Configure Gym Owner WhatsApp Business Number
    const waCfg = await reqJson(server, "PATCH", "/api/v1/member-portal-admin/settings/whatsapp-payment", {
      token: ownerToken,
      body: { whatsappBusinessNumber: "919876543210" },
    });
    assert.equal(waCfg.status, 200);

    // 2. Generate two separate Branch QRs
    const qrARes = await reqJson(server, "POST", `/api/v1/member-portal-admin/branches/${branchA.id}/qr/generate`, {
      token: ownerToken,
      body: {},
    });
    assert.equal(qrARes.status, 201);
    const qrAUrl = (qrARes.body.data as { portalUrl: string }).portalUrl;
    const qrAToken = new URL(qrAUrl).searchParams.get("qr")!;
    assert.ok(qrAToken.length >= 16);

    const qrBRes = await reqJson(server, "POST", `/api/v1/member-portal-admin/branches/${branchB.id}/qr/generate`, {
      token: ownerToken,
      body: {},
    });
    assert.equal(qrBRes.status, 201);
    const qrBUrl = (qrBRes.body.data as { portalUrl: string }).portalUrl;
    const qrBToken = new URL(qrBUrl).searchParams.get("qr")!;
    assert.notEqual(qrAToken, qrBToken);

    // Create Member in Branch A with Membership + Pending Balance
    const memberPhone = `98220${String(stamp).slice(-5)}`;
    const memberRes = await reqJson(server, "POST", "/api/v1/members", {
      token: ownerToken,
      body: {
        branchId: branchA.id,
        fullName: "Arun Kumar",
        phone: memberPhone,
        email: `arun-${stamp}@test.com`,
        gender: "MALE",
      },
    });
    assert.equal(memberRes.status, 201);
    const memberA = memberRes.body.data as { id: string; memberCode: string };

    // Create Plan + Pending Invoice for Member A
    const planRes = await reqJson(server, "POST", "/api/v1/membership-plans", {
      token: ownerToken,
      body: {
        code: `PLN${String(stamp).slice(-4)}`,
        name: "3 Months Pro",
        durationValue: 3,
        durationUnit: "MONTHS",
        priceInr: 1500,
        gstPct: 0,
      },
    });
    assert.equal(planRes.status, 201);
    const planId = (planRes.body.data as { id: string }).id;

    const assignRes = await reqJson(server, "POST", "/api/v1/memberships", {
      token: ownerToken,
      body: {
        memberId: memberA.id,
        branchId: branchA.id,
        membershipPlanId: planId,
        startDate: new Date().toISOString(),
        paymentStatus: "PENDING",
      },
    });
    assert.equal(assignRes.status, 201);

    // 3. Scan Branch A QR
    const resolveA = await reqJson(server, "GET", `/api/v1/member-portal/qr/${encodeURIComponent(qrAToken)}`);
    assert.equal(resolveA.status, 200);
    assert.equal((resolveA.body.data as { branchName: string }).branchName, "Main Branch");

    // 4. Unregistered mobile number -> "Member not found. Please contact your gym."
    const badLogin = await reqJson(server, "POST", "/api/v1/member-portal/auth/mobile-login", {
      body: { qrToken: qrAToken, phone: "9000000000" },
    });
    assert.equal(badLogin.status, 404);
    assert.equal(badLogin.body.message, "Member not found. Please contact your gym.");

    // 5. Branch B QR must NOT allow Branch A member to log in (branch isolation)
    const crossBranchLogin = await reqJson(server, "POST", "/api/v1/member-portal/auth/mobile-login", {
      body: { qrToken: qrBToken, phone: memberPhone },
    });
    assert.equal(crossBranchLogin.status, 404);

    // 6. Valid Branch A mobile-only login (no OTP, no password)
    const okLogin = await reqJson(server, "POST", "/api/v1/member-portal/auth/mobile-login", {
      body: { qrToken: qrAToken, phone: memberPhone },
    });
    assert.equal(okLogin.status, 200);
    const memberToken = (okLogin.body.data as { accessToken: string }).accessToken;

    // 7. Member Dashboard
    const dashRes = await reqJson(server, "GET", "/api/v1/member-portal/dashboard", { token: memberToken });
    assert.equal(dashRes.status, 200);
    const dash = dashRes.body.data as {
      profile: { fullName: string; branchName: string };
      paymentsSummary: { pendingAmountInr: number };
    };
    assert.equal(dash.profile.fullName, "Arun Kumar");
    assert.equal(dash.profile.branchName, "Main Branch");
    assert.equal(dash.paymentsSummary.pendingAmountInr, 1500);

    // 8. WhatsApp Payment Request -> stays PENDING, opens configured wa.me number
    const waReqRes = await reqJson(server, "POST", "/api/v1/member-portal/payments/whatsapp-request", {
      token: memberToken,
      body: {},
    });
    assert.equal(waReqRes.status, 201);
    const waReq = waReqRes.body.data as {
      id: string;
      status: string;
      whatsappUrl: string;
      amountInr: number;
    };
    assert.equal(waReq.status, "PENDING");
    assert.equal(waReq.amountInr, 1500);
    assert.ok(waReq.whatsappUrl.startsWith("https://wa.me/919876543210?text="));

    // Confirm pending balance did NOT auto-complete
    const dashBeforeVerify = await reqJson(server, "GET", "/api/v1/member-portal/dashboard", {
      token: memberToken,
    });
    assert.equal(
      (dashBeforeVerify.body.data as { paymentsSummary: { pendingAmountInr: number } }).paymentsSummary
        .pendingAmountInr,
      1500
    );

    // 9. Owner verifies payment in Gym Owner Portal -> receipt generated & balance becomes 0
    const verifyRes = await reqJson(
      server,
      "POST",
      `/api/v1/member-portal-admin/payment-requests/${waReq.id}/verify`,
      {
        token: ownerToken,
        body: { method: "UPI", referenceId: "UTR-TEST-123" },
      }
    );
    assert.equal(verifyRes.status, 200);

    const dashAfterVerify = await reqJson(server, "GET", "/api/v1/member-portal/dashboard", {
      token: memberToken,
    });
    assert.equal(
      (dashAfterVerify.body.data as { paymentsSummary: { pendingAmountInr: number; amountPaidInr: number } })
        .paymentsSummary.pendingAmountInr,
      0
    );
    assert.equal(
      (dashAfterVerify.body.data as { paymentsSummary: { amountPaidInr: number } }).paymentsSummary
        .amountPaidInr,
      1500
    );

    // 10. Regenerating Branch A QR invalidates old QR token
    const regenRes = await reqJson(
      server,
      "POST",
      `/api/v1/member-portal-admin/branches/${branchA.id}/qr/regenerate`,
      { token: ownerToken, body: {} }
    );
    assert.equal(regenRes.status, 200);
    const oldQrCheck = await reqJson(server, "GET", `/api/v1/member-portal/qr/${encodeURIComponent(qrAToken)}`);
    assert.equal(oldQrCheck.status, 404);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
});
