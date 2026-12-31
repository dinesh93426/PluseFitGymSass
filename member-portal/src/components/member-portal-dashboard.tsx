"use client";

import React, { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CreditCard,
  Dumbbell,
  ExternalLink,
  History,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  Play,
  Printer,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  User,
  Utensils,
  X,
} from "lucide-react";
import { VyqoraLogoMark } from "@/components/vyqora-logo";
import type { ExerciseModalItem } from "@/components/exercise-animation-modal";

const ExerciseDetailModal = dynamic(
  () => import("@/components/exercise-animation-modal").then((m) => m.ExerciseDetailModal),
  { ssr: false }
);
import {
  MemberDashboardData,
  memberApi,
  MemberDietsResponse,
  MemberWorkoutsResponse,
  WhatsAppPaymentRequestResult,
} from "@/lib/api";

type NavKey =
  | "dashboard"
  | "workouts"
  | "diet"
  | "profile"
  | "membership"
  | "payments"
  | "attendance"
  | "history";

const NAV_ITEMS: Array<{ key: NavKey; label: string; shortLabel: string; icon: React.ElementType }> = [
  { key: "dashboard", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard },
  { key: "workouts", label: "My Workouts", shortLabel: "Workouts", icon: Dumbbell },
  { key: "diet", label: "My Diet", shortLabel: "Diet", icon: Utensils },
  { key: "membership", label: "My Membership", shortLabel: "Plan", icon: CreditCard },
  { key: "payments", label: "Payment History", shortLabel: "Payments", icon: IndianRupee },
  { key: "attendance", label: "Attendance", shortLabel: "Visits", icon: Calendar },
  { key: "history", label: "Membership History", shortLabel: "History", icon: History },
  { key: "profile", label: "My Profile", shortLabel: "Profile", icon: User },
];

const MOBILE_BAR_KEYS: NavKey[] = ["dashboard", "workouts", "diet", "membership", "profile"];

