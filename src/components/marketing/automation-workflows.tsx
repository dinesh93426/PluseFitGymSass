"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Clock,
  Edit3,
  Filter,
  GitBranch,
  Plus,
  Send,
  Zap,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { CommunicationChannel, WhatsAppAutomation } from "@/types/gym";
import { formatDateTime } from "@/lib/format";
import { toast } from "sonner";

const TRIGGER_OPTIONS: WhatsAppAutomation["triggerType"][] = [
  "Renewal Reminder",
  "Membership Expired",
  "Payment Due",
  "Birthday Wish",
  "Welcome Message",
  "Missed Workout",
  "Lead Follow-up",
  "Trial Confirmation",
  "Trial Reminder",
  "Payment Confirmation",
];

export function AutomationWorkflows() {
  const { activeGymId } = useTenantContext();
  const waAutomations = useGymStore((s) => s.waAutomations);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const toggleWaAutomation = useGymStore((s) => s.toggleWaAutomation);
  const updateWaAutomation = useGymStore((s) => s.updateWaAutomation);
  const addWaAutomation = useGymStore((s) => s.addWaAutomation);

  const gymAutomations = useMemo(
    () => waAutomations.filter((a) => a.gymId === activeGymId || activeGymId === "gym-2"),
    [waAutomations, activeGymId]
  );

  const [selectedId, setSelectedId] = useState<string>(gymAutomations[0]?.id ?? "");
  const [editOpen, setEditOpen] = useState(false);
  const [editingAuto, setEditingAuto] = useState<WhatsAppAutomation | null>(null);

  // Form fields for workflow builder modal
  const [wfName, setWfName] = useState("");
  const [wfTrigger, setWfTrigger] = useState<WhatsAppAutomation["triggerType"]>("Renewal Reminder");
  const [wfCondition, setWfCondition] = useState("Status = Active & Opt-out = False");
  const [wfDelay, setWfDelay] = useState("-7 Days (09:00 AM IST)");
  const [wfTemplate, setWfTemplate] = useState(waTemplates[0]?.name ?? "renewal_7d_reminder");
  const [wfAudience, setWfAudience] = useState("Expiring Members");
  const [wfChannel, setWfChannel] = useState<CommunicationChannel>("WhatsApp");

  const activeWorkflow = useMemo(
    () => gymAutomations.find((a) => a.id === selectedId) ?? gymAutomations[0] ?? null,
    [gymAutomations, selectedId]
  );

  const openCreate = () => {
    setEditingAuto(null);
    setWfName("");
    setWfTrigger("Renewal Reminder");
    setWfCondition("Consent = Opted-In & Branch = All");
    setWfDelay("-3 Days (10:00 AM IST)");
    setWfTemplate(waTemplates[0]?.name ?? "renewal_7d_reminder");
    setWfAudience("Active Members");
    setWfChannel("WhatsApp");
    setEditOpen(true);
  };

  const openEdit = (auto: WhatsAppAutomation) => {
    setEditingAuto(auto);
    setWfName(auto.name);
    setWfTrigger(auto.triggerType);
    setWfCondition(auto.conditionLabel ?? "Opt-in verified");
    setWfDelay(auto.delayConfig ?? auto.timingRule);
    setWfTemplate(auto.templateName);
    setWfAudience(auto.targetAudience ?? "Members");
    setWfChannel(auto.channel ?? "WhatsApp");
    setEditOpen(true);
  };

  const handleSaveWorkflow = (e: React.FormEvent) => {
    e.preventDefault();
    if (!wfName.trim()) return;
    if (editingAuto) {
      updateWaAutomation(editingAuto.id, {
        name: wfName.trim(),
        triggerType: wfTrigger,
        conditionLabel: wfCondition,
        delayConfig: wfDelay,
        timingRule: wfDelay,
        templateName: wfTemplate,
        targetAudience: wfAudience,
        channel: wfChannel,
      });
      toast.success(`Updated workflow "${wfName}"`);
    } else {
      addWaAutomation({
        gymId: activeGymId,
        name: wfName.trim(),
        triggerType: wfTrigger,
        conditionLabel: wfCondition,
        delayConfig: wfDelay,
        timingRule: wfDelay,
        templateName: wfTemplate,
        targetAudience: wfAudience,
        channel: wfChannel,
        isActive: true,
        lastTriggeredAt: new Date().toISOString(),
      });
      toast.success(`Created automation workflow "${wfName}"`);
    }
    setEditOpen(false);
  };

  return (
    <div className="space-y-6">
      {/* Visual Workflow Builder Inspector */}
      {activeWorkflow ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <div>
              <div className="flex items-center gap-2">
                <GitBranch className="h-4 w-4 text-[#075B55]" />
                <CardTitle className="text-base">Visual Workflow Builder — {activeWorkflow.name}</CardTitle>
              </div>
              <CardDescription className="mt-0.5">
                Interactive 4-step automation blueprint (Trigger → Condition → Delay → Action)
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => openEdit(activeWorkflow)}>
                <Edit3 className="h-3.5 w-3.5" />
                Edit Workflow
              </Button>
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                New Workflow
              </Button>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 items-center gap-3 md:grid-cols-7">
              {/* Block 1: Trigger */}
              <div className="md:col-span-1.5 rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-3.5 space-y-1.5 md:col-span-1 lg:col-span-1">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#EA580C]">
                  <Zap className="h-3.5 w-3.5" />
                  1. Trigger
                </div>
                <p className="text-xs font-semibold text-[#202C2B]">{activeWorkflow.triggerType}</p>
                <p className="text-[11px] text-[#84918D]">{activeWorkflow.targetAudience ?? "Members"}</p>
              </div>

              <div className="hidden md:flex justify-center text-[#A3ADA8]">
                <ArrowRight className="h-4 w-4" />
              </div>

              {/* Block 2: Condition */}
              <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#202C2B]">
                  <Filter className="h-3.5 w-3.5 text-[#6D9FC4]" />
                  2. Condition
                </div>
                <p className="text-xs font-semibold text-[#202C2B]">
                  {activeWorkflow.conditionLabel ?? "Opt-in active & not excluded"}
                </p>
                <p className="text-[11px] text-[#84918D]">Auto-skips opted-out contacts</p>
              </div>

              <div className="hidden md:flex justify-center text-[#A3ADA8]">
                <ArrowRight className="h-4 w-4" />
              </div>

              {/* Block 3: Delay */}
              <div className="rounded-xl border border-[#E4EAE5] bg-[#EEF2EA] p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#202C2B]">
                  <Clock className="h-3.5 w-3.5 text-[#D4A72C]" />
                  3. Delay
                </div>
                <p className="text-xs font-semibold text-[#202C2B]">
                  {activeWorkflow.delayConfig ?? activeWorkflow.timingRule}
                </p>
                <p className="text-[11px] text-[#84918D]">Respects quiet hours</p>
              </div>

              <div className="hidden md:flex justify-center text-[#A3ADA8]">
                <ArrowRight className="h-4 w-4" />
              </div>

              {/* Block 4: Action */}
              <div className="rounded-xl border border-[#A7F3D0] bg-[#E8F3EF]/60 p-3.5 space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-[#27845C]">
                  <Send className="h-3.5 w-3.5" />
                  4. Action ({activeWorkflow.channel ?? "WhatsApp"})
                </div>
                <p className="font-mono text-xs font-semibold text-[#202C2B] truncate">
                  {activeWorkflow.templateName}
                </p>
                <p className="text-[11px] text-[#84918D]">Simulated dispatch & log</p>
              </div>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {/* 12 Ready-Made Workflows List */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {gymAutomations.map((auto) => {
          const isSelected = activeWorkflow?.id === auto.id;
          return (
            <Card
              key={auto.id}
              onClick={() => setSelectedId(auto.id)}
              className={`cursor-pointer transition-colors ${
                isSelected ? "border-[#075B55] ring-1 ring-[#075B55]/20" : "hover:border-[#D6E1DA]"
              }`}
            >
              <CardHeader className="pb-2">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default">{auto.triggerType}</Badge>
                      <Badge variant="neutral">{auto.channel ?? "WhatsApp"}</Badge>
                    </div>
                    <CardTitle className="text-sm font-semibold">{auto.name}</CardTitle>
                    <CardDescription>{auto.description ?? auto.timingRule}</CardDescription>
                  </div>
                  <div
                    className="flex items-center gap-2"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Switch
                      checked={auto.isActive}
                      onCheckedChange={() => {
                        toggleWaAutomation(auto.id);
                        toast.success(
                          `${auto.name} ${auto.isActive ? "paused" : "enabled"} (demo)`
                        );
                      }}
                    />
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-2.5 sm:grid-cols-4">
                  <div>
                    <p className="text-[10px] text-[#84918D]">Delay / Timing</p>
                    <p className="font-medium text-[#202C2B] truncate">{auto.delayConfig ?? auto.timingRule}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Template</p>
                    <p className="font-mono font-medium text-[#202C2B] truncate">{auto.templateName}</p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Executions</p>
                    <p className="font-semibold tabular-nums text-[#202C2B]">
                      {auto.sentCount.toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] text-[#84918D]">Last Triggered</p>
                    <p className="font-medium text-[#202C2B]">
                      {auto.lastTriggeredAt ? formatDateTime(auto.lastTriggeredAt) : "Not yet"}
                    </p>
                  </div>
                </div>
                <div className="flex items-center justify-between text-[11px] text-[#84918D]">
                  <span>Audience: {auto.targetAudience ?? "All Members"}</span>
                  <div className="flex items-center gap-3">
                    <span>
                      Read <strong className="text-[#27845C]">{auto.readRatePct}%</strong> · Conv{" "}
                      <strong className="text-[#075B55]">{auto.conversionRatePct}%</strong>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(auto);
                      }}
                    >
                      <Edit3 className="h-3 w-3" />
                      Configure
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Create / Edit Workflow Modal */}
      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{editingAuto ? "Edit Automation Workflow" : "Build Automation Workflow"}</DialogTitle>
            <DialogDescription>
              Configure trigger event, condition rule, delay timing, and template action.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveWorkflow} className="space-y-4">
            <div className="space-y-1">
              <Label>Workflow Name</Label>
              <Input
                value={wfName}
                onChange={(e) => setWfName(e.target.value)}
                placeholder="e.g., Membership expiry reminder – 5 days before"
                required
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1">
                <Label>1. Trigger Event</Label>
                <SelectField
                  value={wfTrigger}
                  onChange={(e) => setWfTrigger(e.target.value as WhatsAppAutomation["triggerType"])}
                  options={TRIGGER_OPTIONS.map((t) => ({ label: t, value: t }))}
                />
              </div>
              <div className="space-y-1">
                <Label>Target Audience</Label>
                <Input value={wfAudience} onChange={(e) => setWfAudience(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>2. Condition Block</Label>
                <Input value={wfCondition} onChange={(e) => setWfCondition(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>3. Delay Configuration</Label>
                <Input value={wfDelay} onChange={(e) => setWfDelay(e.target.value)} required />
              </div>
              <div className="space-y-1">
                <Label>4. Channel Action</Label>
                <SelectField
                  value={wfChannel}
                  onChange={(e) => setWfChannel(e.target.value as CommunicationChannel)}
                  options={[
                    { label: "WhatsApp", value: "WhatsApp" },
                    { label: "SMS", value: "SMS" },
                    { label: "Email", value: "Email" },
                  ]}
                />
              </div>
              <div className="space-y-1">
                <Label>Message Template</Label>
                <SelectField
                  value={wfTemplate}
                  onChange={(e) => setWfTemplate(e.target.value)}
                  options={waTemplates.map((t) => ({ label: t.name, value: t.name }))}
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit">{editingAuto ? "Save Workflow" : "Create Workflow"}</Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
