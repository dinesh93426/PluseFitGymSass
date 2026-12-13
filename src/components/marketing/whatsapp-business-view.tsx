"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileCheck2,
  MessageSquareText,
  Phone,
  Send,
  ShieldCheck,
  Webhook,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useGymStore } from "@/store/useGymStore";
import { toast } from "sonner";

export function WhatsAppBusinessView() {
  const commSettings = useGymStore((s) => s.commSettings);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const waLogs = useGymStore((s) => s.waLogs);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [testName, setTestName] = useState("Aarav Sharma");
  const [testPhone, setTestPhone] = useState("+91 98451 22310");
  const [testBody, setTestBody] = useState(
    "Hi Aarav Sharma, your Annual Elite membership at IronPeak Fitness is active! Need help? Call +91 22 4890 7700."
  );

  const stats = useMemo(() => {
    const approved = waTemplates.filter((t) => t.status === "Approved").length;
    const pending = waTemplates.filter((t) => t.status === "Pending Review").length;
    const read = waLogs.filter((l) => l.status === "Read").length;
    const delivered = waLogs.filter((l) => l.status === "Delivered" || l.status === "Read").length;
    const failed = waLogs.filter((l) => l.status === "Failed").length;
    return { approved, pending, read, delivered, failed };
  }, [waTemplates, waLogs]);

  const usagePct = Math.min(100, Math.round((commSettings.monthlyUsed / commSettings.monthlyQuota) * 100));

  const handleSimulatedSend = (e: React.FormEvent) => {
    e.preventDefault();
    sendQuickWhatsApp(testName, testPhone, testBody, "WhatsApp Business Sandbox Test", "WhatsApp");
    toast.success(`Simulated WhatsApp test message logged for ${testName}`);
  };

  return (
    <div className="space-y-6">
      {/* Sandbox Notice */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-4">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#EA580C]" />
          <div className="text-xs text-[#075B55]">
            <p className="text-sm font-semibold text-[#7C2D12]">
              Simulated WhatsApp Business Cloud Interface (Frontend Demo)
            </p>
            <p className="mt-1">
              No live Meta WABA or WhatsApp Business phone number is connected yet. All metrics, template statuses, and test sends are simulated locally for workflow validation.
            </p>
          </div>
        </div>
        <Badge variant="warning">Demo Account Mode</Badge>
      </div>

      {/* Account Overview Cards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-start justify-between gap-2">
            <div>
              <CardTitle className="text-base">WhatsApp Business Account Overview (Demo)</CardTitle>
              <CardDescription>Sample connected sender profile & monthly conversation quota</CardDescription>
            </div>
            <Badge variant="info">Demo Connected</Badge>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Account Display Name</p>
                <p className="mt-1 text-sm font-semibold text-[#202C2B]">{commSettings.whatsappDisplayName}</p>
                <p className="mt-0.5 text-xs text-[#84918D]">{commSettings.businessProfileName}</p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
                <p className="text-[11px] font-medium uppercase tracking-wider text-[#84918D]">Business Phone Number (Sample)</p>
                <p className="mt-1 flex items-center gap-1.5 font-mono text-sm font-semibold text-[#202C2B]">
                  <Phone className="h-3.5 w-3.5 text-[#075B55]" />
                  {commSettings.whatsappPhoneNumber}
                </p>
                <p className="mt-0.5 text-xs text-[#84918D]">Quality Rating: {commSettings.whatsappQualityRating} (Demo)</p>
              </div>
            </div>

            <div className="space-y-2 rounded-lg border border-[#E4EAE5] p-4">
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#202C2B]">Monthly Conversation Usage (Demo Quota)</span>
                <span className="font-semibold tabular-nums text-[#202C2B]">
                  {commSettings.monthlyUsed.toLocaleString("en-IN")} / {commSettings.monthlyQuota.toLocaleString("en-IN")} ({usagePct}%)
                </span>
              </div>
              <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#EEF2EA]">
                <div className="h-full rounded-full bg-[#075B55]" style={{ width: `${usagePct}%` }} />
              </div>
              <p className="text-[11px] text-[#84918D]">{commSettings.whatsappMessagingTier}</p>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-lg border border-[#E4EAE5] p-3 text-center">
                <p className="text-[11px] text-[#84918D]">Delivered Logs</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#202C2B]">{stats.delivered}</p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] p-3 text-center">
                <p className="text-[11px] text-[#84918D]">Read Receipts</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#27845C]">{stats.read}</p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] p-3 text-center">
                <p className="text-[11px] text-[#84918D]">Approved Templates</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#202C2B]">{stats.approved}</p>
              </div>
              <div className="rounded-lg border border-[#E4EAE5] p-3 text-center">
                <p className="text-[11px] text-[#84918D]">Pending Review</p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#D4A72C]">{stats.pending}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Simulated Test Sender */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Sandbox Message Tester</CardTitle>
            <CardDescription>Simulate a WhatsApp dispatch to Delivery History</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSimulatedSend} className="space-y-3">
              <div className="space-y-1">
                <Label>Recipient Name</Label>
                <Input value={testName} onChange={(e) => setTestName(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>WhatsApp Number</Label>
                <Input value={testPhone} onChange={(e) => setTestPhone(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>Message Preview</Label>
                <Textarea rows={4} value={testBody} onChange={(e) => setTestBody(e.target.value)} required />
              </div>
              <Button type="submit" className="w-full">
                <Send className="h-4 w-4" />
                Simulate WhatsApp Dispatch
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Future Integration Requirements Screen */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Production WhatsApp Cloud API Setup Requirements</CardTitle>
          <CardDescription>
            Architecture checklist required when connecting a real Meta / BSP account via backend
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-[#E4EAE5] p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
                <ShieldCheck className="h-4 w-4 text-[#075B55]" />
                1. Meta Business Verification
              </div>
              <p className="text-xs text-[#84918D]">
                Verify GST certificate / incorporation docs in Meta Business Manager and link a dedicated SIM number without an active WhatsApp app.
              </p>
              <Badge variant="neutral">Pending Backend</Badge>
            </div>
            <div className="rounded-lg border border-[#E4EAE5] p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
                <FileCheck2 className="h-4 w-4 text-[#075B55]" />
                2. Template Approval Sync
              </div>
              <p className="text-xs text-[#84918D]">
                Submit Utility & Marketing templates for Meta approval (and TRAI DLT registration for fallback SMS in India).
              </p>
              <Badge variant="neutral">Pending Backend</Badge>
            </div>
            <div className="rounded-lg border border-[#E4EAE5] p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
                <Webhook className="h-4 w-4 text-[#075B55]" />
                3. Delivery Webhooks
              </div>
              <p className="text-xs text-[#84918D]">
                Configure HTTPS webhook endpoints for real-time <code>sent</code>, <code>delivered</code>, <code>read</code>, <code>failed</code>, and inbound <code>STOP</code> opt-out callbacks.
              </p>
              <Badge variant="neutral">Pending Backend</Badge>
            </div>
            <div className="rounded-lg border border-[#E4EAE5] p-4 space-y-2">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#202C2B]">
                <Clock className="h-4 w-4 text-[#075B55]" />
                4. Job Queue & Consent Guard
              </div>
              <p className="text-xs text-[#84918D]">
                Run scheduled cron workers with per-member rate limits, quiet hours enforcement, and consent/opt-out verification before sending.
              </p>
              <Badge variant="neutral">Pending Backend</Badge>
            </div>
          </div>

          <div className="mt-4 flex items-center gap-2 rounded-lg bg-[#EEF2EA] px-3.5 py-2.5 text-xs text-[#202C2B]">
            <CheckCircle2 className="h-4 w-4 text-[#27845C] shrink-0" />
            <span>
              Templates, workflows, and opt-out rules configured in this prototype will map directly to backend payloads once your Meta Cloud API or BSP (Interakt / Gupshup / Twilio) credentials are added.
            </span>
            <MessageSquareText className="ml-auto hidden h-4 w-4 text-[#A3ADA8] sm:block" />
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
