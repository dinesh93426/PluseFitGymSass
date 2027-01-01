"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ImagePlus,
  Loader2,
  Megaphone,
  MessageSquareText,
  Plus,
  RefreshCw,
  Search,
  Upload,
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
import { CommunicationChannel, WhatsAppCampaign, WhatsAppTemplate } from "@/types/gym";
import { formatDate, getLocalYmd } from "@/lib/format";
import { mapWhatsAppTemplate } from "@/lib/backend-mappers";
import {
  evaluateAudienceSegment,
  evaluatePresetAudience,
  PRESET_AUDIENCES,
  renderTemplatePreview,
} from "./marketing-helpers";
import { toast } from "sonner";
import { whatsappService } from "@/services/whatsapp.service";

async function compressOfferImageFile(
  file: File
): Promise<{ dataBase64: string; previewDataUrl: string; mimeType: "image/jpeg" }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image file"));
      el.src = objectUrl;
    });
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
    const width = Math.max(1, Math.round(img.width * scale));
    const height = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas image processing unavailable");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    const previewDataUrl = canvas.toDataURL("image/jpeg", 0.86);
    const dataBase64 = previewDataUrl.replace(/^data:[^;]+;base64,/i, "");
    return { dataBase64, previewDataUrl, mimeType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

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
  const [scheduledDate, setScheduledDate] = useState(() => getLocalYmd());
  const [scheduledTime, setScheduledTime] = useState("10:00");
  const [offerDetails, setOfferDetails] = useState("");
  const [offerValidTill, setOfferValidTill] = useState(() => formatDate(getLocalYmd(10)));
  const [offerMediaUrl, setOfferMediaUrl] = useState("");
  const [offerImagePreview, setOfferImagePreview] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [submittingCampaign, setSubmittingCampaign] = useState(false);
  const [autoOptInMembers, setAutoOptInMembers] = useState(true);
  const [liveTemplates, setLiveTemplates] = useState<WhatsAppTemplate[]>([]);
  const [syncingTemplates, setSyncingTemplates] = useState(false);

  // Delete confirmation
  const [liveCampaigns, setLiveCampaigns] = useState<WhatsAppCampaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);
  const [retryingCampaignId, setRetryingCampaignId] = useState<string | null>(null);

  const mergedTemplates = useMemo(
    () => (liveTemplates.length > 0 ? liveTemplates : waTemplates),
    [liveTemplates, waTemplates]
  );

  const refreshTemplates = useCallback(async () => {
    try {
      const items = await whatsappService.listTemplates();
      setLiveTemplates(items.map((t) => mapWhatsAppTemplate(t)));
    } catch {
      // Fall back silently to store templates
    }
  }, []);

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
        const failed = Number(progress?.failed ?? 0);
        const queued = Number(progress?.queued ?? 0);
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
          failedCount: failed + queued,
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
      if (active) {
        return Promise.all([refreshCampaigns(), refreshTemplates()]);
      }
      return undefined;
    });
    return () => {
      active = false;
    };
  }, [refreshCampaigns, refreshTemplates]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("offer") === "1") {
      setSegmentChoice("All members");
      setTemplateName("gym_special_offer_promo");
      setCreateOpen(true);
    }
  }, []);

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

  const approvedTemplates = useMemo(
    () => mergedTemplates.filter((template) => template.status === "Approved"),
    [mergedTemplates]
  );

  const effectiveTemplateName = approvedTemplates.some(
    (template) => template.name === templateName
  )
    ? templateName
    : approvedTemplates.find(
        (template) =>
          template.name === "gym_special_offer_promo" ||
          String(template.headerType ?? "").toUpperCase() === "IMAGE"
      )?.name ??
      approvedTemplates[0]?.name ??
      "";
  const selectedTemplate = useMemo(
    () => approvedTemplates.find((t) => t.name === effectiveTemplateName),
    [approvedTemplates, effectiveTemplateName]
  );
  const offerPromoTemplate = useMemo(
    () => mergedTemplates.find((t) => t.name === "gym_special_offer_promo"),
    [mergedTemplates]
  );
  const needsOfferImage =
    String(selectedTemplate?.headerType ?? "").toUpperCase() === "IMAGE" ||
    selectedTemplate?.name === "gym_special_offer_promo";
  const hasOfferVars =
    Boolean(selectedTemplate?.variables?.includes("offer_details")) ||
    selectedTemplate?.name === "gym_special_offer_promo";

  const openOfferBroadcastModal = () => {
    setSegmentChoice("All members");
    if (offerPromoTemplate?.status === "Approved") {
      setTemplateName(offerPromoTemplate.name);
    } else {
      const anyImageApproved = approvedTemplates.find(
        (t) => String(t.headerType ?? "").toUpperCase() === "IMAGE"
      );
      if (anyImageApproved) setTemplateName(anyImageApproved.name);
    }
    if (!name.trim()) {
      setName("Special Gym Offer");
    }
    setCreateOpen(true);
  };

  const handleSyncTemplates = async () => {
    setSyncingTemplates(true);
    try {
      const res = (await whatsappService.syncTemplates()) as {
        approvedCount?: number;
        submittedForApprovalCount?: number;
      };
      await refreshTemplates();
      toast.success(
        `Synced ${res.approvedCount ?? 0} approved template(s)${
          res.submittedForApprovalCount
            ? ` and submitted ${res.submittedForApprovalCount} to Meta for review`
            : ""
        }.`
      );
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to sync WhatsApp templates");
    } finally {
      setSyncingTemplates(false);
    }
  };

  const handleOfferFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Choose a JPG, PNG, or WebP offer image");
      return;
    }
    setUploadingImage(true);
    try {
      const compressed = await compressOfferImageFile(file);
      const uploaded = await whatsappService.uploadOfferMedia({
        fileName: file.name.replace(/\.[^.]+$/, ".jpg") || "offer-image.jpg",
        mimeType: compressed.mimeType,
        dataBase64: compressed.dataBase64,
      });
      setOfferMediaUrl(uploaded.mediaUrl);
      setOfferImagePreview(compressed.previewDataUrl);
      toast.success("Offer image uploaded to WhatsApp Cloud");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Offer image upload failed");
    } finally {
      setUploadingImage(false);
      e.target.value = "";
    }
  };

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
    if (needsOfferImage && !offerMediaUrl.trim()) {
      toast.error("Upload or paste an Offer Image before sending this image template");
      return;
    }
    if (hasOfferVars && !offerDetails.trim()) {
      toast.error("Enter the offer message text to send along with your offer image");
      return;
    }
    if (offerDetails.trim().length > 900) {
      toast.error(
        `Offer text is ${offerDetails.trim().length} characters. Keep it within 900 characters for Meta WhatsApp approval.`
      );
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
        "All members": "ALL_MEMBERS",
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
    setSubmittingCampaign(true);
    try {
      const result = await whatsappService.createCampaign(
        {
          name: name.trim(),
          description: description.trim() || undefined,
          templateId: selectedTemplate.id,
          audienceType,
          memberIds,
          branchId: activeBranchId === "all" ? undefined : activeBranchId,
          mediaUrl: offerMediaUrl.trim() || undefined,
          offerDetails: offerDetails.trim() || undefined,
          offerValidTill: offerValidTill.trim() || undefined,
          autoOptInMembers,
          scheduledFor,
          idempotencyKey,
        },
        idempotencyKey
      );
      const created = result.campaign as Record<string, unknown> | undefined;
      const usage = result.usage as Record<string, unknown> | undefined;
      const count = Number(created?.audienceSize ?? audienceStats.count);
      const sentNow = Number(usage?.sent ?? 0);
      const failedNow = Number(usage?.failed ?? 0);
      const firstError = typeof usage?.firstError === "string" ? usage.firstError : "";
      await refreshCampaigns();
      if (targetStatus === "Scheduled") {
        toast.success(`Offer scheduled for ${formatDate(scheduledDate)} ${scheduledTime} (${count} recipients)`);
      } else if (sentNow > 0 && failedNow === 0) {
        toast.success(`Sent to ${sentNow} of ${count} members (1 credit deducted per delivered message)`);
      } else if (sentNow > 0 && failedNow > 0) {
        toast.warning(
          `Sent to ${sentNow} member(s), ${failedNow} failed${firstError ? `: ${firstError}` : ""}`
        );
      } else if (failedNow > 0) {
        toast.error(
          `WhatsApp delivery failed for ${failedNow} member(s)${firstError ? `: ${firstError}` : ""}`
        );
      } else {
        toast.success(`Campaign queued for ${count} recipients (1 credit per message)`);
      }
      setName("");
      setDescription("");
      setOfferDetails("");
      setOfferMediaUrl("");
      setOfferImagePreview("");
      setCreateOpen(false);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Unable to create WhatsApp campaign");
    } finally {
      setSubmittingCampaign(false);
    }
  };

  const handleRetryUnreached = async (cmp: WhatsAppCampaign) => {
    setRetryingCampaignId(cmp.id);
    try {
      const res = await whatsappService.retryCampaignFailed(cmp.id);
      await refreshCampaigns();
      if (res.retriedCount === 0) {
        toast.info("All members in this campaign were already reached.");
      } else if (res.sentCount > 0 && res.failedCount === 0) {
        toast.success(`Retried and sent to ${res.sentCount} previously unreached member(s)!`);
      } else if (res.sentCount > 0 && res.failedCount > 0) {
        toast.warning(
          `Retried ${res.retriedCount}: sent to ${res.sentCount}, ${res.failedCount} failed${res.firstError ? `: ${res.firstError}` : ""}`
        );
      } else {
        toast.error(
          `Retry failed for ${res.failedCount} member(s)${res.firstError ? `: ${res.firstError}` : ""}`
        );
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Failed to retry unreached recipients");
    } finally {
      setRetryingCampaignId(null);
    }
  };

  const audienceOptions = [
    ...PRESET_AUDIENCES.filter((a) =>
      [
        "All members",
        "All active members",
        "Expiring members",
        "Expired members",
        "Inactive members",
      ].includes(a)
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
        <CardContent className="flex flex-col gap-3 p-4 lg:flex-row lg:flex-wrap lg:items-center lg:justify-between">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-0">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search campaigns..."
                className="pl-9"
              />
            </div>
            <div className="w-full sm:w-40">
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
            <div className="w-full sm:w-36">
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
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={openOfferBroadcastModal}>
              <ImagePlus className="h-4 w-4 text-[#075B55]" />
              Send Offer Image to All
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Campaign
            </Button>
          </div>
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
                  <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-center text-xs sm:grid-cols-4">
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
                    <div className="flex items-center gap-2">
                      {(cmp.failedCount ?? 0) > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={retryingCampaignId === cmp.id}
                          onClick={() => void handleRetryUnreached(cmp)}
                          className="h-7 px-2.5 text-[11px]"
                        >
                          <RefreshCw
                            className={`h-3 w-3 ${retryingCampaignId === cmp.id ? "animate-spin" : ""}`}
                          />
                          Retry Unreached ({cmp.failedCount})
                        </Button>
                      ) : null}
                      <span className="text-xs text-[#84918D]">
                        Read: <strong className="text-[#202C2B]">{cmp.read}</strong>
                      </span>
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
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Send WhatsApp Offer / Campaign</DialogTitle>
            <DialogDescription>
              Broadcast an offer image + text to all members at once via VYQORA Official WhatsApp. Each delivered message deducts <strong>1 credit</strong>.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {offerPromoTemplate && offerPromoTemplate.status !== "Approved" ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                <span>
                  Offer Image template (<code>gym_special_offer_promo</code>) is currently{" "}
                  <strong>{offerPromoTemplate.status}</strong>. Sync once Meta approves it to use image headers.
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void handleSyncTemplates()}
                  disabled={syncingTemplates}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${syncingTemplates ? "animate-spin" : ""}`} />
                  Sync Templates
                </Button>
              </div>
            ) : null}

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1 sm:col-span-2">
                <Label>Campaign Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., New Year Offer Image Blast"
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
                <Label>Approved Message Template</Label>
                <SelectField
                  value={effectiveTemplateName}
                  onChange={(e) => setTemplateName(e.target.value)}
                  options={
                    approvedTemplates.length > 0
                      ? approvedTemplates.map((template) => ({
                          label:
                            String(template.headerType ?? "").toUpperCase() === "IMAGE"
                              ? `${template.name} (Image + Text)`
                              : template.name,
                          value: template.name,
                        }))
                      : [{ label: "No approved template — Sync Meta Templates", value: "" }]
                  }
                />
              </div>

              <div className="space-y-2 sm:col-span-2 rounded-lg border border-[#E4EAE5] bg-[#F7FAF8] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Label className="text-xs font-semibold text-[#0F332E]">
                    Offer Image {needsOfferImage ? "(Required for Image Template)" : "(Optional)"}
                  </Label>
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#075B55] bg-white px-2.5 py-1 text-xs font-medium text-[#075B55] hover:bg-[#E8F3EF]">
                    {uploadingImage ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {uploadingImage ? "Uploading..." : "Upload Offer Image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleOfferFileSelect(e)}
                      disabled={uploadingImage}
                    />
                  </label>
                </div>
                <Input
                  value={offerMediaUrl}
                  onChange={(e) => {
                    setOfferMediaUrl(e.target.value);
                    if (/^https?:\/\//i.test(e.target.value)) {
                      setOfferImagePreview(e.target.value);
                    }
                  }}
                  placeholder="Upload an image above or paste an HTTPS image URL..."
                />
                {offerImagePreview ? (
                  <div className="mt-2 flex items-center gap-3">
                    <img
                      src={offerImagePreview}
                      alt="Offer preview"
                      className="h-20 w-32 rounded-md border border-[#E4EAE5] object-cover"
                    />
                    <div className="text-xs text-[#4C5C58]">
                      <p className="font-medium text-[#0F332E]">Offer image ready</p>
                      <p className="truncate max-w-xs">{offerMediaUrl}</p>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="space-y-1 sm:col-span-2">
                <div className="flex items-center justify-between">
                  <Label>Offer Text {hasOfferVars ? "*" : "(Optional note)"}</Label>
                  <span
                    className={`text-[11px] font-medium tabular-nums ${
                      offerDetails.trim().length > 900 ? "text-red-600" : "text-[#84918D]"
                    }`}
                  >
                    {offerDetails.trim().length}/900 chars
                  </span>
                </div>
                <Textarea
                  rows={3}
                  value={offerDetails}
                  onChange={(e) => setOfferDetails(e.target.value)}
                  placeholder="e.g., Flat 20% off annual renewal + free 1-week PT session!"
                />
              </div>

              <div className="space-y-1">
                <Label>Offer Valid Till</Label>
                <Input
                  value={offerValidTill}
                  onChange={(e) => setOfferValidTill(e.target.value)}
                  placeholder="e.g., 31 Dec 2026"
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

            {/* Audience Size & 1-Credit Cost Summary */}
            <div className="space-y-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-3.5 py-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-semibold text-[#075B55]">
                    Audience: {audienceStats.count} member(s)
                  </span>
                  <span className="ml-2 text-[#B45309]">
                    ({audienceStats.excluded} opted-out excluded)
                  </span>
                </div>
                <Badge variant="neutral">
                  1 credit / msg · Est. {audienceStats.count} credit(s)
                </Badge>
              </div>
              <label className="flex items-start gap-2 text-[11px] text-[#0F332E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoOptInMembers}
                  onChange={(e) => setAutoOptInMembers(e.target.checked)}
                  className="mt-0.5 rounded border-[#075B55]"
                />
                <span>
                  Confirm members in this audience have consented to gym WhatsApp offers (any member who replied STOP remains opted out).
                </span>
              </label>
            </div>

            {/* Template Preview */}
            {selectedTemplate ? (
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 text-xs">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                  WhatsApp Message Preview
                </p>
                {offerImagePreview ? (
                  <img
                    src={offerImagePreview}
                    alt="WhatsApp offer header preview"
                    className="mt-2 max-h-40 rounded-md border border-[#DCE5DF] object-cover"
                  />
                ) : null}
                <p className="mt-2 leading-relaxed text-[#202C2B]">
                  {renderTemplatePreview(
                    selectedTemplate.body,
                    members[0],
                    activeGym?.name ?? commSettings.businessProfileName,
                    commSettings.whatsappPhoneNumber,
                    {
                      variables: selectedTemplate.variables,
                      offerDetails,
                      offerValidTill,
                    }
                  )}
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={submittingCampaign || uploadingImage}
                onClick={() => void submitCampaign("Scheduled")}
              >
                Schedule Offer
              </Button>
              <Button
                type="button"
                disabled={submittingCampaign || uploadingImage || !selectedTemplate}
                onClick={() => void submitCampaign("Running")}
              >
                {submittingCampaign ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MessageSquareText className="h-4 w-4" />
                )}
                {submittingCampaign ? "Sending..." : `Send to All (${audienceStats.count})`}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

    </div>
  );
}
