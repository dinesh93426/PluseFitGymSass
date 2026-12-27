"use client";

import React, { FormEvent, useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Coins,
  LoaderCircle,
  MessageSquareText,
  PauseCircle,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  CentralizedScheduleItem,
  CentralizedWhatsAppOverview,
  whatsappService,
} from "@/services/whatsapp.service";
import { useAuthStore } from "@/store/useAuthStore";
import { toast } from "sonner";

export function WhatsAppBusinessView() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const [overview, setOverview] = useState<CentralizedWhatsAppOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [syncingTemplates, setSyncingTemplates] = useState(false);

  // Optional test delivery check (uses VYQORA managed sender; never exposes tokens)
  const [testRecipient, setTestRecipient] = useState("");
  const [testTemplateName, setTestTemplateName] = useState("hello_world");
  const [testLang, setTestLang] = useState("en_US");
  const [sendingTest, setSendingTest] = useState(false);
  const [testResult, setTestResult] = useState<{
    metaMessageId: string;
    status: string;
    senderDisplayName?: string;
  } | null>(null);

  const loadOverview = useCallback(async () => {
    if (!isAuthenticated) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const data = await whatsappService.getCentralizedOverview();
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Could not load VYQORA WhatsApp automation status."
      );
    } finally {
      setLoading(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleToggleSchedule = async (
    scheduleKey: CentralizedScheduleItem["scheduleKey"] | "ALL",
    enabled: boolean
  ) => {
    setTogglingKey(scheduleKey);
    try {
      const res = await whatsappService.toggleCentralizedSchedule({ scheduleKey, enabled });
      if (res.blocked.length > 0 && res.updated.length === 0) {
        toast.warning(res.blocked[0]?.reason ?? "Template is awaiting Meta approval.");
      } else if (res.blocked.length > 0) {
        toast.warning(
          `Updated ${res.updated.length} schedule(s). ${res.blocked.length} paused pending Meta template approval.`
        );
      } else {
        toast.success(
          scheduleKey === "ALL"
            ? `WhatsApp automation ${enabled ? "enabled" : "paused"}`
            : `Updated schedule successfully`
        );
      }
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update automation schedule");
    } finally {
      setTogglingKey(null);
    }
  };

  const handleSyncTemplates = async () => {
    setSyncingTemplates(true);
    try {
      const res = await whatsappService.syncTemplates();
      toast.success(`Synced ${(res as { syncedCount?: number }).syncedCount ?? 0} approved template(s)`);
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Template synchronization failed");
    } finally {
      setSyncingTemplates(false);
    }
  };

  const handleSendTest = async (e: FormEvent) => {
    e.preventDefault();
    if (!testRecipient.trim()) return;
    setSendingTest(true);
    setTestResult(null);
    try {
      const res = await whatsappService.sendTestMessage({
        recipientPhone: testRecipient.trim(),
        templateName: testTemplateName.trim() || "hello_world",
        languageCode: testLang.trim() || "en_US",
      });
      setTestResult({
        metaMessageId: res.metaMessageId,
        status: res.status,
        senderDisplayName: res.senderDisplayName ?? res.displayPhoneNumber,
      });
      toast.success("Test message sent via VYQORA WhatsApp service");
      await loadOverview();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send test WhatsApp message");
    } finally {
      setSendingTest(false);
    }
  };

  const service = overview?.service;
  const wallet = overview?.wallet;
  const schedules = overview?.schedules ?? [];
  const stats = overview?.stats;
  const recentMessages = overview?.recentMessages ?? [];
  const anyScheduleEnabled = schedules.some((s) => s.enabled);

  const isExhausted =
    service?.status === "EXHAUSTED" ||
    Boolean(wallet && (wallet.availableCredits <= 0 || wallet.autoPaused));
  const isAdminSuspended = Boolean(wallet?.adminSuspended);

  return (
    <div className="space-y-6">
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <span>{error}</span>
          <Button size="sm" variant="outline" onClick={() => void loadOverview()}>
            Retry
          </Button>
        </div>
      )}

      {/* Zero-credit exhaustion banner (Phase 5) */}
      {isExhausted && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-amber-900">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-sm">WhatsApp Automation Paused — Credits Exhausted</p>
            <p>
              {service?.exhaustedMessage ??
                "Your WhatsApp credits have been exhausted. Contact VYQORA Admin to recharge."}
            </p>
          </div>
        </div>
      )}

      {/* Super Admin suspension banner */}
      {isAdminSuspended && (
        <div className="flex items-start gap-3 rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-900">
          <PauseCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-600" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-sm">WhatsApp Automation Suspended by VYQORA Admin</p>
            <p>{wallet?.pauseReason ?? "Contact VYQORA Super Admin to reactivate messaging."}</p>
          </div>
        </div>
      )}

      {/* Credit & Status KPIs (Phase 3) */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="border-[#CFE2DA]">
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6B7A74]">Available Credits</p>
              <Coins className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#075B55] tabular-nums">
              {loading ? "…" : (wallet?.availableCredits ?? 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-[11px] text-[#84918D]">
              Utility: {wallet?.utilityCostCredits ?? 1} cr · Marketing: {wallet?.marketingCostCredits ?? 2} cr
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6B7A74]">Total Allocated Credits</p>
              <Sparkles className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#202C2B] tabular-nums">
              {loading ? "…" : (wallet?.totalAllocatedCredits ?? 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-[11px] text-[#84918D]">Allocated &amp; bonus credits from VYQORA</p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6B7A74]">Used Credits</p>
              <MessageSquareText className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-2xl font-bold text-[#202C2B] tabular-nums">
              {loading ? "…" : (wallet?.usedCredits ?? 0).toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-[11px] text-[#84918D]">
              {(stats?.delivered ?? 0)} delivered · {(stats?.failed ?? 0)} failed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#6B7A74]">Automation Status</p>
              <ShieldCheck className="h-4 w-4 text-[#075B55]" />
            </div>
            <div className="mt-2 flex items-center gap-2">
              {isAdminSuspended ? (
                <Badge variant="danger">Suspended</Badge>
              ) : isExhausted ? (
                <Badge variant="warning">Paused (0 Credits)</Badge>
              ) : !service?.connected ? (
                <Badge variant="neutral">Pending Platform Setup</Badge>
              ) : anyScheduleEnabled ? (
                <Badge variant="success">Active</Badge>
              ) : (
                <Badge variant="neutral">Paused by Owner</Badge>
              )}
            </div>
            <p className="mt-2 text-[11px] text-[#84918D]">
              Managed by {service?.managedBy ?? "VYQORA"} ({service?.senderDisplayName ?? "Official Sender"})
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Left: Centralized Sender Info + Reminder Schedule Controls */}
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2 text-base">
                  <CalendarClock className="h-5 w-5 text-[#075B55]" />
                  Automated Reminder Schedules
                </CardTitle>
                <CardDescription>
                  Messages are delivered through VYQORA&apos;s official Meta WhatsApp service and automatically include your gym name.
                </CardDescription>
              </div>

              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => void handleSyncTemplates()}
                  disabled={syncingTemplates || loading}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingTemplates ? "animate-spin" : ""}`} />
                  Sync Approved Templates
                </Button>
                <Button
                  size="sm"
                  variant={anyScheduleEnabled ? "outline" : "default"}
                  disabled={togglingKey === "ALL" || loading || isAdminSuspended}
                  onClick={() => void handleToggleSchedule("ALL", !anyScheduleEnabled)}
                >
                  {togglingKey === "ALL" ? (
                    <LoaderCircle className="h-3.5 w-3.5 animate-spin" />
                  ) : null}
                  {anyScheduleEnabled ? "Pause All" : "Enable All"}
                </Button>
              </div>
            </CardHeader>

            <CardContent className="space-y-3">
              {schedules.length === 0 ? (
                <p className="text-xs text-[#84918D]">
                  {loading ? "Loading automation schedules..." : "No centralized schedules found."}
                </p>
              ) : (
                schedules.map((sch) => (
                  <div
                    key={sch.scheduleKey}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] px-4 py-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-[#202C2B]">{sch.label}</p>
                        <Badge variant={sch.enabled ? "success" : "neutral"}>
                          {sch.enabled ? "Enabled" : "Disabled"}
                        </Badge>
                        <Badge
                          variant={sch.templateApprovalStatus === "APPROVED" ? "success" : "warning"}
                        >
                          Template: {sch.templateApprovalStatus}
                        </Badge>
                      </div>
                      <p className="text-xs text-[#6B7A74]">
                        {sch.templateName ? `Template: ${sch.templateName}` : "Template pending"} ·{" "}
                        {sch.executionCount} queued/sent
                        {sch.lastTriggeredAt
                          ? ` · Last run ${new Date(sch.lastTriggeredAt).toLocaleDateString("en-IN")}`
                          : ""}
                      </p>
                    </div>

                    <Switch
                      checked={sch.enabled}
                      disabled={togglingKey === sch.scheduleKey || isAdminSuspended}
                      onCheckedChange={(checked) =>
                        void handleToggleSchedule(sch.scheduleKey, checked)
                      }
                    />
                  </div>
                ))
              )}
            </CardContent>
          </Card>

          {/* Real Message Delivery History Table */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Recent WhatsApp Message History</CardTitle>
                <CardDescription>
                  Live tenant-isolated delivery log and credit deductions for your gym
                </CardDescription>
              </div>
              <Button size="sm" variant="ghost" onClick={() => void loadOverview()} disabled={loading}>
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {recentMessages.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#84918D]">
                  No WhatsApp messages have been sent for your gym yet.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E4EAE5] text-[#84918D]">
                        <th className="py-2 pr-3 font-medium">Member / Phone</th>
                        <th className="py-2 pr-3 font-medium">Template</th>
                        <th className="py-2 pr-3 font-medium">Status</th>
                        <th className="py-2 pr-3 font-medium">Credits</th>
                        <th className="py-2 font-medium">Time</th>
                      </tr>
                    </thead>
                    <tbody>
                      {recentMessages.map((msg) => {
                        const member = msg.member as { fullName?: string } | null | undefined;
                        const tpl = msg.template as { displayName?: string; name?: string } | null | undefined;
                        return (
                          <tr key={String(msg.id)} className="border-b border-[#EEF2EA] last:border-0">
                            <td className="py-2.5 pr-3">
                              <p className="font-medium text-[#202C2B]">
                                {member?.fullName ?? "Member"}
                              </p>
                              <p className="font-mono text-[11px] text-[#84918D]">
                                {String(msg.recipientPhone ?? "")}
                              </p>
                            </td>
                            <td className="py-2.5 pr-3 text-[#202C2B]">
                              {tpl?.displayName ?? String(msg.templateName ?? "Template")}
                            </td>
                            <td className="py-2.5 pr-3">
                              <StatusBadge status={String(msg.status ?? "QUEUED")} />
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums font-medium">
                              {Number(msg.creditsCharged ?? 0)} cr
                            </td>
                            <td className="py-2.5 text-[#84918D]">
                              {msg.createdAt
                                ? new Date(String(msg.createdAt)).toLocaleString("en-IN")
                                : "—"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Column: Centralized Service Info + Wallet Ledger + Test Trigger */}
        <div className="space-y-4">
          <Card className="border-[#CFE2DA] bg-[#F7FBF9]">
            <CardHeader className="pb-2">
              <div className="flex items-center justify-between">
                <CardTitle className="text-base">VYQORA Managed WhatsApp</CardTitle>
                <CheckCircle2 className="h-5 w-5 text-[#075B55]" />
              </div>
              <CardDescription>Zero Meta setup required for gym owners</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-[#202C2B]">
              <p>
                All membership reminders and birthday messages are dispatched centrally using{" "}
                <strong>{service?.senderDisplayName ?? "VYQORA Official WhatsApp"}</strong>.
              </p>
              <p className="text-[#6B7A74]">
                No Meta Developer account, webhook configuration, or API credentials are needed on
                your gym portal. Every message identifies your gym name cleanly in the template.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Wallet Transactions</CardTitle>
              <CardDescription>Allocations, bonuses, message debits &amp; refunds</CardDescription>
            </CardHeader>
            <CardContent>
              {wallet?.recentTransactions.length ? (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1 text-xs">
                  {wallet.recentTransactions.slice(0, 8).map((t) => {
                    const isCredit =
                      t.type === "TOPUP" || t.type === "ADJUSTMENT" || t.type === "REFUND";
                    return (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-lg bg-[#FAFBF9] px-2.5 py-2 text-[11px]"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="truncate font-medium text-[#202C2B]">{t.reason}</p>
                          <p className="text-[#84918D]">
                            {new Date(t.createdAt).toLocaleDateString("en-IN")} · Bal: {t.newBalance} cr
                          </p>
                        </div>
                        <span
                          className={`font-bold tabular-nums ${
                            isCredit ? "text-[#27845C]" : "text-[#D96C6C]"
                          }`}
                        >
                          {isCredit ? "+" : "-"}
                          {t.amountCredits}
                        </span>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-[#84918D]">No wallet transactions yet.</p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Send Test Template</CardTitle>
              <CardDescription>
                Verify live delivery via VYQORA&apos;s central Meta WhatsApp sender
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSendTest} className="space-y-3 text-xs">
                <div className="space-y-1">
                  <Label htmlFor="wa-test-phone">Recipient Mobile Number</Label>
                  <Input
                    id="wa-test-phone"
                    value={testRecipient}
                    onChange={(e) => setTestRecipient(e.target.value)}
                    placeholder="+9198XXXXXXXX"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="wa-test-tpl">Template</Label>
                    <Input
                      id="wa-test-tpl"
                      value={testTemplateName}
                      onChange={(e) => setTestTemplateName(e.target.value)}
                      placeholder="hello_world"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="wa-test-lang">Language</Label>
                    <Input
                      id="wa-test-lang"
                      value={testLang}
                      onChange={(e) => setTestLang(e.target.value)}
                      placeholder="en_US"
                    />
                  </div>
                </div>
                <Button
                  type="submit"
                  className="w-full"
                  disabled={sendingTest || loading || isAdminSuspended || !service?.connected}
                >
                  {sendingTest ? (
                    <LoaderCircle className="h-4 w-4 animate-spin" />
                  ) : (
                    <Send className="h-4 w-4" />
                  )}
                  {sendingTest ? "Sending via VYQORA..." : "Send Test Message"}
                </Button>
                {testResult && (
                  <div className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-2.5 text-[11px] text-[#075B55]">
                    <p className="font-bold">Accepted ({testResult.status})</p>
                    <p className="font-mono break-all">ID: {testResult.metaMessageId}</p>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
