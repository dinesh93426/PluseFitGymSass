"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Edit3, GitBranch, Save, Settings2, Sparkles } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { AiAutomationSuggestion } from "@/types/gym";
import { toast } from "sonner";

export function AiAutomationSuggestionsView() {
  const aiAutomationSuggestions = useGymStore((s) => s.aiAutomationSuggestions);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const toggleAiAutomationSuggestion = useGymStore((s) => s.toggleAiAutomationSuggestion);
  const updateAiAutomationSuggestion = useGymStore((s) => s.updateAiAutomationSuggestion);

  const [editing, setEditing] = useState<AiAutomationSuggestion | null>(null);
  const [triggerCond, setTriggerCond] = useState("");
  const [tplName, setTplName] = useState("");

  const openConfig = (item: AiAutomationSuggestion) => {
    setEditing(item);
    setTriggerCond(item.triggerCondition);
    setTplName(item.recommendedTemplate);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          Recommended workflows integrate conceptually with your{" "}
          <Link href="/whatsapp" className="font-semibold underline">
            WhatsApp Automation
          </Link>{" "}
          builder. All triggers below are simulated locally.
        </span>
        <Badge variant="warning">Demo Workflows</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {aiAutomationSuggestions.map((sug) => (
          <Card key={sug.id}>
            <CardHeader className="pb-2">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <GitBranch className="h-4 w-4 text-[#075B55]" />
                    <CardTitle className="text-sm font-semibold">{sug.title}</CardTitle>
                  </div>
                  <CardDescription className="mt-1">{sug.description}</CardDescription>
                </div>
                <Switch
                  checked={sug.enabled}
                  onCheckedChange={() => {
                    toggleAiAutomationSuggestion(sug.id);
                    toast.success(`${sug.title} ${sug.enabled ? "disabled" : "enabled"} (demo)`);
                  }}
                />
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-1">
                <p>
                  <strong>Trigger Condition:</strong> {sug.triggerCondition}
                </p>
                <p>
                  <strong>Template:</strong>{" "}
                  <code className="rounded bg-white px-1.5 py-0.5 border border-[#E4EAE5]">{sug.recommendedTemplate}</code>
                </p>
                <p className="font-semibold text-[#075B55]">Estimated Impact: {sug.estimatedImpact}</p>
              </div>
              <div className="flex items-center justify-between gap-2">
                {sug.savedAsDraft ? <Badge variant="neutral">Saved Draft</Badge> : <span />}
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => openConfig(sug)}
                  >
                    <Edit3 className="h-3 w-3" />
                    Configure
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => {
                      updateAiAutomationSuggestion(sug.id, { savedAsDraft: true });
                      toast.success(`Saved "${sug.title}" as automation draft`);
                    }}
                  >
                    Save Draft
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Dialog open={Boolean(editing)} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Configure Suggested Automation</DialogTitle>
            <DialogDescription>{editing?.title}</DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!editing) return;
              updateAiAutomationSuggestion(editing.id, {
                triggerCondition: triggerCond,
                recommendedTemplate: tplName,
                savedAsDraft: true,
              });
              toast.success("Updated automation trigger & template configuration");
              setEditing(null);
            }}
            className="space-y-3 text-xs"
          >
            <div className="space-y-1">
              <Label>Trigger Condition</Label>
              <Input value={triggerCond} onChange={(e) => setTriggerCond(e.target.value)} required />
            </div>
            <div className="space-y-1">
              <Label>Message Template</Label>
              <SelectField
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                options={waTemplates.map((t) => ({ label: t.name, value: t.name }))}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditing(null)}>
                Cancel
              </Button>
              <Button type="submit">Save Configuration</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function AiSettingsView() {
  const aiSettings = useGymStore((s) => s.aiSettings);
  const aiChat = useGymStore((s) => s.aiChat);
  const updateAiSettings = useGymStore((s) => s.updateAiSettings);

  const [form, setForm] = useState(aiSettings);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateAiSettings(form);
    toast.success("AI Intelligence preferences saved locally");
  };

  return (
    <form onSubmit={handleSave} className="space-y-6">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-[#075B55]" />
              AI Assistant &amp; Business Context
            </CardTitle>
            <CardDescription>Customize tone, context notes, and prediction rules (no API keys stored here)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Assistant Tone</Label>
                <SelectField
                  value={form.assistantTone}
                  onChange={(e) =>
                    setForm({ ...form, assistantTone: e.target.value as typeof form.assistantTone })
                  }
                  options={["Executive", "Analytical", "Concise"].map((o) => ({ label: o, value: o }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Insight Frequency</Label>
                <SelectField
                  value={form.insightFrequency}
                  onChange={(e) =>
                    setForm({ ...form, insightFrequency: e.target.value as typeof form.insightFrequency })
                  }
                  options={["Real-time Demo", "Daily Morning Brief", "Weekly Digest"].map((o) => ({
                    label: o,
                    value: o,
                  }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Churn Inactivity Threshold (Days)</Label>
                <Input
                  type="number"
                  min={3}
                  max={30}
                  value={form.churnInactivityThresholdDays}
                  onChange={(e) => setForm({ ...form, churnInactivityThresholdDays: Number(e.target.value) || 10 })}
                />
              </div>
              <div className="space-y-1">
                <Label>Default Forecast Scenario</Label>
                <SelectField
                  value={form.forecastConfidenceMode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      forecastConfidenceMode: e.target.value as typeof form.forecastConfidenceMode,
                    })
                  }
                  options={["Expected", "Conservative", "Best-case"].map((o) => ({ label: o, value: o }))}
                />
              </div>
            </div>
            <div className="space-y-1">
              <Label>Business Context Prompt</Label>
              <Textarea
                rows={3}
                value={form.businessContextNote}
                onChange={(e) => setForm({ ...form, businessContextNote: e.target.value })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Settings2 className="h-4 w-4 text-[#075B55]" />
              Data Access, Alerts &amp; Usage Overview
            </CardTitle>
            <CardDescription>Control which local modules ground AI insights</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <span>Include Financial &amp; Payment Ledgers</span>
              <Switch
                checked={form.includeFinancialData}
                onCheckedChange={(v) => setForm({ ...form, includeFinancialData: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <span>Include Member Attendance Logs</span>
              <Switch
                checked={form.includeAttendanceData}
                onCheckedChange={(v) => setForm({ ...form, includeAttendanceData: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <span>Include CRM Leads &amp; Follow-ups</span>
              <Switch
                checked={form.includeCrmLeadsData}
                onCheckedChange={(v) => setForm({ ...form, includeCrmLeadsData: v })}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <span>Notify on High-Risk Churn &amp; Leakage</span>
              <Switch
                checked={form.notifyHighRiskChurn}
                onCheckedChange={(v) => setForm({ ...form, notifyHighRiskChurn: v })}
              />
            </div>

            <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 flex items-center justify-between">
              <div>
                <p className="font-semibold text-[#202C2B]">Simulated AI Session Usage</p>
                <p className="text-[11px] text-[#84918D]">Local prototype mode — no external LLM billing</p>
              </div>
              <Badge variant="info">{aiChat.length} messages</Badge>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button type="submit">
          <Save className="h-4 w-4" />
          Save AI Settings
        </Button>
      </div>
    </form>
  );
}
