"use client";

import React, { useState } from "react";
import { CheckCircle2, Clock, Dumbbell, Info, Utensils } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { toast } from "sonner";

export function PortalFitness({ member }: { member: Member }) {
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const dietPlans = useGymStore((s) => s.dietPlans);
  const exercises = useGymStore((s) => s.exercises);
  const trainers = useGymStore((s) => s.trainers);
  const memberWorkoutCompletions = useGymStore((s) => s.memberWorkoutCompletions);
  const logMemberWorkoutCompletion = useGymStore((s) => s.logMemberWorkoutCompletion);

  const plan = workoutPlans.find((w) => w.id === member.workoutPlanId) ?? workoutPlans[0];
  const diet = dietPlans.find((d) => d.id === member.dietPlanId) ?? dietPlans[0];
  const trainer = trainers.find((t) => t.id === member.assignedTrainerId) ?? trainers[0];

  const days = plan ? Array.from(new Set(plan.exercises.map((e) => e.day))) : [];
  const [selectedDay, setSelectedDay] = useState(days[0] ?? "");

  const activeDay = days.includes(selectedDay) ? selectedDay : days[0] ?? "";
  const dayExercises = plan ? plan.exercises.filter((e) => e.day === activeDay) : [];
  const history = memberWorkoutCompletions.filter((c) => c.memberId === member.id);

  return (
    <div className="space-y-6">
      {/* Trainer Banner */}
      <Card className="bg-[#E8F3EF] border-[#A8D5C8]">
        <CardContent className="p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div>
            <p className="font-semibold text-[#075B55]">
              Assigned Coach: {trainer?.name ?? "Coach Vikramjeet"} ({trainer?.specialty ?? "Strength"})
            </p>
            <p className="mt-0.5 text-[#B45309]">
              Coach Note: {plan?.trainerInstructions ?? "Focus on controlled reps and stay hydrated."}
            </p>
          </div>
          <Badge variant="default">{member.goal}</Badge>
        </CardContent>
      </Card>

      <Tabs defaultValue="workout" className="space-y-5">
        <TabsList>
          <TabsTrigger value="workout" className="gap-1.5">
            <Dumbbell className="h-3.5 w-3.5" />
            My Workout Plan
          </TabsTrigger>
          <TabsTrigger value="diet" className="gap-1.5">
            <Utensils className="h-3.5 w-3.5" />
            My Diet Plan
          </TabsTrigger>
        </TabsList>

        <TabsContent value="workout" className="space-y-5">
          {plan ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{plan.name}</CardTitle>
                    <CardDescription>
                      {plan.daysPerWeek} days/week · {plan.durationWeeks} weeks · Level: {plan.level}
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    onClick={() => {
                      logMemberWorkoutCompletion(member.id, plan.name, activeDay || "Daily Workout");
                      toast.success(`Marked "${activeDay}" workout completed!`);
                    }}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    Mark Workout Completed
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Day selector */}
                <div className="flex flex-wrap gap-1.5">
                  {days.map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedDay(d)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                        activeDay === d
                          ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                          : "border-[#E4EAE5] bg-white text-[#84918D]"
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>

                {/* Day Exercises */}
                <div className="space-y-2.5">
                  {dayExercises.map((ex, idx) => {
                    const libEx = exercises.find((e) => e.name === ex.exerciseName);
                    return (
                      <div key={idx} className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3.5 text-xs space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#202C2B]">{ex.exerciseName}</span>
                          <div className="flex items-center gap-2 font-mono">
                            <Badge variant="default">
                              {ex.sets} × {ex.reps}
                            </Badge>
                            <Badge variant="neutral">
                              <Clock className="mr-1 h-3 w-3" />
                              Rest {ex.restSec}s
                            </Badge>
                          </div>
                        </div>
                        {libEx ? (
                          <p className="text-[#84918D]">
                            <strong>Instructions:</strong> {libEx.coachingCue}
                          </p>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          ) : null}

          {/* Workout History */}
          <Card>
            <CardHeader>
              <CardTitle className="text-sm font-semibold">Recent Completed Workouts</CardTitle>
            </CardHeader>
            <CardContent>
              {history.length === 0 ? (
                <p className="text-xs text-[#84918D]">No completed sessions logged yet. Tap &ldquo;Mark Workout Completed&rdquo; above.</p>
              ) : (
                <div className="divide-y divide-[#E4EAE5] text-xs">
                  {history.map((h) => (
                    <div key={h.id} className="flex items-center justify-between py-2.5">
                      <div>
                        <p className="font-semibold text-[#202C2B]">{h.dayLabel}</p>
                        <p className="text-[#84918D]">{h.planName}</p>
                      </div>
                      <span className="font-mono text-[11px] text-[#27845C]">{h.completedAt}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="diet" className="space-y-4">
          <div className="flex items-center gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3.5 py-2 text-xs text-[#84918D]">
            <Info className="h-4 w-4 text-[#075B55] shrink-0" />
            <span>
              Nutritional values shown below are general coaching estimates, not a medical prescription.
            </span>
          </div>

          {diet ? (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-base">{diet.name}</CardTitle>
                    <CardDescription>
                      {diet.preference} · Goal: {diet.goal}
                    </CardDescription>
                  </div>
                  <Badge variant="default">Est. {diet.calories} kcal / day</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-4 gap-2 rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-center text-xs">
                  <div>
                    <p className="text-[10px] text-[#84918D]">Calories (Est.)</p>
                    <p className="font-bold text-[#202C2B]">{diet.calories} kcal</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Protein</p>
                    <p className="font-bold text-[#075B55]">{diet.proteinGrams}g</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Carbs</p>
                    <p className="font-bold text-[#202C2B]">{diet.carbsGrams}g</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Fats</p>
                    <p className="font-bold text-[#202C2B]">{diet.fatsGrams}g</p>
                  </div>
                </div>

                <div className="space-y-2.5">
                  {diet.meals.map((meal, i) => (
                    <div key={i} className="rounded-xl border border-[#E4EAE5] p-3.5 text-xs space-y-1">
                      <div className="flex items-center justify-between font-semibold text-[#202C2B]">
                        <span>
                          {meal.slot} · {meal.time}
                        </span>
                        <span className="font-mono text-[#075B55]">~{meal.calories} kcal</span>
                      </div>
                      <p className="text-[#202C2B]">{meal.items}</p>
                      {meal.proteinGrams ? (
                        <p className="font-mono text-[10px] text-[#84918D]">
                          Est. P {meal.proteinGrams}g · C {meal.carbsGrams ?? 0}g · F {meal.fatsGrams ?? 0}g
                          {meal.notes ? ` · ${meal.notes}` : ""}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          ) : null}
        </TabsContent>
      </Tabs>
    </div>
  );
}
