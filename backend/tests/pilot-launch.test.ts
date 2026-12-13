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

test("Pilot launch readiness: monitoring, onboarding, CSV imports, privacy, support & multi-tenant isolation", async () => {
  const app = createApp();
  const server = app.listen(0);
  const stamp = Date.now();

  try {
    // 1. Register Pilot Gym A & Pilot Gym B
    const regA = await reqJson(server, "POST", "/api/v1/auth/register-organization", {
      body: {
        owner: {
          fullName: "Pilot Owner A",
          email: `pilot-a-${stamp}@fitboat.test`,
          phone: `99880${String(stamp).slice(-5)}`,
          password: "PilotPassword@123",
          confirmPassword: "PilotPassword@123",
        },
        gym: {
          name: `Pilot Gym A ${stamp}`,
          businessEmail: `gym-a-${stamp}@fitboat.test`,
          businessPhone: `99881${String(stamp).slice(-5)}`,
          address: "100 Indiranagar",
          city: "Bengaluru",
          state: "Karnataka",
          country: "India",
        },
        branch: {
          name: "Main Branch A",
          address: "100 Indiranagar",
          phone: `99881${String(stamp).slice(-5)}`,
        },
      },
    });
    assert.equal(regA.status, 201);

    const regB = await reqJson(server, "POST", "/api/v1/auth/register-organization", {
      body: {
        owner: {
          fullName: "Pilot Owner B",
          email: `pilot-b-${stamp}@fitboat.test`,
          phone: `99770${String(stamp).slice(-5)}`,
          password: "PilotPassword@123",
          confirmPassword: "PilotPassword@123",
        },
        gym: {
          name: `Pilot Gym B ${stamp}`,
          businessEmail: `gym-b-${stamp}@fitboat.test`,
          businessPhone: `99771${String(stamp).slice(-5)}`,
          address: "200 Bandra",
          city: "Mumbai",
          state: "Maharashtra",
          country: "India",
        },
        branch: {
          name: "Main Branch B",
          address: "200 Bandra",
          phone: `99771${String(stamp).slice(-5)}`,
        },
      },
    });
    assert.equal(regB.status, 201);

    const loginA = await reqJson(server, "POST", "/api/v1/auth/login", {
      body: { email: `pilot-a-${stamp}@fitboat.test`, password: "PilotPassword@123" },
    });
    assert.equal(loginA.status, 200);
    const tokenA = (loginA.body.data as { accessToken: string }).accessToken;

    const loginB = await reqJson(server, "POST", "/api/v1/auth/login", {
      body: { email: `pilot-b-${stamp}@fitboat.test`, password: "PilotPassword@123" },
    });
    assert.equal(loginB.status, 200);
    const tokenB = (loginB.body.data as { accessToken: string }).accessToken;

    // 2. Monitoring & External Integrations Status
    const feErr = await reqJson(server, "POST", "/api/v1/monitoring/frontend-error", {
      body: { message: "Test frontend error", route: "/members", code: "TEST_ERR" },
    });
    assert.equal(feErr.status, 202);

    const monSummary = await reqJson(server, "GET", "/api/v1/monitoring/summary", { token: tokenA });
    assert.equal(monSummary.status, 200);

    const intStatus = await reqJson(server, "GET", "/api/v1/monitoring/integrations-status", { token: tokenA });
    assert.equal(intStatus.status, 200);
    const pgStatus = (intStatus.body.data as { paymentGateway: { status: string; liveTransactionsEnabled: boolean } }).paymentGateway;
    assert.equal(pgStatus.status, "PENDING");
    assert.equal(pgStatus.liveTransactionsEnabled, false);

    // 3. Onboarding 14-step workflow & persistence
    const onbGet = await reqJson(server, "GET", "/api/v1/onboarding", { token: tokenA });
    assert.equal(onbGet.status, 200);
    assert.equal((onbGet.body.data as { steps: unknown[] }).steps.length, 14);

    const onbSave = await reqJson(server, "PATCH", "/api/v1/onboarding/progress", {
      token: tokenA,
      body: {
        currentStep: 8,
        completedSteps: [3, 5, 6, 7],
        organization: { tagline: "Pilot Fitness Club", currency: "INR", locale: "en-IN" },
        taxSettings: { gstEnabled: true, defaultTaxRatePct: 18, invoicePrefix: "PILOT" },
      },
    });
    assert.equal(onbSave.status, 200);

    const onbComplete = await reqJson(server, "POST", "/api/v1/onboarding/complete", {
      token: tokenA,
      body: {},
    });
    assert.equal(onbComplete.status, 200);
    assert.equal((onbComplete.body.data as { onboardingCompleted: boolean }).onboardingCompleted, true);

    // Verify Org B is still incomplete (tenant isolation)
    const onbB = await reqJson(server, "GET", "/api/v1/onboarding", { token: tokenB });
    assert.equal((onbB.body.data as { onboardingCompleted: boolean }).onboardingCompleted, false);

    // 4. CSV Data Import (Dry-Run + Execute + Error reporting)
    const csvContent = [
      "fullName,phone,email,gender",
      `Valid Member,${`98000${String(stamp).slice(-5)}`},valid-${stamp}@test.com,MALE`,
      `Duplicate Member,${`98000${String(stamp).slice(-5)}`},dup-${stamp}@test.com,FEMALE`,
      `X,123,bad@test.com,MALE`,
    ].join("\n");

    const previewRes = await reqJson(server, "POST", "/api/v1/imports/preview", {
      token: tokenA,
      body: { entityType: "MEMBERS", fileName: "pilot-members.csv", csvContent },
    });
    assert.equal(previewRes.status, 200);
    const previewData = previewRes.body.data as { totalRows: number; validRows: number; invalidRows: number };
    assert.equal(previewData.totalRows, 3);
    assert.equal(previewData.validRows, 1);
    assert.equal(previewData.invalidRows, 2);

    const execRes = await reqJson(server, "POST", "/api/v1/imports/execute", {
      token: tokenA,
      body: { entityType: "MEMBERS", fileName: "pilot-members.csv", csvContent },
    });
    assert.equal(execRes.status, 200);
    const execData = execRes.body.data as { importedRows: number; failedRows: number; status: string };
    assert.equal(execData.importedRows, 1);
    assert.equal(execData.failedRows, 2);
    assert.equal(execData.status, "PARTIAL");

    // 5. Privacy, Consent, Data Export & Support Tickets
    const consentRes = await reqJson(server, "POST", "/api/v1/privacy/consents", {
      token: tokenA,
      body: { consentType: "PRIVACY_POLICY", version: "1.0-pilot", granted: true },
    });
    assert.equal(consentRes.status, 201);

    const exportRes = await reqJson(server, "GET", "/api/v1/privacy/data-export", { token: tokenA });
    assert.equal(exportRes.status, 200);

    const ticketRes = await reqJson(server, "POST", "/api/v1/support/tickets", {
      token: tokenA,
      body: {
        category: "BUG",
        priority: "MEDIUM",
        subject: "Pilot test ticket",
        description: "Testing support ticket creation and tenant isolation.",
      },
    });
    assert.equal(ticketRes.status, 201);

    // Org B must NOT see Org A's tickets
    const ticketsB = await reqJson(server, "GET", "/api/v1/support/tickets", { token: tokenB });
    assert.equal(ticketsB.status, 200);
    assert.equal((ticketsB.body.data as unknown[]).length, 0);

    const maintRes = await reqJson(server, "GET", "/api/v1/support/maintenance");
    assert.equal(maintRes.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await prisma.$disconnect();
  }
});
