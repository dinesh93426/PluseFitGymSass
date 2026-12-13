"use client";

import React, { useMemo, useState } from "react";
import {
  IndianRupee,
  Megaphone,
  Pause,
  Play,
  Plus,
  Rocket,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { CommunicationChannel, WhatsAppCampaign } from "@/types/gym";
import { formatDate, formatINR } from "@/lib/format";
import {
  evaluateAudienceSegment,
  evaluatePresetAudience,
  PRESET_AUDIENCES,
  renderTemplatePreview,
} from "./marketing-helpers";
import { toast } from "sonner";

interface CampaignsManagerProps {
  preselectedSegmentName?: string;
}

export function CampaignsManager({ preselectedSegmentName }: CampaignsManagerProps) {
  const { activeGymId, activeGym, activeBranchId } = useTenantContext();
  const waCampaigns = useGymStore((s) => s.waCampaigns);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const audienceSegments = useGymStore((s) => s.audienceSegments);
  const members = useGymStore((s) => s.members);
  const leads = useGymStore((s) => s.leads);
  const optOuts = useGymStore((s) => s.optOuts);
  const commSettings = useGymStore((s) => s.commSettings);
  const launchCampaign = useGymStore((s) => s.launchCampaign);
  const updateCampaignStatus = useGymStore((s) => s.updateCampaignStatus);
  const deleteCampaign = useGymStore((s) => s.deleteCampaign);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [channelFilter, setChannelFilter] = useState("All");

  // Create modal
  const [createOpen, setCreateOpen] = useState(Boolean(preselectedSegmentName));
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [segmentChoice, setSegmentChoice] = useState<string>(
    preselectedSegmentName ?? PRESET_AUDIENCES[0]
  );
  const [channel, setChannel] = useState<CommunicationChannel>("WhatsApp");
  const [templateName, setTemplateName] = useState(waTemplates[0]?.name ?? "renewal_7d_reminder");
  const [scheduledDate, setScheduledDate] = useState("2026-12-14");
  const [scheduledTime, setScheduledTime] = useState("10:00");

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<WhatsAppCampaign | null>(null);

  const gymCampaigns = useMemo(
    () =>
      waCampaigns.filter(
        (c) =>
          (c.gymId === activeGymId || activeGymId === "gym-2") &&
          (activeBranchId === "all" || !c.branchId || c.branchId === activeBranchId)
      ),
    [waCampaigns, activeGymId, activeBranchId]
  );

  const filteredCampaigns = useMemo(() => {
    const q = search.trim().toLowerCase();
    return gymCampaigns.filter((c) => {
      if (statusFilter !== "All" && c.status !== statusFilter) return false;
      if (channelFilter !== "All" && (c.channel ?? "WhatsApp") !== channelFilter) return false;
      if (
        q &&
        !c.name.toLowerCase().includes(q) &&
        !c.segment.toLowerCase().includes(q) &&
        !(c.description ?? "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [gymCampaigns, search, statusFilter, channelFilter]);

  const audienceStats = useMemo(() => {
    const customSeg = audienceSegments.find((s) => s.name === segmentChoice);
    if (customSeg) {
      const res = evaluateAudienceSegment(
        customSeg.filters,
        members,
        leads,
        optOuts,
        activeGymId,
        channel,
        commSettings.autoExcludeOptOuts
      );
      return {
        count: res.matched.length > 0 ? res.matched.length : customSeg.estimatedCount,
        excluded: res.excludedCount,
      };
    }
    return evaluatePresetAudience(
      segmentChoice,
      members,
      leads,
      optOuts,
      activeGymId,
      activeBranchId,
      channel,
      commSettings.autoExcludeOptOuts
    );
  }, [
    segmentChoice,
    audienceSegments,
    members,
    leads,
    optOuts,
    activeGymId,
    activeBranchId,
    channel,
    commSettings.autoExcludeOptOuts,
  ]);

  const selectedTemplate = useMemo(
    () => waTemplates.find((t) => t.name === templateName) ?? waTemplates[0],
    [waTemplates, templateName]
  );

  const totalRevenue = gymCampaigns.reduce((s, c) => s + c.revenueGenerated, 0);
  const totalReached = gymCampaigns.reduce((s, c) => s + c.delivered, 0);
  const runningCount = gymCampaigns.filter((c) => c.status === "Running").length;

  const submitCampaign = (targetStatus: "Draft" | "Scheduled" | "Running") => {
    if (!name.trim()) {
      toast.error("Please enter a campaign name");
      return;
    }
    const finalSize = Math.max(audienceStats.count, 12);
    launchCampaign({
      gymId: activeGymId,
      branchId: activeBranchId === "all" ? undefined : activeBranchId,
      name: name.trim(),
      description: description.trim() || undefined,
      segment: segmentChoice,
      channel,
      templateName,
      scheduledDate,
      scheduledTime,
      audienceSize: finalSize,
      status: targetStatus,
    });
    toast.success(
      targetStatus === "Running"
        ? `Simulated campaign "${name}" launched (${finalSize} recipients, ${audienceStats.excluded} opted-out excluded)`
        : targetStatus === "Scheduled"
          ? `Campaign "${name}" scheduled for ${formatDate(scheduledDate)} ${scheduledTime}`
          : `Campaign "${name}" saved as Draft`
    );
    setName("");
    setDescription("");
    setCreateOpen(false);
  };

  const audienceOptions = [
    ...PRESET_AUDIENCES.map((a) => ({ label: `Preset: ${a}`, value: a })),
    ...audienceSegments
      .filter((s) => s.gymId === activeGymId || activeGymId === "gym-2")
      .map((s) => ({ label: `Custom Segment: ${s.name}`, value: s.name })),
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          title="Simulated Campaign Revenue"
          value={formatINR(totalRevenue)}
          delta="Demo attribution"
          icon={IndianRupee}
          accent
        />
        <KpiCard title="Total Recipients Reached" value={totalReached.toLocaleString("en-IN")} icon={Users} />
        <KpiCard
          title="Campaigns (Running / Total)"
          value={`${runningCount} / ${gymCampaigns.length}`}
          icon={Megaphone}
        />
      </div>

      {/* Filters & Action Bar */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-3 min-w-[260px]">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campaigns..."
                className="pl-9"
              />
            </div>
            <div className="w-40">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Draft", value: "Draft" },
                  { label: "Scheduled", value: "Scheduled" },
                  { label: "Running", value: "Running" },
                  { label: "Completed", value: "Completed" },
                  { label: "Paused", value: "Paused" },
                  { label: "Failed", value: "Failed" },
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                options={[
                  { label: "All Channels", value: "All" },
                  { label: "WhatsApp", value: "WhatsApp" },
                  { label: "SMS", value: "SMS" },
                  { label: "Email", value: "Email" },
                ]}
              />
            </div>
          </div>
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" />
            Create Campaign
          </Button>
        </CardContent>
      </Card>

      {/* Campaign Cards */}
      {filteredCampaigns.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-[#84918D]">
            No campaigns found matching your filters.
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filteredCampaigns.map((cmp) => {
            const readPct = cmp.delivered ? Math.round((cmp.read / cmp.delivered) * 100) : 0;
            return (
              <Card key={cmp.id}>
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base">{cmp.name}</CardTitle>
                        <Badge variant="neutral">{cmp.channel ?? "WhatsApp"}</Badge>
                      </div>
                      <CardDescription className="mt-1">
                        {cmp.description ? `${cmp.description} · ` : ""}
                        Audience: <strong>{cmp.segment}</strong> · {formatDate(cmp.scheduledDate)}
                        {cmp.scheduledTime ? ` ${cmp.scheduledTime}` : ""}
                      </CardDescription>
                    </div>
                    <StatusBadge status={cmp.status} />
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-4 gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-center text-xs">
                    <div>
                      <p className="text-[10px] text-[#84918D]">Audience</p>
                      <p className="font-semibold tabular-nums">{cmp.audienceSize}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#84918D]">Delivered</p>
                      <p className="font-semibold tabular-nums">{cmp.delivered}</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#84918D]">Read Rate</p>
                      <p className="font-semibold tabular-nums text-[#27845C]">{readPct}%</p>
                    </div>
                    <div>
                      <p className="text-[10px] text-[#84918D]">Demo Rev</p>
                      <p className="font-semibold tabular-nums text-[#075B55]">
                        {formatINR(cmp.revenueGenerated, true)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#84918D]">
                    <span>
                      Template: <code className="rounded bg-[#EEF2EA] px-1.5 py-0.5">{cmp.templateName}</code> ·
                      Replies: <strong className="text-[#202C2B]">{cmp.replied}</strong>
                    </span>
                    <div className="flex items-center gap-1.5">
                      {(cmp.status === "Draft" || cmp.status === "Scheduled") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => {
                            updateCampaignStatus(cmp.id, "Running");
                            toast.success(`Simulated launch started for "${cmp.name}"`);
                          }}
                        >
                          <Rocket className="h-3 w-3 text-[#075B55]" />
                          Launch Now
                        </Button>
                      )}
                      {cmp.status === "Running" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => {
                            updateCampaignStatus(cmp.id, "Paused");
                            toast.info(`Paused "${cmp.name}"`);
                          }}
                        >
                          <Pause className="h-3 w-3" />
                          Pause
                        </Button>
                      )}
                      {cmp.status === "Paused" && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 px-2.5 text-xs"
                          onClick={() => {
                            updateCampaignStatus(cmp.id, "Running");
                            toast.success(`Resumed "${cmp.name}"`);
                          }}
                        >
                          <Play className="h-3 w-3 text-[#27845C]" />
                          Resume
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[#D96C6C] hover:text-[#D96C6C]"
                        onClick={() => setDeleteTarget(cmp)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create Campaign Modal */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Create Marketing Campaign (Simulated)</DialogTitle>
            <DialogDescription>
              Configure audience segment, channel, template, and schedule. Opted-out contacts are automatically excluded.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Campaign Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Republic Day Annual Upgrade Drive"
                />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label>Campaign Description</Label>
                <Textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Internal note on offer goals and conversion target..."
                />
              </div>
              <div className="space-y-1">
                <Label>Target Audience</Label>
                <SelectField
                  value={segmentChoice}
                  onChange={(e) => setSegmentChoice(e.target.value)}
                  options={audienceOptions}
                />
              </div>
              <div className="space-y-1">
                <Label>Communication Channel</Label>
                <SelectField
                  value={channel}
                  onChange={(e) => setChannel(e.target.value as CommunicationChannel)}
                  options={[
                    { label: "WhatsApp (Simulated)", value: "WhatsApp" },
                    { label: "SMS (Simulated)", value: "SMS" },
                    { label: "Email (Simulated)", value: "Email" },
                  ]}
                />
              </div>
              <div className="space-y-1">
                <Label>Message Template</Label>
                <SelectField
                  value={templateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  options={waTemplates.map((t) => ({ label: t.name, value: t.name }))}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label>Schedule Date</Label>
                  <Input
                    type="date"
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Time</Label>
                  <Input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* Audience Size & Consent Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-3.5 py-2.5 text-xs">
              <div>
                <span className="font-semibold text-[#075B55]">
                  Matching Live Audience: {audienceStats.count} contacts
                </span>
                <span className="ml-2 text-[#B45309]">
                  ({audienceStats.excluded} opted-out excluded for {channel})
                </span>
              </div>
              <Badge variant="warning">Simulation Only</Badge>
            </div>

            {/* Template Preview */}
            {selectedTemplate ? (
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                  Campaign Message Preview ({channel})
                </p>
                <p className="mt-1.5 leading-relaxed text-[#202C2B]">
                  {renderTemplatePreview(
                    selectedTemplate.body,
                    members[0],
                    activeGym?.name ?? commSettings.businessProfileName,
                    commSettings.whatsappPhoneNumber
                  )}
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button type="button" variant="outline" onClick={() => submitCampaign("Draft")}>
                Save as Draft
              </Button>
              <Button type="button" variant="outline" onClick={() => submitCampaign("Scheduled")}>
                Schedule
              </Button>
              <Button type="button" onClick={() => submitCampaign("Running")}>
                <Rocket className="h-4 w-4" />
                Launch Simulated Campaign
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation */}
      <Dialog open={Boolean(deleteTarget)} onOpenChange={(o) => !o && setDeleteTarget(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete Campaign</DialogTitle>
            <DialogDescription>
              Remove campaign <strong>{deleteTarget?.name}</strong> from your local workspace?
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (deleteTarget) {
                  deleteCampaign(deleteTarget.id);
                  toast.success(`Deleted "${deleteTarget.name}"`);
                  setDeleteTarget(null);
                }
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
