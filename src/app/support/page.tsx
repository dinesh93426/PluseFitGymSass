"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { LifeBuoy, Bug, Shield, Download, Trash2, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { platformService, SupportTicketRecord } from "@/services/platform.service";
import { useAuthStore } from "@/store/useAuthStore";

const FAQS = [
  {
    q: "How do I import my existing gym members from Excel?",
    a: "Go to CSV Data Import, download the Members template, upload your CSV, run a dry-run preview to check duplicates/errors, and click Execute Import.",
  },
  {
    q: "How does WhatsApp reminder automation work?",
    a: "Connect your Meta WhatsApp Business Cloud API credentials in WhatsApp Automation, sync approved templates, and activate automated reminders for expiring memberships or due payments.",
  },
  {
    q: "Are online Razorpay payments enabled yet?",
    a: "Online payment gateway integration is marked PENDING until live Razorpay keys and webhook signatures are configured. Manual Cash, UPI, Card, and Bank Transfer receipts work in production.",
  },
  {
    q: "Can one gym see another gym's data?",
    a: "No. Every organization is strictly isolated by verified JWT organizationId, API tenant checks, and PostgreSQL Row-Level Security.",
  },
];

export default function SupportPage() {
  const org = useAuthStore((s) => s.organization);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [auditLogs, setAuditLogs] = useState<
    Array<{ id: string; action: string; targetType: string; createdAt: string }>
  >([]);
  const [category, setCategory] = useState<SupportTicketRecord["category"]>("SUPPORT");
  const [priority, setPriority] = useState<SupportTicketRecord["priority"]>("MEDIUM");
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [deleteReason, setDeleteReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function loadData() {
    try {
      const [t, a] = await Promise.all([
        platformService.getTickets(),
        platformService.getAuditLogs(1, 20).catch(() => ({ items: [] })),
      ]);
      setTickets(t);
      setAuditLogs(a.items);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    void Promise.resolve().then(loadData);
  }, []);

  async function handleSubmitTicket(e: React.FormEvent) {
    e.preventDefault();
    if (!subject.trim() || !description.trim()) {
      toast.error("Subject and description are required");
      return;
    }
    setSubmitting(true);
    try {
      await platformService.createTicket({
        category,
        priority,
        subject: subject.trim(),
        description: description.trim(),
        pageUrl: typeof window !== "undefined" ? window.location.pathname : undefined,
      });
      toast.success("Ticket submitted successfully");
      setSubject("");
      setDescription("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to submit ticket");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleExportData() {
    try {
      const bundle = await platformService.exportOrganizationData();
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fitboat-data-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("Organization data exported");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Data export failed");
    }
  }

  async function handleRequestDeletion() {
    if (deleteReason.trim().length < 5) {
      toast.error("Please provide a reason for the deletion request");
      return;
    }
    try {
      await platformService.requestAccountDeletion({
        reason: deleteReason.trim(),
        confirmOrganizationName: org?.name ?? "Organization",
      });
      toast.success("Account deletion request logged for review");
      setDeleteReason("");
      await loadData();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Request failed");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Support, Help & Privacy Controls"
        description="Submit support tickets or bug reports, read FAQs, inspect audit logs, and manage data privacy."
      />

      <Tabs defaultValue="tickets" className="space-y-4">
        <TabsList>
          <TabsTrigger value="tickets">Support & Bug Reports</TabsTrigger>
          <TabsTrigger value="faq">Help & FAQ</TabsTrigger>
          <TabsTrigger value="audit">Audit History</TabsTrigger>
          <TabsTrigger value="privacy">Privacy & Data Controls</TabsTrigger>
        </TabsList>

        <TabsContent value="tickets" className="grid gap-6 lg:grid-cols-12">
          <Card className="border-[#E4EAE5] lg:col-span-5">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <LifeBuoy className="h-4 w-4 text-[#075B55]" />
                New Support / Bug / Feedback Ticket
              </CardTitle>
            </CardHeader>
            <CardContent>
              <form onSubmit={(e) => void handleSubmitTicket(e)} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Category</Label>
                    <select
                      className="h-9 w-full rounded-md border border-[#E4EAE5] bg-white px-3 text-sm"
                      value={category}
                      onChange={(e) => setCategory(e.target.value as SupportTicketRecord["category"])}
                    >
                      <option value="SUPPORT">General Support</option>
                      <option value="BUG">Bug Report</option>
                      <option value="FEEDBACK">Product Feedback</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Priority</Label>
                    <select
                      className="h-9 w-full rounded-md border border-[#E4EAE5] bg-white px-3 text-sm"
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as SupportTicketRecord["priority"])}
                    >
                      <option value="LOW">Low</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HIGH">High</option>
                      <option value="CRITICAL">Critical</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <Label>Subject</Label>
                  <Input
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Brief summary of your issue or feedback"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>Details</Label>
                  <Textarea
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Steps to reproduce or what you need help with..."
                  />
                </div>
                <Button
                  type="submit"
                  className="bg-[#075B55] text-white hover:bg-[#064A45]"
                  disabled={submitting}
                >
                  <Bug className="mr-1.5 h-4 w-4" />
                  Submit Ticket
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card className="border-[#E4EAE5] lg:col-span-7">
            <CardHeader>
              <CardTitle className="text-base">Your Support Tickets</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {tickets.length === 0 ? (
                <p className="text-sm text-[#84918D]">No tickets submitted yet.</p>
              ) : (
                tickets.map((t) => (
                  <div key={t.id} className="rounded-lg border border-[#E4EAE5] p-3 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#202C2B]">
                        {t.ticketNumber} · {t.subject}
                      </span>
                      <Badge variant="neutral">{t.status}</Badge>
                    </div>
                    <p className="mt-1 text-[#84918D]">{t.description}</p>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="faq">
          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <HelpCircle className="h-4 w-4 text-[#075B55]" />
                Frequently Asked Questions
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {FAQS.map((item, idx) => (
                <div key={idx} className="rounded-lg bg-[#EEF2EA] p-4">
                  <p className="text-sm font-semibold text-[#202C2B]">{item.q}</p>
                  <p className="mt-1 text-xs text-[#84918D]">{item.a}</p>
                </div>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="audit">
          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="text-base">Organization Audit History</CardTitle>
              <CardDescription>Immutable security & operational audit trail</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2">
              {auditLogs.length === 0 ? (
                <p className="text-sm text-[#84918D]">No audit events loaded.</p>
              ) : (
                auditLogs.map((log) => (
                  <div key={log.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] px-3 py-2 text-xs">
                    <span className="font-mono font-medium text-[#202C2B]">{log.action}</span>
                    <span className="text-[#84918D]">
                      {log.targetType} · {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="privacy" className="grid gap-6 lg:grid-cols-2">
          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Shield className="h-4 w-4 text-[#075B55]" />
                Policies, Consent & Data Export
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-xs">
              <div className="flex flex-wrap gap-3">
                <Link href="/privacy" className="text-[#075B55] underline">
                  View Privacy & Data Retention Policy
                </Link>
                <Link href="/terms" className="text-[#075B55] underline">
                  View Terms of Service
                </Link>
              </div>
              <Button variant="outline" size="sm" onClick={() => void handleExportData()}>
                <Download className="mr-1.5 h-4 w-4" />
                Download Organization Data Export (JSON)
              </Button>
            </CardContent>
          </Card>

          <Card className="border-red-200">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base text-red-700">
                <Trash2 className="h-4 w-4" />
                Request Account Deletion
              </CardTitle>
              <CardDescription>
                Submits a formal deletion request with a 30-day retention grace period.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Textarea
                rows={2}
                placeholder="Reason for account deletion..."
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
              />
              <Button variant="destructive" size="sm" onClick={() => void handleRequestDeletion()}>
                Submit Deletion Request
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
