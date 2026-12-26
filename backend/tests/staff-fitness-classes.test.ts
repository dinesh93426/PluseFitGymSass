import assert from "node:assert/strict";
import http from "node:http";
import test, { after, before } from "node:test";
import { createApp } from "../src/app";
import { prisma } from "../src/config/database";
import { grantProPlanForTest } from "./test-utils";
import { calculateBmi } from "../src/modules/fitness/fitness.service";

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
let orgABranch1Id = "";
let orgABranch2Id = "";

let orgAOwnerToken = "";
let orgBOwnerToken = "";
let orgABranch1ManagerToken = "";
let orgAReceptionistToken = "";
let orgATrainerToken = "";

let member1Id = "";
let member2Id = "";
let member3Id = "";
let memberNoPlanId = "";
let activePlanId = "";

before(async () => {
  const app = createApp();
  server = await new Promise<http.Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });

  // Register Org A
  const emailA = `sfc.a.${runId}@pulsefit-test.in`;
  const regA = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Rohan Owner",
        email: emailA,
        phone: `+91 98910 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `PulseFit Step23 A ${runId}`,
        businessEmail: `ops.sfca.${runId}@pulsefit-test.in`,
        businessPhone: "+91 80 4500 1100",
        address: "Koramangala",
        city: "Bengaluru",
        state: "Karnataka",
      },
      branch: { name: "Koramangala Main", address: "80 Ft Road, Koramangala", phone: "+91 98910 11001" },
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
      code: `SFC-${runId.slice(-4)}`,
      name: "HSR Layout Studio",
      city: "Bengaluru",
      address: "27th Main HSR",
      phone: "+91 98910 22002",
    },
  });
  assert.equal(br2Res.status, 201);
  orgABranch2Id = (br2Res.body.data as { id: string }).id;

  const makeUser = async (slug: string, prefix: string) => {
    const email = `${prefix}.sfc.${runId}@pulsefit-test.in`;
    const uRes = await apiRequest(server, "POST", "/api/v1/users", {
      token: orgAOwnerToken,
      body: {
        fullName: `${prefix} User`,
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

  orgABranch1ManagerToken = await makeUser("BRANCH_MANAGER", "mgr");
  orgAReceptionistToken = await makeUser("RECEPTIONIST", "rec");
  orgATrainerToken = await makeUser("TRAINER", "trn");

  // Create group-class-eligible plan
  const planRes = await apiRequest(server, "POST", "/api/v1/membership-plans", {
    token: orgAOwnerToken,
    body: {
      name: `All-Access Classes ${runId.slice(-4)}`,
      category: "PREMIUM",
      durationDays: 90,
      basePriceInr: 7500,
      groupClassAccess: true,
      allBranches: true,
    },
  });
  assert.equal(planRes.status, 201);
  activePlanId = (planRes.body.data as { id: string }).id;

  const createMember = async (name: string, phoneSuffix: string, withActivePlan: boolean) => {
    const mRes = await apiRequest(server, "POST", "/api/v1/members", {
      token: orgAOwnerToken,
      body: {
        branchId: orgABranch1Id,
        fullName: name,
        phone: `+91 989${phoneSuffix} ${runId.slice(-5).padStart(5, "0")}`,
        gender: "MALE",
      },
    });
    assert.equal(mRes.status, 201);
    const mId = (mRes.body.data as { id: string }).id;
    if (withActivePlan) {
      await prisma.membership.create({
        data: {
          organizationId: orgAId,
          branchId: orgABranch1Id,
          memberId: mId,
          membershipPlanId: activePlanId,
          startDate: new Date(),
          endDate: new Date(Date.now() + 60 * 24 * 60 * 60 * 1000),
          basePriceInr: 7500,
          finalAmountInr: 8850,
          paymentStatus: "PAID",
          status: "ACTIVE",
        },
      });
    }
    return mId;
  };

  member1Id = await createMember("Siddharth Nair", "21", true);
  member2Id = await createMember("Meera Krishnan", "22", true);
  member3Id = await createMember("Arjun Bhatia", "23", true);
  memberNoPlanId = await createMember("NoPlan Guest", "24", false);

  // Register Org B for isolation tests
  const emailB = `sfc.b.${runId}@pulsefit-test.in`;
  const regB = await apiRequest(server, "POST", "/api/v1/auth/register-organization", {
    body: {
      owner: {
        fullName: "Org B Owner",
        email: emailB,
        phone: `+91 98990 ${runId.slice(-5).padStart(5, "0")}`,
        password: "StrongPassword1",
        confirmPassword: "StrongPassword1",
      },
      gym: {
        name: `PulseFit Step23 B ${runId}`,
        businessEmail: `ops.sfcb.${runId}@pulsefit-test.in`,
        businessPhone: "+91 22 4500 1100",
        address: "Juhu",
        city: "Mumbai",
        state: "Maharashtra",
      },
      branch: { name: "Juhu", address: "Juhu Tara Rd", phone: "+91 98990 11001" },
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

test("Unit: BMI calculation validates inputs & calculates accurately", () => {
  assert.equal(calculateBmi(70, 175), 22.86);
  assert.equal(calculateBmi(70, null), null);
  assert.equal(calculateBmi(70, 0), null);
  assert.equal(calculateBmi(null, 175), null);
});

let staffId = "";
let trainerId = "";
let slotId = "";
let workoutPlanId = "";
let dietPlanId = "";
let assessmentSensitiveId = "";
let classId = "";
let sessionId = "";
let booking1Id = "";
let booking2Id = "";

test("Staff Management: CRUD, duplicate employeeCode, salary restriction, activate/deactivate & dashboard", async () => {
  const empCode = `EMP-TST-${runId.slice(-4)}`;
  const createStaff = await apiRequest(server, "POST", "/api/v1/staff", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      branchIds: [orgABranch1Id, orgABranch2Id],
      employeeCode: empCode,
      fullName: "Karanveer Gill",
      email: `karanveer.${runId}@studio.in`,
      phone: `+91 98101 ${runId.slice(-5).padStart(5, "0")}`,
      designation: "Head Coach",
      department: "TRAINING",
      baseSalaryInr: 55000,
      allowancesInr: 5000,
      salaryNotes: "Includes PT bonus",
      emergencyContactName: "Harpreet Gill",
      emergencyContactPhone: "+91 98101 00001",
    },
  });
  assert.equal(createStaff.status, 201);
  const sData = createStaff.body.data as { id: string; totalMonthlySalaryInr?: number };
  staffId = sData.id;
  assert.equal(sData.totalMonthlySalaryInr, 60000);

  const staffReload = await apiRequest(
    server,
    "GET",
    `/api/v1/staff?branchId=${orgABranch1Id}&limit=100`,
    { token: orgAOwnerToken }
  );
  assert.equal(staffReload.status, 200);
  assert.ok((staffReload.body.data as Array<{ id: string }>).some((item) => item.id === staffId));

  const branchTwoStaff = await apiRequest(server, "POST", "/api/v1/staff", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch2Id,
      employeeCode: `${empCode}-B2`,
      fullName: "Branch Two Search Sentinel",
      email: `branch-two-staff.${runId}@studio.in`,
      phone: `+91 98102 ${runId.slice(-5).padStart(5, "0")}`,
      designation: "Front Desk",
      department: "OPERATIONS",
    },
  });
  assert.equal(branchTwoStaff.status, 201);

  const crossBranchStaffSearch = await apiRequest(
    server,
    "GET",
    `/api/v1/staff?branchId=${orgABranch1Id}&q=${encodeURIComponent("Branch Two Search Sentinel")}`,
    { token: orgAOwnerToken }
  );
  assert.equal(crossBranchStaffSearch.status, 200);
  assert.equal((crossBranchStaffSearch.body.data as unknown[]).length, 0);

  // Duplicate employeeCode in same org -> 409
  const dupStaff = await apiRequest(server, "POST", "/api/v1/staff", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      employeeCode: empCode,
      fullName: "Duplicate Staff",
      email: `dup.${runId}@studio.in`,
      phone: "+91 98101 11223",
      designation: "Trainer",
      department: "TRAINING",
    },
  });
  assert.equal(dupStaff.status, 409);

  // Receptionist lacks staff.salary.view -> salary redacted
  const recView = await apiRequest(server, "GET", `/api/v1/staff/${staffId}`, {
    token: orgAReceptionistToken,
  });
  assert.equal(recView.status, 200);
  const recData = recView.body.data as { baseSalaryInr?: number; salaryRestricted?: boolean };
  assert.equal(recData.baseSalaryInr, undefined);
  assert.equal(recData.salaryRestricted, true);

  // Deactivate & reactivate + activity log
  const deactRes = await apiRequest(server, "POST", `/api/v1/staff/${staffId}/deactivate`, {
    token: orgAOwnerToken,
    body: { reason: "Sabbatical", employmentStatus: "ON_LEAVE" },
  });
  assert.equal(deactRes.status, 200);
  assert.equal((deactRes.body.data as { isActive: boolean }).isActive, false);

  const actRes = await apiRequest(server, "POST", `/api/v1/staff/${staffId}/activate`, {
    token: orgAOwnerToken,
  });
  assert.equal(actRes.status, 200);
  assert.equal((actRes.body.data as { isActive: boolean }).isActive, true);

  const histRes = await apiRequest(server, "GET", `/api/v1/staff/${staffId}/activity`, {
    token: orgAOwnerToken,
  });
  assert.equal(histRes.status, 200);
  assert.ok((histRes.body.data as unknown[]).length >= 3);

  const dashRes = await apiRequest(server, "GET", "/api/v1/staff/dashboard", {
    token: orgAOwnerToken,
  });
  assert.equal(dashRes.status, 200);
  assert.ok((dashRes.body.data as { totalStaff: number }).totalStaff >= 1);
});

test("Trainers: create, availability overlap prevention, member assignments, schedule & dashboard", async () => {
  const trRes = await apiRequest(server, "POST", "/api/v1/trainers", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch1Id,
      staffId,
      fullName: "Karanveer Gill",
      phone: `+91 98101 ${runId.slice(-5).padStart(5, "0")}`,
      email: `karanveer.${runId}@studio.in`,
      specializations: ["STRENGTH_TRAINING", "CROSSFIT"],
      certifications: ["CSCS", "CrossFit L2"],
      skills: ["Olympic Lifts", "Mobility"],
      availableBranchIds: [orgABranch1Id],
      maxActiveMembers: 1, // test capacity limit at 1!
      experienceYears: 6,
      baseSalaryInr: 8000,
    },
  });
  assert.equal(trRes.status, 201);
  const createdTrainer = trRes.body.data as { id: string; baseSalaryInr: number };
  trainerId = createdTrainer.id;
  assert.equal(createdTrainer.baseSalaryInr, 8000);

  const salaryUpdate = await apiRequest(server, "PATCH", `/api/v1/trainers/${trainerId}`, {
    token: orgAOwnerToken,
    body: { baseSalaryInr: 9000 },
  });
  assert.equal(salaryUpdate.status, 200);
  assert.equal((salaryUpdate.body.data as { baseSalaryInr: number }).baseSalaryInr, 9000);

  const salaryReload = await apiRequest(server, "GET", `/api/v1/trainers/${trainerId}`, {
    token: orgAOwnerToken,
  });
  assert.equal(salaryReload.status, 200);
  assert.equal((salaryReload.body.data as { baseSalaryInr: number }).baseSalaryInr, 9000);

  const branchTwoTrainer = await apiRequest(server, "POST", "/api/v1/trainers", {
    token: orgAOwnerToken,
    body: {
      branchId: orgABranch2Id,
      fullName: "Branch Two Trainer Sentinel",
      phone: `+91 98103 ${runId.slice(-5).padStart(5, "0")}`,
      email: `branch-two-trainer.${runId}@studio.in`,
      availableBranchIds: [orgABranch2Id],
    },
  });
  assert.equal(branchTwoTrainer.status, 201);

  const crossBranchTrainerSearch = await apiRequest(
    server,
    "GET",
    `/api/v1/trainers?branchId=${orgABranch1Id}&q=${encodeURIComponent("Branch Two Trainer Sentinel")}`,
    { token: orgAOwnerToken }
  );
  assert.equal(crossBranchTrainerSearch.status, 200);
  assert.equal((crossBranchTrainerSearch.body.data as unknown[]).length, 0);

  // Add Monday 07:00-11:00 availability slot
  const av1 = await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/availability`, {
    token: orgATrainerToken,
    body: {
      branchId: orgABranch1Id,
      dayOfWeek: 1,
      startTime: "07:00",
      endTime: "11:00",
      breakStartTime: "09:00",
      breakEndTime: "09:30",
      sessionDurationMin: 60,
    },
  });
  assert.equal(av1.status, 201);
  slotId = (av1.body.data as { id: string }).id;

  // Overlapping Monday 10:00-13:00 slot -> 409 Conflict
  const avOverlap = await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/availability`, {
    token: orgATrainerToken,
    body: {
      branchId: orgABranch1Id,
      dayOfWeek: 1,
      startTime: "10:00",
      endTime: "13:00",
    },
  });
  assert.equal(avOverlap.status, 409);

  // Update slot & add non-overlapping evening slot then delete evening slot
  const av2 = await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/availability`, {
    token: orgATrainerToken,
    body: {
      branchId: orgABranch1Id,
      dayOfWeek: 1,
      startTime: "17:00",
      endTime: "20:00",
    },
  });
  assert.equal(av2.status, 201);
  const av2Id = (av2.body.data as { id: string }).id;

  const avPatch = await apiRequest(server, "PATCH", `/api/v1/trainers/${trainerId}/availability/${slotId}`, {
    token: orgATrainerToken,
    body: { sessionDurationMin: 45 },
  });
  assert.equal(avPatch.status, 200);

  const avDel = await apiRequest(server, "DELETE", `/api/v1/trainers/${trainerId}/availability/${av2Id}`, {
    token: orgATrainerToken,
  });
  assert.equal(avDel.status, 200);

  // Assign member 1 succeeds; assigning member 2 exceeds maxActiveMembers(1) -> 409
  const assign1 = await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/assign-member`, {
    token: orgAReceptionistToken,
    body: { memberId: member1Id, notes: "Hypertrophy track" },
  });
  assert.equal(assign1.status, 201);

  const assign2Cap = await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/assign-member`, {
    token: orgAReceptionistToken,
    body: { memberId: member2Id },
  });
  assert.equal(assign2Cap.status, 409);

  // Remove member1, re-increase capacity, re-assign member1 cleanly
  const remRes = await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/remove-member`, {
    token: orgABranch1ManagerToken,
    body: { memberId: member1Id, reason: "Schedule shift" },
  });
  assert.equal(remRes.status, 200);

  await apiRequest(server, "PATCH", `/api/v1/trainers/${trainerId}`, {
    token: orgAOwnerToken,
    body: { maxActiveMembers: 20 },
  });
  await apiRequest(server, "POST", `/api/v1/trainers/${trainerId}/assign-member`, {
    token: orgABranch1ManagerToken,
    body: { memberId: member1Id },
  });

  const trDash = await apiRequest(server, "GET", `/api/v1/trainers/${trainerId}/dashboard`, {
    token: orgAOwnerToken,
  });
  assert.equal(trDash.status, 200);
  assert.equal((trDash.body.data as { assignedMembers: unknown[] }).assignedMembers.length, 1);

  const trStats = await apiRequest(server, "GET", "/api/v1/trainers/stats", { token: orgAOwnerToken });
  assert.equal(trStats.status, 200);
});

test("Fitness: exercise library, versioned workout plans, progress, Indian diet plans & historical BMI assessments", async () => {
  const exRes = await apiRequest(server, "POST", "/api/v1/workout-plans/exercises", {
    token: orgATrainerToken,
    body: {
      name: `Barbell Back Squat ${runId.slice(-4)}`,
      category: "Legs",
      muscleGroup: "Quadriceps & Glutes",
      equipment: "Barbell",
      difficulty: "INTERMEDIATE",
      defaultSets: 4,
      defaultReps: "8-10",
    },
  });
  assert.equal(exRes.status, 201);
  const exerciseId = (exRes.body.data as { id: string }).id;

  const wpRes = await apiRequest(server, "POST", "/api/v1/workout-plans", {
    token: orgATrainerToken,
    body: {
      name: "Lower Body Strength Phase 1",
      goal: "STRENGTH",
      level: "INTERMEDIATE",
      trainerId,
      daysPerWeek: 3,
      durationWeeks: 6,
      days: [
        {
          dayNumber: 1,
          dayOfWeek: 1,
          title: "Squat Focus",
          exercises: [
            {
              exerciseId,
              exerciseName: "Barbell Back Squat",
              sets: 4,
              repetitions: "8",
              weightKg: 80,
              restSeconds: 120,
            },
          ],
        },
      ],
    },
  });
  assert.equal(wpRes.status, 201);
  workoutPlanId = (wpRes.body.data as { id: string }).id;

  // Assign workout plan to member1
  const wpAssign = await apiRequest(server, "POST", `/api/v1/workout-plans/${workoutPlanId}/assign`, {
    token: orgATrainerToken,
    body: { memberId: member1Id, trainerId },
  });
  assert.equal(wpAssign.status, 201);

  // Updating an assigned workout plan preserves v1 and creates v2 snapshot
  const wpUpdate = await apiRequest(server, "PATCH", `/api/v1/workout-plans/${workoutPlanId}`, {
    token: orgATrainerToken,
    body: { name: "Lower Body Strength Phase 1 v2", createNewVersionSnapshot: true },
  });
  assert.equal(wpUpdate.status, 200);
  const v2 = wpUpdate.body.data as { id: string; version: number; replacedPlanId: string };
  assert.equal(v2.version, 2);
  assert.equal(v2.replacedPlanId, workoutPlanId);

  // Record workout progress
  const progRes = await apiRequest(server, "POST", `/api/v1/workout-plans/${workoutPlanId}/progress`, {
    token: orgATrainerToken,
    body: {
      memberId: member1Id,
      exerciseName: "Barbell Back Squat",
      actualSets: 4,
      actualRepetitions: "8,8,8,8",
      weightUsedKg: 82.5,
      durationMinutes: 45,
      memberFeedback: "Felt strong on final set",
    },
  });
  assert.equal(progRes.status, 201);

  const memProg = await apiRequest(server, "GET", `/api/v1/members/${member1Id}/workout-progress`, {
    token: orgATrainerToken,
  });
  assert.equal(memProg.status, 200);
  assert.equal((memProg.body.data as unknown[]).length, 1);

  // Diet plan with Indian nutrition & auto-calculated macros
  const dpRes = await apiRequest(server, "POST", "/api/v1/diet-plans", {
    token: orgATrainerToken,
    body: {
      name: "Vegetarian Lean Protein Plan",
      goal: "MUSCLE_GAIN",
      preference: "Vegetarian",
      trainerId,
      meals: [
        {
          mealName: "Breakfast",
          mealTiming: "08:30 AM",
          foodItems: [
            { foodName: "Idli with Sambar", portionSize: "3 pieces", calories: 380, proteinGrams: 14, carbsGrams: 64, fatsGrams: 6 },
            { foodName: "Paneer Bhurji", portionSize: "100 g", calories: 290, proteinGrams: 19, carbsGrams: 4, fatsGrams: 22 },
          ],
        },
      ],
    },
  });
  assert.equal(dpRes.status, 201);
  const dpData = dpRes.body.data as { id: string; calories: number; proteinGrams: number; disclaimer: string };
  dietPlanId = dpData.id;
  assert.equal(dpData.calories, 670);
  assert.equal(dpData.proteinGrams, 33);
  assert.ok(dpData.disclaimer.toLowerCase().includes("not a medical prescription"));

  const dpAssign = await apiRequest(server, "POST", `/api/v1/diet-plans/${dietPlanId}/assign`, {
    token: orgATrainerToken,
    body: { memberId: member1Id },
  });
  assert.equal(dpAssign.status, 201);

  // Fitness assessments: history preservation, BMI & sensitive restriction
  const a1Res = await apiRequest(server, "POST", "/api/v1/fitness-assessments", {
    token: orgATrainerToken,
    body: {
      memberId: member1Id,
      trainerId,
      fitnessGoal: "MUSCLE_GAIN",
      heightCm: 175,
      weightKg: 70,
      isSensitive: true,
      bodyFatPct: 18.5,
      trainerNotes: "Good posture",
    },
  });
  assert.equal(a1Res.status, 201);
  const a1 = a1Res.body.data as { id: string; bmi: number };
  assessmentSensitiveId = a1.id;
  assert.equal(a1.bmi, 22.86);

  // Second assessment without height -> bmi stays null; both records preserved in history
  const a2Res = await apiRequest(server, "POST", "/api/v1/fitness-assessments", {
    token: orgATrainerToken,
    body: {
      memberId: member1Id,
      trainerId,
      fitnessGoal: "MUSCLE_GAIN",
      weightKg: 71.2,
    },
  });
  assert.equal(a2Res.status, 201);
  assert.equal((a2Res.body.data as { bmi: number | null }).bmi, null);

  const histRes = await apiRequest(server, "GET", `/api/v1/members/${member1Id}/fitness-history`, {
    token: orgATrainerToken,
  });
  assert.equal(histRes.status, 200);
  assert.equal((histRes.body.data as unknown[]).length, 2);

  // Fitness dashboard
  const fitDash = await apiRequest(server, "GET", "/api/v1/fitness/dashboard", {
    token: orgAOwnerToken,
  });
  assert.equal(fitDash.status, 200);
  assert.ok((fitDash.body.data as { activeWorkoutPlans: number }).activeWorkoutPlans >= 1);
});

test("Classes, Sessions, Waitlist Promotion, Separate Attendance & Isolation", async () => {
  // Create class with capacity 1 and waitlistCapacity 1
  const clsRes = await apiRequest(server, "POST", "/api/v1/classes", {
    token: orgABranch1ManagerToken,
    body: {
      branchId: orgABranch1Id,
      trainerId,
      title: `Morning HIIT Burn ${runId.slice(-4)}`,
      category: "HIIT",
      durationMin: 45,
      capacity: 1,
      waitlistCapacity: 1,
      allowAllActiveMemberships: true,
    },
  });
  assert.equal(clsRes.status, 201);
  classId = (clsRes.body.data as { id: string }).id;

  const start1 = new Date(Date.now() + 48 * 60 * 60 * 1000);
  start1.setMinutes(0, 0, 0);
  const end1 = new Date(start1.getTime() + 45 * 60 * 1000);

  const sessRes = await apiRequest(server, "POST", `/api/v1/classes/${classId}/sessions`, {
    token: orgABranch1ManagerToken,
    body: { startsAt: start1.toISOString(), endsAt: end1.toISOString() },
  });
  assert.equal(sessRes.status, 201);
  sessionId = (sessRes.body.data as { id: string }).id;

  // Scheduling overlapping session for same trainer -> 409 Conflict
  const overlapStart = new Date(start1.getTime() + 15 * 60 * 1000);
  const overlapEnd = new Date(overlapStart.getTime() + 45 * 60 * 1000);
  const sessConflict = await apiRequest(server, "POST", `/api/v1/classes/${classId}/sessions`, {
    token: orgABrainerTokenSafe(),
    body: { startsAt: overlapStart.toISOString(), endsAt: overlapEnd.toISOString() },
  });
  assert.equal(sessConflict.status, 409);

  // Member without active membership -> 403
  const noPlanBook = await apiRequest(server, "POST", `/api/v1/class-sessions/${sessionId}/book`, {
    token: orgAReceptionistToken,
    body: { memberId: memberNoPlanId },
  });
  assert.equal(noPlanBook.status, 403);

  // Member 1 books -> CONFIRMED; duplicate booking -> 409
  const b1Res = await apiRequest(server, "POST", `/api/v1/class-sessions/${sessionId}/book`, {
    token: orgAReceptionistToken,
    body: { memberId: member1Id },
  });
  assert.equal(b1Res.status, 201);
  booking1Id = (b1Res.body.data as { id: string }).id;
  assert.equal((b1Res.body.data as { status: string }).status, "CONFIRMED");

  const dupBook = await apiRequest(server, "POST", `/api/v1/class-sessions/${sessionId}/book`, {
    token: orgAReceptionistToken,
    body: { memberId: member1Id },
  });
  assert.equal(dupBook.status, 409);

  // Member 2 books -> WAITLISTED (#1); Member 3 -> 409 Full
  const b2Res = await apiRequest(server, "POST", `/api/v1/class-sessions/${sessionId}/book`, {
    token: orgAReceptionistToken,
    body: { memberId: member2Id },
  });
  assert.equal(b2Res.status, 201);
  const b2 = b2Res.body.data as { id: string; status: string; waitlistPosition: number };
  booking2Id = b2.id;
  assert.equal(b2.status, "WAITLISTED");
  assert.equal(b2.waitlistPosition, 1);

  const b3Full = await apiRequest(server, "POST", `/api/v1/class-sessions/${sessionId}/book`, {
    token: orgAReceptionistToken,
    body: { memberId: member3Id },
  });
  assert.equal(b3Full.status, 409);

  // Cancel booking 1 -> atomically promotes booking 2 from WAITLISTED to CONFIRMED!
  const cancel1 = await apiRequest(server, "POST", `/api/v1/class-bookings/${booking1Id}/cancel`, {
    token: orgAReceptionistToken,
    body: { reason: "Travel" },
  });
  assert.equal(cancel1.status, 200);
  const cancelData = cancel1.body.data as {
    promotedBooking: { id: string; status: string } | null;
  };
  assert.ok(cancelData.promotedBooking);
  assert.equal(cancelData.promotedBooking!.id, booking2Id);
  assert.equal(cancelData.promotedBooking!.status, "CONFIRMED");

  // Check in promoted member 2 -> records ClassAttendance SEPARATELY from gym Attendance table
  const checkInRes = await apiRequest(server, "POST", `/api/v1/class-bookings/${booking2Id}/check-in`, {
    token: orgATrainerToken,
    body: { notes: "Arrived on time" },
  });
  assert.equal(checkInRes.status, 200);
  const ciData = checkInRes.body.data as {
    booking: { status: string };
    attendance: { id: string; status: string };
  };
  assert.equal(ciData.booking.status, "ATTENDED");
  assert.equal(ciData.attendance.status, "PRESENT");

  const gymTurnstileCount = await prisma.attendance.count({
    where: { organizationId: orgAId, memberId: member2Id },
  });
  assert.equal(gymTurnstileCount, 0, "Class attendance must remain separate from general gym attendance");

  // Calendar + RBAC + Cross-org isolation
  const calRes = await apiRequest(server, "GET", `/api/v1/class-sessions/calendar?branchId=${orgABranch1Id}`, {
    token: orgAReceptionistToken,
  });
  assert.equal(calRes.status, 200);
  assert.ok((calRes.body.data as Array<{ id: string }>).some((s) => s.id === sessionId));

  const trDeactivateForbidden = await apiRequest(server, "POST", `/api/v1/staff/${staffId}/deactivate`, {
    token: orgATrainerToken,
    body: { reason: "Unauthorized" },
  });
  assert.equal(trDeactivateForbidden.status, 403);

  const orgBStaff404 = await apiRequest(server, "GET", `/api/v1/staff/${staffId}`, {
    token: orgBOwnerToken,
  });
  assert.equal(orgBStaff404.status, 404);

  const orgBAssessment404 = await apiRequest(
    server,
    "GET",
    `/api/v1/fitness-assessments/${assessmentSensitiveId}`,
    { token: orgBOwnerToken }
  );
  assert.equal(orgBAssessment404.status, 404);

  function orgABrainerTokenSafe() {
    return orgABranch1ManagerToken;
  }
});
