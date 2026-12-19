"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  CreditCard,
  Dumbbell,
  ExternalLink,
  HelpCircle,
  History,
  LayoutDashboard,
  LogOut,
  MessageSquareText,
  Phone,
  Printer,
  User,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatDate, formatINR } from "@/lib/format";
import {
  MemberDashboardData,
  memberPortalService,
  WhatsAppPaymentRequestResult,
} from "@/services/member-portal.service";

type NavKey =
  | "dashboard"
  | "profile"
  | "membership"
  | "payments"
  | "attendance"
  | "history"
  | "help";

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: React.ElementType }> = [
  { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { key: "profile", label: "My Profile", icon: User },
  { key: "membership", label: "My Membership", icon: CreditCard },
  { key: "payments", label: "Payment History", icon: MessageSquareText },
  { key: "attendance", label: "Attendance", icon: Calendar },
  { key: "history", label: "Membership History", icon: History },
  { key: "help", label: "Help & Support", icon: HelpCircle },
];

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
  const [waModal, setWaModal] = useState<WhatsAppPaymentRequestResult | null>(null);
  const [creatingWa, setCreatingWa] = useState(false);

  async function handleStartWhatsAppPayment(membershipId?: string) {
    setCreatingWa(true);
    try {
      const res = await memberPortalService.createWhatsAppPaymentRequest(membershipId);
      setWaModal(res);
      toast.success(`Payment request ${res.referenceNo} created (Pending verification).`);
      await onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not create WhatsApp payment request");
    } finally {
      setCreatingWa(false);
    }
  }

  async function handlePrintReceipt(paymentId: string) {
    try {
      const r = (await memberPortalService.getReceipt(paymentId)) as {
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
      toast.error(err instanceof Error ? err.message : "Failed to load receipt");
    }
  }

  const mStatus = data.currentMembership?.displayStatus ?? "Expired";
  const statusVariant =
    mStatus === "Active"
      ? "success"
      : mStatus === "Expired"
        ? "danger"
        : mStatus === "Frozen"
          ? "neutral"
          : "warning";

  return (
    <div className="min-h-screen bg-[#F4F5E9] text-[#202C2B]">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-[#064943] bg-[#075B55] text-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-white/15">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight">{data.profile.gymName}</p>
              <p className="text-[11px] text-[#A8D5C8]">{data.profile.branchName}</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="text-white hover:bg-white/10"
            onClick={() => void onLogout()}
          >
            <LogOut className="mr-1.5 h-4 w-4" />
            Logout
          </Button>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-5 space-y-5">
        {/* Horizontal scrollable mobile-first navigation */}
        <nav className="flex gap-1.5 overflow-x-auto pb-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeNav === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveNav(item.key)}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium transition cursor-pointer ${
                  active
                    ? "bg-[#075B55] text-white shadow-sm"
                    : "bg-white text-[#202C2B] border border-[#E4EAE5] hover:bg-[#E8F3EF]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </button>
            );
          })}
        </nav>

        {/* Payment Action Alert Banner */}
        {data.paymentsSummary.needsPaymentAction && (
          <Card className="border-amber-200 bg-amber-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-semibold text-amber-900">
                    {data.paymentsSummary.pendingAmountInr > 0
                      ? `Pending Balance: ${formatINR(data.paymentsSummary.pendingAmountInr)}`
                      : mStatus === "Expired"
                        ? "Your membership has expired"
                        : "Your membership is expiring soon"}
                  </p>
                  <p className="text-amber-800">
                    Tap below to send your payment request directly to {data.profile.gymName} on WhatsApp. Payments remain Pending until verified by the gym.
                  </p>
                </div>
              </div>
              <Button
                size="sm"
                className="bg-[#075B55] text-white hover:bg-[#0B7168]"
                disabled={creatingWa || !data.paymentsSummary.whatsappPaymentAvailable}
                onClick={() => void handleStartWhatsAppPayment(data.currentMembership?.id)}
              >
                <MessageSquareText className="mr-1.5 h-4 w-4" />
                {data.paymentsSummary.pendingAmountInr > 0 ? "Pay Now" : "Renew Membership"}
              </Button>
            </div>
          </Card>
        )}

        {/* WhatsApp Payment Preview Modal Card */}
        {waModal && (
          <Card className="border-[#075B55] bg-white p-5 space-y-3 shadow-md">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-[#075B55]">
                WhatsApp Payment Request Created ({waModal.referenceNo})
              </h3>
              <Badge variant="warning">Pending Verification</Badge>
            </div>
            <p className="text-xs text-[#84918D]">{waModal.notice}</p>
            <pre className="whitespace-pre-wrap rounded-xl bg-[#F4F5E9] p-3 text-xs text-[#202C2B] border border-[#E4EAE5]">
              {waModal.messagePreview}
            </pre>
            <div className="flex flex-wrap gap-2">
              <a
                href={waModal.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center justify-center rounded-md bg-[#075B55] px-4 text-xs font-semibold text-white hover:bg-[#0B7168]"
              >
                <ExternalLink className="mr-1.5 h-4 w-4" />
                Pay Through WhatsApp ({waModal.whatsappNumber})
              </a>
              <Button variant="outline" size="sm" onClick={() => setWaModal(null)}>
                Close
              </Button>
            </div>
          </Card>
        )}

        {/* DASHBOARD VIEW */}
        {activeNav === "dashboard" && (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <Card className="border-[#E4EAE5] bg-white p-4">
                <p className="text-xs text-[#84918D]">Member Profile</p>
                <p className="mt-1 text-base font-bold">{data.profile.fullName}</p>
                <p className="text-xs text-[#84918D]">
                  ID: <span className="font-mono font-medium">{data.profile.memberCode}</span> · {data.profile.branchName}
                </p>
              </Card>
              <Card className="border-[#E4EAE5] bg-white p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs text-[#84918D]">Current Membership</p>
                  <Badge variant={statusVariant}>{mStatus}</Badge>
                </div>
                <p className="mt-1 text-base font-bold">
                  {data.currentMembership?.planName ?? "No Active Plan"}
                </p>
                <p className="text-xs text-[#84918D]">
                  {data.currentMembership
                    ? `${data.currentMembership.remainingDays} days remaining · Ends ${formatDate(data.currentMembership.endDate)}`
                    : "Renew to continue gym access"}
                </p>
              </Card>
              <Card className="border-[#E4EAE5] bg-white p-4">
                <p className="text-xs text-[#84918D]">Pending Amount</p>
                <p className="mt-1 text-xl font-bold text-[#075B55]">
                  {formatINR(data.paymentsSummary.pendingAmountInr)}
                </p>
                <p className="text-xs text-[#84918D]">
                  Paid: {formatINR(data.paymentsSummary.amountPaidInr)} · Visits: {data.attendance.totalVisits}
                </p>
              </Card>
            </div>

            {data.pendingPaymentRequests.length > 0 && (
              <Card className="border-[#E4EAE5] bg-white p-4 space-y-2">
                <h3 className="text-sm font-semibold">Your Pending WhatsApp Payment Requests</h3>
                {data.pendingPaymentRequests.map((req) => (
                  <div key={req.id} className="flex items-center justify-between rounded-lg bg-[#EEF2EA] px-3 py-2 text-xs">
                    <span>
                      <span className="font-mono font-semibold">{req.referenceNo}</span> · {req.planName || "Membership"} · {formatINR(req.amountInr)}
                    </span>
                    <Badge variant="warning">{req.status}</Badge>
                  </div>
                ))}
              </Card>
            )}
          </div>
        )}

        {/* PROFILE VIEW */}
        {activeNav === "profile" && (
          <Card className="border-[#E4EAE5] bg-white">
            <CardHeader>
              <CardTitle className="text-base">My Profile</CardTitle>
              <CardDescription>Verified details from {data.profile.branchName}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
              <div><p className="text-xs text-[#84918D]">Full Name</p><p className="font-medium">{data.profile.fullName}</p></div>
              <div><p className="text-xs text-[#84918D]">Member ID</p><p className="font-mono font-medium">{data.profile.memberCode}</p></div>
              <div><p className="text-xs text-[#84918D]">Mobile Number</p><p className="font-medium">{data.profile.phone}</p></div>
              <div><p className="text-xs text-[#84918D]">Email</p><p className="font-medium">{data.profile.email || "—"}</p></div>
              <div><p className="text-xs text-[#84918D]">Gym &amp; Branch</p><p className="font-medium">{data.profile.gymName} — {data.profile.branchName}</p></div>
              <div><p className="text-xs text-[#84918D]">Joined On</p><p className="font-medium">{formatDate(data.profile.joinDate)}</p></div>
              <div><p className="text-xs text-[#84918D]">Account Status</p><Badge variant="success">{data.profile.status}</Badge></div>
            </CardContent>
          </Card>
        )}

        {/* MEMBERSHIP VIEW */}
        {activeNav === "membership" && (
          <Card className="border-[#E4EAE5] bg-white">
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">Current Membership Plan</CardTitle>
                <Badge variant={statusVariant}>{mStatus}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {data.currentMembership ? (
                <div className="grid gap-3 sm:grid-cols-3">
                  <div><p className="text-xs text-[#84918D]">Plan</p><p className="font-semibold">{data.currentMembership.planName}</p></div>
                  <div><p className="text-xs text-[#84918D]">Start Date</p><p className="font-medium">{formatDate(data.currentMembership.startDate)}</p></div>
                  <div><p className="text-xs text-[#84918D]">Expiry Date</p><p className="font-medium">{formatDate(data.currentMembership.endDate)}</p></div>
                  <div><p className="text-xs text-[#84918D]">Total Duration</p><p className="font-medium">{data.currentMembership.totalDurationDays} days</p></div>
                  <div><p className="text-xs text-[#84918D]">Remaining Days</p><p className="font-bold text-[#075B55]">{data.currentMembership.remainingDays} days</p></div>
                  <div><p className="text-xs text-[#84918D]">Amount</p><p className="font-medium">{formatINR(data.currentMembership.finalAmountInr)}</p></div>
                </div>
              ) : (
                <p className="text-xs text-[#84918D]">No active membership found.</p>
              )}
              <Button
                className="bg-[#075B55] text-white hover:bg-[#0B7168]"
                disabled={creatingWa || !data.paymentsSummary.whatsappPaymentAvailable}
                onClick={() => void handleStartWhatsAppPayment(data.currentMembership?.id)}
              >
                <MessageSquareText className="mr-1.5 h-4 w-4" />
                Pay / Renew Through WhatsApp
              </Button>
            </CardContent>
          </Card>
        )}

        {/* PAYMENTS VIEW */}
        {activeNav === "payments" && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <Card className="border-[#E4EAE5] bg-white p-4">
                <p className="text-xs text-[#84918D]">Total Membership Amount</p>
                <p className="mt-1 text-lg font-bold">{formatINR(data.paymentsSummary.totalAmountInr)}</p>
              </Card>
              <Card className="border-[#E4EAE5] bg-white p-4">
                <p className="text-xs text-[#84918D]">Amount Paid</p>
                <p className="mt-1 text-lg font-bold text-emerald-700">{formatINR(data.paymentsSummary.amountPaidInr)}</p>
              </Card>
              <Card className="border-[#E4EAE5] bg-white p-4">
                <p className="text-xs text-[#84918D]">Pending Amount</p>
                <p className="mt-1 text-lg font-bold text-amber-700">{formatINR(data.paymentsSummary.pendingAmountInr)}</p>
              </Card>
            </div>

            <Card className="border-[#E4EAE5] bg-white p-4 space-y-2">
              <h3 className="text-sm font-semibold">Payment History &amp; Receipts</h3>
              {data.recentPayments.length === 0 ? (
                <p className="text-xs text-[#84918D]">No payments recorded yet.</p>
              ) : (
                data.recentPayments.map((p) => (
                  <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2EA] py-2.5 text-xs last:border-0">
                    <div>
                      <p className="font-semibold">
                        {p.receiptNo} — {formatINR(p.amountInr)}
                      </p>
                      <p className="text-[#84918D]">
                        {p.method} · {formatDate(p.paidAt)} {p.referenceId ? `· Ref: ${p.referenceId}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="success">{p.status}</Badge>
                      <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => void handlePrintReceipt(p.id)}>
                        <Printer className="mr-1 h-3 w-3" />
                        Receipt
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </Card>
          </div>
        )}

        {/* ATTENDANCE VIEW */}
        {activeNav === "attendance" && (
          <Card className="border-[#E4EAE5] bg-white p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold">Attendance History</h3>
                <p className="text-xs text-[#84918D]">
                  Total Visits: <strong>{data.attendance.totalVisits}</strong> · Last Visited:{" "}
                  <strong>{data.attendance.lastVisitedAt ? formatDate(data.attendance.lastVisitedAt) : "Never"}</strong>
                </p>
              </div>
              <CheckCircle2 className="h-5 w-5 text-[#075B55]" />
            </div>
            <div className="divide-y divide-[#EEF2EA]">
              {data.attendance.recentCheckIns.length === 0 ? (
                <p className="py-4 text-xs text-[#84918D]">No check-ins recorded yet.</p>
              ) : (
                data.attendance.recentCheckIns.map((a) => (
                  <div key={a.id} className="flex items-center justify-between py-2.5 text-xs">
                    <span>{new Date(a.checkInAt).toLocaleString("en-IN")}</span>
                    <Badge variant="neutral">{a.method}</Badge>
                  </div>
                ))
              )}
            </div>
          </Card>
        )}

        {/* MEMBERSHIP HISTORY & EXPIRED VIEW */}
        {activeNav === "history" && (
          <div className="space-y-4">
            <Card className="border-[#E4EAE5] bg-white p-5 space-y-2">
              <h3 className="text-sm font-semibold">Expired Memberships</h3>
              {data.expiredMemberships.length === 0 ? (
                <p className="text-xs text-[#84918D]">No expired memberships.</p>
              ) : (
                data.expiredMemberships.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EEF2EA] py-2.5 text-xs last:border-0">
                    <div>
                      <p className="font-semibold">{m.planName} ({formatINR(m.originalAmountInr)})</p>
                      <p className="text-[#84918D]">{formatDate(m.startDate)} → {formatDate(m.endDate)} · {m.paymentStatus}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs"
                      disabled={creatingWa || !data.paymentsSummary.whatsappPaymentAvailable}
                      onClick={() => void handleStartWhatsAppPayment(m.id)}
                    >
                      Renew
                    </Button>
                  </div>
                ))
              )}
            </Card>
          </div>
        )}

        {/* HELP & SUPPORT VIEW */}
        {activeNav === "help" && (
          <Card className="border-[#E4EAE5] bg-white p-5 space-y-3 text-sm">
            <h3 className="font-semibold">Branch Help &amp; Support</h3>
            <p className="text-xs text-[#84918D]">{data.profile.branchAddress}</p>
            <p className="text-xs text-[#84918D]">Open Hours: {data.profile.branchOpenHours}</p>
            <a
              href={`tel:${data.profile.branchPhone}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#075B55] hover:underline"
            >
              <Phone className="h-3.5 w-3.5" />
              Call Branch Reception: {data.profile.branchPhone}
            </a>
          </Card>
        )}
      </div>
    </div>
  );
}
