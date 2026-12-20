import "dotenv/config";
import { FitnessLevel, Prisma, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const COMMON_WORKOUT_PLAN_NAME = "FitBoat Standard Weekly Workout Plan";
const COMMON_DIET_PLAN_NAME = "FitBoat Standard Weekly Diet Plan";

const WORKOUT_DAYS: Array<{
  dayNumber: number;
  dayOfWeek: number;
  title: string;
  focusArea: string;
  notes?: string;
  exercises: Array<{
    exerciseName: string;
    category: string;
    muscleGroup: string;
    sets: number;
    repetitions: string;
    restSeconds: number;
    durationMinutes?: number;
  }>;
}> = [
  {
    dayNumber: 1,
    dayOfWeek: 1,
    title: "Monday - Chest + Triceps",
    focusArea: "Chest + Triceps",
    exercises: [
      { exerciseName: "Bench Press", category: "Strength", muscleGroup: "Chest", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Incline Dumbbell Press", category: "Strength", muscleGroup: "Chest", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Chest Fly", category: "Strength", muscleGroup: "Chest", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Triceps Pushdown", category: "Strength", muscleGroup: "Triceps", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Triceps Extension", category: "Strength", muscleGroup: "Triceps", sets: 3, repetitions: "12", restSeconds: 60 },
    ],
  },
  {
    dayNumber: 2,
    dayOfWeek: 2,
    title: "Tuesday - Back + Biceps",
    focusArea: "Back + Biceps",
    exercises: [
      { exerciseName: "Lat Pulldown", category: "Strength", muscleGroup: "Back", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Seated Cable Row", category: "Strength", muscleGroup: "Back", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Dumbbell Row", category: "Strength", muscleGroup: "Back", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Biceps Curl", category: "Strength", muscleGroup: "Biceps", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Hammer Curl", category: "Strength", muscleGroup: "Biceps", sets: 3, repetitions: "12", restSeconds: 60 },
    ],
  },
  {
    dayNumber: 3,
    dayOfWeek: 3,
    title: "Wednesday - Legs + Abs",
    focusArea: "Legs + Abs",
    exercises: [
      { exerciseName: "Squats", category: "Strength", muscleGroup: "Legs", sets: 3, repetitions: "12", restSeconds: 90 },
      { exerciseName: "Leg Press", category: "Strength", muscleGroup: "Legs", sets: 3, repetitions: "12", restSeconds: 75 },
      { exerciseName: "Leg Extension", category: "Strength", muscleGroup: "Legs", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Leg Curl", category: "Strength", muscleGroup: "Legs", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Plank", category: "Core", muscleGroup: "Abs", sets: 3, repetitions: "30 sec", restSeconds: 45 },
    ],
  },
  {
    dayNumber: 4,
    dayOfWeek: 4,
    title: "Thursday - Shoulders + Traps",
    focusArea: "Shoulders + Traps",
    exercises: [
      { exerciseName: "Shoulder Press", category: "Strength", muscleGroup: "Shoulders", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Lateral Raises", category: "Strength", muscleGroup: "Shoulders", sets: 3, repetitions: "12", restSeconds: 45 },
      { exerciseName: "Front Raises", category: "Strength", muscleGroup: "Shoulders", sets: 3, repetitions: "12", restSeconds: 45 },
      { exerciseName: "Shrugs", category: "Strength", muscleGroup: "Traps", sets: 3, repetitions: "15", restSeconds: 60 },
    ],
  },
  {
    dayNumber: 5,
    dayOfWeek: 5,
    title: "Friday - Upper Body",
    focusArea: "Upper Body",
    exercises: [
      { exerciseName: "Push-ups", category: "Bodyweight", muscleGroup: "Chest", sets: 3, repetitions: "10", restSeconds: 60 },
      { exerciseName: "Lat Pulldown", category: "Strength", muscleGroup: "Back", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Dumbbell Bench Press", category: "Strength", muscleGroup: "Chest", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Cable Row", category: "Strength", muscleGroup: "Back", sets: 3, repetitions: "12", restSeconds: 60 },
      { exerciseName: "Biceps Curl", category: "Strength", muscleGroup: "Biceps", sets: 3, repetitions: "12", restSeconds: 60 },
    ],
  },
  {
    dayNumber: 6,
    dayOfWeek: 6,
    title: "Saturday - Full Body + Cardio",
    focusArea: "Full Body + Cardio",
    exercises: [
      { exerciseName: "Bodyweight Squats", category: "Bodyweight", muscleGroup: "Legs", sets: 3, repetitions: "15", restSeconds: 60 },
      { exerciseName: "Push-ups", category: "Bodyweight", muscleGroup: "Chest", sets: 3, repetitions: "10", restSeconds: 60 },
      { exerciseName: "Lunges", category: "Bodyweight", muscleGroup: "Legs", sets: 3, repetitions: "10", restSeconds: 60 },
      { exerciseName: "Plank", category: "Core", muscleGroup: "Abs", sets: 3, repetitions: "30 sec", restSeconds: 45 },
      { exerciseName: "Treadmill Walking", category: "Cardio", muscleGroup: "Full Body", sets: 1, repetitions: "15 min", restSeconds: 0, durationMinutes: 15 },
    ],
  },
  {
    dayNumber: 7,
    dayOfWeek: 7,
    title: "Sunday - Rest",
    focusArea: "Recovery",
    notes: "Rest & Recovery",
    exercises: [],
  },
];

const DIET_DAYS: Array<{
  day: string;
  meals: Array<{
    slot: string;
    timing: string;
    food: string;
  }>;
}> = [
  {
    day: "Monday",
    meals: [
      { slot: "Breakfast", timing: "08:00 AM", food: "3 Idli + Sambar" },
      { slot: "Lunch", timing: "01:00 PM", food: "Rice + Chicken + Vegetables" },
      { slot: "Evening Snack", timing: "05:00 PM", food: "Banana + Peanuts" },
      { slot: "Dinner", timing: "08:30 PM", food: "2 Chapati + Dal" },
    ],
  },
  {
    day: "Tuesday",
    meals: [
      { slot: "Breakfast", timing: "08:00 AM", food: "3 Eggs + 2 Bread" },
      { slot: "Lunch", timing: "01:00 PM", food: "Rice + Sambar + Vegetables" },
      { slot: "Evening Snack", timing: "05:00 PM", food: "Apple + Almonds" },
      { slot: "Dinner", timing: "08:30 PM", food: "2 Dosa + Paneer" },
    ],
  },
  {
    day: "Wednesday",
    meals: [
      { slot: "Breakfast", timing: "08:00 AM", food: "Oats + Milk + Banana" },
      { slot: "Lunch", timing: "01:00 PM", food: "Rice + Fish + Vegetables" },
      { slot: "Evening Snack", timing: "05:00 PM", food: "Sprouts Salad" },
      { slot: "Dinner", timing: "08:30 PM", food: "Chapati + Chicken" },
    ],
  },
  {
    day: "Thursday",
    meals: [
      { slot: "Breakfast", timing: "08:00 AM", food: "2 Dosa + Sambar" },
      { slot: "Lunch", timing: "01:00 PM", food: "Rice + Dal + Egg" },
      { slot: "Evening Snack", timing: "05:00 PM", food: "Buttermilk + Peanuts" },
      { slot: "Dinner", timing: "08:30 PM", food: "2 Chapati + Paneer" },
    ],
  },
  {
    day: "Friday",
    meals: [
      { slot: "Breakfast", timing: "08:00 AM", food: "3 Idli + Sambar + Eggs" },
      { slot: "Lunch", timing: "01:00 PM", food: "Rice + Chicken + Vegetables" },
      { slot: "Evening Snack", timing: "05:00 PM", food: "Banana + Milk" },
      { slot: "Dinner", timing: "08:30 PM", food: "Vegetable Dosa + Dal" },
    ],
  },
  {
    day: "Saturday",
    meals: [
      { slot: "Breakfast", timing: "08:00 AM", food: "Oats + Milk + Nuts" },
      { slot: "Lunch", timing: "01:00 PM", food: "Rice + Fish + Vegetables" },
      { slot: "Evening Snack", timing: "05:00 PM", food: "Fruit Salad" },
      { slot: "Dinner", timing: "08:30 PM", food: "Chapati + Egg Curry" },
    ],
  },
];

async function seedForOrg(organizationId: string, orgName: string) {
  // 1. Upsert exercises for this organization
  const exerciseMap = new Map<string, string>();
  for (const day of WORKOUT_DAYS) {
    for (const ex of day.exercises) {
      if (exerciseMap.has(ex.exerciseName)) continue;
      const upserted = await prisma.exercise.upsert({
        where: {
          organizationId_name: {
            organizationId,
            name: ex.exerciseName,
          },
        },
        create: {
          organizationId,
          name: ex.exerciseName,
          category: ex.category,
          muscleGroup: ex.muscleGroup,
          difficulty: FitnessLevel.INTERMEDIATE,
          defaultSets: ex.sets,
          defaultReps: ex.repetitions,
          defaultRestSec: ex.restSeconds,
          isActive: true,
        },
        update: {
          isActive: true,
        },
        select: { id: true, name: true },
      });
      exerciseMap.set(upserted.name, upserted.id);
    }
  }

  await prisma.$transaction(
    async (tx) => {

    // 2. Replace/create common Workout Plan
    const existingWp = await tx.workoutPlan.findFirst({
      where: { organizationId, name: COMMON_WORKOUT_PLAN_NAME, deletedAt: null },
      select: { id: true },
    });

    if (existingWp) {
      await tx.workoutDay.deleteMany({ where: { workoutPlanId: existingWp.id } });
      await tx.workoutPlan.update({
        where: { id: existingWp.id },
        data: {
          daysPerWeek: 6,
          durationWeeks: 8,
          isTemplate: true,
          exercisesJson: WORKOUT_DAYS as unknown as Prisma.InputJsonValue,
        },
      });
    }

    const wp = existingWp
      ? { id: existingWp.id }
      : await tx.workoutPlan.create({
          data: {
            organizationId,
            name: COMMON_WORKOUT_PLAN_NAME,
            description: "Common weekly 6-day workout + Sunday recovery plan across all branches.",
            goal: "Strength, Muscle Gain & General Conditioning",
            level: FitnessLevel.INTERMEDIATE,
            daysPerWeek: 6,
            durationWeeks: 8,
            instructions: "Common gym-wide template applicable across all branches.",
            isTemplate: true,
            exercisesJson: WORKOUT_DAYS as unknown as Prisma.InputJsonValue,
          },
          select: { id: true },
        });

    for (const day of WORKOUT_DAYS) {
      const createdDay = await tx.workoutDay.create({
        data: {
          organizationId,
          workoutPlanId: wp.id,
          dayNumber: day.dayNumber,
          dayOfWeek: day.dayOfWeek,
          title: day.title,
          focusArea: day.focusArea,
          notes: day.notes ?? null,
        },
      });
      for (let i = 0; i < day.exercises.length; i += 1) {
        const ex = day.exercises[i]!;
        await tx.workoutExercise.create({
          data: {
            organizationId,
            workoutDayId: createdDay.id,
            exerciseId: exerciseMap.get(ex.exerciseName) ?? null,
            exerciseName: ex.exerciseName,
            orderIndex: i,
            sets: ex.sets,
            repetitions: ex.repetitions,
            restSeconds: ex.restSeconds,
            durationMinutes: ex.durationMinutes ?? null,
          },
        });
      }
    }

    // 3. Replace/create common Diet Plan
    const flatMeals = DIET_DAYS.flatMap((d) =>
      d.meals.map((m) => ({
        mealName: `${d.day} - ${m.slot}`,
        mealTiming: m.timing,
        notes: `${d.day} ${m.slot}`,
        foodItems: [
          {
            foodName: m.food,
            portionSize: "1 serving",
            calories: 450,
            proteinGrams: 25,
            carbsGrams: 55,
            fatsGrams: 12,
          },
        ],
      }))
    );

    const existingDp = await tx.dietPlan.findFirst({
      where: { organizationId, name: COMMON_DIET_PLAN_NAME, deletedAt: null },
      select: { id: true },
    });

    if (existingDp) {
      await tx.dietMeal.deleteMany({ where: { dietPlanId: existingDp.id } });
      await tx.dietPlan.update({
        where: { id: existingDp.id },
        data: {
          isTemplate: true,
          mealsJson: flatMeals as unknown as Prisma.InputJsonValue,
        },
      });
    }

    const dp = existingDp
      ? { id: existingDp.id }
      : await tx.dietPlan.create({
          data: {
            organizationId,
            name: COMMON_DIET_PLAN_NAME,
            description: "Common Monday–Saturday balanced diet plan across all branches.",
            preference: "Balanced",
            goal: "Fitness & Balanced Nutrition",
            calories: 2000,
            proteinGrams: 110,
            carbsGrams: 230,
            fatsGrams: 60,
            instructions: "Common gym-wide weekly meal template applicable across all branches.",
            isTemplate: true,
            mealsJson: flatMeals as unknown as Prisma.InputJsonValue,
          },
          select: { id: true },
        });

    for (let idx = 0; idx < flatMeals.length; idx += 1) {
      const m = flatMeals[idx]!;
      const createdMeal = await tx.dietMeal.create({
        data: {
          organizationId,
          dietPlanId: dp.id,
          mealName: m.mealName,
          mealTiming: m.mealTiming,
          orderIndex: idx,
          notes: m.notes,
        },
      });
      for (const fi of m.foodItems) {
        await tx.dietFoodItem.create({
          data: {
            organizationId,
            dietMealId: createdMeal.id,
            foodName: fi.foodName,
            portionSize: fi.portionSize,
            calories: fi.calories,
            proteinGrams: fi.proteinGrams,
            carbsGrams: fi.carbsGrams,
            fatsGrams: fi.fatsGrams,
          },
        });
      }
    }
  },
  { maxWait: 20000, timeout: 60000 }
);

  console.log(`Uploaded common Workout & Diet plans for organization: ${orgName} (${organizationId})`);
}

async function main() {
  const orgs = await prisma.organization.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true, _count: { select: { branches: true } } },
  });

  if (orgs.length === 0) {
    console.log("No active organizations found.");
    return;
  }

  for (const org of orgs) {
    await seedForOrg(org.id, `${org.name} (${org._count.branches} branches)`);
  }

  console.log(`Completed common plan upload for ${orgs.length} organization(s).`);
}

main()
  .catch((err) => {
    console.error("Failed to upload common plans:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
