"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Award,
  BarChart3,
  Calendar,
  Dumbbell,
  Edit3,
  Eye,
  IndianRupee,
  Plus,
  Power,
  Search,
  Star,
  Users,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TrainerScheduleCalendar } from "@/components/team/trainer-schedule-calendar";
import { TrainerCommissionsView } from "@/components/team/payroll-and-commissions";
import { StaffPerformanceAnalytics } from "@/components/team/staff-performance-analytics";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { Trainer, TrainerSpecialization } from "@/types/gym";
import { mapTrainer } from "@/lib/backend-mappers";
import { formatINR, getInitials } from "@/lib/format";
import { trainersService } from "@/services/trainers.service";
import { toast } from "sonner";

const ALL_SPECIALIZATIONS: TrainerSpecialization[] = [
  "Weight Training",
  "Strength & Conditioning",
  "Weight Loss",
  "Yoga",
  "CrossFit",
  "Cardio",
  "Functional Training",
  "Personal Training",
];

export default function TrainersPage() {
  const { activeGymId, gymBranches, filterByScope, getBranchName } = useTenantContext();
  const trainers = useGymStore((s) => s.trainers);
  const members = useGymStore((s) => s.members);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const [activeTab, setActiveTab] = useState("directory");
  const [search, setSearch] = useState("");
  const [specFilter, setSpecFilter] = useState("All");
  const [isSaving, setIsSaving] = useState(false);

  // Add / Edit Trainer Modal
  const [formOpen, setFormOpen] = useState(false);
  const [editingTrainer, setEditingTrainer] = useState<Trainer | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+91 98450 ");
  const [email, setEmail] = useState("");
  const [experienceYears, setExperienceYears] = useState(4);
  const [selectedSpecs, setSelectedSpecs] = useState<TrainerSpecialization[]>(["Personal Training"]);
  const [branchId, setBranchId] = useState(gymBranches[0]?.id ?? "");
  const [baseSalary, setBaseSalary] = useState(0);
  const [commissionPct, setCommissionPct] = useState(28);

  // Assign Member Modal
  const [selectedTrainer, setSelectedTrainer] = useState<Trainer | null>(null);
  const [assignMemberId, setAssignMemberId] = useState("");

  const scopedTrainers = useMemo(() => filterByScope(trainers), [filterByScope, trainers]);
  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);

  const filteredTrainers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTrainers.filter((t) => {
      const specs = t.specializations ?? [];
      if (
        specFilter !== "All" &&
        !specs.includes(specFilter as TrainerSpecialization) &&
        !t.specialty.toLowerCase().includes(specFilter.toLowerCase())
      ) {
        return false;
      }
      if (
        q &&
        !t.name.toLowerCase().includes(q) &&
        !t.specialty.toLowerCase().includes(q) &&
        !t.phone.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [scopedTrainers, search, specFilter]);

  const totalSessions = scopedTrainers.reduce((s, t) => s + t.monthlySessionsCompleted, 0);
  const totalClients = scopedTrainers.reduce((s, t) => s + t.activeClients, 0);
  const activeCount = scopedTrainers.filter((t) => t.status === "Active").length;

  const openAdd = () => {
    setEditingTrainer(null);
    setName("");
    setPhone("+91 98450 ");
    setEmail("");
    setExperienceYears(4);
    setSelectedSpecs(["Weight Training", "Personal Training"]);
    setBranchId(gymBranches[0]?.id ?? "");
    setBaseSalary(0);
    setCommissionPct(28);
    setFormOpen(true);
  };

  const openEdit = (t: Trainer) => {
    setEditingTrainer(t);
    setName(t.name);
    setPhone(t.phone);
    setEmail(t.email);
    setExperienceYears(t.experienceYears);
    setSelectedSpecs(t.specializations ?? ["Personal Training"]);
    setBranchId(t.branchId);
    setBaseSalary(t.baseSalary);
    setCommissionPct(t.commissionPct);
    setFormOpen(true);
  };

  const toggleSpec = (sp: TrainerSpecialization) => {
    setSelectedSpecs((prev) =>
      prev.includes(sp) ? (prev.length > 1 ? prev.filter((x) => x !== sp) : prev) : [...prev, sp]
    );
  };

  const syncTrainer = (record: Record<string, unknown>) => {
    const trainer = mapTrainer(record, activeGymId);
    useGymStore.setState((state) => ({
      trainers: [trainer, ...state.trainers.filter((item) => item.id !== trainer.id)],
    }));
  };

  const handleSaveTrainer = async (e: React.FormEvent) => {
    e.preventDefault();
    const primarySpecialty = selectedSpecs.slice(0, 2).join(" & ");
    const selectedBranchId = branchId || gymBranches[0]?.id;
    if (!selectedBranchId) {
      toast.error("Select a branch before saving the trainer.");
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        fullName: name,
        phone,
        email,
        branchId: selectedBranchId,
        experienceYears,
        specialty: primarySpecialty,
        specializations: selectedSpecs,
        certifications: editingTrainer?.certifications ?? ["ACE-CPT"],
        availableBranchIds: [selectedBranchId],
        maxActiveMembers: editingTrainer?.maxClients ?? 16,
        commissionPct,
        baseSalaryInr: baseSalary,
        employmentType: "FULL_TIME",
      };
      const record = editingTrainer
        ? await trainersService.update(editingTrainer.id, payload)
        : await trainersService.create({ ...payload, status: "ACTIVE" });
      syncTrainer(record);
      toast.success(
        editingTrainer
          ? `Updated trainer profile for ${name}`
          : `Added trainer ${name}`
      );
      setFormOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the trainer.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleToggleTrainerStatus = async (trainer: Trainer) => {
    const status = trainer.status === "Active" ? "INACTIVE" : "ACTIVE";
    try {
      const record = await trainersService.update(trainer.id, { status });
      syncTrainer(record);
      toast.success(`${trainer.name} marked ${status === "ACTIVE" ? "Active" : "Inactive"}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update trainer status.");
    }
  };

  const handleAssignMember = async () => {
    if (!selectedTrainer || !assignMemberId) return;
    setIsSaving(true);
    try {
      await trainersService.assignMember(selectedTrainer.id, { memberId: assignMemberId });
      await hydrateFromBackend();
      toast.success(`Assigned member to ${selectedTrainer.name}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not assign the member.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Trainers & Personal Training"
        description="Manage coaches, specializations, PT weekly schedules, client assignments, and commissions."
        actions={
          <div className="flex gap-2">
            <Link href="/staff">
              <Button variant="outline">All Staff Directory</Button>
            </Link>
            <Button onClick={openAdd}>
              <Plus className="h-4 w-4" />
              Add Trainer
            </Button>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="directory" className="gap-1.5">
            <Dumbbell className="h-3.5 w-3.5" />
            Trainers ({scopedTrainers.length})
          </TabsTrigger>
          <TabsTrigger value="schedule" className="gap-1.5">
            <Calendar className="h-3.5 w-3.5" />
            Weekly Schedule (Demo)
          </TabsTrigger>
          <TabsTrigger value="commissions" className="gap-1.5">
            <IndianRupee className="h-3.5 w-3.5" />
            Commission Management
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Performance Analytics
          </TabsTrigger>
        </TabsList>

        <TabsContent value="directory" className="space-y-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <KpiCard title="Active Trainers" value={`${activeCount} / ${scopedTrainers.length}`} icon={Dumbbell} accent />
            <KpiCard title="Active PT Clients" value={totalClients} icon={Users} />
            <KpiCard title="Monthly PT Sessions" value={totalSessions} delta="+9.5% (Demo)" icon={Award} />
            <KpiCard title="Avg Client Rating (Demo)" value="4.8 / 5" icon={Star} />
          </div>

          <ChartCard title="Trainer Output (Monthly PT Sessions)" description="Completed 1-on-1 sessions across coaches">
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={scopedTrainers}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Bar dataKey="monthlySessionsCompleted" name="Sessions" fill="#075B55" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </ChartCard>

          <Card>
            <CardContent className="flex flex-wrap items-center gap-3 p-4">
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#A3ADA8]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search trainer or specialty..."
                  className="pl-9"
                />
              </div>
              <div className="w-full sm:w-56">
                <SelectField
                  value={specFilter}
                  onChange={(e) => setSpecFilter(e.target.value)}
                  options={[
                    { label: "All Specializations (8)", value: "All" },
                    ...ALL_SPECIALIZATIONS.map((s) => ({ label: s, value: s })),
                  ]}
                />
              </div>
            </CardContent>
          </Card>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {filteredTrainers.map((t) => {
              const assigned = members.filter((m) => m.assignedTrainerId === t.id);
              const isActive = t.status === "Active";
              return (
                <Card key={t.id} className="flex flex-col justify-between">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#202C2B] text-xs font-bold text-white">
                          {getInitials(t.name)}
                        </div>
                        <div>
                          <Link href={`/staff/${t.id}`} className="hover:text-[#075B55]">
                            <CardTitle className="text-base">{t.name}</CardTitle>
                          </Link>
                          <CardDescription>
                            {t.specialty} · {t.experienceYears} yrs exp
                          </CardDescription>
                        </div>
                      </div>
                      <StatusBadge status={t.status} />
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="flex flex-wrap gap-1">
                      {(t.specializations ?? t.certifications).map((c) => (
                        <Badge key={c} variant="neutral">
                          {c}
                        </Badge>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 text-center text-xs sm:grid-cols-4">
                      <div>
                        <p className="text-[10px] text-[#84918D]">PT Clients</p>
                        <p className="font-semibold tabular-nums">
                          {t.activeClients}/{t.maxClients}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#84918D]">Sessions</p>
                        <p className="font-semibold tabular-nums">{t.monthlySessionsCompleted}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#84918D]">Assigned</p>
                        <p className="font-semibold tabular-nums">{assigned.length}</p>
                      </div>
                      <div>
                        <p className="text-[10px] text-[#84918D]">Rating</p>
                        <p className="font-semibold text-[#075B55] tabular-nums">{t.rating} ★</p>
                      </div>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#84918D]">
                      <span>{getBranchName(t.branchId)}</span>
                      <span>
                        Base {formatINR(t.baseSalary)} · {t.commissionPct}% comm
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        variant="outline"
                        size="sm"
                        className="flex-1"
                        onClick={() => {
                          setAssignMemberId(scopedMembers[0]?.id ?? "");
                          setSelectedTrainer(t);
                        }}
                      >
                        <Users className="h-3.5 w-3.5" />
                        Assign Member
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => setActiveTab("schedule")} title="Schedule">
                        <Calendar className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => openEdit(t)} title="Edit Trainer">
                        <Edit3 className="h-3.5 w-3.5" />
                      </Button>
                      <Link href={`/staff/${t.id}`}>
                        <Button variant="outline" size="sm" title="Full Profile">
                          <Eye className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                      <Button
                        variant="outline"
                        size="sm"
                        title={isActive ? "Deactivate" : "Activate"}
                        disabled={isSaving}
                        onClick={() => void handleToggleTrainerStatus(t)}
                      >
                        <Power className={`h-3.5 w-3.5 ${isActive ? "text-[#27845C]" : "text-[#A3ADA8]"}`} />
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        </TabsContent>

        <TabsContent value="schedule">
          <TrainerScheduleCalendar />
        </TabsContent>

        <TabsContent value="commissions">
          <TrainerCommissionsView />
        </TabsContent>

        <TabsContent value="analytics">
          <StaffPerformanceAnalytics />
        </TabsContent>
      </Tabs>

      {/* Add / Edit Trainer Modal */}
      <Dialog open={formOpen} onOpenChange={setFormOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingTrainer ? "Edit Trainer Profile" : "Add Certified Trainer"}</DialogTitle>
            <DialogDescription>
              Configure specializations, branch assignment, monthly base pay, and PT commission rate.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveTrainer} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>Full Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Experience (Years)</Label>
                <Input
                  type="number"
                  min={1}
                  max={30}
                  value={experienceYears}
                  onChange={(e) => setExperienceYears(Number(e.target.value) || 1)}
                />
              </div>
              <div className="space-y-1">
                <Label>Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Specializations</Label>
              <div className="flex flex-wrap gap-1.5">
                {ALL_SPECIALIZATIONS.map((sp) => {
                  const active = selectedSpecs.includes(sp);
                  return (
                    <button
                      key={sp}
                      type="button"
                      onClick={() => toggleSpec(sp)}
                      className={`rounded-md border px-2.5 py-1 text-xs font-medium cursor-pointer transition-colors ${
                        active
                          ? "border-[#075B55] bg-[#E8F3EF] text-[#EA580C]"
                          : "border-[#E4EAE5] bg-white text-[#84918D]"
                      }`}
                    >
                      {sp}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label>Branch</Label>
                <SelectField
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                  options={gymBranches.map((b) => ({ label: b.name, value: b.id }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Base Pay (₹)</Label>
                <Input
                  type="number"
                  min={0}
                  value={baseSalary}
                  onChange={(e) => setBaseSalary(Number(e.target.value) || 0)}
                />
              </div>
              <div className="space-y-1">
                <Label>PT Comm (%)</Label>
                <Input
                  type="number"
                  value={commissionPct}
                  onChange={(e) => setCommissionPct(Number(e.target.value) || 0)}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setFormOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Trainer"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Member Modal */}
      <Dialog open={Boolean(selectedTrainer)} onOpenChange={(o) => !o && setSelectedTrainer(null)}>
        <DialogContent className="max-w-lg">
          {selectedTrainer && (
            <>
              <DialogHeader>
                <DialogTitle>{selectedTrainer.name} — Assigned Members</DialogTitle>
                <DialogDescription>
                  {selectedTrainer.specialty} · Base {formatINR(selectedTrainer.baseSalary)} +{" "}
                  {selectedTrainer.commissionPct}% PT commission
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="flex items-end gap-2">
                  <div className="flex-1 space-y-1">
                    <Label>Assign Member to {selectedTrainer.name}</Label>
                    <SelectField
                      value={assignMemberId}
                      onChange={(e) => setAssignMemberId(e.target.value)}
                      options={scopedMembers.map((m) => ({
                        label: `${m.fullName} (${m.currentPlanName})`,
                        value: m.id,
                      }))}
                    />
                  </div>
                  <Button onClick={() => void handleAssignMember()} disabled={isSaving || !assignMemberId}>
                    {isSaving ? "Saving..." : "Assign"}
                  </Button>
                </div>
                <div className="rounded-lg border border-[#E4EAE5] p-3 space-y-2 max-h-56 overflow-y-auto">
                  <p className="text-xs font-semibold text-[#202C2B]">Currently Mapped Members</p>
                  {members
                    .filter((m) => m.assignedTrainerId === selectedTrainer.id)
                    .map((m) => (
                      <div key={m.id} className="flex items-center justify-between text-xs py-1">
                        <Link href={`/members/${m.id}`} className="font-medium text-[#202C2B] hover:text-[#075B55]">
                          {m.fullName}
                        </Link>
                        <StatusBadge status={m.status} />
                      </div>
                    ))}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
