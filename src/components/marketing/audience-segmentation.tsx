"use client";

import React, { useMemo, useState } from "react";
import { Filter, Megaphone, Plus, ShieldOff, Trash2, Users } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { AudienceSegmentFilters } from "@/types/gym";
import { evaluateAudienceSegment } from "./marketing-helpers";
import { toast } from "sonner";

interface AudienceSegmentationProps {
  onUseSegmentForCampaign?: (segmentName: string) => void;
}

export function AudienceSegmentation({ onUseSegmentForCampaign }: AudienceSegmentationProps) {
  const { activeGymId, gymBranches } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const leads = useGymStore((s) => s.leads);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const optOuts = useGymStore((s) => s.optOuts);
  const commSettings = useGymStore((s) => s.commSettings);
  const audienceSegments = useGymStore((s) => s.audienceSegments);
  const addAudienceSegment = useGymStore((s) => s.addAudienceSegment);
  const deleteAudienceSegment = useGymStore((s) => s.deleteAudienceSegment);

  const [segmentName, setSegmentName] = useState("");
  const [segmentDesc, setSegmentDesc] = useState("");
  const [filters, setFilters] = useState<AudienceSegmentFilters>({
    entityScope: "Members",
    membershipStatus: "All",
    membershipPlanId: "All",
    lastAttendanceDays: "Any",
    paymentStatus: "All",
    joinedAfter: "",
    ageGroup: "All",
    trainerName: "All",
    branchId: "all",
    leadSource: "All",
  });

  const evaluation = useMemo(
    () =>
      evaluateAudienceSegment(
        filters,
        members,
        leads,
        optOuts,
        activeGymId,
        "WhatsApp",
        commSettings.autoExcludeOptOuts
      ),
    [filters, members, leads, optOuts, activeGymId, commSettings.autoExcludeOptOuts]
  );

  const gymPlans = useMemo(
    () => plans.filter((p) => p.gymId === activeGymId || activeGymId === "gym-2"),
    [plans, activeGymId]
  );

  const gymTrainers = useMemo(
    () => trainers.filter((t) => t.gymId === activeGymId || activeGymId === "gym-2"),
    [trainers, activeGymId]
  );

  const handleSaveSegment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!segmentName.trim()) {
      toast.error("Please enter a segment name");
      return;
    }
    addAudienceSegment({
      gymId: activeGymId,
      name: segmentName.trim(),
      description: segmentDesc.trim() || `${evaluation.matched.length} matching contacts`,
      filters,
      estimatedCount: evaluation.matched.length,
    });
    toast.success(`Saved audience segment "${segmentName.trim()}" (${evaluation.matched.length} recipients)`);
    setSegmentName("");
    setSegmentDesc("");
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Builder Form */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <div className="flex items-center gap-2">
              <Filter className="h-4 w-4 text-[#075B55]" />
              <CardTitle className="text-base">Smart Audience Segment Builder</CardTitle>
            </div>
            <CardDescription>
              Filter members & leads across membership, attendance, dues, age, trainer, branch, and source.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveSegment} className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Audience Scope</Label>
                  <SelectField
                    value={filters.entityScope}
                    onChange={(e) =>
                      setFilters((f) => ({
                        ...f,
                        entityScope: e.target.value as AudienceSegmentFilters["entityScope"],
                      }))
                    }
                    options={[
                      { label: "Members Only", value: "Members" },
                      { label: "Leads Only", value: "Leads" },
                      { label: "Members & Leads", value: "Both" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Branch</Label>
                  <SelectField
                    value={filters.branchId ?? "all"}
                    onChange={(e) => setFilters((f) => ({ ...f, branchId: e.target.value }))}
                    options={[
                      { label: "All Branches", value: "all" },
                      ...gymBranches.map((b) => ({ label: b.name, value: b.id })),
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Membership Status</Label>
                  <SelectField
                    value={filters.membershipStatus ?? "All"}
                    onChange={(e) => setFilters((f) => ({ ...f, membershipStatus: e.target.value }))}
                    options={[
                      { label: "All Statuses", value: "All" },
                      { label: "Active", value: "Active" },
                      { label: "Expiring Soon", value: "Expiring Soon" },
                      { label: "Expired", value: "Expired" },
                      { label: "Frozen", value: "Frozen" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Membership Plan</Label>
                  <SelectField
                    value={filters.membershipPlanId ?? "All"}
                    onChange={(e) => setFilters((f) => ({ ...f, membershipPlanId: e.target.value }))}
                    options={[
                      { label: "All Plans", value: "All" },
                      ...gymPlans.map((p) => ({ label: p.name, value: p.id })),
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Last Attendance</Label>
                  <SelectField
                    value={filters.lastAttendanceDays ?? "Any"}
                    onChange={(e) => setFilters((f) => ({ ...f, lastAttendanceDays: e.target.value }))}
                    options={[
                      { label: "Any Activity", value: "Any" },
                      { label: "No visit 7+ days", value: "7+" },
                      { label: "No visit 15+ days", value: "15+" },
                      { label: "No visit 30+ days", value: "30+" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Payment Status</Label>
                  <SelectField
                    value={filters.paymentStatus ?? "All"}
                    onChange={(e) => setFilters((f) => ({ ...f, paymentStatus: e.target.value }))}
                    options={[
                      { label: "All Payment Statuses", value: "All" },
                      { label: "Paid", value: "Paid" },
                      { label: "Partial", value: "Partial" },
                      { label: "Pending", value: "Pending" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Joined / Created After</Label>
                  <Input
                    type="date"
                    value={filters.joinedAfter ?? ""}
                    onChange={(e) => setFilters((f) => ({ ...f, joinedAfter: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Age Group</Label>
                  <SelectField
                    value={filters.ageGroup ?? "All"}
                    onChange={(e) => setFilters((f) => ({ ...f, ageGroup: e.target.value }))}
                    options={[
                      { label: "All Ages", value: "All" },
                      { label: "18-25 yrs", value: "18-25" },
                      { label: "26-35 yrs", value: "26-35" },
                      { label: "36-45 yrs", value: "36-45" },
                      { label: "46+ yrs", value: "46+" },
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Assigned Trainer</Label>
                  <SelectField
                    value={filters.trainerName ?? "All"}
                    onChange={(e) => setFilters((f) => ({ ...f, trainerName: e.target.value }))}
                    options={[
                      { label: "All Trainers", value: "All" },
                      ...gymTrainers.map((t) => ({ label: t.name, value: t.id })),
                    ]}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Lead Source</Label>
                  <SelectField
                    value={filters.leadSource ?? "All"}
                    onChange={(e) => setFilters((f) => ({ ...f, leadSource: e.target.value }))}
                    options={[
                      { label: "All Lead Sources", value: "All" },
                      { label: "Website", value: "Website" },
                      { label: "Walk-in", value: "Walk-in" },
                      { label: "Instagram", value: "Instagram" },
                      { label: "Facebook", value: "Facebook" },
                      { label: "Google", value: "Google" },
                      { label: "Referral", value: "Referral" },
                      { label: "WhatsApp", value: "WhatsApp" },
                    ]}
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label>Save Segment As</Label>
                  <Input
                    value={segmentName}
                    onChange={(e) => setSegmentName(e.target.value)}
                    placeholder="e.g., Bandra Annual Renewals Due"
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() =>
                    setFilters({
                      entityScope: "Members",
                      membershipStatus: "All",
                      membershipPlanId: "All",
                      lastAttendanceDays: "Any",
                      paymentStatus: "All",
                      joinedAfter: "",
                      ageGroup: "All",
                      trainerName: "All",
                      branchId: "all",
                      leadSource: "All",
                    })
                  }
                >
                  Reset Filters
                </Button>
                <Button type="submit">
                  <Plus className="h-4 w-4" />
                  Save Custom Segment
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        {/* Estimated Audience Size Preview */}
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Estimated Reach Preview</CardTitle>
            <CardDescription>Live evaluation against members, leads & opt-outs</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-4 text-center">
              <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#075B55]/10 text-[#075B55]">
                <Users className="h-5 w-5" />
              </div>
              <p className="mt-2 text-3xl font-bold tabular-nums text-[#202C2B]">
                {evaluation.matched.length}
              </p>
              <p className="text-xs font-medium text-[#075B55]">Eligible Recipients</p>
              {evaluation.excludedCount > 0 ? (
                <p className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-0.5 text-[11px] text-[#D96C6C]">
                  <ShieldOff className="h-3 w-3" />
                  {evaluation.excludedCount} opted-out excluded
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#202C2B]">Sample Matching Contacts</p>
              {evaluation.matched.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#E4EAE5] p-4 text-center text-xs text-[#84918D]">
                  No contacts match this combination. Loosen one or more filters.
                </p>
              ) : (
                <div className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
                  {evaluation.matched.slice(0, 8).map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[#202C2B] truncate">{m.name}</p>
                        <p className="text-[11px] text-[#84918D] truncate">{m.detail}</p>
                      </div>
                      <Badge variant="neutral">{m.type}</Badge>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Saved Segments */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Saved Audience Segments</CardTitle>
          <CardDescription>Reusable segments available inside the Campaign Builder</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {audienceSegments
              .filter((s) => s.gymId === activeGymId || activeGymId === "gym-2")
              .map((seg) => {
                const live = evaluateAudienceSegment(
                  seg.filters,
                  members,
                  leads,
                  optOuts,
                  activeGymId,
                  "WhatsApp",
                  commSettings.autoExcludeOptOuts
                );
                return (
                  <div
                    key={seg.id}
                    className="flex flex-col justify-between rounded-xl border border-[#E4EAE5] bg-white p-4 space-y-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm font-semibold text-[#202C2B]">{seg.name}</p>
                        <Badge variant="default">{live.matched.length} live</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[#84918D]">{seg.description}</p>
                    </div>
                    <div className="flex items-center justify-between border-t border-[#EEF2EA] pt-2.5">
                      {onUseSegmentForCampaign ? (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-7 text-xs"
                          onClick={() => onUseSegmentForCampaign(seg.name)}
                        >
                          <Megaphone className="h-3 w-3 text-[#075B55]" />
                          Use in Campaign
                        </Button>
                      ) : (
                        <span className="text-[11px] text-[#84918D]">Saved {seg.createdAt}</span>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-[#D96C6C]"
                        onClick={() => {
                          deleteAudienceSegment(seg.id);
                          toast.success(`Deleted segment "${seg.name}"`);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                );
              })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
