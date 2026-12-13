"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  Megaphone,
  MessageSquare,
  Phone,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { evaluateMemberChurn, MemberChurnAnalysis } from "@/components/ai/ai-engine";
import { formatDate, formatINR } from "@/lib/format";
import { toast } from "sonner";

function RiskList({
  items,
  getBranchName,
  onExplain,
  onNudge,
}: {
  items: MemberChurnAnalysis[];
  getBranchName: (id: string) => string;
  onExplain: (item: MemberChurnAnalysis) => void;
  onNudge: (name: string, phone: string, msg: string, auto: string) => void;
}) {
  if (items.length === 0) {
    return (
      <Card className="p-10 text-center text-sm text-[#84918D]">
        No members in this risk category.
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const { member, riskScore, riskCategory, estimatedRevenueAtRisk, attendanceTrend, daysUntilExpiry, reasons } = item;
        const badgeColor =
          riskCategory === "High"
            ? "bg-[#F9EBEB] text-[#D96C6C] border-[#D96C6C]"
            : riskCategory === "Medium"
              ? "bg-[#E8F3EF] text-[#EA580C] border-[#A8D5C8]"
              : "bg-[#E8F3EF] text-[#27845C] border-[#A7F3D0]";

        return (
          <Card key={member.id} className="p-4">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/members/${member.id}`} className="text-sm font-semibold text-[#202C2B] hover:text-[#075B55]">
                    {member.fullName}
                  </Link>
                  <span className="font-mono text-xs text-[#84918D]">{member.currentPlanName}</span>
                  <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${badgeColor}`}>
                    {riskCategory} Risk · Score {riskScore}/100
                  </span>
                  <StatusBadge status={member.status} />
                </div>
                <p className="text-xs text-[#84918D]">
                  {getBranchName(member.branchId)} · Last visit: <strong>{formatDate(member.lastVisitDate)}</strong> ·
                  Trend: <strong>{attendanceTrend}</strong> ·{" "}
                  {daysUntilExpiry >= 0 ? `${daysUntilExpiry}d until expiry` : `Expired ${Math.abs(daysUntilExpiry)}d ago`}
                </p>
                <p className="text-xs text-[#202C2B]">
                  <strong>Main Risk Reasons:</strong> {reasons.join(" · ")}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wider text-[#84918D]">Est. Rev at Risk</p>
                  <p className="text-base font-bold text-[#202C2B] tabular-nums">
                    {formatINR(estimatedRevenueAtRisk)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" onClick={() => onExplain(item)}>
                    <Eye className="h-3.5 w-3.5" />
                    Why at risk?
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => {
                      onNudge(
                        member.fullName,
                        member.phone,
                        `Hi ${member.fullName}, we saved a complimentary coach reset session at ${getBranchName(member.branchId)}!`,
                        "AI Retention Nudge"
                      );
                      toast.success(`Logged simulated WhatsApp outreach for ${member.fullName}`);
                    }}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Send Offer
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        );
      })}
    </div>
  );
}

