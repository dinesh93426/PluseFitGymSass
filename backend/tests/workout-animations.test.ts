import assert from "node:assert/strict";
import {
  EXERCISE_CATALOG,
  WEEKLY_SPLIT_TEMPLATE_DAYS,
  resolveCatalogExercise,
} from "../src/modules/fitness/exercise-catalog";
import { WORKOUT_LIBRARY_TEMPLATES } from "../src/modules/fitness/workout-templates";
import { prisma } from "../src/config/database";
import * as mpService from "../src/modules/member-portal/member-portal.service";
import type { MemberPortalAuthContext } from "../src/modules/member-portal/member-portal.auth";

async function run() {
  // 1. Catalog & 7-day weekly template coverage (43 exercises)
  assert.ok(EXERCISE_CATALOG.length >= 43, `Expected >=43 exercises in catalog, got ${EXERCISE_CATALOG.length}`);
  const uniqueNames = new Set(EXERCISE_CATALOG.map((e) => e.name.toLowerCase()));
  assert.equal(uniqueNames.size, EXERCISE_CATALOG.length, "All catalog exercise names must be unique");

  // 2. All 6 goal categories x 3 levels = 18 distinct workout templates
  const expectedGoals = [
    "WEIGHT_LOSS",
    "MUSCLE_GAIN",
    "STRENGTH",
    "ENDURANCE",
    "GENERAL_FITNESS",
    "BODY_RECOMPOSITION",
  ] as const;
  const expectedLevels = ["BEGINNER", "INTERMEDIATE", "ADVANCED"] as const;

  assert.equal(WORKOUT_LIBRARY_TEMPLATES.length, 18, "Must have 18 templates (6 goals x 3 levels)");

  for (const goal of expectedGoals) {
    for (const level of expectedLevels) {
      const tpl = WORKOUT_LIBRARY_TEMPLATES.find((t) => t.goal === goal && t.level === level);
      assert.ok(tpl, `Missing workout template for ${goal} / ${level}`);
      assert.equal(tpl.days.length, 7, `Template ${tpl.code} must have 7 days`);
      assert.ok(
        tpl.days.some((d) => d.isRestDay),
        `Template ${tpl.code} must include at least one rest/recovery day`
      );
      for (const day of tpl.days) {
        for (const item of day.exercises) {
          const resolved = resolveCatalogExercise(item.exerciseName);
          assert.ok(resolved, `Exercise "${item.exerciseName}" in ${tpl.code} must resolve in EXERCISE_CATALOG`);
          assert.ok(resolved.animationKey, `Exercise "${item.exerciseName}" must have an animationKey`);
          assert.ok(resolved.focusAreas.length > 0, `Exercise "${item.exerciseName}" must have focusAreas`);
          assert.ok(resolved.instructions.length > 10, `Exercise "${item.exerciseName}" must have instructions`);
        }
      }
    }
  }

  // Ensure templates across goals are distinct (not identical)
  const templateSignatures = new Set(
    WORKOUT_LIBRARY_TEMPLATES.map((t) =>
      t.days.map((d) => d.exercises.map((e) => e.exerciseName).join(",")).join("|")
    )
  );
  assert.equal(templateSignatures.size, 18, "All 18 workout templates must have distinct programming");

  assert.equal(WEEKLY_SPLIT_TEMPLATE_DAYS.length, 7, "Legacy weekly split template must cover 7 days (Mon-Sun)");

  // 3. Unknown exercise returns null (honest placeholder behavior)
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
