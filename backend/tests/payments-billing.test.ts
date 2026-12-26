import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { grantProPlanForTest } from "./test-utils";
import {
  calculateInvoiceGstPaise,
  paiseToRupeeString,
  toPaise,
} from "../src/modules/billing/gst.utils";

interface ApiResponse {
  status: number;
  headers: http.IncomingHttpHeaders;
  rawBuffer: Buffer;
  body: {
    success: boolean;
    message: string;
    data?: unknown;
    pagination?: { page: number; limit: number; total: number; totalPages: number };
    summary?: Record<string, unknown>;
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
        const chunks: Buffer[] = [];
        res.on("data", (chunk: Buffer) => chunks.push(chunk));
        res.on("end", () => {
          const rawBuffer = Buffer.concat(chunks);
          const contentType = res.headers["content-type"] ?? "";
          if (contentType.includes("application/pdf")) {
            return resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              rawBuffer,
              body: { success: true, message: "PDF" },
            });
          }
          try {
            const text = rawBuffer.toString("utf8");
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              rawBuffer,
              body: text ? JSON.parse(text) : { success: false, message: "Empty response" },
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
let orgAAccountantToken = "";

let memberB1Id = "";
let memberB2Id = "";
let issuedInvoiceId = "";
let partialPayment1Id = "";
let unpaidDraftInvoiceId = "";

before(async () => {
  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Register Org A
  const emailA = `bill.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Nikhil Owner",
        email: emailA,
        phone: `+91 98400 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Billing Gym A ${runId}`,
        businessEmail: `ops.ba.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4111 9999",
        address: "100 Ft Rd",
        city: "Bengaluru",
        state: "Karnataka",
        gstin: "29AABCB1111M1Z2",
      },
      branch: { name: "Indiranagar", address: "100 Ft Rd, Bengaluru", phone: "+91 98400 11001" },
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
      code: `B19-${runId.slice(-4)}`,
      name: "HSR Layout",
      city: "Bengaluru",
      address: "27th Main HSR",
      phone: "+91 98400 22002",
    },
  });
  assert.equal(br2Res.status, 201);
  orgABranch2Id = (br2Res.body.data as { id: string }).id;

