import { FitnessLevel } from "@prisma/client";
import { resolveCatalogExercise } from "./exercise-catalog";

export type WorkoutGoalKey =
  | "WEIGHT_LOSS"
  | "MUSCLE_GAIN"
  | "STRENGTH"
  | "ENDURANCE"
  | "GENERAL_FITNESS"
  | "BODY_RECOMPOSITION";

export interface WorkoutTemplateExercise {
  exerciseName: string;
  sets: number;
  repetitions: string;
  restSeconds: number;
  durationMinutes?: number | null;
  durationSeconds?: number | null;
}

export interface WorkoutTemplateDay {
  dayNumber: number;
  dayOfWeek: number;
  title: string;
  focusArea: string;
  isRestDay: boolean;
  notes?: string;
  exercises: WorkoutTemplateExercise[];
}

export interface WorkoutLibraryTemplate {
  code: string;
  name: string;
  goal: WorkoutGoalKey;
  goalLabel: string;
  level: FitnessLevel;
  daysPerWeek: number;
  durationWeeks: number;
  workoutDurationMin: number;
  description: string;
  instructions: string;
  days: WorkoutTemplateDay[];
}

function ex(
  exerciseName: string,
  sets: number,
  repetitions: string,
  restSeconds: number,
  durationSeconds?: number | null,
  durationMinutes?: number | null
): WorkoutTemplateExercise {
  const catalog = resolveCatalogExercise(exerciseName);
  return {
    exerciseName: catalog?.name ?? exerciseName,
    sets,
    repetitions,
    restSeconds,
    durationSeconds: durationSeconds ?? catalog?.defaultDurationSec ?? null,
    durationMinutes: durationMinutes ?? null,
  };
}

function restDay(dayNumber: number, title = "Rest & Active Recovery", notes = "Hydrate, stretch lightly, and prioritize 7–8 hours of sleep."): WorkoutTemplateDay {
  return {
    dayNumber,
    dayOfWeek: dayNumber === 7 ? 0 : dayNumber,
    title,
    focusArea: "Recovery",
    isRestDay: true,
    notes,
    exercises: [],
  };
}

function trainDay(
  dayNumber: number,
  title: string,
  focusArea: string,
  exercises: WorkoutTemplateExercise[],
  notes?: string
): WorkoutTemplateDay {
  return {
    dayNumber,
    dayOfWeek: dayNumber === 7 ? 0 : dayNumber,
    title,
    focusArea,
    isRestDay: false,
    notes,
    exercises,
  };
}

