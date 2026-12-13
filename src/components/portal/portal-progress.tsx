"use client";

import React, { useState } from "react";
import { AlertTriangle, Plus, Scale, Target, TrendingUp } from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function PortalProgress({ member }: { member: Member }) {
  const addMeasurement = useGymStore((s) => s.addMeasurement);
  const fitnessAssessments = useGymStore((s) => s.fitnessAssessments);
  const fitnessGoals = useGymStore((s) => s.fitnessGoals);

  const [open, setOpen] = useState(false);
  const [weightKg, setWeightKg] = useState(74);
  const [targetWeightKg, setTargetWeightKg] = useState(71);
  const [heightCm, setHeightCm] = useState(174);
  const [bodyFatPct, setBodyFatPct] = useState(15);
  const [waistCm, setWaistCm] = useState(80);

  const latest = member.measurements[member.measurements.length - 1];
  const memberAssessments = fitnessAssessments.filter((a) => a.memberId === member.id);
  const memberGoals = fitnessGoals.filter((g) => g.memberId === member.id);

  const handleLog = (e: React.FormEvent) => {
    e.preventDefault();
    const hM = (heightCm || 170) / 100;
    const bmi = Number((weightKg / (hM * hM)).toFixed(1));
    addMeasurement(member.id, {
      date: "2026-12-11",
      weightKg,
      targetWeightKg,
      heightCm,
      bodyFatPct,
      muscleMassKg: latest?.muscleMassKg ?? 35,
      bmi,
      chestCm: latest?.chestCm ?? 100,
      waistCm,
    });
    toast.success(`Recorded progress entry (BMI ${bmi})`);
    setOpen(false);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-[#EA580C]" />
          Fitness measurements and BMI are informational coaching metrics, not medical diagnoses.
        </span>
        <Button size="sm" onClick={() => setOpen(true)}>
          <Plus className="h-3.5 w-3.5" />
          Log Self-Check-in
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <KpiCard title="Current Weight" value={latest ? `${latest.weightKg} kg` : "—"} icon={Scale} accent />
        <KpiCard
          title="Target Weight"
          value={latest?.targetWeightKg ? `${latest.targetWeightKg} kg` : member.goal}
          icon={Target}
        />
        <KpiCard title="BMI (Info)" value={latest ? latest.bmi : "—"} icon={TrendingUp} />
        <KpiCard title="Body Fat %" value={latest ? `${latest.bodyFatPct}%` : "—"} icon={TrendingUp} />
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <ChartCard title="Weight Progress Chart" description="Logged check-ins over time" className="lg:col-span-7">
          {member.measurements.length === 0 ? (
            <div className="flex h-56 items-center justify-center text-xs text-[#84918D]">
              No progress entries logged yet.
            </div>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={member.measurements}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                  <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Line type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="#075B55" strokeWidth={2.5} />
                  <Line type="monotone" dataKey="bodyFatPct" name="Body Fat %" stroke="#202C2B" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </ChartCard>

        <Card className="lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Milestones &amp; Trainer Feedback</CardTitle>
            <CardDescription>Recent assessments &amp; goal checkpoints</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            {memberGoals.map((g) => (
              <div key={g.id} className="rounded-lg border border-[#E4EAE5] p-3 space-y-1.5">
                <div className="flex justify-between font-semibold">
                  <span>{g.title}</span>
                  <span className="text-[#075B55]">{g.progressPct}%</span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#EEF2EA]">
                  <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${g.progressPct}%` }} />
                </div>
              </div>
            ))}

            {memberAssessments.map((fa) => (
              <div key={fa.id} className="rounded-lg bg-[#EEF2EA] p-3 space-y-1">
                <div className="flex justify-between font-semibold">
                  <span>Assessment · {formatDate(fa.date)}</span>
                  <Badge variant="neutral">{fa.trainerName}</Badge>
                </div>
                <p className="text-[#202C2B]">{fa.strengthScore}</p>
                <p className="text-[#84918D]">{fa.observations}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Log Progress Measurement</DialogTitle>
            <DialogDescription>Informational fitness log only</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLog} className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Current Weight (kg)</Label>
                <Input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Target Weight (kg)</Label>
                <Input type="number" step="0.1" value={targetWeightKg} onChange={(e) => setTargetWeightKg(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Height (cm)</Label>
                <Input type="number" value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Waist (cm)</Label>
                <Input type="number" value={waistCm} onChange={(e) => setWaistCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1 col-span-2">
                <Label>Est. Body Fat (%)</Label>
                <Input type="number" step="0.1" value={bodyFatPct} onChange={(e) => setBodyFatPct(Number(e.target.value))} />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">Save Entry</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
