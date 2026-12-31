"use client";

import React, { Suspense, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  FileText,
  Plus,
  Printer,
  Scale,
  Target,
  TrendingUp,
} from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { StatusBadge } from "@/components/shared/status-badge";
import { MemberProfileHeader } from "@/components/members/member-profile-header";
import { MemberStats } from "@/components/members/member-stats";
import { MemberActivityTimeline } from "@/components/members/member-activity-timeline";
import { MemberActionDialogs, MemberDialogKind } from "@/components/members/member-action-dialogs";
import { MemberBiometricCard } from "@/components/members/member-biometric-card";
import { MembershipBadge } from "@/components/members/membership-badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { PaymentTransaction } from "@/types/gym";
import { formatDate, formatDateTime, formatINR } from "@/lib/format";
import { toast } from "sonner";

export default function MemberProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="space-y-4">
          <div className="h-28 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
          <div className="h-64 animate-pulse rounded-xl border border-[#E4EAE5] bg-white" />
        </div>
      }
    >
      <MemberProfileContent />
    </Suspense>
  );
}

function MemberProfileContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { activeGym, gymBranches, getBranchName } = useTenantContext();

  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const payments = useGymStore((s) => s.payments);
  const attendance = useGymStore((s) => s.attendance);
  const workoutPlans = useGymStore((s) => s.workoutPlans);
  const dietPlans = useGymStore((s) => s.dietPlans);

  const addMeasurement = useGymStore((s) => s.addMeasurement);
  const addMemberNote = useGymStore((s) => s.addMemberNote);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const member = useMemo(
    () => members.find((m) => m.id === params.id) ?? null,
    [members, params.id]
  );

  const [dialogKind, setDialogKind] = useState<MemberDialogKind>(null);
  const [invoiceTxn, setInvoiceTxn] = useState<PaymentTransaction | null>(null);
  const [measureOpen, setMeasureOpen] = useState(false);
  const [weightKg, setWeightKg] = useState(74.0);
  const [bodyFatPct, setBodyFatPct] = useState(16.0);
  const [waistCm, setWaistCm] = useState(80);

  if (!member) {
    return (
      <Card className="p-12 text-center space-y-3">
        <p className="text-base font-semibold text-[#202C2B]">Member not found</p>
        <p className="text-xs text-[#84918D]">This member profile may have been deleted from local state.</p>
        <Link href="/members">
          <Button>Return to Members Directory</Button>
        </Link>
      </Card>
    );
  }

  const gymPlans = plans.filter((p) => p.gymId === member.gymId);
  const gymTrainers = trainers.filter((t) => t.gymId === member.gymId);
  const memberTrainer = trainers.find((t) => t.id === member.assignedTrainerId);
  const memberPayments = payments.filter(
    (p) => p.memberId === member.id || p.memberName === member.fullName
  );
  const memberAttendance = attendance.filter((a) => a.memberId === member.id);
  const memberWorkout = workoutPlans.find((w) => w.id === member.workoutPlanId);
  const memberDiet = dietPlans.find((d) => d.id === member.dietPlanId);

  const defaultActivities = member.activities ?? [
    {
      id: "act-init",
      type: "Membership" as const,
      title: `Joined on ${member.currentPlanName}`,
      description: `Member onboarded at ${getBranchName(member.branchId)}.`,
      actor: "Front Desk",
      timestamp: formatDate(member.joinDate),
    },
  ];

  const handleLogMeasurement = (e: React.FormEvent) => {
    e.preventDefault();
    addMeasurement(member.id, {
      date: "2026-12-11",
      weightKg,
      bodyFatPct,
      muscleMassKg: Number((weightKg * 0.46).toFixed(1)),
      bmi: Number((weightKg / (1.74 * 1.74)).toFixed(1)),
      chestCm: 100,
      waistCm,
    });
    toast.success(`Logged new measurement for ${member.fullName}`);
    setMeasureOpen(false);
  };

  return (
    <div className="space-y-6">
      <MemberProfileHeader
        member={member}
        branchName={getBranchName(member.branchId)}
        onEdit={() => setDialogKind("edit")}
        onRenew={() => setDialogKind("renew")}
        onFreeze={() => setDialogKind("freeze")}
        onTransfer={() => setDialogKind("transfer")}
        onChangeTrainer={() => setDialogKind("trainer")}
        onUpdateStatus={() => setDialogKind("status")}
        onWhatsApp={() => {
          sendQuickWhatsApp(
            member.fullName,
            member.phone,
            `Hi ${member.fullName}, checking in from ${getBranchName(member.branchId)}!`
          );
          addMemberNote(member.id, "WhatsApp Sent", "Sent direct WhatsApp message from profile.", "Communication");
          toast.success(`WhatsApp sent to ${member.fullName}`);
        }}
        onDelete={() => setDialogKind("delete")}
      />

      <MemberStats member={member} attendanceLogs={attendance} />

      <Tabs defaultValue="overview">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="memberships">Membership History</TabsTrigger>
          <TabsTrigger value="payments">Payment History</TabsTrigger>
          <TabsTrigger value="attendance">Attendance History</TabsTrigger>
          <TabsTrigger value="progress">Fitness Progress</TabsTrigger>
          <TabsTrigger value="notes">Notes &amp; Activities</TabsTrigger>
        </TabsList>

        {/* Tab 1: Overview */}
        <TabsContent value="overview" className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Personal Information</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <p className="text-[#84918D]">Full Name</p>
                <p className="font-semibold text-[#202C2B]">{member.fullName}</p>
              </div>
              <div>
                <p className="text-[#84918D]">Date of Birth &amp; Gender</p>
                <p className="font-semibold text-[#202C2B]">
                  {formatDate(member.dateOfBirth)} · {member.gender}
                </p>
              </div>
              <div>
                <p className="text-[#84918D]">Phone</p>
                <p className="font-mono font-semibold text-[#202C2B]">{member.phone}</p>
              </div>
              <div>
                <p className="text-[#84918D]">Email</p>
                <p className="font-semibold text-[#202C2B]">{member.email}</p>
              </div>
              <div>
                <p className="text-[#84918D]">Emergency Contact</p>
                <p className="font-mono font-semibold text-[#202C2B]">{member.emergencyContact}</p>
              </div>
              <div>
                <p className="text-[#84918D]">Lead Source</p>
                <p className="font-semibold text-[#202C2B]">{member.source ?? "Walk-in"}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[#84918D]">Address</p>
                <p className="font-medium text-[#202C2B]">{member.address ?? member.city}</p>
              </div>
            </CardContent>
          </Card>

          <Card className="lg:col-span-6">
            <CardHeader>
              <CardTitle>Membership &amp; Coaching Details</CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div>
                <p className="text-[#84918D]">Current Plan</p>
                <p className="font-semibold text-[#202C2B]">{member.currentPlanName}</p>
              </div>
              <div>
                <p className="text-[#84918D]">Status</p>
                <div className="mt-0.5"><MembershipBadge status={member.status} /></div>
              </div>
              <div>
                <p className="text-[#84918D]">Valid From → Expiry</p>
                <p className="font-mono font-semibold text-[#202C2B]">
                  {formatDate(member.planStartDate)} → {formatDate(member.planEndDate)}
                </p>
              </div>
              <div>
                <p className="text-[#84918D]">Assigned Trainer</p>
                <p className="font-semibold text-[#075B55]">
                  {memberTrainer ? `${memberTrainer.name} (${memberTrainer.specialty})` : "Unassigned"}
                </p>
              </div>
              <div>
                <p className="text-[#84918D]">Workout &amp; Diet Blueprint</p>
                <p className="font-medium text-[#202C2B]">
                  {memberWorkout?.name ?? "Standard Induction"} / {memberDiet?.name ?? "Maintenance"}
                </p>
              </div>
              <div>
                <p className="text-[#84918D]">Fitness Goal</p>
                <p className="font-semibold text-[#202C2B]">{member.goal}</p>
              </div>
              <div className="sm:col-span-2">
                <p className="text-[#84918D]">Medical Notes</p>
                <p className="font-medium text-[#202C2B]">
                  {member.medicalNotes || "No medical restrictions reported."}
                </p>
              </div>
            </CardContent>
          </Card>

          <MemberBiometricCard member={member} onRefresh={() => void hydrateFromBackend()} />
        </TabsContent>

        {/* Tab 2: Membership History */}
        <TabsContent value="memberships">
          <Card>
            <CardHeader>
              <CardTitle>Membership &amp; Renewal History</CardTitle>
              <CardDescription>All current and past plans enrolled by {member.fullName}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {member.membershipHistory.map((mh, idx) => (
                <div
                  key={mh.id}
                  className="flex flex-col gap-2 rounded-xl border border-[#E4EAE5] p-4 sm:flex-row sm:items-center sm:justify-between text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#202C2B]">{mh.planName}</span>
                      {idx === 0 && (
                        <span className="rounded bg-[#E8F3EF] px-2 py-0.5 text-[10px] font-semibold text-[#075B55]">
                          Current
                        </span>
                      )}
                    </div>
                    <p className="mt-1 font-mono text-[#84918D]">
                      {formatDate(mh.startDate)} → {formatDate(mh.endDate)}
                      {mh.freezeDaysUsed ? ` · Frozen ${mh.freezeDaysUsed} days` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-bold tabular-nums">{formatINR(mh.amountPaid)}</span>
                    <StatusBadge status={mh.status} />
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 3: Payment History */}
        <TabsContent value="payments">
          <Card>
            <CardHeader>
              <CardTitle>Payment &amp; Invoice History</CardTitle>
              <CardDescription>Click invoice action to preview or print GST receipt</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {memberPayments.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84918D]">No payment transactions found.</p>
              ) : (
                <>
                  <div className="divide-y divide-[#EEF2EA] md:hidden">
                    {memberPayments.map((p) => (
                      <div key={p.id} className="py-3 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="font-mono font-semibold text-[#202C2B]">{p.receiptNo}</p>
                            <p className="text-[#84918D]">{formatDate(p.date)} · {p.planName}</p>
                          </div>
                          <StatusBadge status={p.status} />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold tabular-nums">{formatINR(p.amount)} ({p.method})</span>
                          <Button size="sm" variant="outline" onClick={() => setInvoiceTxn(p)}>
                            <FileText className="h-3.5 w-3.5" />
                            Invoice
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <table className="hidden w-full text-left text-xs md:table">
                    <thead>
                      <tr className="border-b border-[#E4EAE5] text-[#84918D] uppercase text-[10px]">
                        <th className="py-2.5 pr-4">Transaction ID</th>
                        <th className="py-2.5 pr-4">Date</th>
                        <th className="py-2.5 pr-4">Plan / Item</th>
                        <th className="py-2.5 pr-4">Method</th>
                        <th className="py-2.5 pr-4">Amount</th>
                        <th className="py-2.5 pr-4">Status</th>
                        <th className="py-2.5 text-right">Invoice</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EA]">
                      {memberPayments.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 pr-4 font-mono font-semibold">{p.receiptNo}</td>
                          <td className="py-3 pr-4 text-[#84918D]">{formatDate(p.date)}</td>
                          <td className="py-3 pr-4 font-medium">{p.planName}</td>
                          <td className="py-3 pr-4">{p.method}</td>
                          <td className="py-3 pr-4 font-semibold tabular-nums">{formatINR(p.amount)}</td>
                          <td className="py-3 pr-4"><StatusBadge status={p.status} /></td>
                          <td className="py-3 text-right">
                            <Button size="sm" variant="outline" onClick={() => setInvoiceTxn(p)}>
                              <FileText className="h-3.5 w-3.5" />
                              Invoice
                            </Button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 4: Attendance History */}
        <TabsContent value="attendance">
          <Card>
            <CardHeader>
              <CardTitle>Gate Check-In &amp; Attendance Log</CardTitle>
              <CardDescription>QR Turnstile, Biometric Face-ID &amp; Front-Desk check-ins</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {memberAttendance.length === 0 ? (
                <p className="py-8 text-center text-xs text-[#84918D]">
                  Last recorded visit: {formatDate(member.lastVisitDate)} ({member.visitsThisMonth} visits this month).
                </p>
              ) : (
                <>
                  <div className="divide-y divide-[#EEF2EA] md:hidden">
                    {memberAttendance.map((a) => (
                      <div key={a.id} className="py-3 flex items-start justify-between gap-2 text-xs">
                        <div>
                          <p className="font-mono font-medium">{formatDateTime(a.checkInTime)}</p>
                          <p className="text-[#84918D]">
                            {a.checkOutTime ? `Out: ${formatDateTime(a.checkOutTime)}` : "Active on floor"} · {a.method}
                          </p>
                        </div>
                        <StatusBadge status={a.status} />
                      </div>
                    ))}
                  </div>
                  <table className="hidden w-full text-left text-xs md:table">
                    <thead>
                      <tr className="border-b border-[#E4EAE5] text-[#84918D] uppercase text-[10px]">
                        <th className="py-2.5 pr-4">Check-in Date &amp; Time</th>
                        <th className="py-2.5 pr-4">Check-out Time</th>
                        <th className="py-2.5 pr-4">Attendance Type</th>
                        <th className="py-2.5">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EEF2EA]">
                      {memberAttendance.map((a) => (
                        <tr key={a.id}>
                          <td className="py-3 pr-4 font-mono">{formatDateTime(a.checkInTime)}</td>
                          <td className="py-3 pr-4 font-mono text-[#84918D]">
                            {a.checkOutTime ? formatDateTime(a.checkOutTime) : "Active on floor"}
                          </td>
                          <td className="py-3 pr-4">{a.method}</td>
                          <td className="py-3"><StatusBadge status={a.status} /></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 5: Fitness Progress */}
        <TabsContent value="progress" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[#84918D]">
              <Target className="h-4 w-4 text-[#075B55]" />
              <span>Primary Goal: <strong className="text-[#202C2B]">{member.goal}</strong></span>
            </div>
            <Button size="sm" onClick={() => setMeasureOpen(true)}>
              <Plus className="h-3.5 w-3.5" />
              Log Measurement
            </Button>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            <Card className="lg:col-span-7">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <TrendingUp className="h-4 w-4 text-[#075B55]" />
                  Weight &amp; Body Composition Chart
                </CardTitle>
              </CardHeader>
              <CardContent>
                {member.measurements.length === 0 ? (
                  <p className="py-12 text-center text-xs text-[#84918D]">
                    No measurements logged yet. Click &ldquo;Log Measurement&rdquo; to track progress.
                  </p>
                ) : (
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={member.measurements}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                        <XAxis dataKey="date" tickFormatter={formatDate} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                        <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                        <Tooltip />
                        <Line type="monotone" dataKey="weightKg" name="Weight (kg)" stroke="#202C2B" strokeWidth={2} />
                        <Line type="monotone" dataKey="bodyFatPct" name="Body Fat %" stroke="#075B55" strokeWidth={2} />
                        <Line type="monotone" dataKey="waistCm" name="Waist (cm)" stroke="#27845C" strokeWidth={2} />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5">
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Scale className="h-4 w-4 text-[#202C2B]" />
                  Body Measurements
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {member.measurements.length === 0 ? (
                  <p className="text-xs text-[#84918D]">No measurements recorded.</p>
                ) : (
                  [...member.measurements].reverse().map((m) => (
                    <div key={m.id} className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs">
                      <div className="flex justify-between font-semibold">
                        <span>{formatDate(m.date)}</span>
                        <span className="font-mono text-[#075B55]">BMI {m.bmi}</span>
                      </div>
                      <div className="mt-1.5 grid grid-cols-3 gap-2 font-mono text-[11px] text-[#84918D]">
                        <span>Weight: {m.weightKg}kg</span>
                        <span>Body Fat: {m.bodyFatPct}%</span>
                        <span>Waist: {m.waistCm}cm</span>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* Tab 6: Notes & Activities */}
        <TabsContent value="notes">
          <MemberActivityTimeline
            activities={defaultActivities}
            onAddActivity={(title, description, type) =>
              addMemberNote(member.id, title, description, type)
            }
          />
        </TabsContent>
      </Tabs>

      {/* Action Dialogs */}
      <MemberActionDialogs
        key={`${member.id}-${dialogKind ?? "none"}`}
        member={member}
        dialogKind={dialogKind}
        onClose={() => setDialogKind(null)}
        plans={gymPlans}
        trainers={gymTrainers}
        branches={gymBranches}
        onDeleted={() => router.push("/members")}
      />

      {/* Invoice Modal */}
      <Dialog open={!!invoiceTxn} onOpenChange={(o) => !o && setInvoiceTxn(null)}>
        <DialogContent className="max-w-md">
          {invoiceTxn && (
            <>
              <DialogHeader>
                <DialogTitle>Receipt / Tax Invoice — {invoiceTxn.receiptNo}</DialogTitle>
                <DialogDescription>{activeGym?.legalName} · GSTIN {activeGym?.gstin}</DialogDescription>
              </DialogHeader>
              <div className="rounded-xl border border-[#E4EAE5] p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Member:</span>
                  <span className="font-semibold">{invoiceTxn.memberName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Plan / Service:</span>
                  <span className="font-semibold">{invoiceTxn.planName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">Method &amp; Ref:</span>
                  <span className="font-mono">{invoiceTxn.method} · {invoiceTxn.referenceId}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#84918D]">GST (18% incl.):</span>
                  <span className="font-mono tabular-nums">{formatINR(invoiceTxn.gstAmount)}</span>
                </div>
                <div className="border-t border-[#E4EAE5] pt-2 flex justify-between text-sm font-bold">
                  <span>Total Paid</span>
                  <span className="tabular-nums">{formatINR(invoiceTxn.amount)}</span>
                </div>
              </div>
              <div className="flex justify-end">
                <Button
                  variant="outline"
                  onClick={() => toast.success(`Downloaded PDF receipt ${invoiceTxn.receiptNo}`)}
                >
                  <Printer className="h-4 w-4" />
                  Print / Download
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Log Measurement Modal */}
      <Dialog open={measureOpen} onOpenChange={setMeasureOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Log Body Measurement</DialogTitle>
            <DialogDescription>Record new InBody check-in for {member.fullName}</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleLogMeasurement} className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Weight (kg)</Label>
              <Input type="number" step="0.1" value={weightKg} onChange={(e) => setWeightKg(Number(e.target.value))} />
            </div>
            <div className="space-y-1">
              <Label>Body Fat (%)</Label>
              <Input type="number" step="0.1" value={bodyFatPct} onChange={(e) => setBodyFatPct(Number(e.target.value))} />
            </div>
            <div className="col-span-2 space-y-1">
              <Label>Waist (cm)</Label>
              <Input type="number" step="0.5" value={waistCm} onChange={(e) => setWaistCm(Number(e.target.value))} />
            </div>
            <div className="col-span-2 flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={() => setMeasureOpen(false)}>Cancel</Button>
              <Button type="submit">Save Measurement</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