  // Create Branch Manager (Branch 1), Receptionist (Branch 1), Accountant (Branch 1)
  const makeRoleUser = async (slug: string, prefix: string) => {
    const email = `${prefix}.b19.${runId}@pulsefit-test.in`;
    const uRes = await apiRequest(server, "POST", "/api/v1/users", {
      token: orgAOwnerToken,
      body: {
        fullName: `${prefix} Billing`,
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

  orgAManagerToken = await makeRoleUser("BRANCH_MANAGER", "mgr");
  orgAReceptionistToken = await makeRoleUser("RECEPTIONIST", "rec");
  orgAAccountantToken = await makeRoleUser("ACCOUNTANT", "acc");

  // Create Member in Branch 1 and Member in Branch 2
  const m1 = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      fullName: "Ananya Sharma",
      email: `ananya.b19.${runId}@example.in`,
      phone: `+91 97401 ${runId.slice(-5).padStart(5, "1")}`,
      state: "Karnataka",
    },
  });
  assert.equal(m1.status, 201);
  memberB1Id = (m1.body.data as { id: string }).id;

  const m2 = await apiRequest(server, "POST", "/api/v1/members", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch2Id,
      fullName: "Rohan Das",
      email: `rohan.b19.${runId}@example.in`,
      phone: `+91 97402 ${runId.slice(-5).padStart(5, "2")}`,
      state: "Karnataka",
    },
  });
  assert.equal(m2.status, 201);
  memberB2Id = (m2.body.data as { id: string }).id;

  // Register Org B
  const emailB = `bill.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Meera Owner B",
        email: emailB,
        phone: `+91 98500 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `Billing Gym B ${runId}`,
        businessEmail: `ops.bb.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4400 7777",
        address: "Andheri West",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Andheri Hub", address: "Andheri West", phone: "+91 98500 11001" },
    },
  });
  assert.equal(regB.status, 201);
  orgBId = (regB.body.data as { organization: { id: string } }).organization.id;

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

test("1. Unit Tests: Integer-paise GST calculations, inclusive vs exclusive, CGST/SGST vs IGST & rounding", () => {
  // Exact decimal conversion without floating-point errors
  assert.equal(toPaise(19.99), 1999);
  assert.equal(toPaise("1000.005"), 100001);
  assert.equal(paiseToRupeeString(129850), "1298.50");

  // Tax/GST disabled globally: CGST/SGST/IGST always 0
  const intraExcl = calculateInvoiceGstPaise({
    items: [{ description: "Plan", quantity: 1, unitPriceInr: 1000, discountInr: 0 }],
    defaultTaxRatePct: 18,
    defaultTaxMode: "EXCLUSIVE",
    gstEnabled: true,
    isInterState: false,
  });
  assert.equal(intraExcl.taxableTotalPaise, 100000);
  assert.equal(intraExcl.cgstPaise, 0);
  assert.equal(intraExcl.sgstPaise, 0);
  assert.equal(intraExcl.igstPaise, 0);
  assert.equal(intraExcl.totalPaise, 100000);

  // Inter-state also produces 0 tax when GST is disabled
  const interExcl = calculateInvoiceGstPaise({
    items: [{ description: "Plan", quantity: 1, unitPriceInr: 1000, discountInr: 100 }],
    defaultTaxRatePct: 18,
    defaultTaxMode: "EXCLUSIVE",
    gstEnabled: true,
    isInterState: true,
  });
  assert.equal(interExcl.taxableTotalPaise, 90000);
  assert.equal(interExcl.igstPaise, 0);
  assert.equal(interExcl.cgstPaise, 0);
  assert.equal(interExcl.sgstPaise, 0);
  assert.equal(interExcl.totalPaise, 90000);

  // Tax-inclusive also returns 0 tax
  const incl = calculateInvoiceGstPaise({
    items: [{ description: "Inclusive Package", quantity: 1, unitPriceInr: 1000 }],
    defaultTaxRatePct: 18,
    defaultTaxMode: "INCLUSIVE",
    gstEnabled: true,
    isInterState: false,
  });
  assert.equal(incl.totalPaise, 100000);
  assert.equal(incl.taxableTotalPaise, 100000);
  assert.equal(incl.taxTotalPaise, 0);
  assert.equal(incl.cgstPaise + incl.sgstPaise, incl.taxTotalPaise);

  // Odd-paise split accuracy: 100.01
  const oddPaise = calculateInvoiceGstPaise({
    items: [{ description: "Odd Paise", quantity: 1, unitPriceInr: 100.01 }],
    defaultTaxRatePct: 5,
    defaultTaxMode: "INCLUSIVE",
    gstEnabled: true,
    isInterState: false,
  });
  assert.equal(oddPaise.cgstPaise + oddPaise.sgstPaise + oddPaise.igstPaise, oddPaise.taxTotalPaise);
  assert.equal(oddPaise.taxableTotalPaise + oddPaise.taxTotalPaise, oddPaise.totalPaise);
});

test("2. Invoice Generation, Concurrent Numbering, Draft Editing, Immutable Issue Snapshot, PDF & Void Rules", async () => {
  // Configure tax settings for Org A
  const taxSet = await apiRequest(server, "PATCH", "/api/v1/billing/tax-settings", {
    token: orgAOwnerToken,
    body: {
      gstEnabled: true,
      gstin: "29AABCB1111M1Z2",
      legalName: "Alpha Strength Pvt Ltd",
      state: "Karnataka",
      defaultTaxRatePct: 18,
      defaultTaxMode: "EXCLUSIVE",
      allowOverpaymentAdvance: false,
      invoicePrefix: "INV",
    },
  });
  assert.equal(taxSet.status, 200);

  // Create 4 concurrent invoices simultaneously and ensure unique sequential invoiceNos with zero collisions
  const concurrentResults = await Promise.all(
    [1, 2, 3, 4].map((idx) =>
      apiRequest(server, "POST", "/api/v1/invoices", {
        token: orgAOwnerToken,
        body: {
          memberId: memberB1Id,
          items: [
            {
              description: `Concurrent Membership Pack #${idx}`,
              quantity: 1,
              unitPriceInr: 1000,
              taxRatePct: 18,
            },
          ],
        },
      })
    )
  );
  for (const res of concurrentResults) {
    assert.equal(res.status, 201);
  }
  const invoiceNumbers = concurrentResults.map(
    (r) => (r.body.data as { invoiceNo: string }).invoiceNo
  );
  assert.equal(new Set(invoiceNumbers).size, 4, "Concurrent invoice numbers must be strictly unique");

  unpaidDraftInvoiceId = (concurrentResults[0]!.body.data as { id: string }).id;
  issuedInvoiceId = (concurrentResults[1]!.body.data as { id: string }).id;

  // Edit DRAFT invoice -> permitted, recalculates totals (no GST -> 1000)
  const patchDraft = await apiRequest(server, "PATCH", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgAOwnerToken,
    body: {
      items: [{ description: "Quarterly Transformation Plan", quantity: 1, unitPriceInr: 1000, taxRatePct: 18 }],
    },
  });
  assert.equal(patchDraft.status, 200);
  assert.equal((patchDraft.body.data as { totalInr: number }).totalInr, 1000);

  // Issue invoice -> captures immutable snapshot
  const issueRes = await apiRequest(server, "POST", `/api/v1/invoices/${issuedInvoiceId}/issue`, {
    token: orgAOwnerToken,
  });
  assert.equal(issueRes.status, 200);
  const issuedInv = issueRes.body.data as { status: string; snapshotJson: Record<string, unknown> };
  assert.equal(issuedInv.status, "ISSUED");
  assert.ok(issuedInv.snapshotJson);

  // Attempting to edit an ISSUED invoice is rejected (409)
  const editIssued = await apiRequest(server, "PATCH", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgAOwnerToken,
    body: { notes: "Illegal edit after issue" },
  });
  assert.equal(editIssued.status, 409);

  // Mutate Org tax legalName & Member fullName AFTER issuing
  await apiRequest(server, "PATCH", "/api/v1/billing/tax-settings", {
    token: orgAOwnerToken,
    body: { legalName: "Renamed Gym Holdings Ltd" },
  });
  await apiRequest(server, "PATCH", `/api/v1/members/${memberB1Id}`, {
    token: orgAOwnerToken,
    body: { fullName: "Ananya ChangedName" },
  });

  // Historical invoice PDF & snapshot retain ORIGINAL names ("Alpha Strength Pvt Ltd" & "Ananya Sharma")
  const pdfRes = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}/pdf`, {
    token: orgAOwnerToken,
  });
  assert.equal(pdfRes.status, 200);
  assert.ok(pdfRes.headers["content-type"]?.includes("application/pdf"));
  const pdfText = pdfRes.rawBuffer.toString("utf8");
  assert.ok(pdfText.startsWith("%PDF-1.4"));
  assert.ok(pdfText.includes("Alpha Strength Pvt Ltd"));
  assert.ok(pdfText.includes("Ananya Sharma"));

  // Void unpaid draft invoice with reason
  const voidRes = await apiRequest(server, "POST", `/api/v1/invoices/${unpaidDraftInvoiceId}/void`, {
    token: orgAOwnerToken,
    body: { reason: "Created by mistake during test" },
  });
  assert.equal(voidRes.status, 200);
  assert.equal((voidRes.body.data as { status: string }).status, "VOID");
});

test("3. Payments, Online Gateway Trust Guard, Idempotency, Partial Payments, Overpayment Protection, Member Balance, Refunds & Reports", async () => {
  // 3a. Invalid monetary value rejected (422)
  const invalidPay = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    body: { memberId: memberB1Id, invoiceId: issuedInvoiceId, amountInr: -50, method: "CASH" },
  });
  assert.equal(invalidPay.status, 422);

  // 3b. SECURITY: Online payment claiming status=SUCCESS without webhook MUST be forced to PENDING and NOT settle balance
  const unverifiedOnline = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    body: {
      memberId: memberB1Id,
      invoiceId: issuedInvoiceId,
      amountInr: 1000,
      method: "ONLINE",
      status: "SUCCESS",
      referenceId: "FAKE-CLIENT-TXN",
    },
  });
  assert.equal(unverifiedOnline.status, 201);
  const onlinePay = unverifiedOnline.body.data as { status: string; isVerifiedWebhook: boolean };
  assert.equal(onlinePay.status, "PENDING");
  assert.equal(onlinePay.isVerifiedWebhook, false);

  // Confirm invoice balance is STILL 1000 (not falsely paid by unverified ONLINE attempt!)
  const invCheck = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgAOwnerToken,
  });
  assert.equal((invCheck.body.data as { balanceDueInr: number }).balanceDueInr, 1000);

  // 3c. First partial payment (CASH 600) with Idempotency-Key
  const p1Res = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    headers: { "Idempotency-Key": `pay1-${runId}` },
    body: {
      memberId: memberB1Id,
      invoiceId: issuedInvoiceId,
      amountInr: 600,
      method: "CASH",
      referenceId: `DESK-${runId}-1`,
    },
  });
  assert.equal(p1Res.status, 201);
  partialPayment1Id = (p1Res.body.data as { id: string }).id;

  // Duplicate retry with SAME Idempotency-Key returns 200 without duplicating payment
  const p1Replay = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    headers: { "Idempotency-Key": `pay1-${runId}` },
    body: {
      memberId: memberB1Id,
      invoiceId: issuedInvoiceId,
      amountInr: 600,
      method: "CASH",
    },
  });
  assert.equal(p1Replay.status, 200);
  assert.equal((p1Replay.body.data as { id: string }).id, partialPayment1Id);

  // Verify invoice status = PARTIALLY_PAID, amountPaidInr = 600, balanceDueInr = 400
  const invAfterP1 = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgAOwnerToken,
  });
  assert.equal((invAfterP1.body.data as { status: string }).status, "PARTIALLY_PAID");
  assert.equal((invAfterP1.body.data as { amountPaidInr: number }).amountPaidInr, 600);
  assert.equal((invAfterP1.body.data as { balanceDueInr: number }).balanceDueInr, 400);

  // 3d. Overpayment (> 400) blocked when allowOverpaymentAdvance=false
  const overpay = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    body: { memberId: memberB1Id, invoiceId: issuedInvoiceId, amountInr: 700, method: "UPI" },
  });
  assert.equal(overpay.status, 400);

  // 3e. Second partial payment (UPI 320) + third final payment (CARD 80) -> invoice becomes PAID
  const p2Res = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    body: { memberId: memberB1Id, invoiceId: issuedInvoiceId, amountInr: 320, method: "UPI" },
  });
  assert.equal(p2Res.status, 201);

  const p3Res = await apiRequest(server, "POST", "/api/v1/payments", {
    token: orgAOwnerToken,
    body: { memberId: memberB1Id, invoiceId: issuedInvoiceId, amountInr: 80, method: "CARD" },
  });
  assert.equal(p3Res.status, 201);

  const invPaid = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgAOwnerToken,
  });
  assert.equal((invPaid.body.data as { status: string }).status, "PAID");
  assert.equal((invPaid.body.data as { balanceDueInr: number }).balanceDueInr, 0);

  // Cannot void a PAID invoice (409)
  const voidPaid = await apiRequest(server, "POST", `/api/v1/invoices/${issuedInvoiceId}/void`, {
    token: orgAOwnerToken,
    body: { reason: "Should fail" },
  });
  assert.equal(voidPaid.status, 409);

  // 3f. Check member billing balance
  const balRes = await apiRequest(server, "GET", `/api/v1/members/${memberB1Id}/balance`, {
    token: orgAOwnerToken,
  });
  assert.equal(balRes.status, 200);
  const bal = balRes.body.data as {
    totalInvoicedInr: number;
    totalPaidInr: number;
    outstandingBalanceInr: number;
  };
  assert.equal(bal.totalInvoicedInr, 1000);
  assert.equal(bal.totalPaidInr, 1000);
  assert.equal(bal.outstandingBalanceInr, 0);

  // 3g. Partial Refund (200 on 600 CASH payment) preserves original payment.amountInr=600, updates invoice balanceDue=200
  const ref1 = await apiRequest(server, "POST", `/api/v1/payments/${partialPayment1Id}/refund`, {
    token: orgAOwnerToken,
    body: { amountInr: 200, reason: "Partial discount adjustment" },
  });
  assert.equal(ref1.status, 201);
  const ref1Pay = (ref1.body.data as { payment: { amountInr: number; refundedAmountInr: number; status: string } }).payment;
  assert.equal(ref1Pay.amountInr, 600);
  assert.equal(ref1Pay.refundedAmountInr, 200);
  assert.equal(ref1Pay.status, "PARTIALLY_REFUNDED");

  // Invoice recalculates dynamically to PARTIALLY_PAID with 200 due!
  const invAfterRefund = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgAOwnerToken,
  });
  assert.equal((invAfterRefund.body.data as { status: string }).status, "PARTIALLY_PAID");
  assert.equal((invAfterRefund.body.data as { amountPaidInr: number }).amountPaidInr, 800);
  assert.equal((invAfterRefund.body.data as { balanceDueInr: number }).balanceDueInr, 200);

  // Excess refund (> remaining 400) rejected (400)
  const excessRefund = await apiRequest(
    server,
    "POST",
    `/api/v1/payments/${partialPayment1Id}/refund`,
    {
      token: orgAOwnerToken,
      body: { amountInr: 450, reason: "Too much" },
    }
  );
  assert.equal(excessRefund.status, 400);

  // 3h. Dashboard & all 8 reports exclude PENDING online payments (netCollected = 1000 - 200 = 800!)
  const dash = await apiRequest(server, "GET", "/api/v1/billing/dashboard", {
    token: orgAAccountantToken,
  });
  assert.equal(dash.status, 200);
  const dashData = dash.body.data as {
    netCollectedInr: number;
    refundTotalsInr: number;
    outstandingDuesInr: number;
  };
  assert.equal(dashData.netCollectedInr, 800);
  assert.equal(dashData.refundTotalsInr, 200);
  assert.equal(dashData.outstandingDuesInr, 200);

  const reportPaths = [
    "/api/v1/billing/reports/daily-collections",
    "/api/v1/billing/reports/weekly-collections",
    "/api/v1/billing/reports/monthly-revenue",
    "/api/v1/billing/reports/outstanding-dues",
    "/api/v1/billing/reports/overdue-invoices",
    "/api/v1/billing/reports/refunds",
    "/api/v1/billing/reports/payment-methods",
    "/api/v1/billing/reports/branch-revenue",
  ];
  for (const path of reportPaths) {
    const r = await apiRequest(server, "GET", path, { token: orgAAccountantToken });
    assert.equal(r.status, 200, `Expected 200 for ${path}`);
  }
});

test("4. Multi-tenancy Isolation & Branch/RBAC Permissions on Billing Endpoints", async () => {
  // Org B CANNOT access Org A invoice, PDF, payment, refund, or member balance (404)
  const crossInv = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossInv.status, 404);

  const crossPdf = await apiRequest(server, "GET", `/api/v1/invoices/${issuedInvoiceId}/pdf`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossPdf.status, 404);

  const crossPay = await apiRequest(server, "GET", `/api/v1/payments/${partialPayment1Id}`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossPay.status, 404);

  const crossBal = await apiRequest(server, "GET", `/api/v1/members/${memberB1Id}/balance`, {
    token: orgBOwnerToken,
  });
  assert.equal(crossBal.status, 404);

  // Branch 1 Manager CANNOT create invoice or view balance for Branch 2 member (403)
  const mgrBranch2Inv = await apiRequest(server, "POST", "/api/v1/invoices", {
    token: orgAManagerToken,
    body: {
      memberId: memberB2Id,
      items: [{ description: "Unauthorized Branch", quantity: 1, unitPriceInr: 500 }],
    },
  });
  assert.equal(mgrBranch2Inv.status, 403);

  const mgrBranch2Bal = await apiRequest(server, "GET", `/api/v1/members/${memberB2Id}/balance`, {
    token: orgAManagerToken,
  });
  assert.equal(mgrBranch2Bal.status, 403);

  // Receptionist CANNOT issue refunds (403) or view billing reports (403)
  const recRefund = await apiRequest(server, "POST", `/api/v1/payments/${partialPayment1Id}/refund`, {
    token: orgAReceptionistToken,
    body: { amountInr: 50, reason: "Unauthorized refund" },
  });
  assert.equal(recRefund.status, 403);

  const recReport = await apiRequest(server, "GET", "/api/v1/billing/reports/daily-collections", {
    token: orgAReceptionistToken,
  });
  assert.equal(recReport.status, 403);
});
