"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Megaphone,
  MessageSquareText,
  Plus,
  Search,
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
import { formatDate } from "@/lib/format";
import {
  evaluateAudienceSegment,
  evaluatePresetAudience,
  PRESET_AUDIENCES,
  renderTemplatePreview,
} from "./marketing-helpers";
import { toast } from "sonner";
import { whatsappService } from "@/services/whatsapp.service";

interface CampaignsManagerProps {
  preselectedSegmentName?: string;
}

export function CampaignsManager({ preselectedSegmentName }: CampaignsManagerProps) {
  const { activeGymId, activeGym, activeBranchId } = useTenantContext();
  const waTemplates = useGymStore((s) => s.waTemplates);
  const audienceSegments = useGymStore((s) => s.audienceSegments);
  const members = useGymStore((s) => s.members);
  const leads = useGymStore((s) => s.leads);
  const optOuts = useGymStore((s) => s.optOuts);
  const commSettings = useGymStore((s) => s.commSettings);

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
  const channel: CommunicationChannel = "WhatsApp";
  const [templateName, setTemplateName] = useState("");
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState("10:00");

  // Delete confirmation
  const [liveCampaigns, setLiveCampaigns] = useState<WhatsAppCampaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);

  const refreshCampaigns = useCallback(async () => {
    try {
      const response = await whatsappService.listCampaigns({ limit: 100 });
      setLiveCampaigns(response.items.map((item) => {
        const template = item.template as Record<string, unknown> | undefined;
        const progress = item.progress as Record<string, unknown> | undefined;
        const scheduledAt = typeof item.scheduledAt === "string" ? item.scheduledAt : item.createdAt;
        const status = String(item.status ?? "DRAFT");
        const statusLabels: Record<string, WhatsAppCampaign["status"]> = {
          DRAFT: "Draft",
          SCHEDULED: "Scheduled",
          RUNNING: "Running",
          COMPLETED: "Completed",
          PAUSED: "Paused",
          FAILED: "Failed",
        };
        const sent = Number(progress?.sent ?? 0);
        const delivered = Number(progress?.delivered ?? 0);
        return {
          id: String(item.id),
          gymId: String(item.organizationId ?? activeGymId),
          branchId: typeof item.branchId === "string" ? item.branchId : undefined,
          name: String(item.name ?? "WhatsApp campaign"),
          description: typeof item.description === "string" ? item.description : undefined,
          segment: String(item.audienceType ?? "MEMBERS").replaceAll("_", " "),
          channel: "WhatsApp" as const,
          templateName: String(template?.name ?? ""),
          scheduledDate: typeof scheduledAt === "string" ? scheduledAt.slice(0, 10) : "",
          scheduledTime: typeof scheduledAt === "string" ? new Date(scheduledAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "",
          audienceSize: Number(item.audienceSize ?? 0),
          sent: sent + delivered,
          delivered,
          read: Number(progress?.read ?? 0),
          replied: 0,
          revenueGenerated: 0,
          status: statusLabels[status] ?? "Failed",
        };
      }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to load WhatsApp campaigns");
    } finally {
      setCampaignsLoading(false);
    }
  }, [activeGymId]);

  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (active) return refreshCampaigns();
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [refreshCampaigns]);

  const gymCampaigns = useMemo(
    () =>
      liveCampaigns.filter(
        (c) =>
          (activeBranchId === "all" || !c.branchId || c.branchId === activeBranchId)
      ),
    [liveCampaigns, activeBranchId]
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
        count: res.matched.length,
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

  const effectiveTemplateName = waTemplates.some(
    (template) => template.name === templateName && template.status === "Approved"
  )
    ? templateName
    : waTemplates.find((template) => template.status === "Approved")?.name ?? "";
  const selectedTemplate = useMemo(
    () => waTemplates.find((t) => t.name === effectiveTemplateName && t.status === "Approved"),
    [waTemplates, effectiveTemplateName]
  );

  const totalReached = gymCampaigns.reduce((s, c) => s + c.delivered, 0);
  const runningCount = gymCampaigns.filter((c) => c.status === "Running").length;

  const submitCampaign = async (targetStatus: "Scheduled" | "Running") => {
    if (!name.trim()) {
      toast.error("Please enter a campaign name");
      return;
    }
    if (channel !== "WhatsApp" || !selectedTemplate) {
      toast.error("Select an approved WhatsApp template before creating a campaign");
      return;
    }
    let audienceType: string;
    let memberIds: string[] = [];
    const segment = audienceSegments.find((item) => item.name === segmentChoice);
    if (segment) {
      audienceType = "SELECTED_MEMBERS";
      memberIds = evaluateAudienceSegment(
        segment.filters,
        members,
        leads,
        optOuts,
        activeGymId,
        "WhatsApp",
        true
      ).matched.filter((match) => match.type === "Member").map((match) => match.id);
    } else {
      const presetTypes: Record<string, string> = {
        "All active members": "ACTIVE_MEMBERS",
        "Expiring members": "UPCOMING_RENEWALS",
        "Expired members": "EXPIRED_MEMBERSHIPS",
        "Inactive members": "INACTIVE_MEMBERS",
      };
      audienceType = presetTypes[segmentChoice] ?? "";
      if (!audienceType) {
        toast.error("This audience is not available for WhatsApp member campaigns");
        return;
      }
    }
    if (audienceType === "SELECTED_MEMBERS" && memberIds.length === 0) {
      toast.error("The selected segment contains no eligible members");
      return;
    }
    const scheduledFor = targetStatus === "Scheduled"
      ? new Date(`${scheduledDate}T${scheduledTime}:00`).toISOString()
      : undefined;
    const idempotencyKey = globalThis.crypto.randomUUID();
    try {
      const result = await whatsappService.createCampaign(
        {
          name: name.trim(),
          description: description.trim() || undefined,
          templateId: selectedTemplate.id,
          audienceType,
          memberIds,
          branchId: activeBranchId === "all" ? undefined : activeBranchId,
          scheduledFor,
          idempotencyKey,
        },
        idempotencyKey
      );
      const created = result.campaign as Record<string, unknown> | undefined;
      const count = Number(created?.audienceSize ?? audienceStats.count);
      await refreshCampaigns();
      toast.success(
        targetStatus === "Scheduled"
          ? `Campaign scheduled for ${formatDate(scheduledDate)} ${scheduledTime} (${count} consented recipients)`
          : `Campaign queued for ${count} consented recipients`
      );
      setName("");
      setDescription("");
      setCreateOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create WhatsApp campaign");
    }
  };

  const audienceOptions = [
    ...PRESET_AUDIENCES.filter((a) =>
      ["All active members", "Expiring members", "Expired members", "Inactive members"].includes(a)
    ).map((a) => ({ label: `Preset: ${a}`, value: a })),
    ...audienceSegments
      .filter((s) => s.gymId === activeGymId)
      .map((s) => ({ label: `Custom Segment: ${s.name}`, value: s.name })),
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <KpiCard
          title="Messages Delivered"
          value={totalReached.toLocaleString("en-IN")}
          icon={MessageSquareText}
          accent
        />
        <KpiCard title="Messages Queued" value={gymCampaigns.reduce((sum, campaign) => sum + campaign.sent - campaign.delivered, 0).toLocaleString("en-IN")} icon={Users} />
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
            {campaignsLoading ? "Loading WhatsApp campaigns..." : "No campaigns found matching your filters."}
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
                      <p className="text-[10px] text-[#84918D]">Sent / Queued</p>
                      <p className="font-semibold tabular-nums text-[#075B55]">
                        {cmp.sent} / {Math.max(0, cmp.audienceSize - cmp.sent)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#84918D]">
                    <span>
                      Template: <code className="rounded bg-[#EEF2EA] px-1.5 py-0.5">{cmp.templateName}</code>
                    </span>
                    <span className="text-xs text-[#84918D]">
                      Read: <strong className="text-[#202C2B]">{cmp.read}</strong>
                    </span>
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
            <DialogTitle>Create WhatsApp Campaign</DialogTitle>
            <DialogDescription>
              Campaign delivery uses this gym&apos;s connected Meta number. Only members with recorded consent and an approved template are queued.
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
                <Input value="WhatsApp Business Cloud API" readOnly aria-label="Communication channel" />
              </div>
              <div className="space-y-1">
                <Label>Message Template</Label>
                <SelectField
                  value={effectiveTemplateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  options={waTemplates
                    .filter((template) => template.status === "Approved")
                    .map((template) => ({ label: template.name, value: template.name }))}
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
                  ({audienceStats.excluded} locally opted-out excluded; backend also validates consent)
                </span>
              </div>
              <Badge variant="neutral">Server-validated audience</Badge>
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
              <Button type="button" variant="outline" onClick={() => void submitCampaign("Scheduled")}>
                Schedule campaign
              </Button>
              <Button type="button" onClick={() => void submitCampaign("Running")}>
                <MessageSquareText className="h-4 w-4" />
                Send campaign now
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
