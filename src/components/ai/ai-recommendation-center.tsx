"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Clock, Megaphone, Sparkles, UserPlus, XCircle } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SelectField } from "@/components/ui/select";
import { StatusBadge } from "@/components/shared/status-badge";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { AiRecommendationCategory } from "@/types/gym";
import { toast } from "sonner";

const CATEGORIES: AiRecommendationCategory[] = [
  "Revenue Growth",
  "Member Retention",
  "Lead Conversion",
  "Attendance Improvement",
  "Staff Optimization",
  "Financial Alerts",
];

export function AiRecommendationCenter() {
  const { activeGymId } = useTenantContext();
  const aiRecommendations = useGymStore((s) => s.aiRecommendations);
  const updateAiRecommendationStatus = useGymStore((s) => s.updateAiRecommendationStatus);
  const launchCampaign = useGymStore((s) => s.launchCampaign);

  const [catFilter, setCatFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");

  const filtered = useMemo(
    () =>
      aiRecommendations.filter((r) => {
        if (r.gymId !== activeGymId && activeGymId !== "gym-2") return false;
        if (catFilter !== "All" && r.category !== catFilter) return false;
        if (statusFilter !== "All" && r.status !== statusFilter) return false;
        return true;
      }),
    [aiRecommendations, activeGymId, catFilter, statusFilter]
  );

  const createDraftFromRec = (title: string, audience: string) => {
    launchCampaign({
      gymId: activeGymId,
      name: `AI Draft: ${title}`,
      description: `Created from AI Recommendation Center for ${audience}`,
      segment: audience,
      channel: "WhatsApp",
      templateName: "renewal_7d_reminder",
      scheduledDate: "2026-12-15",
      audienceSize: 25,
      status: "Draft",
    });
    toast.success("Created WhatsApp campaign draft in Campaigns module (not sent)");
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="w-56">
              <SelectField
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                options={[
                  { label: "All Categories (6)", value: "All" },
                  ...CATEGORIES.map((c) => ({ label: c, value: c })),
                ]}
              />
            </div>
            <div className="w-40">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Pending", value: "Pending" },
                  { label: "In Progress", value: "In Progress" },
                  { label: "Completed", value: "Completed" },
                  { label: "Dismissed", value: "Dismissed" },
                ]}
              />
            </div>
          </div>
          <span className="text-xs text-[#84918D]">{filtered.length} recommendations</span>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {filtered.map((rec) => (
          <Card key={rec.id} className="flex flex-col justify-between">
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="default">{rec.category}</Badge>
                  <StatusBadge status={rec.priority} />
                </div>
                <StatusBadge status={rec.status} />
              </div>
              <CardTitle className="mt-2 flex items-center gap-2 text-base">
                <Sparkles className="h-4 w-4 text-[#075B55]" />
                {rec.title}
              </CardTitle>
              <CardDescription>Target Audience: {rec.targetAudience}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-xs">
              <p className="text-[#202C2B]">{rec.explanation}</p>
              <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3 space-y-1">
                <p className="text-[#84918D]">
                  <strong>Supporting Data:</strong> {rec.supportingData}
                </p>
                <p className="font-semibold text-[#075B55]">Estimated Impact: {rec.estimatedImpact}</p>
                <p className="text-[#202C2B]">
                  <strong>Next Action:</strong> {rec.recommendedAction}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => createDraftFromRec(rec.title, rec.targetAudience)}
                >
                  <Megaphone className="h-3 w-3 text-[#075B55]" />
                  Draft Campaign
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs"
                  onClick={() => {
                    updateAiRecommendationStatus(rec.id, "In Progress");
                    toast.info("Marked recommendation In Progress");
                  }}
                >
                  <Clock className="h-3 w-3" />
                  In Progress
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-7 px-2.5 text-xs text-[#27845C]"
                  onClick={() => {
                    updateAiRecommendationStatus(rec.id, "Completed");
                    toast.success("Marked recommendation Completed");
                  }}
                >
                  <CheckCircle2 className="h-3 w-3" />
                  Complete
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2 text-xs text-[#84918D]"
                  onClick={() => {
                    updateAiRecommendationStatus(rec.id, "Dismissed");
                    toast.info("Dismissed recommendation");
                  }}
                >
                  <XCircle className="h-3 w-3" />
                  Dismiss
                </Button>
                <span className="ml-auto hidden sm:inline-flex items-center gap-1 text-[10px] text-[#A3ADA8]">
                  <UserPlus className="h-3 w-3" />
                  Demo
                </span>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
