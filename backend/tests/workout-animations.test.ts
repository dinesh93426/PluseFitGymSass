import assert from "node:assert/strict";
import {
  EXERCISE_CATALOG,
  WEEKLY_SPLIT_TEMPLATE_DAYS,
  resolveCatalogExercise,
} from "../src/modules/fitness/exercise-catalog";
import { prisma } from "../src/config/database";
import * as mpService from "../src/modules/member-portal/member-portal.service";
import type { MemberPortalAuthContext } from "../src/modules/member-portal/member-portal.auth";

async function run() {
  // 1. Catalog & 7-day weekly template coverage
  assert.equal(WEEKLY_SPLIT_TEMPLATE_DAYS.length, 7, "Weekly split template must cover 7 days (Mon-Sun)");
  const sunday = WEEKLY_SPLIT_TEMPLATE_DAYS.find((d) => d.dayNumber === 7);
  assert.ok(sunday, "Sunday rest day must exist");
  assert.equal(sunday.exercises.length, 0, "Sunday must be a rest day with 0 exercises");

  for (const day of WEEKLY_SPLIT_TEMPLATE_DAYS) {
    for (const exName of day.exercises) {
      const resolved = resolveCatalogExercise(exName);
      assert.ok(resolved, `Template exercise "${exName}" must resolve in EXERCISE_CATALOG`);
      assert.ok(resolved.animationKey, `Exercise "${exName}" must have an animationKey`);
      assert.ok(resolved.focusAreas.length > 0, `Exercise "${exName}" must have focusAreas`);
      assert.ok(resolved.instructions.length > 10, `Exercise "${exName}" must have instructions`);
    }
  }
  assert.ok(EXERCISE_CATALOG.length >= 25, "Catalog should contain at least 25 exercises");

  // 2. Unknown exercise returns null (honest placeholder behavior)
  assert.equal(resolveCatalogExercise("Nonexistent Alien Exercise XYZ"), null);

  // 3. Member workout progress isolation check (cross-member / cross-org rejection)
  const origFindFirst = prisma.workoutPlanAssignment.findFirst.bind(prisma.workoutPlanAssignment);
  (prisma.workoutPlanAssignment as unknown as { findFirst: () => Promise<null> }).findFirst = async () => null;

  const fakeMemberAuth: MemberPortalAuthContext = {
    sessionId: "sess-1",
    memberId: "member-a",
    organizationId: "org-a",
    branchId: "branch-a",
    memberCode: "FB1001",
    fullName: "Test Member",
    phone: "+919876543210",
  };

  let rejected = false;
  try {
    await mpService.recordMemberWorkoutProgress(fakeMemberAuth, {
      workoutPlanId: "plan-owned-by-org-b",
      exerciseName: "Bench Press",
      completed: true,
    });
  } catch (err) {
    rejected = err instanceof Error && err.message.includes("not assigned to your account");
  } finally {
    (prisma.workoutPlanAssignment as unknown as { findFirst: typeof origFindFirst }).findFirst = origFindFirst;
  }

  assert.ok(rejected, "Members must be blocked from recording progress on unassigned or cross-org plans");
  console.log("workout-animations.test.ts: ALL ASSERTIONS PASSED");
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