export const WORKOUT_LIBRARY_TEMPLATES: WorkoutLibraryTemplate[] = [
  // =========================================================================
  // 1. WEIGHT LOSS (Full-body + Cardio + Circuit + Core)
  // =========================================================================
  {
    code: "WEIGHT_LOSS_BEGINNER",
    name: "Weight Loss Foundation (Beginner)",
    goal: "WEIGHT_LOSS",
    goalLabel: "Weight Loss",
    level: "BEGINNER",
    daysPerWeek: 4,
    durationWeeks: 8,
    workoutDurationMin: 40,
    description: "Low-impact full-body circuits paired with steady incline walking for sustainable calorie burn.",
    instructions: "Move smoothly between exercises, keep rest under 45–60s, and focus on consistent breathing.",
    days: [
      trainDay(1, "Mon – Full Body Burn", "Full Body & Cardio", [
        ex("Bodyweight Squats", 3, "12", 45),
        ex("Push-ups", 3, "8-10", 45),
        ex("Jumping Jacks", 3, "30 sec", 30, 30),
        ex("Plank", 3, "25 sec", 45, 25),
      ]),
      trainDay(2, "Tue – Steady Cardio Walk", "Cardiovascular", [
        ex("Treadmill Walking", 1, "25 min", 60, 1500, 25),
        ex("Bicycle Crunches", 3, "16", 45),
      ]),
      restDay(3, "Wed – Rest & Mobility", "Light stretching and 8,000+ daily steps."),
      trainDay(4, "Thu – Lower Body & Core Circuit", "Legs & Core", [
        ex("Walking Lunges", 3, "16 steps", 45),
        ex("Glute Bridges", 3, "15", 45),
        ex("Mountain Climber", 3, "25 sec", 45, 25),
        ex("High Knees", 3, "25 sec", 30, 25),
      ]),
      restDay(5, "Fri – Active Recovery"),
      trainDay(6, "Sat – Metabolic Full Body", "Cardio & Core", [
        ex("Bodyweight Squats", 3, "15", 45),
        ex("Jumping Jacks", 3, "35 sec", 30, 35),
        ex("Mountain Climber", 3, "30 sec", 45, 30),
        ex("Treadmill Walking", 1, "20 min", 60, 1200, 20),
      ]),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "WEIGHT_LOSS_INTERMEDIATE",
    name: "Metabolic Fat Loss Circuit (Intermediate)",
    goal: "WEIGHT_LOSS",
    goalLabel: "Weight Loss",
    level: "INTERMEDIATE",
    daysPerWeek: 5,
    durationWeeks: 8,
    workoutDurationMin: 50,
    description: "Structured strength-cardio supersets and HIIT finishers to maximize energy expenditure.",
    instructions: "Keep transitions crisp. Maintain strict posture during circuits.",
    days: [
      trainDay(1, "Mon – Full Body Strength Circuit", "Full Body", [
        ex("Squats", 4, "12", 60),
        ex("Push-ups", 4, "12", 45),
        ex("Mountain Climber", 4, "30 sec", 30, 30),
        ex("Plank", 3, "40 sec", 45, 40),
      ]),
      trainDay(2, "Tue – HIIT Cardio & Core", "Cardio & Core", [
        ex("High Knees", 4, "35 sec", 30, 35),
        ex("Burpees", 3, "10", 45, 40),
        ex("Jumping Jacks", 4, "40 sec", 30, 40),
        ex("Bicycle Crunches", 4, "20", 30),
      ]),
      restDay(3, "Wed – Rest & Recovery"),
      trainDay(4, "Thu – Lower Body & Conditioning", "Legs & Cardio", [
        ex("Walking Lunges", 4, "20 steps", 45),
        ex("Step-ups", 3, "12 each leg", 45),
        ex("Mountain Climber", 4, "35 sec", 30, 35),
        ex("Treadmill Walking", 1, "20 min", 60, 1200, 20),
      ]),
      trainDay(5, "Fri – Upper Body & Core Burn", "Upper & Core", [
        ex("Dumbbell Bench Press", 3, "12", 60),
        ex("Seated Cable Row", 3, "12", 60),
        ex("Burpees", 3, "12", 45, 40),
        ex("Plank", 3, "45 sec", 45, 45),
      ]),
      trainDay(6, "Sat – Fat Burn Finisher", "Cardio Circuit", [
        ex("Jumping Jacks", 4, "45 sec", 30, 45),
        ex("High Knees", 4, "40 sec", 30, 40),
        ex("Bodyweight Squats", 4, "15", 45),
        ex("Bicycle Crunches", 3, "24", 30),
      ]),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "WEIGHT_LOSS_ADVANCED",
    name: "High-Output Shred Protocol (Advanced)",
    goal: "WEIGHT_LOSS",
    goalLabel: "Weight Loss",
    level: "ADVANCED",
    daysPerWeek: 6,
    durationWeeks: 10,
    workoutDurationMin: 55,
    description: "High-density strength + conditioning circuits with minimal rest and progressive core volume.",
    instructions: "Track total work completed each week and keep rest intervals strict.",
    days: [
      trainDay(1, "Mon – Lower Strength & HIIT", "Legs & Conditioning", [
        ex("Squats", 4, "12", 60),
        ex("Walking Lunges", 4, "24 steps", 45),
        ex("Burpees", 4, "15", 45, 45),
        ex("Mountain Climber", 4, "40 sec", 30, 40),
      ]),
      trainDay(2, "Tue – Upper Push/Pull Circuit", "Upper Body", [
        ex("Push-ups", 4, "15", 45),
        ex("Dumbbell Row", 4, "12", 45),
        ex("High Knees", 4, "45 sec", 30, 45),
        ex("Plank", 4, "60 sec", 45, 60),
      ]),
      trainDay(3, "Wed – Endurance & Core", "Cardio & Abs", [
        ex("Treadmill Running", 1, "25 min", 60, 1500, 25),
        ex("Bicycle Crunches", 4, "30", 30),
        ex("Jumping Jacks", 4, "45 sec", 30, 45),
      ]),
      trainDay(4, "Thu – Full Body Complex", "Full Body", [
        ex("Burpees", 4, "15", 45, 45),
        ex("Bodyweight Squats", 4, "20", 45),
        ex("Push-ups", 4, "15", 45),
        ex("Mountain Climber", 4, "45 sec", 30, 45),
      ]),
      trainDay(5, "Fri – Conditioning Intervals", "HIIT", [
        ex("Jump Rope", 4, "60 sec", 30, 60),
        ex("Walking Lunges", 4, "20 steps", 45),
        ex("High Knees", 4, "45 sec", 30, 45),
        ex("Plank", 4, "60 sec", 45, 60),
      ]),
      trainDay(6, "Sat – Steady Fat-Oxidation Session", "Cardio", [
        ex("Treadmill Walking", 1, "35 min", 60, 2100, 35),
        ex("Bicycle Crunches", 3, "25", 30),
      ]),
      restDay(7, "Sun – Full Recovery"),
    ],
  },

  // =========================================================================
  // 2. MUSCLE GAIN (Hypertrophy + Progressive Overload + Split Recovery)
  // =========================================================================
  {
    code: "MUSCLE_GAIN_BEGINNER",
    name: "Hypertrophy Starter Split (Beginner)",
    goal: "MUSCLE_GAIN",
    goalLabel: "Muscle Gain",
    level: "BEGINNER",
    daysPerWeek: 4,
    durationWeeks: 8,
    workoutDurationMin: 50,
    description: "Upper/Lower hypertrophy split emphasizing clean form and gradual weight progression.",
    instructions: "Add 2.5kg or 1–2 reps whenever you hit the top of the rep range with clean form.",
    days: [
      trainDay(1, "Mon – Upper Body A", "Chest, Back & Arms", [
        ex("Bench Press", 3, "10", 90),
        ex("Lat Pulldown", 3, "12", 75),
        ex("Shoulder Press", 3, "10", 75),
        ex("Biceps Curl", 3, "12", 60),
        ex("Triceps Pushdown", 3, "12", 60),
      ]),
      trainDay(2, "Tue – Lower Body A", "Quads, Hamstrings & Calves", [
        ex("Squats", 3, "10", 90),
        ex("Leg Press", 3, "12", 90),
        ex("Leg Curl", 3, "12", 60),
        ex("Calf Raises", 3, "15", 45),
      ]),
      restDay(3, "Wed – Rest & Growth"),
      trainDay(4, "Thu – Upper Body B", "Chest, Back & Shoulders", [
        ex("Incline Dumbbell Press", 3, "10", 90),
        ex("Seated Cable Row", 3, "12", 75),
        ex("Lateral Raises", 3, "12", 60),
        ex("Hammer Curl", 3, "12", 60),
      ]),
      trainDay(5, "Fri – Lower Body B", "Legs & Posterior Chain", [
        ex("Leg Press", 3, "12", 90),
        ex("Lunges", 3, "10", 75),
        ex("Leg Curl", 3, "12", 60),
        ex("Calf Raises", 3, "15", 45),
      ]),
      restDay(6, "Sat – Active Recovery"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "MUSCLE_GAIN_INTERMEDIATE",
    name: "Classic Bodybuilding Split (Intermediate)",
    goal: "MUSCLE_GAIN",
    goalLabel: "Muscle Gain",
    level: "INTERMEDIATE",
    daysPerWeek: 5,
    durationWeeks: 10,
    workoutDurationMin: 60,
    description: "5-day targeted hypertrophy split with dedicated volume for chest, back, legs, shoulders, and arms.",
    instructions: "Control the 2–3 second lowering phase on every hypertrophy set.",
    days: [
      trainDay(1, "Mon – Chest & Triceps", "Chest + Triceps", [
        ex("Bench Press", 4, "10", 90),
        ex("Incline Dumbbell Press", 3, "12", 75),
        ex("Chest Fly", 3, "12", 60),
        ex("Triceps Pushdown", 3, "12", 60),
        ex("Triceps Extension", 3, "12", 60),
      ]),
      trainDay(2, "Tue – Back & Biceps", "Back + Biceps", [
        ex("Lat Pulldown", 4, "10", 90),
        ex("Seated Cable Row", 3, "12", 75),
        ex("Dumbbell Row", 3, "12", 75),
        ex("Biceps Curl", 3, "12", 60),
        ex("Hammer Curl", 3, "12", 60),
      ]),
      trainDay(3, "Wed – Legs & Calves", "Legs", [
        ex("Squats", 4, "10", 120),
        ex("Leg Press", 4, "12", 90),
        ex("Leg Extension", 3, "12", 60),
        ex("Leg Curl", 3, "12", 60),
        ex("Calf Raises", 4, "15", 45),
      ]),
      trainDay(4, "Thu – Shoulders & Traps", "Shoulders", [
        ex("Shoulder Press", 4, "10", 90),
        ex("Lateral Raises", 4, "15", 60),
        ex("Front Raises", 3, "12", 60),
        ex("Shrugs", 3, "15", 60),
      ]),
      trainDay(5, "Fri – Upper Hypertrophy Pump", "Upper Body", [
        ex("Incline Dumbbell Press", 3, "12", 75),
        ex("Lat Pulldown", 3, "12", 75),
        ex("Dumbbell Row", 3, "12", 60),
        ex("Biceps Curl", 3, "12", 60),
        ex("Triceps Pushdown", 3, "12", 60),
      ]),
      restDay(6, "Sat – Rest & Recovery"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "MUSCLE_GAIN_ADVANCED",
    name: "High-Volume Hypertrophy PPL (Advanced)",
    goal: "MUSCLE_GAIN",
    goalLabel: "Muscle Gain",
    level: "ADVANCED",
    daysPerWeek: 6,
    durationWeeks: 12,
    workoutDurationMin: 70,
    description: "6-day Push/Pull/Legs hypertrophy program hitting each muscle group twice weekly.",
    instructions: "Train 1–2 reps shy of failure on compound lifts and push isolation sets cleanly.",
    days: [
      trainDay(1, "Mon – Push (Chest & Shoulders)", "Push", [
        ex("Bench Press", 4, "8-10", 90),
        ex("Incline Dumbbell Press", 4, "10-12", 75),
        ex("Chest Fly", 3, "12-15", 60),
        ex("Shoulder Press", 4, "10", 75),
        ex("Lateral Raises", 4, "15", 45),
        ex("Triceps Pushdown", 4, "12", 60),
      ]),
      trainDay(2, "Tue – Pull (Back & Biceps)", "Pull", [
        ex("Lat Pulldown", 4, "10", 90),
        ex("Seated Cable Row", 4, "12", 75),
        ex("Dumbbell Row", 4, "12", 75),
        ex("Shrugs", 3, "15", 60),
        ex("Biceps Curl", 4, "12", 60),
        ex("Hammer Curl", 3, "12", 60),
      ]),
      trainDay(3, "Wed – Legs (Quad Focus)", "Legs", [
        ex("Squats", 4, "8-10", 120),
        ex("Leg Press", 4, "12", 90),
        ex("Leg Extension", 4, "15", 60),
        ex("Leg Curl", 4, "12", 60),
        ex("Calf Raises", 4, "18", 45),
      ]),
      trainDay(4, "Thu – Push (Volume)", "Push", [
        ex("Incline Dumbbell Press", 4, "10", 90),
        ex("Dumbbell Bench Press", 3, "12", 75),
        ex("Lateral Raises", 4, "15", 45),
        ex("Front Raises", 3, "12", 45),
        ex("Triceps Extension", 4, "12", 60),
      ]),
      trainDay(5, "Fri – Pull (Width & Thickness)", "Pull", [
        ex("Pull-ups", 4, "8-10", 90),
        ex("Dumbbell Row", 4, "10", 75),
        ex("Lat Pulldown", 3, "12", 75),
        ex("Biceps Curl", 4, "12", 60),
        ex("Hammer Curl", 4, "12", 60),
      ]),
      trainDay(6, "Sat – Legs (Posterior & Calves)", "Legs", [
        ex("Romanian Deadlifts", 4, "10", 120),
        ex("Leg Press", 4, "12", 90),
        ex("Leg Curl", 4, "12", 60),
        ex("Calf Raises", 5, "15", 45),
      ]),
      restDay(7, "Sun – Complete Recovery"),
    ],
  },

  // =========================================================================
  // 3. STRENGTH (Compound Lifts + Lower Reps + Longer Rest)
  // =========================================================================
  {
    code: "STRENGTH_BEGINNER",
    name: "Linear Compound Strength (Beginner)",
    goal: "STRENGTH",
    goalLabel: "Strength",
    level: "BEGINNER",
    daysPerWeek: 3,
    durationWeeks: 8,
    workoutDurationMin: 55,
    description: "3-day full-body barbell strength program focused on mastering the big compound lifts.",
    instructions: "Rest 2–3 minutes between heavy compound sets to maintain bar speed and technique.",
    days: [
      trainDay(1, "Mon – Squat & Press Day", "Compound Strength", [
        ex("Barbell Squats", 3, "5", 150),
        ex("Bench Press", 3, "5", 150),
        ex("Barbell Rows", 3, "6", 120),
        ex("Plank", 3, "30 sec", 60, 30),
      ]),
      restDay(2, "Tue – Rest & Mobility"),
      trainDay(3, "Wed – Hinge & Overhead Day", "Posterior Chain", [
        ex("Deadlifts", 3, "5", 180),
        ex("Overhead Press", 3, "5", 150),
        ex("Pull-ups", 3, "5-6", 120),
        ex("Lunges", 3, "8", 90),
      ]),
      restDay(4, "Thu – Rest & Recovery"),
      trainDay(5, "Fri – Full Body Compound", "Strength", [
        ex("Barbell Squats", 3, "5", 150),
        ex("Bench Press", 3, "5", 150),
        ex("Romanian Deadlifts", 3, "8", 120),
        ex("Plank", 3, "40 sec", 60, 40),
      ]),
      restDay(6, "Sat – Active Recovery"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "STRENGTH_INTERMEDIATE",
    name: "4-Day Upper/Lower Power Split (Intermediate)",
    goal: "STRENGTH",
    goalLabel: "Strength",
    level: "INTERMEDIATE",
    daysPerWeek: 4,
    durationWeeks: 10,
    workoutDurationMin: 65,
    description: "Heavy compound lifts in the 4–6 rep range paired with targeted accessory strength work.",
    instructions: "Warm up with progressive barbell ramp-up sets before your working sets.",
    days: [
      trainDay(1, "Mon – Lower Strength (Squat)", "Lower Body", [
        ex("Barbell Squats", 4, "5", 180),
        ex("Romanian Deadlifts", 3, "6-8", 120),
        ex("Lunges", 3, "8", 90),
        ex("Plank", 3, "45 sec", 60, 45),
      ]),
      trainDay(2, "Tue – Upper Strength (Bench)", "Upper Body", [
        ex("Bench Press", 4, "5", 180),
        ex("Barbell Rows", 4, "6", 120),
        ex("Overhead Press", 3, "6", 120),
        ex("Pull-ups", 3, "6-8", 120),
      ]),
      restDay(3, "Wed – Rest & Recovery"),
      trainDay(4, "Thu – Lower Power (Deadlift)", "Posterior Chain", [
        ex("Deadlifts", 4, "4-5", 180),
        ex("Barbell Squats", 3, "6", 150),
        ex("Lunges", 3, "8", 90),
        ex("Plank", 3, "45 sec", 60, 45),
      ]),
      trainDay(5, "Fri – Upper Power (Overhead)", "Upper Body", [
        ex("Overhead Press", 4, "5", 150),
        ex("Pull-ups", 4, "6-8", 120),
        ex("Bench Press", 3, "6", 150),
        ex("Barbell Rows", 3, "8", 120),
      ]),
      restDay(6, "Sat – Mobility & Light Walk"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "STRENGTH_ADVANCED",
    name: "Peak Barbell Strength Block (Advanced)",
    goal: "STRENGTH",
    goalLabel: "Strength",
    level: "ADVANCED",
    daysPerWeek: 5,
    durationWeeks: 12,
    workoutDurationMin: 75,
    description: "High-intensity 3–5 rep primary barbell work with strategic secondary volume and core bracing.",
    instructions: "Prioritize bar velocity and full 2–3 minute rest between primary sets.",
    days: [
      trainDay(1, "Mon – Heavy Squat Day", "Squat Focus", [
        ex("Barbell Squats", 5, "3-5", 180),
        ex("Romanian Deadlifts", 4, "6", 120),
        ex("Lunges", 3, "8", 90),
        ex("Plank", 4, "60 sec", 60, 60),
      ]),
      trainDay(2, "Tue – Heavy Bench & Row", "Upper Push/Pull", [
        ex("Bench Press", 5, "3-5", 180),
        ex("Barbell Rows", 5, "5", 150),
        ex("Overhead Press", 3, "6", 120),
      ]),
      restDay(3, "Wed – Rest & Neural Recovery"),
      trainDay(4, "Thu – Heavy Deadlift Day", "Deadlift Focus", [
        ex("Deadlifts", 5, "3-5", 180),
        ex("Barbell Squats", 3, "5", 150),
        ex("Pull-ups", 4, "8", 120),
      ]),
      trainDay(5, "Fri – Overhead & Back Strength", "Shoulders & Back", [
        ex("Overhead Press", 5, "4-5", 150),
        ex("Pull-ups", 4, "8", 120),
        ex("Barbell Rows", 4, "6", 120),
        ex("Plank", 3, "60 sec", 60, 60),
      ]),
      trainDay(6, "Sat – Speed Squat & Bench", "Dynamic Strength", [
        ex("Barbell Squats", 4, "4", 120),
        ex("Bench Press", 4, "4", 120),
        ex("Romanian Deadlifts", 3, "6", 120),
      ]),
      restDay(7, "Sun – Complete Recovery"),
    ],
  },

  // =========================================================================
  // 4. ENDURANCE (Cardio + Stamina + Continuous Movement)
  // =========================================================================
  {
    code: "ENDURANCE_BEGINNER",
    name: "Aerobic Base & Stamina (Beginner)",
    goal: "ENDURANCE",
    goalLabel: "Endurance",
    level: "BEGINNER",
    daysPerWeek: 4,
    durationWeeks: 8,
    workoutDurationMin: 45,
    description: "Builds cardiovascular base and muscular stamina with steady cardio and bodyweight endurance.",
    instructions: "Maintain a conversational pace during steady-state cardio and steady rhythm in circuits.",
    days: [
      trainDay(1, "Mon – Cardio Base & Core", "Cardiovascular", [
        ex("Cycling", 1, "20 min", 60, 1200, 20),
        ex("Bodyweight Squats", 3, "15", 45),
        ex("Plank", 3, "30 sec", 45, 30),
      ]),
      trainDay(2, "Tue – Muscular Stamina Circuit", "Stamina", [
        ex("Step-ups", 3, "12 each leg", 45),
        ex("Jumping Jacks", 3, "30 sec", 30, 30),
        ex("Mountain Climber", 3, "25 sec", 45, 25),
      ]),
      restDay(3, "Wed – Rest & Hydration"),
      trainDay(4, "Thu – Treadmill Endurance", "Running Base", [
        ex("Treadmill Running", 1, "15 min", 60, 900, 15),
        ex("High Knees", 3, "25 sec", 30, 25),
        ex("Plank", 3, "30 sec", 45, 30),
      ]),
      restDay(5, "Fri – Active Recovery"),
      trainDay(6, "Sat – Mixed Conditioning", "Full Body Stamina", [
        ex("Jump Rope", 3, "45 sec", 45, 45),
        ex("Bodyweight Squats", 3, "18", 45),
        ex("Cycling", 1, "15 min", 60, 900, 15),
      ]),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "ENDURANCE_INTERMEDIATE",
    name: "Cardio & Stamina Engine (Intermediate)",
    goal: "ENDURANCE",
    goalLabel: "Endurance",
    level: "INTERMEDIATE",
    daysPerWeek: 5,
    durationWeeks: 8,
    workoutDurationMin: 50,
    description: "Combines sustained treadmill/cycling blocks with high-rep continuous bodyweight stamina circuits.",
    instructions: "Focus on pacing so your last interval matches your first.",
    days: [
      trainDay(1, "Mon – Running & Core Stamina", "Cardio", [
        ex("Treadmill Running", 1, "25 min", 60, 1500, 25),
        ex("Mountain Climber", 4, "35 sec", 30, 35),
        ex("Plank", 3, "45 sec", 45, 45),
      ]),
      trainDay(2, "Tue – Continuous Circuit", "Muscular Endurance", [
        ex("Jump Rope", 4, "60 sec", 30, 60),
        ex("Step-ups", 4, "16 each leg", 45),
        ex("Burpees", 3, "12", 45, 40),
        ex("Jumping Jacks", 4, "40 sec", 30, 40),
      ]),
      restDay(3, "Wed – Rest & Mobility"),
      trainDay(4, "Thu – Cycling Tempo", "Aerobic Power", [
        ex("Cycling", 1, "30 min", 60, 1800, 30),
        ex("Bodyweight Squats", 4, "20", 45),
        ex("High Knees", 4, "35 sec", 30, 35),
      ]),
      trainDay(5, "Fri – Stamina Intervals", "Conditioning", [
        ex("Burpees", 4, "12", 45, 40),
        ex("Mountain Climber", 4, "40 sec", 30, 40),
        ex("Jump Rope", 4, "60 sec", 30, 60),
        ex("Plank", 3, "50 sec", 45, 50),
      ]),
      trainDay(6, "Sat – Long Slow Distance", "Aerobic Endurance", [
        ex("Treadmill Running", 1, "30 min", 60, 1800, 30),
        ex("Step-ups", 3, "15 each leg", 45),
      ]),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "ENDURANCE_ADVANCED",
    name: "Peak Stamina & Work Capacity (Advanced)",
    goal: "ENDURANCE",
    goalLabel: "Endurance",
    level: "ADVANCED",
    daysPerWeek: 6,
    durationWeeks: 10,
    workoutDurationMin: 60,
    description: "High-volume aerobic + anaerobic conditioning for athletes seeking elite work capacity.",
    instructions: "Control breathing through nose-in/mouth-out rhythm during sustained efforts.",
    days: [
      trainDay(1, "Mon – Threshold Run", "Cardio", [
        ex("Treadmill Running", 1, "35 min", 60, 2100, 35),
        ex("Plank", 4, "60 sec", 45, 60),
      ]),
      trainDay(2, "Tue – High-Rep Circuit", "Muscular Endurance", [
        ex("Burpees", 5, "15", 45, 45),
        ex("Bodyweight Squats", 5, "25", 30),
        ex("High Knees", 5, "45 sec", 30, 45),
        ex("Mountain Climber", 5, "45 sec", 30, 45),
      ]),
      trainDay(3, "Wed – Endurance Ride", "Cycling", [
        ex("Cycling", 1, "40 min", 60, 2400, 40),
        ex("Step-ups", 4, "20 each leg", 45),
      ]),
      trainDay(4, "Thu – Jump Rope & Agility", "Conditioning", [
        ex("Jump Rope", 5, "90 sec", 30, 90),
        ex("Jumping Jacks", 5, "50 sec", 25, 50),
        ex("Burpees", 4, "15", 45, 45),
      ]),
      trainDay(5, "Fri – Mixed Aerobic Complex", "Full Body", [
        ex("Treadmill Running", 1, "20 min", 60, 1200, 20),
        ex("Cycling", 1, "20 min", 60, 1200, 20),
        ex("Plank", 4, "60 sec", 45, 60),
      ]),
      trainDay(6, "Sat – Long Endurance Session", "Stamina", [
        ex("Treadmill Running", 1, "40 min", 60, 2400, 40),
        ex("Mountain Climber", 4, "45 sec", 30, 45),
      ]),
      restDay(7, "Sun – Full Recovery"),
    ],
  },

  // =========================================================================
  // 5. GENERAL FITNESS (Balanced Strength + Mobility + Cardio + Core)
  // =========================================================================
  {
    code: "GENERAL_FITNESS_BEGINNER",
    name: "Balanced Everyday Fitness (Beginner)",
    goal: "GENERAL_FITNESS",
    goalLabel: "General Fitness",
    level: "BEGINNER",
    daysPerWeek: 3,
    durationWeeks: 8,
    workoutDurationMin: 40,
    description: "Well-rounded 3-day full-body program improving strength, posture, mobility, and cardio.",
    instructions: "Focus on smooth full-range movements and consistent weekly attendance.",
    days: [
      trainDay(1, "Mon – Full Body Basics", "Strength & Core", [
        ex("Bodyweight Squats", 3, "12", 60),
        ex("Push-ups", 3, "8-10", 60),
        ex("Seated Cable Row", 3, "12", 60),
        ex("Plank", 3, "30 sec", 45, 30),
      ]),
      restDay(2, "Tue – Rest & Mobility"),
      trainDay(3, "Wed – Lower, Glutes & Cardio", "Mobility & Cardio", [
        ex("Lunges", 3, "10", 60),
        ex("Glute Bridges", 3, "15", 45),
        ex("Jumping Jacks", 3, "30 sec", 30, 30),
        ex("Mountain Climber", 3, "25 sec", 45, 25),
      ]),
      restDay(4, "Thu – Rest & Walk"),
      trainDay(5, "Fri – Upper & Core Balance", "Upper & Core", [
        ex("Dumbbell Bench Press", 3, "12", 60),
        ex("Shoulder Press", 3, "10", 60),
        ex("Seated Cable Row", 3, "12", 60),
        ex("Plank", 3, "30 sec", 45, 30),
      ]),
      restDay(6, "Sat – Optional Walk / Mobility"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "GENERAL_FITNESS_INTERMEDIATE",
    name: "All-Round Athletic Fitness (Intermediate)",
    goal: "GENERAL_FITNESS",
    goalLabel: "General Fitness",
    level: "INTERMEDIATE",
    daysPerWeek: 4,
    durationWeeks: 8,
    workoutDurationMin: 50,
    description: "4-day balanced split blending resistance training, glute/core stability, and cardio conditioning.",
    instructions: "Keep posture tall on presses and rows; maintain steady core bracing.",
    days: [
      trainDay(1, "Mon – Upper Push & Core", "Upper Body", [
        ex("Dumbbell Bench Press", 3, "12", 75),
        ex("Shoulder Press", 3, "10", 75),
        ex("Push-ups", 3, "12", 60),
        ex("Plank", 3, "45 sec", 45, 45),
      ]),
      trainDay(2, "Tue – Lower & Glute Stability", "Lower Body", [
        ex("Squats", 3, "12", 90),
        ex("Lunges", 3, "12", 60),
        ex("Glute Bridges", 3, "15", 45),
        ex("Mountain Climber", 3, "30 sec", 45, 30),
      ]),
      restDay(3, "Wed – Rest & Recovery"),
      trainDay(4, "Thu – Upper Pull & Cardio", "Back & Cardio", [
        ex("Seated Cable Row", 3, "12", 75),
        ex("Lat Pulldown", 3, "12", 75),
        ex("Jumping Jacks", 3, "40 sec", 30, 40),
        ex("Treadmill Walking", 1, "15 min", 60, 900, 15),
      ]),
      trainDay(5, "Fri – Full Body Conditioning", "Full Body", [
        ex("Bodyweight Squats", 3, "15", 45),
        ex("Push-ups", 3, "12", 45),
        ex("Glute Bridges", 3, "15", 45),
        ex("Mountain Climber", 3, "35 sec", 45, 35),
      ]),
      restDay(6, "Sat – Active Recovery"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "GENERAL_FITNESS_ADVANCED",
    name: "Complete Functional Fitness (Advanced)",
    goal: "GENERAL_FITNESS",
    goalLabel: "General Fitness",
    level: "ADVANCED",
    daysPerWeek: 5,
    durationWeeks: 10,
    workoutDurationMin: 55,
    description: "5-day total-fitness plan combining compound strength, mobility, core stability, and cardio.",
    instructions: "Balance heavy resistance days with crisp conditioning finishers.",
    days: [
      trainDay(1, "Mon – Strength & Mobility", "Full Body", [
        ex("Squats", 4, "10", 90),
        ex("Dumbbell Bench Press", 4, "10", 75),
        ex("Seated Cable Row", 4, "12", 75),
        ex("Plank", 3, "60 sec", 45, 60),
      ]),
      trainDay(2, "Tue – Cardio & Core", "Cardiovascular", [
        ex("Treadmill Running", 1, "20 min", 60, 1200, 20),
        ex("Jumping Jacks", 4, "45 sec", 30, 45),
        ex("Mountain Climber", 4, "40 sec", 30, 40),
      ]),
      restDay(3, "Wed – Rest & Stretch"),
      trainDay(4, "Thu – Lower Power & Glutes", "Legs & Glutes", [
        ex("Lunges", 4, "12", 60),
        ex("Glute Bridges", 4, "15", 45),
        ex("Step-ups", 3, "12 each leg", 60),
        ex("Plank", 3, "50 sec", 45, 50),
      ]),
      trainDay(5, "Fri – Upper & Conditioning", "Upper Body", [
        ex("Shoulder Press", 4, "10", 75),
        ex("Pull-ups", 3, "8", 90),
        ex("Push-ups", 4, "15", 45),
        ex("Jumping Jacks", 3, "45 sec", 30, 45),
      ]),
      trainDay(6, "Sat – Athletic Mix", "Full Body", [
        ex("Squats", 3, "12", 75),
        ex("Dumbbell Row", 3, "12", 60),
        ex("Mountain Climber", 4, "40 sec", 30, 40),
      ]),
      restDay(7, "Sun – Rest Day"),
    ],
  },

  // =========================================================================
  // 6. BODY RECOMPOSITION (Muscle Building + Fat Loss + Compound + Cardio)
  // =========================================================================
  {
    code: "BODY_RECOMPOSITION_BEGINNER",
    name: "Body Recomposition Starter (Beginner)",
    goal: "BODY_RECOMPOSITION",
    goalLabel: "Body Recomposition",
    level: "BEGINNER",
    daysPerWeek: 4,
    durationWeeks: 8,
    workoutDurationMin: 50,
    description: "Build lean muscle and reduce body fat simultaneously using compound lifts and brisk cardio.",
    instructions: "Prioritize protein intake and progressive overload on compound movements.",
    days: [
      trainDay(1, "Mon – Upper Strength & Core", "Upper Body", [
        ex("Bench Press", 3, "10", 90),
        ex("Lat Pulldown", 3, "12", 75),
        ex("Shoulder Press", 3, "10", 75),
        ex("Plank", 3, "30 sec", 45, 30),
      ]),
      trainDay(2, "Tue – Lower & Glutes", "Lower Body", [
        ex("Squats", 3, "10", 90),
        ex("Hip Thrusts", 3, "12", 75),
        ex("Lunges", 3, "10", 60),
        ex("Treadmill Walking", 1, "15 min", 60, 900, 15),
      ]),
      restDay(3, "Wed – Rest & Steps"),
      trainDay(4, "Thu – Full Body Resistance", "Full Body", [
        ex("Dumbbell Row", 3, "12", 75),
        ex("Dumbbell Bench Press", 3, "12", 75),
        ex("Biceps Curl", 3, "12", 60),
        ex("Triceps Extension", 3, "12", 60),
      ]),
      trainDay(5, "Fri – Posterior Chain & Cardio", "Hinge & Cardio", [
        ex("Romanian Deadlifts", 3, "10", 90),
        ex("Glute Bridges", 3, "15", 45),
        ex("Cycling", 1, "20 min", 60, 1200, 20),
      ]),
      restDay(6, "Sat – Active Recovery"),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "BODY_RECOMPOSITION_INTERMEDIATE",
    name: "Lean Recomp Split (Intermediate)",
    goal: "BODY_RECOMPOSITION",
    goalLabel: "Body Recomposition",
    level: "INTERMEDIATE",
    daysPerWeek: 5,
    durationWeeks: 10,
    workoutDurationMin: 60,
    description: "5-day resistance + strategic cardio plan designed to preserve/build lean mass while leaning out.",
    instructions: "Track weights lifted weekly and keep post-workout cardio at a controlled moderate intensity.",
    days: [
      trainDay(1, "Mon – Upper Push & Arms", "Chest, Shoulders & Arms", [
        ex("Bench Press", 4, "8-10", 90),
        ex("Shoulder Press", 3, "10", 75),
        ex("Triceps Extension", 3, "12", 60),
        ex("Plank", 3, "45 sec", 45, 45),
      ]),
      trainDay(2, "Tue – Lower & Hip Thrusts", "Legs & Glutes", [
        ex("Squats", 4, "8-10", 120),
        ex("Hip Thrusts", 4, "10", 90),
        ex("Lunges", 3, "10", 60),
        ex("Cycling", 1, "15 min", 60, 900, 15),
      ]),
      restDay(3, "Wed – Rest & Recovery"),
      trainDay(4, "Thu – Back & Biceps", "Pull", [
        ex("Lat Pulldown", 4, "10", 75),
        ex("Dumbbell Row", 4, "10", 75),
        ex("Biceps Curl", 3, "12", 60),
        ex("Mountain Climber", 3, "35 sec", 45, 35),
      ]),
      trainDay(5, "Fri – Deadlift & Full Body", "Compound Recomp", [
        ex("Deadlifts", 3, "6", 150),
        ex("Incline Dumbbell Press", 3, "10", 75),
        ex("Lunges", 3, "12", 60),
        ex("Plank", 3, "45 sec", 45, 45),
      ]),
      trainDay(6, "Sat – Conditioning & Core", "Cardio & Abs", [
        ex("Treadmill Running", 1, "20 min", 60, 1200, 20),
        ex("Bicycle Crunches", 3, "20", 45),
      ]),
      restDay(7, "Sun – Rest Day"),
    ],
  },
  {
    code: "BODY_RECOMPOSITION_ADVANCED",
    name: "Pro Body Recomposition Protocol (Advanced)",
    goal: "BODY_RECOMPOSITION",
    goalLabel: "Body Recomposition",
    level: "ADVANCED",
    daysPerWeek: 6,
    durationWeeks: 12,
    workoutDurationMin: 65,
    description: "High-precision 6-day strength, hypertrophy, and cardio protocol for maximal body composition change.",
    instructions: "Log every set and aim for steady progressive overload while keeping recovery disciplined.",
    days: [
      trainDay(1, "Mon – Heavy Upper & Arms", "Upper Body", [
        ex("Bench Press", 4, "6-8", 120),
        ex("Dumbbell Row", 4, "10", 90),
        ex("Shoulder Press", 4, "8-10", 90),
        ex("Biceps Curl", 3, "12", 60),
        ex("Triceps Extension", 3, "12", 60),
      ]),
      trainDay(2, "Tue – Heavy Lower & Glutes", "Legs", [
        ex("Squats", 4, "6-8", 150),
        ex("Hip Thrusts", 4, "10", 90),
        ex("Lunges", 3, "12", 60),
        ex("Plank", 4, "60 sec", 45, 60),
      ]),
      trainDay(3, "Wed – Metabolic Cardio & Core", "Cardio & Core", [
        ex("Treadmill Running", 1, "25 min", 60, 1500, 25),
        ex("Mountain Climber", 4, "40 sec", 30, 40),
        ex("Bicycle Crunches", 4, "24", 30),
      ]),
      trainDay(4, "Thu – Deadlift & Back Width", "Pull", [
        ex("Deadlifts", 4, "5", 180),
        ex("Lat Pulldown", 4, "10", 75),
        ex("Dumbbell Row", 4, "10", 75),
        ex("Biceps Curl", 4, "12", 60),
      ]),
      trainDay(5, "Fri – Upper Hypertrophy & Shoulders", "Push", [
        ex("Incline Dumbbell Press", 4, "10", 90),
        ex("Shoulder Press", 4, "10", 75),
        ex("Lateral Raises", 4, "15", 45),
        ex("Triceps Extension", 4, "12", 60),
      ]),
      trainDay(6, "Sat – Lower Recomp & Conditioning", "Legs & Cardio", [
        ex("Squats", 3, "10", 90),
        ex("Hip Thrusts", 4, "12", 75),
        ex("Cycling", 1, "20 min", 60, 1200, 20),
      ]),
      restDay(7, "Sun – Complete Recovery"),
    ],
  },
];
