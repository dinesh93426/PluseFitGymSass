"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRightLeft,
  ClipboardCheck,
  Edit3,
  Plus,
  Scale,
  Target,
  TrendingUp,
  User,
} from "lucide-react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FitnessAssessmentsView } from "@/components/fitness/fitness-assessments-view";
import { FitnessGoalsView } from "@/components/fitness/fitness-goals-view";
import { MemberFitnessProfile } from "@/components/fitness/member-fitness-profile";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { BodyMeasurement } from "@/types/gym";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export default function ProgressTrackingPage() {
  const { filterByScope } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const addMeasurement = useGymStore((s) => s.addMeasurement);
  const updateMeasurement = useGymStore((s) => s.updateMeasurement);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const [selectedId, setSelectedId] = useState(
    scopedMembers.find((m) => m.measurements.length > 1)?.id ?? scopedMembers[0]?.id ?? ""
  );

  // Add / Edit Measurement dialog
  const [logOpen, setLogOpen] = useState(false);
  const [editingMs, setEditingMs] = useState<BodyMeasurement | null>(null);
  const [date, setDate] = useState("2026-12-11");
  const [weightKg, setWeightKg] = useState(74.5);
  const [targetWeightKg, setTargetWeightKg] = useState(72);
  const [heightCm, setHeightCm] = useState(174);
  const [bodyFatPct, setBodyFatPct] = useState(14.8);
  const [muscleMassKg, setMuscleMassKg] = useState(37.2);
  const [chestCm, setChestCm] = useState(102);
  const [waistCm, setWaistCm] = useState(79);
  const [hipCm, setHipCm] = useState(96);
  const [armCm, setArmCm] = useState(37);
  const [thighCm, setThighCm] = useState(56);
  const [notes, setNotes] = useState("");

  // Compare two dates
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareFirstId, setCompareFirstId] = useState("");
  const [compareSecondId, setCompareSecondId] = useState("");

  const activeMember = useMemo(
    () => scopedMembers.find((m) => m.id === selectedId) ?? scopedMembers[0],
    [scopedMembers, selectedId]
  );

  const latest = activeMember?.measurements[activeMember.measurements.length - 1];
  const computedBmi = useMemo(() => {
    const hM = (heightCm || 170) / 100;
    return Number((weightKg / (hM * hM)).toFixed(1));
  }, [weightKg, heightCm]);

  const openAdd = () => {
    setEditingMs(null);
    setDate("2026-12-11");
    setWeightKg(latest?.weightKg ?? 74);
    setTargetWeightKg(latest?.targetWeightKg ?? 71);
    setHeightCm(latest?.heightCm ?? 174);
    setBodyFatPct(latest?.bodyFatPct ?? 16);
    setMuscleMassKg(latest?.muscleMassKg ?? 35);
    setChestCm(latest?.chestCm ?? 100);
    setWaistCm(latest?.waistCm ?? 80);
    setHipCm(latest?.hipCm ?? 96);
    setArmCm(latest?.armCm ?? 36);
    setThighCm(latest?.thighCm ?? 55);
    setNotes("");
    setLogOpen(true);
  };

  const openEdit = (ms: BodyMeasurement) => {
    setEditingMs(ms);
    setDate(ms.date);
    setWeightKg(ms.weightKg);
    setTargetWeightKg(ms.targetWeightKg ?? 71);
    setHeightCm(ms.heightCm ?? 174);
    setBodyFatPct(ms.bodyFatPct);
    setMuscleMassKg(ms.muscleMassKg);
    setChestCm(ms.chestCm);
    setWaistCm(ms.waistCm);
    setHipCm(ms.hipCm ?? 96);
    setArmCm(ms.armCm ?? 36);
    setThighCm(ms.thighCm ?? 55);
    setNotes(ms.notes ?? "");
    setLogOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeMember) return;
    const payload = {
      date,
      weightKg,
      targetWeightKg,
      heightCm,
      bodyFatPct,
      muscleMassKg,
      bmi: computedBmi,
      chestCm,
      waistCm,
      hipCm,
      armCm,
      thighCm,
      notes,
    };
    if (editingMs) {
      updateMeasurement(activeMember.id, editingMs.id, payload);
      toast.success(`Updated measurement for ${activeMember.fullName}`);
    } else {
      addMeasurement(activeMember.id, payload);
      toast.success(`Logged measurement for ${activeMember.fullName} (BMI ${computedBmi})`);
    }
    setLogOpen(false);
  };

  const msA = activeMember?.measurements.find((m) => m.id === compareFirstId) ?? activeMember?.measurements[0];
  const msB =
    activeMember?.measurements.find((m) => m.id === compareSecondId) ??
    activeMember?.measurements[activeMember.measurements.length - 1];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress, Assessments & Fitness Goals"
        description="Track body measurements, coach assessments, goal milestones, and individual fitness profiles."
      />

      <div className="flex items-center gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#EA580C]" />
        <span>
          <strong>Non-Medical Fitness Prototype:</strong> Measurements and BMI calculations are for gym coaching reference only and do not constitute medical diagnosis.
        </span>
      </div>

      <Tabs defaultValue="progress" className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="progress" className="gap-1.5">
            <Scale className="h-3.5 w-3.5" />
            Progress Measurements
          </TabsTrigger>
          <TabsTrigger value="assessments" className="gap-1.5">
            <ClipboardCheck className="h-3.5 w-3.5" />
            Fitness Assessments
          </TabsTrigger>
          <TabsTrigger value="goals" className="gap-1.5">
            <Target className="h-3.5 w-3.5" />
            Goals &amp; Milestones
          </TabsTrigger>
          <TabsTrigger value="profile" className="gap-1.5">
            <User className="h-3.5 w-3.5" />
            Member Fitness Profile
          </TabsTrigger>
        </TabsList>

        <TabsContent value="progress" className="space-y-6">
          <Card>
            <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <SelectField
                  aria-label="Select member"
                  value={activeMember?.id ?? ""}
                  onChange={(e) => setSelectedId(e.target.value)}
                  options={scopedMembers.map((m) => ({
                    label: `${m.fullName} (${m.memberCode})`,
                    value: m.id,
                  }))}
                  className="w-60"
                />
                {latest?.targetWeightKg ? (
                  <span className="text-xs text-[#84918D]">
                    Target Weight: <strong className="text-[#202C2B]">{latest.targetWeightKg} kg</strong>
                  </span>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={!activeMember || activeMember.measurements.length < 2}
                  onClick={() => {
                    if (activeMember && activeMember.measurements.length >= 2) {
                      setCompareFirstId(activeMember.measurements[0].id);
                      setCompareSecondId(activeMember.measurements[activeMember.measurements.length - 1].id);
                      setCompareOpen(true);
                    }
                  }}
                >
                  <ArrowRightLeft className="h-4 w-4" />
                  Compare Dates
                </Button>
                <Button onClick={openAdd}>
                  <Plus className="h-4 w-4" />
                  Add Measurement
                </Button>
              </div>
            </CardContent>
          </Card>

          {activeMember && (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <KpiCard title="Fitness Goal" value={activeMember.goal} icon={Target} accent />
                <KpiCard
                  title="Current Weight"
                  value={latest ? `${latest.weightKg} kg` : "—"}
                  subtitle={latest ? `BMI ${latest.bmi}` : undefined}
                  icon={Scale}
                />
                <KpiCard title="Body Fat %" value={latest ? `${latest.bodyFatPct}%` : "—"} icon={TrendingUp} />
                <KpiCard title="Muscle Mass" value={latest ? `${latest.muscleMassKg} kg` : "—"} icon={TrendingUp} />
              </div>

              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <ChartCard
                  title="Weight & Body Composition Trends"
                  description="Weight (kg), Body Fat %, and Muscle Mass across check-ins"
                  className="lg:col-span-7"
                >
                  {activeMember.measurements.length === 0 ? (
                    <div className="flex h-64 items-center justify-center text-xs text-[#84918D]">
                      No measurements logged yet. Click &ldquo;Add Measurement&rdquo; to record baseline.
                    </div>
                  ) : (
                    <div className="h-64">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={activeMember.measurements}>
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                          <XAxis
                            dataKey="date"
                            tickFormatter={formatDate}
                            tick={{ fontSize: 11, fill: "#84918D" }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                          <Tooltip />
                          <Line type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="#202C2B" strokeWidth={2} />
                          <Line type="monotone" dataKey="bodyFatPct" name="Body Fat %" stroke="#075B55" strokeWidth={2} />
                          <Line type="monotone" dataKey="muscleMassKg" name="Muscle (kg)" stroke="#27845C" strokeWidth={2} />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </ChartCard>

                <Card className="lg:col-span-5">
                  <CardHeader>
                    <CardTitle>Body Measurements History</CardTitle>
                    <CardDescription>Circumferences (Chest, Waist, Hip, Arm, Thigh)</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2.5 max-h-72 overflow-y-auto">
                    {activeMember.measurements.length === 0 ? (
                      <p className="text-xs text-[#84918D]">No measurements recorded.</p>
                    ) : (
                      [...activeMember.measurements].reverse().map((m) => (
                        <div key={m.id} className="rounded-lg border border-[#E4EAE5] p-3 text-xs space-y-1.5">
                          <div className="flex items-center justify-between font-semibold">
                            <span>{formatDate(m.date)}</span>
                            <div className="flex items-center gap-2">
                              <span className="font-mono text-[#075B55]">BMI {m.bmi}</span>
                              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => openEdit(m)}>
                                <Edit3 className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                          <div className="grid grid-cols-4 gap-1.5 text-[#84918D] font-mono text-[11px]">
                            <span>Wt: {m.weightKg}kg</span>
                            <span>BF: {m.bodyFatPct}%</span>
                            <span>SMM: {m.muscleMassKg}kg</span>
                            <span>Chest: {m.chestCm}cm</span>
                            <span>Waist: {m.waistCm}cm</span>
                            <span>Hip: {m.hipCm ?? "—"}cm</span>
                            <span>Arm: {m.armCm ?? "—"}cm</span>
                            <span>Thigh: {m.thighCm ?? "—"}cm</span>
                          </div>
                          {m.notes ? <p className="text-[11px] text-[#84918D]">{m.notes}</p> : null}
                        </div>
                      ))
                    )}
                  </CardContent>
                </Card>
              </div>
            </>
          )}
        </TabsContent>

        <TabsContent value="assessments">
          <FitnessAssessmentsView />
        </TabsContent>

        <TabsContent value="goals">
          <FitnessGoalsView />
        </TabsContent>

        <TabsContent value="profile">
          <MemberFitnessProfile />
        </TabsContent>
      </Tabs>

      {/* Add / Edit Measurement Modal */}
      <Dialog open={logOpen} onOpenChange={setLogOpen}>
        <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingMs ? "Update Body Measurement" : "Record Progress Measurement"}</DialogTitle>
            <DialogDescription>
              {activeMember?.fullName} · Auto-calculated BMI: <strong>{computedBmi}</strong>
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="space-y-1 sm:col-span-2">
                <Label>Date</Label>
                <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Height (cm)</Label>
                <Input type="number" value={heightCm} onChange={(e) => setHeightCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Target Wt (kg)</Label>
                <Input
                  type="number"
                  step="0.1"
                  value={targetWeightKg}
                  onChange={(e) => setTargetWeightKg(Number(e.target.value))}
                />
              </div>
              <div className="space-y-1">
                <Label>Current Wt (kg)</Label>
                <Input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Body Fat %</Label>
                <Input type="number" step="0.1" value={bodyFatPct} onChange={(e) => setBodyFatPct(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Muscle (kg)</Label>
                <Input type="number" step="0.1" value={muscleMassKg} onChange={(e) => setMuscleMassKg(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Chest (cm)</Label>
                <Input type="number" value={chestCm} onChange={(e) => setChestCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Waist (cm)</Label>
                <Input type="number" value={waistCm} onChange={(e) => setWaistCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Hip (cm)</Label>
                <Input type="number" value={hipCm} onChange={(e) => setHipCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Arm (cm)</Label>
                <Input type="number" value={armCm} onChange={(e) => setArmCm(Number(e.target.value))} />
              </div>
              <div className="space-y-1">
                <Label>Thigh (cm)</Label>
                <Input type="number" value={thighCm} onChange={(e) => setThighCm(Number(e.target.value))} />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Progress Notes</Label>
              <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Trainer notes..." />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setLogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingMs ? "Update Record" : "Save Measurement"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Compare Dates Modal */}
      <Dialog open={compareOpen} onOpenChange={setCompareOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Compare Measurement Dates — {activeMember?.fullName}</DialogTitle>
            <DialogDescription>Select two recorded dates to view delta changes</DialogDescription>
          </DialogHeader>
          {activeMember && (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <SelectField
                  value={compareFirstId}
                  onChange={(e) => setCompareFirstId(e.target.value)}
                  options={activeMember.measurements.map((m) => ({ label: formatDate(m.date), value: m.id }))}
                />
                <SelectField
                  value={compareSecondId}
                  onChange={(e) => setCompareSecondId(e.target.value)}
                  options={activeMember.measurements.map((m) => ({ label: formatDate(m.date), value: m.id }))}
                />
              </div>
              {msA && msB ? (
                <div className="grid grid-cols-3 gap-2 rounded-xl border border-[#E4EAE5] p-4">
                  <div className="font-semibold text-[#84918D]">Metric</div>
                  <div className="font-semibold">{formatDate(msA.date)}</div>
                  <div className="font-semibold">{formatDate(msB.date)}</div>

                  <div className="text-[#84918D]">Weight</div>
                  <div>{msA.weightKg} kg</div>
                  <div>
                    {msB.weightKg} kg ({(msB.weightKg - msA.weightKg).toFixed(1)} kg)
                  </div>

                  <div className="text-[#84918D]">Body Fat %</div>
                  <div>{msA.bodyFatPct}%</div>
                  <div>
                    {msB.bodyFatPct}% ({(msB.bodyFatPct - msA.bodyFatPct).toFixed(1)}%)
                  </div>

                  <div className="text-[#84918D]">Muscle Mass</div>
                  <div>{msA.muscleMassKg} kg</div>
                  <div>
                    {msB.muscleMassKg} kg ({(msB.muscleMassKg - msA.muscleMassKg).toFixed(1)} kg)
                  </div>

                  <div className="text-[#84918D]">Waist</div>
                  <div>{msA.waistCm} cm</div>
                  <div>
                    {msB.waistCm} cm ({(msB.waistCm - msA.waistCm).toFixed(1)} cm)
                  </div>
                </div>
              ) : null}
              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setCompareOpen(false)}>
                  Close
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