export default function MemberRetentionPage() {
  const { activeGymId, filterByScope, getBranchName } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const plans = useGymStore((s) => s.plans);
  const aiSettings = useGymStore((s) => s.aiSettings);
  const aiRecommendations = useGymStore((s) => s.aiRecommendations);
  const updateAiRecommendationStatus = useGymStore((s) => s.updateAiRecommendationStatus);
  const launchCampaign = useGymStore((s) => s.launchCampaign);
  const sendQuickWhatsApp = useGymStore((s) => s.sendQuickWhatsApp);

  const [explainItem, setExplainItem] = useState<MemberChurnAnalysis | null>(null);
  const [affectedAudienceModal, setAffectedAudienceModal] = useState<string | null>(null);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const analyses = useMemo(
    () =>
      scopedMembers
        .map((m) => evaluateMemberChurn(m, plans, aiSettings.churnInactivityThresholdDays))
        .sort((a, b) => b.riskScore - a.riskScore),
    [scopedMembers, plans, aiSettings.churnInactivityThresholdDays]
  );

  const highRisk = analyses.filter((a) => a.riskCategory === "High");
  const mediumRisk = analyses.filter((a) => a.riskCategory === "Medium");
  const lowRisk = analyses.filter((a) => a.riskCategory === "Low");
  const revAtRisk = [...highRisk, ...mediumRisk].reduce((s, a) => s + a.estimatedRevenueAtRisk, 0);

  const retentionRecs = aiRecommendations.filter(
    (r) => r.category === "Member Retention" || r.category === "Attendance Improvement" || r.category === "Financial Alerts"
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Member Churn & Retention Intelligence"
        description="Transparent rule-based churn scoring analyzing inactivity, attendance frequency, expiry proximity, and payment status (Demo)."
      />

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] px-4 py-2.5 text-xs text-[#075B55]">
        <span>
          <strong>Transparent Rule-Based Demo Scoring:</strong> Scores are computed deterministically from visit decay, expiry window, and unpaid dues — not a scientifically validated ML model.
        </span>
        <Badge variant="warning">Rule-Based Demo</Badge>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <KpiCard title="Members Analyzed" value={analyses.length} icon={Users} />
        <KpiCard title="High Risk (Red)" value={highRisk.length} delta="Urgent outreach" deltaType="down" icon={ShieldAlert} accent />
        <KpiCard title="Medium Risk (Orange)" value={mediumRisk.length} icon={AlertCircle} />
        <KpiCard title="Low Risk (Green)" value={lowRisk.length} icon={CheckCircle2} />
        <KpiCard title="Est. Revenue at Risk" value={formatINR(revAtRisk)} icon={MessageSquare} />
      </div>

      <Tabs defaultValue="high" className="space-y-4">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="high">High Risk ({highRisk.length})</TabsTrigger>
          <TabsTrigger value="medium">Medium Risk ({mediumRisk.length})</TabsTrigger>
          <TabsTrigger value="low">Low Risk ({lowRisk.length})</TabsTrigger>
          <TabsTrigger value="recommendations" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Retention Recommendations ({retentionRecs.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="high">
          <RiskList items={highRisk} getBranchName={getBranchName} onExplain={setExplainItem} onNudge={sendQuickWhatsApp} />
        </TabsContent>
        <TabsContent value="medium">
          <RiskList items={mediumRisk} getBranchName={getBranchName} onExplain={setExplainItem} onNudge={sendQuickWhatsApp} />
        </TabsContent>
        <TabsContent value="low">
          <RiskList items={lowRisk} getBranchName={getBranchName} onExplain={setExplainItem} onNudge={sendQuickWhatsApp} />
        </TabsContent>

        <TabsContent value="recommendations" className="space-y-4">
          {retentionRecs.map((rec) => (
            <Card key={rec.id}>
              <CardHeader className="pb-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Badge variant="default">{rec.targetAudience}</Badge>
                    <StatusBadge status={rec.priority} />
                  </div>
                  <StatusBadge status={rec.status} />
                </div>
                <CardTitle className="mt-1.5 text-base">{rec.title}</CardTitle>
                <CardDescription>{rec.explanation}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-3 text-xs">
                <p className="font-semibold text-[#075B55]">Estimated Impact: {rec.estimatedImpact}</p>
                <p className="text-[#202C2B]">
                  <strong>Suggested Action:</strong> {rec.recommendedAction}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" variant="outline" onClick={() => setAffectedAudienceModal(rec.targetAudience)}>
                    <Users className="h-3.5 w-3.5" />
                    View Affected Members
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      launchCampaign({
                        gymId: activeGymId,
                        name: `Retention Draft: ${rec.title}`,
                        segment: rec.targetAudience,
                        channel: "WhatsApp",
                        templateName: "inactive_15d_reengage",
                        scheduledDate: "2026-12-14",
                        audienceSize: highRisk.length + mediumRisk.length,
                        status: "Draft",
                      });
                      toast.success("Created WhatsApp campaign draft (not sent)");
                    }}
                  >
                    <Megaphone className="h-3.5 w-3.5 text-[#075B55]" />
                    WhatsApp Draft
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      updateAiRecommendationStatus(rec.id, "In Progress");
                      toast.success("Assigned follow-up task to staff");
                    }}
                  >
                    <Phone className="h-3.5 w-3.5" />
                    Assign Staff
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[#27845C]"
                    onClick={() => {
                      updateAiRecommendationStatus(rec.id, "Completed");
                      toast.success("Marked completed");
                    }}
                  >
                    Complete
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-[#84918D]"
                    onClick={() => {
                      updateAiRecommendationStatus(rec.id, "Dismissed");
                      toast.info("Dismissed recommendation");
                    }}
                  >
                    Dismiss
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </TabsContent>
      </Tabs>

      {/* Explain Risk Modal */}
      <Dialog open={Boolean(explainItem)} onOpenChange={(o) => !o && setExplainItem(null)}>
        <DialogContent className="max-w-md">
          {explainItem && (
            <>
              <DialogHeader>
                <DialogTitle>Risk Explanation — {explainItem.member.fullName}</DialogTitle>
                <DialogDescription>
                  Transparent Rule-Based Demo Score: <strong>{explainItem.riskScore}/100 ({explainItem.riskCategory})</strong>
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-2.5 text-xs">
                {explainItem.ruleBreakdown.map((rb) => (
                  <div key={rb.factor} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5">
                    <div>
                      <p className="font-semibold text-[#202C2B]">{rb.factor}</p>
                      <p className="text-[#84918D]">{rb.note}</p>
                    </div>
                    <Badge variant={rb.impactPoints > 0 ? "warning" : "success"}>
                      +{rb.impactPoints} pts
                    </Badge>
                  </div>
                ))}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Affected Members Modal */}
      <Dialog open={Boolean(affectedAudienceModal)} onOpenChange={(o) => !o && setAffectedAudienceModal(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Affected Members — {affectedAudienceModal}</DialogTitle>
            <DialogDescription>At-risk members matching this recommendation</DialogDescription>
          </DialogHeader>
          <div className="space-y-2 max-h-64 overflow-y-auto text-xs">
            {[...highRisk, ...mediumRisk].map((a) => (
              <Link
                key={a.member.id}
                href={`/members/${a.member.id}`}
                className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-2.5 hover:bg-[#EEF2EA]"
              >
                <div>
                  <p className="font-semibold text-[#202C2B]">{a.member.fullName}</p>
                  <p className="text-[#84918D]">{a.reasons.join(", ")}</p>
                </div>
                <StatusBadge status={a.riskCategory} />
              </Link>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