function formatINR(amount: number) {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

function StatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: "success" | "warning" | "danger" | "neutral";
}) {
  const styles =
    tone === "success"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : tone === "warning"
        ? "bg-amber-50 text-amber-800 border-amber-200"
        : tone === "danger"
          ? "bg-red-50 text-red-700 border-red-200"
          : "bg-[#EEF2EA] text-[#202C2B] border-[#E4EAE5]";
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${styles}`}>
      {label}
    </span>
  );
}

export function MemberPortalDashboard({
  data,
  onRefresh,
  onLogout,
}: {
  data: MemberDashboardData;
  onRefresh: () => Promise<void>;
  onLogout: () => Promise<void>;
}) {
  const [activeNav, setActiveNav] = useState<NavKey>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [waModal, setWaModal] = useState<WhatsAppPaymentRequestResult | null>(null);
  const [creatingWa, setCreatingWa] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [attendanceBusy, setAttendanceBusy] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [attendanceDays, setAttendanceDays] = useState<string[]>([]);
  const [workoutsData, setWorkoutsData] = useState<MemberWorkoutsResponse | null>(null);
  const [workoutsLoading, setWorkoutsLoading] = useState(true);
  const [dietsData, setDietsData] = useState<MemberDietsResponse | null>(null);
  const [dietsLoading, setDietsLoading] = useState(true);
  const [selectedDayNum, setSelectedDayNum] = useState<number | null>(null);
  const [savingWorkoutProgress, setSavingWorkoutProgress] = useState(false);
  const [workoutStartedAt, setWorkoutStartedAt] = useState<number | null>(null);
  const [workoutElapsedSec, setWorkoutElapsedSec] = useState(0);
  const [exerciseModal, setExerciseModal] = useState<{
    planId: string;
    dayId: string;
    exercises: ExerciseModalItem[];
    index: number;
  } | null>(null);

  useEffect(() => {
    memberApi
      .getAttendance()
      .then((res) => setAttendanceDays(res.calendarDays))
      .catch(() => undefined);
  }, [data.attendance.totalVisits]);

  async function loadWorkouts() {
    setWorkoutsLoading(true);
    try {
      const res = await memberApi.getWorkouts();
      setWorkoutsData(res);
      setSelectedDayNum((prev) => prev ?? res.todayDayNumber);
    } catch {
      setWorkoutsData(null);
    } finally {
      setWorkoutsLoading(false);
    }
  }

  async function loadDiets() {
    setDietsLoading(true);
    try {
      const res = await memberApi.getDiet();
      setDietsData(res);
    } catch {
      setDietsData(null);
    } finally {
      setDietsLoading(false);
    }
  }

  useEffect(() => {
    void loadWorkouts();
    void loadDiets();
  }, []);

  useEffect(() => {
    if (!workoutStartedAt) return;
    const id = setInterval(() => {
      setWorkoutElapsedSec(Math.floor((Date.now() - workoutStartedAt) / 1000));
    }, 1000);
    return () => clearInterval(id);
  }, [workoutStartedAt]);

  function notify(msg: string) {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  }

  async function handleRefresh() {
    setRefreshing(true);
    try {
      await Promise.all([onRefresh(), loadWorkouts(), loadDiets()]);
    } finally {
      setRefreshing(false);
    }
  }

  async function handleAttendanceAction(action: "in" | "out") {
    setAttendanceBusy(true);
    try {
      if (action === "in") {
        const res = await memberApi.checkIn();
        notify(res.alreadyCheckedIn ? "You are already checked in." : "Checked in! Have a great workout.");
      } else {
        const res = await memberApi.checkOut();
        notify(`Checked out! Session duration: ${res.durationMinutes} min.`);
      }
      await onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not update attendance");
    } finally {
      setAttendanceBusy(false);
    }
  }

  async function handleToggleExerciseProgress(
    planId: string,
    dayId: string,
    item: ExerciseModalItem,
    actualSets?: number,
    actualReps?: string
  ) {
    setSavingWorkoutProgress(true);
    try {
      const nextCompleted = !item.completedToday;
      await memberApi.recordWorkoutProgress({
        workoutPlanId: planId,
        workoutDayId: dayId,
        workoutExerciseId: item.id,
        exerciseName: item.exerciseName,
        completed: nextCompleted,
        actualSets: actualSets ?? item.sets ?? undefined,
        actualRepetitions: actualReps ?? item.repetitions ?? undefined,
        durationMinutes:
          workoutStartedAt && workoutElapsedSec > 0
            ? Math.max(1, Math.round(workoutElapsedSec / 60))
            : item.durationMinutes ?? undefined,
      });
      await loadWorkouts();
      setExerciseModal((prev) =>
        prev
          ? {
              ...prev,
              exercises: prev.exercises.map((ex) =>
                ex.id === item.id || ex.exerciseName === item.exerciseName
                  ? { ...ex, completedToday: nextCompleted }
                  : ex
              ),
            }
          : null
      );
      notify(nextCompleted ? `Marked "${item.exerciseName}" completed.` : `Unmarked "${item.exerciseName}".`);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not save workout progress");
    } finally {
      setSavingWorkoutProgress(false);
    }
  }

  async function handleStartWhatsAppPayment(membershipId?: string) {
    setCreatingWa(true);
    try {
      const res = await memberApi.createWhatsAppPaymentRequest(membershipId);
      setWaModal(null);
      notify(`Opening WhatsApp for payment request ${res.referenceNo}...`);
      const opened = window.open(res.whatsappUrl, "_blank", "noopener,noreferrer");
      if (!opened) {
        window.location.href = res.whatsappUrl;
      }
      void onRefresh();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Could not create WhatsApp payment request");
    } finally {
      setCreatingWa(false);
    }
  }

  async function handlePrintReceipt(paymentId: string) {
    try {
      const r = (await memberApi.getReceipt(paymentId)) as {
        receiptNo: string;
        amountInr: number | string;
        method: string;
        paidAt: string;
        organization: { name: string; legalName?: string; gstin?: string };
        branch: { name: string; address: string; phone: string };
        member: { fullName: string; memberCode: string; phone: string };
      };
      const win = window.open("", "_blank", "width=520,height=640");
      if (!win) return;
      win.document.write(`
        <html><head><title>Receipt ${r.receiptNo}</title>
        <style>body{font-family:system-ui,sans-serif;padding:28px;color:#202C2B}h2{color:#075B55;margin-bottom:4px}</style>
        </head><body>
        <h2>${r.organization.name}</h2>
        <p>${r.branch.name} · ${r.branch.address} · ${r.branch.phone}</p><hr/>
        <p><strong>Receipt No:</strong> ${r.receiptNo}</p>
        <p><strong>Member:</strong> ${r.member.fullName} (${r.member.memberCode})</p>
        <p><strong>Amount Paid:</strong> ₹${Number(r.amountInr).toLocaleString("en-IN")}</p>
        <p><strong>Method:</strong> ${r.method}</p>
        <p><strong>Date:</strong> ${new Date(r.paidAt).toLocaleString("en-IN")}</p>
        <script>window.onload=()=>window.print()</script></body></html>
      `);
      win.document.close();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Failed to load receipt");
    }
  }

  const mStatus = data.currentMembership?.displayStatus ?? "Expired";
  const statusTone =
    mStatus === "Active"
      ? "success"
      : mStatus === "Expired"
        ? "danger"
        : mStatus === "Frozen"
          ? "neutral"
          : "warning";

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileMenuOpen]);

  return (
    <div className="flex min-h-screen text-[#182321]">
      {/* Mobile Slide-In Navigation Drawer */}
      <div
        className={`fixed inset-0 z-50 flex lg:hidden transition-opacity duration-200 ${
          mobileMenuOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!mobileMenuOpen}
      >
        <div
          className="fixed inset-0 bg-[#042B27]/55 backdrop-blur-[1px]"
          onClick={() => setMobileMenuOpen(false)}
        />
        <aside
          className={`relative z-10 flex w-[min(82vw,280px)] flex-col bg-gradient-to-b from-[#06453F] via-[#053A35] to-[#042B27] text-white h-full shadow-2xl transition-transform duration-200 ease-out ${
            mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          <div className="flex h-16 items-center justify-between gap-2 border-b border-white/10 px-4">
            <div className="flex items-center gap-2.5 min-w-0">
              <VyqoraLogoMark className="h-8 w-8 shrink-0" />
              <div className="min-w-0">
                <p className="truncate text-sm font-extrabold">{data.profile.gymName}</p>
                <p className="truncate text-[10px] text-[#A8D5C8]">{data.profile.branchName}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close member navigation"
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl text-white/80 hover:bg-white/10"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setActiveNav(item.key);
                    setMobileMenuOpen(false);
                  }}
                  className={`flex min-h-11 w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition ${
                    active ? "bg-white/15 text-white" : "text-white/75 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  <Icon className={`h-4 w-4 ${active ? "text-[#A8D5C8]" : "text-white/60"}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
          <div className="border-t border-white/10 p-4">
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                void onLogout();
              }}
              className="flex min-h-11 w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/85 hover:bg-white/10"
            >
              <LogOut className="h-4 w-4" />
              Sign Out
            </button>
          </div>
        </aside>
      </div>

      {/* Desktop Athletic Club Sidebar */}
      <aside className="hidden lg:flex lg:w-[264px] lg:shrink-0 lg:flex-col bg-gradient-to-b from-[#06453F] via-[#053A35] to-[#042B27] text-white shadow-xl">
        <div className="flex h-16 items-center gap-3 border-b border-white/10 px-5">
          <VyqoraLogoMark className="h-9 w-9 shrink-0 shadow-sm" />
          <div className="min-w-0">
            <p className="truncate text-sm font-extrabold tracking-tight">{data.profile.gymName}</p>
            <p className="truncate text-[11px] font-medium text-[#A8D5C8]">{data.profile.branchName}</p>
          </div>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5">
          <p className="px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.18em] text-[#A8D5C8]/70">
            Member Pass
          </p>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveNav(item.key)}
                className={`flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-left text-sm font-semibold transition-all ${
                  active
                    ? "border border-[#A8D5C8]/25 bg-white/15 text-white shadow-sm"
                    : "text-white/70 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon className={`h-4 w-4 ${active ? "text-[#A8D5C8]" : "text-white/60"}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-4 space-y-3">
          <div className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/10 p-3 backdrop-blur-xs">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#A8D5C8] text-xs font-extrabold text-[#042B27]">
              {data.profile.fullName
                .split(" ")
                .map((p) => p[0])
                .join("")
                .slice(0, 2)
                .toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-white">{data.profile.fullName}</p>
              <p className="mt-0.5 font-mono text-[10px] text-[#A8D5C8]">{data.profile.memberCode}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onLogout()}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-white/75 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex min-w-0 flex-1 flex-col pb-[calc(5.5rem+env(safe-area-inset-bottom))] lg:pb-8">
        {/* Top Bar */}
        <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between gap-2 border-b border-[#E2E9E4]/80 bg-white/90 px-3 pt-[env(safe-area-inset-top)] backdrop-blur-md sm:px-4 lg:px-8">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open member menu"
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[#DCE5DF] bg-white text-[#182321] hover:bg-[#F2F6F3] lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <VyqoraLogoMark className="h-8 w-8 shrink-0 lg:hidden" />
            <div className="min-w-0">
              <p className="truncate text-xs font-extrabold tracking-tight text-[#182321] lg:hidden">{data.profile.gymName}</p>
              <p className="truncate text-[11px] font-medium text-[#6C7B75] lg:hidden">{data.profile.branchName}</p>
              <div className="hidden items-center gap-2 lg:flex">
                <span className="text-sm font-extrabold tracking-tight text-[#182321]">
                  {NAV_ITEMS.find((i) => i.key === activeNav)?.label}
                </span>
                <span className="rounded-full bg-[#E8F3EF] px-2.5 py-0.5 font-mono text-[10px] font-bold text-[#075B55]">
                  {data.profile.memberCode}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshing}
              aria-label="Sync member data"
              className="inline-flex min-h-10 min-w-10 sm:h-9 items-center justify-center gap-1.5 rounded-xl border border-[#DCE5DF] bg-white px-2.5 sm:px-3 text-xs font-semibold text-[#182321] shadow-2xs transition hover:bg-[#F2F6F3]"
            >
              <RefreshCw className={`h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#075B55] ${refreshing ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">Sync</span>
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-5xl space-y-4 p-3 sm:space-y-5 sm:p-4 lg:p-8">
          {/* Mobile Quick Access Strip for Payments, Visits & History */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 lg:hidden">
            {(["payments", "attendance", "history"] as const).map((key) => {
              const item = NAV_ITEMS.find((n) => n.key === key)!;
              const Icon = item.icon;
              const active = activeNav === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveNav(key)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "border-[#075B55] bg-[#075B55] text-white"
                      : "border-[#DCE5DF] bg-white text-[#182321] shadow-2xs"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          {toastMsg && (
            <div className="rounded-2xl border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-3 text-xs font-semibold text-[#075B55] shadow-2xs">
              {toastMsg}
            </div>
          )}

          {/* Digital Membership Pass Hero (Home Tab) */}
          {activeNav === "dashboard" && (
            <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#075B55] via-[#064A45] to-[#032D2A] p-6 text-white shadow-[0_18px_40px_rgba(7,91,85,0.20)]">
              <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#A8D5C8]/15 blur-2xl" />
              <div className="pointer-events-none absolute -bottom-10 left-1/3 h-32 w-32 rounded-full bg-emerald-400/10 blur-xl" />
              <div className="relative flex flex-wrap items-start justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-base font-extrabold text-[#A8D5C8] ring-1 ring-white/25">
                    {data.profile.fullName
                      .split(" ")
                      .map((p) => p[0])
                      .join("")
                      .slice(0, 2)
                      .toUpperCase()}
                  </div>
                  <div>
                    <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#A8D5C8]">
                      <MapPin className="h-3.5 w-3.5" />
                      {data.profile.gymName} · {data.profile.branchName}
                    </p>
                    <h1 className="mt-0.5 text-2xl font-extrabold tracking-tight">
                      {data.profile.fullName}
                    </h1>
                  </div>
                </div>
                <StatusPill label={mStatus} tone={statusTone} />
              </div>

              <div className="relative mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/15 pt-4 text-xs">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-white/65">
                    Active Membership
                  </p>
                  <p className="mt-0.5 font-bold text-white">
                    {data.currentMembership
                      ? `${data.currentMembership.planName} · ${data.currentMembership.remainingDays} days left`
                      : "No active membership"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setActiveNav("workouts")}
                    className="rounded-xl bg-white/15 px-3 py-1.5 text-[11px] font-bold text-white ring-1 ring-white/20 transition hover:bg-white/25"
                  >
                    Today&apos;s Workout →
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveNav("diet")}
                    className="rounded-xl bg-[#A8D5C8] px-3 py-1.5 text-[11px] font-bold text-[#032D2A] transition hover:bg-white"
                  >
                    Diet Plan →
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Actionable Payment / Renewal Strip */}
          {data.paymentsSummary.needsPaymentAction && (
            <div className="rounded-2xl border border-amber-200/90 bg-gradient-to-r from-amber-50 to-orange-50/60 p-4 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                  <div className="text-xs">
                    <p className="font-bold text-amber-950">
                      {data.paymentsSummary.pendingAmountInr > 0
                        ? `Pending Balance: ${formatINR(data.paymentsSummary.pendingAmountInr)}`
                        : mStatus === "Expired"
                          ? "Your membership has expired"
                          : "Your membership is expiring soon"}
                    </p>
                    <p className="mt-0.5 text-amber-800">
                      Tap Pay Now to send your payment request to {data.profile.gymName} on WhatsApp.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={creatingWa || !data.paymentsSummary.whatsappPaymentAvailable}
                  onClick={() => void handleStartWhatsAppPayment(data.currentMembership?.id)}
                  className="inline-flex min-h-11 w-full sm:w-auto items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#075B55] to-[#0B7168] px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-50"
                >
                  <MessageSquareText className="h-4 w-4" />
                  {data.paymentsSummary.pendingAmountInr > 0 ? "Pay Now" : "Renew Membership"}
                </button>
              </div>
            </div>
          )}

          {/* WhatsApp Redirect Card */}
          {waModal && (
            <div className="space-y-3 rounded-2xl border-2 border-[#075B55] bg-white p-5 shadow-md">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#075B55]">
                  WhatsApp Payment Request ({waModal.referenceNo})
                </h3>
                <StatusPill label="Pending Verification" tone="warning" />
              </div>
              <p className="text-xs text-[#84918D]">{waModal.notice}</p>
              <pre className="whitespace-pre-wrap rounded-xl border border-[#E4EAE5] bg-[#F4F5E9] p-3 text-xs text-[#202C2B]">
                {waModal.messagePreview}
              </pre>
              <div className="flex flex-wrap gap-2">
                <a
                  href={waModal.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-[#075B55] px-4 text-xs font-semibold text-white hover:bg-[#0B7168]"
                >
                  <ExternalLink className="h-4 w-4" />
                  Open WhatsApp ({waModal.whatsappNumber})
                </a>
                <button
                  type="button"
                  onClick={() => setWaModal(null)}
                  className="inline-flex h-10 items-center rounded-xl border border-[#E4EAE5] px-4 text-xs font-semibold text-[#202C2B] hover:bg-[#EEF2EA]"
                >
                  Close
                </button>
              </div>
            </div>
          )}

          {/* 1. DASHBOARD */}
          {activeNav === "dashboard" && (
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-medium text-[#84918D]">Current Plan</p>
                      <p className="mt-1.5 text-lg font-bold text-[#202C2B]">
                        {data.currentMembership?.planName ?? "No Active Plan"}
                      </p>
                    </div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
                      <CreditCard className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-[#84918D]">
                    {data.currentMembership
                      ? `${data.currentMembership.remainingDays} days remaining · Ends ${formatDate(data.currentMembership.endDate)}`
                      : "Renew to continue gym access"}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-medium text-[#84918D]">Pending Balance</p>
                      <p className="mt-1.5 text-xl font-bold text-[#075B55]">
                        {formatINR(data.paymentsSummary.pendingAmountInr)}
                      </p>
                    </div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
                      <IndianRupee className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-[#84918D]">
                    Paid: {formatINR(data.paymentsSummary.amountPaidInr)} of {formatINR(data.paymentsSummary.totalAmountInr)}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5 sm:col-span-2 lg:col-span-1">
                  <div className="flex items-start justify-between">
                    <div>
                      <p className="text-xs font-medium text-[#84918D]">Total Gym Visits</p>
                      <p className="mt-1.5 text-xl font-bold text-[#202C2B]">
                        {data.attendance.totalVisits}
                      </p>
                    </div>
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
                      <Calendar className="h-5 w-5" />
                    </div>
                  </div>
                  <p className="mt-2 text-xs text-[#84918D]">
                    Last visited: {formatDate(data.attendance.lastVisitedAt)}
                  </p>
                </div>
              </div>

              {/* Gym Attendance Check-In / Check-Out Card */}
              <div className="rounded-3xl border border-[#DCE5DF] bg-white p-5 shadow-[0_6px_24px_rgba(7,91,85,0.06)]">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm font-extrabold text-[#182321]">Gym Attendance</h2>
                      <StatusPill
                        label={data.attendance.isCheckedIn ? "Checked In" : "Not Checked In"}
                        tone={data.attendance.isCheckedIn ? "success" : "neutral"}
                      />
                    </div>
                    <p className="text-xs text-[#6C7B75]">
                      {data.attendance.isCheckedIn && data.attendance.activeCheckIn
                        ? `Checked in at ${new Date(data.attendance.activeCheckIn.checkInAt).toLocaleTimeString("en-IN", {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}`
                        : "Tap I'm In when you arrive at the gym, and I'm Out when you finish."}
                    </p>
                  </div>

                  <div className="grid w-full grid-cols-2 gap-2.5 sm:flex sm:w-auto sm:items-center">
                    <button
                      type="button"
                      disabled={attendanceBusy || Boolean(data.attendance.isCheckedIn)}
                      onClick={() => void handleAttendanceAction("in")}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-[#075B55] to-[#0B7168] px-4 text-xs font-bold text-white shadow-sm transition hover:brightness-105 disabled:opacity-45"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      I&apos;m In
                    </button>
                    <button
                      type="button"
                      disabled={attendanceBusy || !data.attendance.isCheckedIn}
                      onClick={() => void handleAttendanceAction("out")}
                      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border border-[#DCE5DF] bg-[#F8FAF7] px-4 text-xs font-bold text-[#182321] transition hover:bg-red-50 hover:text-red-700 disabled:opacity-45"
                    >
                      <LogOut className="h-4 w-4" />
                      I&apos;m Out
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 2. MY PROFILE */}
          {activeNav === "profile" && (
            <div className="space-y-4 rounded-2xl border border-[#E4EAE5] bg-white p-5">
              <div>
                <h2 className="text-base font-bold">My Profile</h2>
                <p className="text-xs text-[#84918D]">Verified member details at {data.profile.branchName}</p>
              </div>
              <div className="grid gap-4 text-sm sm:grid-cols-2">
                <div><p className="text-xs text-[#84918D]">Member Name</p><p className="font-semibold">{data.profile.fullName}</p></div>
                <div><p className="text-xs text-[#84918D]">Member ID</p><p className="font-mono font-semibold">{data.profile.memberCode}</p></div>
                <div><p className="text-xs text-[#84918D]">Mobile Number</p><p className="font-medium">{data.profile.phone}</p></div>
                <div><p className="text-xs text-[#84918D]">Email</p><p className="font-medium">{data.profile.email || "—"}</p></div>
                <div><p className="text-xs text-[#84918D]">Gym Name</p><p className="font-medium">{data.profile.gymName}</p></div>
                <div><p className="text-xs text-[#84918D]">Branch Name</p><p className="font-medium">{data.profile.branchName}</p></div>
                <div><p className="text-xs text-[#84918D]">Joining Date</p><p className="font-medium">{formatDate(data.profile.joinDate)}</p></div>
                <div><p className="text-xs text-[#84918D]">Account Status</p><StatusPill label={data.profile.status} tone="success" /></div>
              </div>
            </div>
          )}

          {/* 2B. MY WORKOUTS */}
          {activeNav === "workouts" && (
            <div className="space-y-4">
              {workoutsLoading ? (
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-6 text-center text-sm text-[#84918D]">
                  Loading your assigned workout plan...
                </div>
              ) : !workoutsData || workoutsData.assignments.length === 0 ? (
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-6 text-center">
                  <Dumbbell className="mx-auto h-8 w-8 text-[#075B55]" />
                  <h2 className="mt-2 text-base font-bold text-[#202C2B]">No Workout Plan Assigned Yet</h2>
                  <p className="mt-1 text-xs text-[#6B7A74]">
                    Ask your gym trainer or owner to assign a weekly workout plan to your profile.
                  </p>
                </div>
              ) : (
                (() => {
                  const activeAssignment = workoutsData.assignments[0]!;
                  const plan = activeAssignment.workoutPlan;
                  const activeDayNumber = selectedDayNum ?? workoutsData.todayDayNumber;
                  const dayLabels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
                  const selectedDay =
                    plan.days.find((d) => d.dayNumber === activeDayNumber) ??
                    ({
                      id: `rest-${activeDayNumber}`,
                      dayNumber: activeDayNumber,
                      dayOfWeek: activeDayNumber % 7,
                      title: "Rest & Recovery",
                      focusArea: "Recovery",
                      notes: "Take a rest day, hydrate well, and stretch lightly.",
                      isRestDay: true,
                      isToday: activeDayNumber === workoutsData.todayDayNumber,
                      completedCount: 0,
                      totalCount: 0,
                      exercises: [],
                    });

                  return (
                    <>
                      <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5 space-y-3">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#075B55]">
                              {plan.goal.replace(/_/g, " ")} • {plan.level}
                            </p>
                            <h2 className="text-lg font-extrabold text-[#202C2B]">{plan.name}</h2>
                            {plan.trainerName && (
                              <p className="text-xs text-[#6B7A74]">Assigned by {plan.trainerName}</p>
                            )}
                          </div>
                          <div className="text-right">
                            <span className="text-xs font-bold text-[#075B55]">
                              {activeAssignment.weeklyCompletionPercent}% Weekly Progress
                            </span>
                            <div className="mt-1 h-2 w-32 overflow-hidden rounded-full bg-[#EEF2EA]">
                              <div
                                className="h-full rounded-full bg-[#075B55] transition-all"
                                style={{ width: `${activeAssignment.weeklyCompletionPercent}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="grid grid-cols-7 gap-1 sm:gap-1.5 pt-1">
                          {[1, 2, 3, 4, 5, 6, 7].map((dayNum) => {
                            const isToday = dayNum === workoutsData.todayDayNumber;
                            const isSelected = dayNum === activeDayNumber;
                            const planDay = plan.days.find((d) => d.dayNumber === dayNum);
                            const allDone =
                              planDay && !planDay.isRestDay && planDay.totalCount > 0 && planDay.completedCount >= planDay.totalCount;
                            return (
                              <button
                                key={dayNum}
                                type="button"
                                onClick={() => setSelectedDayNum(dayNum)}
                                className={`flex min-h-12 flex-col items-center justify-center rounded-xl border px-0.5 py-2 text-[11px] sm:text-xs font-semibold transition ${
                                  isSelected
                                    ? "border-[#075B55] bg-[#075B55] text-white"
                                    : isToday
                                      ? "border-[#075B55]/50 bg-[#E8F3EF] text-[#075B55]"
                                      : "border-[#E4EAE5] bg-[#F8FAF7] text-[#51605A] hover:bg-[#EEF2EA]"
                                }`}
                              >
                                <span>{dayLabels[dayNum - 1]}</span>
                                <span className="mt-0.5 text-[9px] sm:text-[10px] opacity-80">
                                  {allDone ? "Done" : isToday ? "Today" : planDay?.isRestDay || !planDay ? "Rest" : `${planDay.exercises.length} ex`}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {selectedDay.isRestDay ? (
                        <div className="rounded-2xl border border-[#CBE0D6] bg-white p-6 text-center space-y-2">
                          <Sparkles className="mx-auto h-8 w-8 text-[#075B55]" />
                          <h3 className="text-base font-bold text-[#202C2B]">{selectedDay.title}</h3>
                          <p className="mx-auto max-w-md text-xs text-[#6B7A74]">
                            {selectedDay.notes || "Rest and muscle recovery day. Stay hydrated, walk lightly, and prepare for your next session."}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3 rounded-2xl border border-[#E4EAE5] bg-white p-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h3 className="text-sm font-bold text-[#202C2B]">
                                {selectedDay.title}
                                {selectedDay.isToday && (
                                  <span className="ml-2 rounded-full bg-[#E8F3EF] px-2 py-0.5 text-[10px] font-bold text-[#075B55]">
                                    Today
                                  </span>
                                )}
                              </h3>
                              {selectedDay.focusArea && (
                                <p className="text-xs text-[#6B7A74]">Focus: {selectedDay.focusArea}</p>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-[#075B55]">
                                {selectedDay.completedCount} / {selectedDay.totalCount} completed
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  if (workoutStartedAt) {
                                    const mins = Math.max(1, Math.round(workoutElapsedSec / 60));
                                    setWorkoutStartedAt(null);
                                    setWorkoutElapsedSec(0);
                                    notify(`Workout session finished (${mins} min logged).`);
                                  } else {
                                    setWorkoutElapsedSec(0);
                                    setWorkoutStartedAt(Date.now());
                                    notify(`Started ${selectedDay.title} session!`);
                                  }
                                }}
                                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                                  workoutStartedAt
                                    ? "bg-amber-600 text-white hover:bg-amber-700"
                                    : "bg-[#075B55] text-white hover:bg-[#0B7168]"
                                }`}
                              >
                                {workoutStartedAt
                                  ? `Finish (${Math.floor(workoutElapsedSec / 60)}:${String(workoutElapsedSec % 60).padStart(2, "0")})`
                                  : "Start Workout"}
                              </button>
                            </div>
                          </div>

                          <div className="space-y-2.5">
                            {selectedDay.exercises.map((ex, idx) => (
                              <div
                                key={ex.id}
                                className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                                  ex.completedToday
                                    ? "border-emerald-200 bg-emerald-50/50"
                                    : "border-[#E4EAE5] bg-[#FAFBF7]"
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setExerciseModal({
                                      planId: plan.id,
                                      dayId: selectedDay.id,
                                      exercises: selectedDay.exercises,
                                      index: idx,
                                    })
                                  }
                                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                                >
                                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
                                    <Play className="h-4 w-4" />
                                  </div>
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-bold text-[#202C2B]">{ex.exerciseName}</p>
                                    <p className="text-xs text-[#6B7A74]">
                                      {ex.sets} sets × {ex.repetitions}
                                      {ex.durationSeconds ? ` • ${ex.durationSeconds}s` : ""} • {ex.restSeconds}s rest
                                    </p>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  disabled={savingWorkoutProgress}
                                  onClick={() =>
                                    void handleToggleExerciseProgress(plan.id, selectedDay.id, ex)
                                  }
                                  className={`min-h-11 shrink-0 rounded-xl px-3 py-2 text-xs font-semibold transition ${
                                    ex.completedToday
                                      ? "bg-emerald-600 text-white"
                                      : "border border-[#D4DDD6] bg-white text-[#202C2B] hover:bg-[#EEF2EA]"
                                  }`}
                                >
                                  {ex.completedToday ? "Done ✓" : "Complete"}
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {workoutsData.recentHistory.length > 0 && (
                        <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5 space-y-2">
                          <h3 className="text-sm font-bold text-[#202C2B]">Recent Workout History</h3>
                          {workoutsData.recentHistory.slice(0, 8).map((h) => (
                            <div
                              key={h.id}
                              className="flex items-center justify-between border-b border-[#EEF2EA] py-2 text-xs last:border-0"
                            >
                              <div>
                                <p className="font-semibold text-[#202C2B]">{h.exerciseName}</p>
                                <p className="text-[#84918D]">
                                  {h.progressDate || formatDate(h.loggedAt)}
                                  {h.actualSets ? ` • ${h.actualSets} sets` : ""}
                                  {h.actualRepetitions ? ` × ${h.actualRepetitions}` : ""}
                                </p>
                              </div>
                              <StatusPill label={h.completed ? "Completed" : "Logged"} tone={h.completed ? "success" : "neutral"} />
                            </div>
                          ))}
                        </div>
                      )}
                    </>
                  );
                })()
              )}
            </div>
          )}

          {/* 2C. MY DIET */}
          {activeNav === "diet" && (
            <div className="space-y-4">
              {dietsLoading ? (
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-6 text-center text-sm text-[#84918D]">
                  Loading your assigned diet plan...
                </div>
              ) : !dietsData || dietsData.assignments.length === 0 ? (
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-6 text-center">
                  <Utensils className="mx-auto h-8 w-8 text-[#075B55]" />
                  <h2 className="mt-2 text-base font-bold text-[#202C2B]">No Diet Plan Assigned Yet</h2>
                  <p className="mt-1 text-xs text-[#6B7A74]">
                    Ask your gym trainer or owner to assign a nutrition plan to your profile.
                  </p>
                </div>
              ) : (
                (() => {
                  const activeDiet = dietsData.assignments[0]!;
                  const plan = activeDiet.dietPlan;
                  return (
                    <>
                      <div className="rounded-2xl border border-[#E4EAE5] bg-white p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#075B55]">
                              {plan.preference} • {plan.goal}
                            </p>
                            <h2 className="text-lg font-extrabold text-[#202C2B]">{plan.name}</h2>
                            {activeDiet.trainerName && (
                              <p className="text-xs text-[#6B7A74]">Assigned by {activeDiet.trainerName}</p>
                            )}
                          </div>
                          <StatusPill label={activeDiet.status} tone="success" />
                        </div>

                        {plan.description && (
                          <p className="text-xs text-[#51605A]">{plan.description}</p>
                        )}

                        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                          <div className="rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] p-3 text-center">
                            <p className="text-[10px] font-bold uppercase text-[#6B7A74]">Daily Calories</p>
                            <p className="mt-1 text-base font-extrabold text-[#075B55]">{plan.calories} kcal</p>
                          </div>
                          <div className="rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] p-3 text-center">
                            <p className="text-[10px] font-bold uppercase text-[#6B7A74]">Protein</p>
                            <p className="mt-1 text-base font-extrabold text-[#202C2B]">{plan.proteinGrams}g</p>
                          </div>
                          <div className="rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] p-3 text-center">
                            <p className="text-[10px] font-bold uppercase text-[#6B7A74]">Carbs</p>
                            <p className="mt-1 text-base font-extrabold text-[#202C2B]">{plan.carbsGrams}g</p>
                          </div>
                          <div className="rounded-xl border border-[#E4EAE5] bg-[#F8FAF7] p-3 text-center">
                            <p className="text-[10px] font-bold uppercase text-[#6B7A74]">Fats</p>
                            <p className="mt-1 text-base font-extrabold text-[#202C2B]">{plan.fatsGrams}g</p>
                          </div>
                        </div>

                        {(activeDiet.notes || plan.instructions) && (
                          <div className="rounded-xl border border-[#CBE0D6] bg-[#EEF6F2] p-3 text-xs text-[#075B55]">
                            <p className="font-bold">Trainer Notes</p>
                            <p className="mt-0.5">{activeDiet.notes || plan.instructions}</p>
                          </div>
                        )}
                      </div>

                      <div className="space-y-3 rounded-2xl border border-[#E4EAE5] bg-white p-5">
                        <h3 className="text-sm font-bold text-[#202C2B]">Daily Meal Schedule</h3>
                        {plan.meals.length === 0 ? (
                          <p className="text-xs text-[#84918D]">No meal slots configured yet.</p>
                        ) : (
                          <div className="space-y-2.5">
                            {plan.meals.map((meal) => {
                              const mealCalories = meal.foodItems.reduce((sum, fi) => sum + fi.calories, 0);
                              return (
                                <div
                                  key={meal.id}
                                  className="rounded-xl border border-[#E4EAE5] bg-[#FAFBF7] p-3.5 space-y-2"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div>
                                      <p className="text-sm font-bold text-[#202C2B]">{meal.mealName}</p>
                                      {meal.mealTiming && (
                                        <p className="text-[11px] text-[#6B7A74]">{meal.mealTiming}</p>
                                      )}
                                    </div>
                                    {mealCalories > 0 && (
                                      <span className="rounded-full bg-[#E8F3EF] px-2.5 py-0.5 text-[11px] font-bold text-[#075B55]">
                                        ~{mealCalories} kcal
                                      </span>
                                    )}
                                  </div>

                                  {meal.foodItems.length > 0 && (
                                    <div className="space-y-1">
                                      {meal.foodItems.map((fi) => (
                                        <div
                                          key={fi.id}
                                          className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#202C2B]"
                                        >
                                          <span>
                                            {fi.foodName}{" "}
                                            <span className="text-[#6B7A74]">({fi.portionSize})</span>
                                          </span>
                                          <span className="text-[11px] text-[#6B7A74]">
                                            P {fi.proteinGrams}g • C {fi.carbsGrams}g • F {fi.fatsGrams}g
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}

                                  {meal.notes && (
                                    <p className="text-[11px] text-[#6B7A74]">{meal.notes}</p>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {plan.disclaimer && (
                        <p className="px-1 text-[11px] text-[#84918D]">{plan.disclaimer}</p>
                      )}
                    </>
                  );
                })()
              )}
            </div>
          )}

          {/* 3. MY MEMBERSHIP */}
          {activeNav === "membership" && (
            <div className="space-y-4 rounded-2xl border border-[#E4EAE5] bg-white p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold">My Membership</h2>
                <StatusPill label={mStatus} tone={statusTone} />
              </div>
              {data.currentMembership ? (
                <div className="grid gap-4 text-sm sm:grid-cols-3">
                  <div><p className="text-xs text-[#84918D]">Current Plan</p><p className="font-semibold">{data.currentMembership.planName}</p></div>
                  <div><p className="text-xs text-[#84918D]">Plan Amount</p><p className="font-semibold">{formatINR(data.currentMembership.finalAmountInr)}</p></div>
                  <div><p className="text-xs text-[#84918D]">Start Date</p><p className="font-medium">{formatDate(data.currentMembership.startDate)}</p></div>
                  <div><p className="text-xs text-[#84918D]">Expiry Date</p><p className="font-medium">{formatDate(data.currentMembership.endDate)}</p></div>
                  <div><p className="text-xs text-[#84918D]">Remaining Days</p><p className="font-bold text-[#075B55]">{data.currentMembership.remainingDays} days</p></div>
                  <div><p className="text-xs text-[#84918D]">Payment Status</p><p className="font-medium">{data.currentMembership.paymentStatus}</p></div>
                </div>
              ) : (
                <p className="text-xs text-[#84918D]">No active membership plan found.</p>
              )}
              <button
                type="button"
                disabled={creatingWa || !data.paymentsSummary.whatsappPaymentAvailable}
                onClick={() => void handleStartWhatsAppPayment(data.currentMembership?.id)}
                className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#075B55] px-4 text-xs font-semibold text-white hover:bg-[#0B7168] disabled:opacity-50"
              >
                <MessageSquareText className="h-4 w-4" />
                Pay / Renew Through WhatsApp
              </button>
            </div>
          )}

          {/* 4. PAYMENT HISTORY */}
          {activeNav === "payments" && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-4">
                  <p className="text-xs text-[#84918D]">Total Membership Amount</p>
                  <p className="mt-1 text-lg font-bold">{formatINR(data.paymentsSummary.totalAmountInr)}</p>
                </div>
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-4">
                  <p className="text-xs text-[#84918D]">Amount Paid</p>
                  <p className="mt-1 text-lg font-bold text-emerald-700">
                    {formatINR(data.paymentsSummary.amountPaidInr)}
                  </p>
                </div>
                <div className="rounded-2xl border border-[#E4EAE5] bg-white p-4">
                  <p className="text-xs text-[#84918D]">Pending Balance</p>
                  <p className="mt-1 text-lg font-bold text-amber-700">
                    {formatINR(data.paymentsSummary.pendingAmountInr)}
                  </p>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-[#E4EAE5] bg-white p-5">
                <h3 className="text-sm font-bold">Payment History &amp; Receipts</h3>
                {data.recentPayments.length === 0 ? (
                  <p className="text-xs text-[#84918D]">No payments recorded yet.</p>
                ) : (
                  data.recentPayments.map((p) => (
                    <div
                      key={p.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2EA] py-3 text-xs last:border-0"
                    >
                      <div>
                        <p className="font-semibold">
                          {p.receiptNo} — {formatINR(p.amountInr)}
                        </p>
                        <p className="text-[#84918D]">
                          {p.method} · {formatDate(p.paidAt)}{" "}
                          {p.referenceId ? `· Txn: ${p.referenceId}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <StatusPill label={p.status} tone="success" />
                        <button
                          type="button"
                          onClick={() => void handlePrintReceipt(p.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4EAE5] px-2.5 text-xs font-semibold hover:bg-[#EEF2EA]"
                        >
                          <Printer className="h-3.5 w-3.5 text-[#075B55]" />
                          Invoice / Receipt
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 5. ATTENDANCE */}
          {activeNav === "attendance" && (
            <div className="space-y-4 rounded-2xl border border-[#E4EAE5] bg-white p-5">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold">Attendance</h2>
                  <p className="text-xs text-[#84918D]">
                    Total Visits: <strong>{data.attendance.totalVisits}</strong> · Last Visited:{" "}
                    <strong>{formatDate(data.attendance.lastVisitedAt)}</strong> · Active Days (90d):{" "}
                    <strong>{attendanceDays.length}</strong>
                  </p>
                </div>
                <CheckCircle2 className="h-5 w-5 text-[#075B55]" />
              </div>
              <div className="divide-y divide-[#EEF2EA]">
                {data.attendance.recentCheckIns.length === 0 ? (
                  <p className="py-4 text-xs text-[#84918D]">No attendance check-ins recorded yet.</p>
                ) : (
                  data.attendance.recentCheckIns.map((a) => (
                    <div key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                      <span>{new Date(a.checkInAt).toLocaleString("en-IN")}</span>
                      <StatusPill label={a.method} tone="neutral" />
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 6. MEMBERSHIP HISTORY & EXPIRED */}
          {activeNav === "history" && (
            <div className="space-y-4">
              <div className="space-y-2 rounded-2xl border border-[#E4EAE5] bg-white p-5">
                <h2 className="text-sm font-bold">Expired Memberships</h2>
                {data.expiredMemberships.length === 0 ? (
                  <p className="text-xs text-[#84918D]">No expired memberships.</p>
                ) : (
                  data.expiredMemberships.map((m) => (
                    <div
                      key={m.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2EA] py-2.5 text-xs last:border-0"
                    >
                      <div>
                        <p className="font-semibold">
                          {m.planName} ({formatINR(m.originalAmountInr)})
                        </p>
                        <p className="text-[#84918D]">
                          {formatDate(m.startDate)} → {formatDate(m.endDate)} · {m.paymentStatus}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={creatingWa || !data.paymentsSummary.whatsappPaymentAvailable}
                        onClick={() => void handleStartWhatsAppPayment(m.id)}
                        className="inline-flex h-8 items-center rounded-lg border border-[#075B55] px-3 text-xs font-semibold text-[#075B55] hover:bg-[#E8F3EF]"
                      >
                        Renew
                      </button>
                    </div>
                  ))
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-[#E4EAE5] bg-white p-5">
                <h2 className="text-sm font-bold">All Previous &amp; Current Plans</h2>
                {data.membershipHistory.map((m) => (
                  <div
                    key={m.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2EA] py-2.5 text-xs last:border-0"
                  >
                    <div>
                      <p className="font-semibold">{m.planName}</p>
                      <p className="text-[#84918D]">
                        {formatDate(m.startDate)} → {formatDate(m.endDate)} · {formatINR(m.finalAmountInr)}
                      </p>
                    </div>
                    <StatusPill
                      label={m.displayStatus}
                      tone={m.displayStatus === "Active" ? "success" : m.displayStatus === "Expired" ? "danger" : "warning"}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating Mobile Dock */}
      <nav className="fixed inset-x-2.5 bottom-2.5 z-30 flex items-center justify-around rounded-2xl border border-[#DCE5DF] bg-white/95 px-1 py-1.5 pb-[calc(0.375rem+env(safe-area-inset-bottom))] shadow-[0_12px_32px_rgba(7,91,85,0.14)] backdrop-blur-md lg:hidden">
        {NAV_ITEMS.filter((i) => MOBILE_BAR_KEYS.includes(i.key)).map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveNav(item.key)}
              className={`flex min-h-11 min-w-[52px] flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1 text-[10px] font-bold transition ${
                active ? "bg-[#075B55] text-white shadow-xs" : "text-[#6C7B75] hover:text-[#182321]"
              }`}
            >
              <Icon className="h-4 w-4" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      {exerciseModal && (
        <ExerciseDetailModal
          exercises={exerciseModal.exercises}
          initialIndex={exerciseModal.index}
          savingProgress={savingWorkoutProgress}
          onToggleComplete={(item, sets, reps) =>
            handleToggleExerciseProgress(exerciseModal.planId, exerciseModal.dayId, item, sets, reps)
          }
          onClose={() => setExerciseModal(null)}
        />
      )}
    </div>
  );
}
