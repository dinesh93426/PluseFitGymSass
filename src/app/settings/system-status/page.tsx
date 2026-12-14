"use client";

import React, { useEffect, useState } from "react";
import { RefreshCw, Mail, ShieldCheck, AlertTriangle, Database, Server, Bot, CreditCard, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { platformService } from "@/services/platform.service";

export default function SystemStatusPage() {
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof platformService.getMonitoringSummary>> | null>(null);
  const [integrations, setIntegrations] = useState<Awaited<ReturnType<typeof platformService.getIntegrationsStatus>> | null>(null);
  const [testEmail, setTestEmail] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [loading, setLoading] = useState(true);

  async function loadStatus() {
    setLoading(true);
    try {
      const [s, i] = await Promise.all([
        platformService.getMonitoringSummary(),
        platformService.getIntegrationsStatus(),
      ]);
      setSummary(s);
      setIntegrations(i);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load system status");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(loadStatus);
  }, []);

  async function handleSendTestEmail() {
    if (!testEmail.trim()) {
      toast.error("Enter a recipient email address");
      return;
    }
    setSendingEmail(true);
    try {
      const res = await platformService.sendTestEmail(testEmail.trim());
      if (res.delivered) {
        toast.success(`Test email sent (Message ID: ${res.messageId ?? "ok"})`);
      } else {
        toast.error(res.error || "Test email failed");
      }
      await loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to send test email");
    } finally {
      setSendingEmail(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Health & External Integrations"
        description="Live infrastructure monitoring, queue health, and external service configuration status."
        actions={
          <Button variant="outline" size="sm" disabled={loading} onClick={() => void loadStatus()}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            Refresh
          </Button>
        }
      />

      {summary && summary.alerts.length > 0 && (
        <Card className="border-amber-200 bg-amber-50 p-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-amber-900">Active Health Alerts</p>
              {summary.alerts.map((a, idx) => (
                <p key={idx} className="text-xs text-amber-800">
                  [{a.severity.toUpperCase()}] {a.code}: {a.message}
                </p>
              ))}
            </div>
          </div>
        </Card>
      )}

      {/* Infrastructure & API Metrics */}
      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card className="border-[#E4EAE5] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#84918D]">PostgreSQL</span>
              <Database className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-lg font-bold text-[#202C2B]">{summary.database.status}</p>
            <p className="text-xs text-[#84918D]">Latency: {summary.database.latencyMs}ms</p>
          </Card>
          <Card className="border-[#E4EAE5] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#84918D]">Redis & BullMQ</span>
              <Server className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-lg font-bold text-[#202C2B]">{summary.redis.status}</p>
            <p className="text-xs text-[#84918D]">
              Queued: {summary.queues.QUEUED ?? 0} · Failed: {summary.queues.FAILED ?? 0}
            </p>
          </Card>
          <Card className="border-[#E4EAE5] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#84918D]">API Latency</span>
              <ShieldCheck className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-lg font-bold text-[#202C2B]">{summary.api.avgResponseMs}ms avg</p>
            <p className="text-xs text-[#84918D]">
              p95: {summary.api.p95ResponseMs}ms · 5xx: {summary.api.errorRatePct}%
            </p>
          </Card>
          <Card className="border-[#E4EAE5] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs text-[#84918D]">24h Deliverability Failures</span>
              <MessageSquare className="h-4 w-4 text-[#075B55]" />
            </div>
            <p className="mt-2 text-lg font-bold text-[#202C2B]">
              {summary.deliverability24h.failedWhatsAppMessages} WA / {summary.deliverability24h.failedEmails} Email
            </p>
            <p className="text-xs text-[#84918D]">Uptime: {summary.uptimeSeconds}s</p>
          </Card>
        </div>
      )}

      {/* External Service Configuration Screen */}
      {integrations && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <MessageSquare className="h-4 w-4 text-[#075B55]" />
                  Meta WhatsApp Business Cloud API
                </span>
                <Badge variant={integrations.whatsapp.organizationStatus === "CONNECTED" ? "success" : "warning"}>
                  {integrations.whatsapp.organizationStatus}
                </Badge>
              </CardTitle>
              <CardDescription>Provider: {integrations.whatsapp.provider}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-1.5 text-xs text-[#202C2B]">
              <p>Platform Webhook Secret & Verify Token: {integrations.whatsapp.platformWebhookConfigured ? "Configured" : "Pending"}</p>
              <p>Connected Phone: {integrations.whatsapp.displayPhoneNumber || "Not connected"}</p>
              <p>24h Failed Messages: {integrations.whatsapp.failedMessages24h}</p>
            </CardContent>
          </Card>

          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <Mail className="h-4 w-4 text-[#075B55]" />
                  Transactional Email (Resend)
                </span>
                <Badge variant={integrations.email.configured ? "success" : "warning"}>
                  {integrations.email.configured ? "CONFIGURED" : "PENDING"}
                </Badge>
              </CardTitle>
              <CardDescription>Sender: {integrations.email.emailFrom}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="text-[#84918D]">
                24h Sent: {integrations.email.sent24h} · 24h Failed: {integrations.email.failed24h}
              </p>
              <div className="flex gap-2">
                <Input
                  placeholder="test@yourdomain.com"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                />
                <Button size="sm" variant="outline" disabled={sendingEmail} onClick={() => void handleSendTestEmail()}>
                  Send Test Email
                </Button>
              </div>
            </CardContent>
          </Card>

          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <CreditCard className="h-4 w-4 text-[#075B55]" />
                  Payment Gateway (Razorpay)
                </span>
                <Badge variant="warning">{integrations.paymentGateway.status}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-[#84918D]">
              {integrations.paymentGateway.note}
            </CardContent>
          </Card>

          <Card className="border-[#E4EAE5]">
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span className="flex items-center gap-2">
                  <Bot className="h-4 w-4 text-[#075B55]" />
                  AI Provider
                </span>
                <Badge variant={integrations.aiProvider.configured ? "success" : "warning"}>
                  {integrations.aiProvider.status}
                </Badge>
              </CardTitle>
              <CardDescription>
                {integrations.aiProvider.provider} ({integrations.aiProvider.model})
              </CardDescription>
            </CardHeader>
            <CardContent className="text-xs text-[#84918D]">
              Daily Org Token Limit: {integrations.aiProvider.dailyTokenLimitPerOrg.toLocaleString()}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
