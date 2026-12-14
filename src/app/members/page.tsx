"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Clock, Download, Plus, UserCheck, Users, UserX } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { KpiCard } from "@/components/shared/kpi-card";
import { Button } from "@/components/ui/button";
import { MemberFilters, MemberFilterState, MemberSegment } from "@/components/members/member-filters";
import { MemberTable } from "@/components/members/member-table";
import {
  BulkWhatsAppDialog,
  MemberActionDialogs,
  MemberDialogKind,
} from "@/components/members/member-action-dialogs";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { Member } from "@/types/gym";
import { toast } from "sonner";

function daysUntil(isoDate: string): number {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 999;
  return Math.ceil((d.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
}

function daysSince(isoDate: string): number {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.floor((Date.now() - d.getTime()) / (1000 * 60 * 60 * 24));
}

function matchesSegment(m: Member, segment: MemberSegment): boolean {
  const expDays = daysUntil(m.planEndDate);
  switch (segment) {
    case "active":
      return m.status === "Active";
    case "expired":
      return m.status === "Expired";
    case "expiring_7":
      return expDays >= 0 && expDays <= 7 && m.status !== "Expired";
    case "expiring_30":
      return expDays >= 0 && expDays <= 30 && m.status !== "Expired";
    case "inactive":
      return m.status === "Suspended" || m.status === "Frozen" || m.visitsThisMonth <= 1;
    case "pending_dues":
      return m.pendingDue > 0;
    case "no_trainer":
      return !m.assignedTrainerId;
    default:
      return true;
  }
}

function exportMembersCsv(list: Member[], filename: string) {
  const headers = ["Member ID", "Full Name", "Phone", "Email", "Plan", "Join Date", "Expiry Date", "Status", "Pending Due (INR)"];
  const rows = list.map((m) => [
    m.memberCode,
    `"${m.fullName}"`,
    `"${m.phone}"`,
    m.email,
    `"${m.currentPlanName}"`,
    m.joinDate,
    m.planEndDate,
    m.status,
    m.pendingDue,
  ]);
  const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export default function MembersPage() {
  const { activeGymId, gymBranches, filterByScope } = useTenantContext();
  const members = useGymStore((s) => s.members);
  const isHydrating = useGymStore((s) => s.isHydrating);
  const hydrationError = useGymStore((s) => s.hydrationError);
  const plans = useGymStore((s) => s.plans);
  const trainers = useGymStore((s) => s.trainers);
  const bulkSendWhatsApp = useGymStore((s) => s.bulkSendWhatsApp);

  const [filters, setFilters] = useState<MemberFilterState>({
    query: "",
    segment: "all",
    status: "all",
    planId: "all",
    joiningWindow: "all",
  });

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkWaOpen, setBulkWaOpen] = useState(false);
  const [dialogMember, setDialogMember] = useState<Member | null>(null);
  const [dialogKind, setDialogKind] = useState<MemberDialogKind>(null);

  const scopedMembers = useMemo(() => filterByScope(members), [filterByScope, members]);
  const gymPlans = useMemo(() => plans.filter((p) => p.gymId === activeGymId), [plans, activeGymId]);
  const gymTrainers = useMemo(() => trainers.filter((t) => t.gymId === activeGymId), [trainers, activeGymId]);

  const segmentCounts = useMemo<Record<MemberSegment, number>>(() => {
    const keys: MemberSegment[] = [
      "all",
      "active",
      "expired",
      "expiring_7",
      "expiring_30",
      "inactive",
      "pending_dues",
      "no_trainer",
    ];
    return keys.reduce((acc, k) => {
      acc[k] = scopedMembers.filter((m) => matchesSegment(m, k)).length;
      return acc;
    }, {} as Record<MemberSegment, number>);
  }, [scopedMembers]);

  const filteredMembers = useMemo(() => {
    const q = filters.query.trim().toLowerCase();
    return scopedMembers.filter((m) => {
      if (!matchesSegment(m, filters.segment)) return false;
      if (filters.status !== "all" && m.status !== filters.status) return false;
      if (filters.planId !== "all" && m.currentPlanId !== filters.planId) return false;
      if (filters.joiningWindow !== "all") {
        const joinedDaysAgo = daysSince(m.joinDate);
        if (filters.joiningWindow === "30d" && joinedDaysAgo > 30) return false;
        if (filters.joiningWindow === "90d" && joinedDaysAgo > 90) return false;
        if (filters.joiningWindow === "2026" && !m.joinDate.startsWith("2026")) return false;
        if (filters.joiningWindow === "older" && m.joinDate >= "2026-01-01") return false;
      }
      if (q) {
        const hit =
          m.fullName.toLowerCase().includes(q) ||
          m.memberCode.toLowerCase().includes(q) ||
          m.phone.toLowerCase().includes(q) ||
          m.email.toLowerCase().includes(q);
        if (!hit) return false;
      }
      return true;
    });
  }, [scopedMembers, filters]);

  const activeCount = scopedMembers.filter((m) => m.status === "Active").length;
  const inactiveCount = scopedMembers.filter(
    (m) => m.status === "Expired" || m.status === "Suspended" || m.status === "Frozen"
  ).length;
  const expiringSoonCount = scopedMembers.filter((m) => m.status === "Expiring Soon").length;

  const openDialog = (m: Member, kind: MemberDialogKind) => {
    setDialogMember(m);
    setDialogKind(kind);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Members"
        description="Manage your gym members and their memberships."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              onClick={() => {
                exportMembersCsv(filteredMembers, "pulsefit-members.csv");
                toast.success(`Exported ${filteredMembers.length} members to CSV`);
              }}
            >
              <Download className="h-4 w-4" />
              Export Members
            </Button>
            <Link href="/members/new">
              <Button>
                <Plus className="h-4 w-4" />
                Add New Member
              </Button>
            </Link>
          </div>
        }
      />

      {hydrationError ? (
        <p role="alert" className="rounded-lg border border-[#F2D77A] bg-[#FAF3D4] p-3 text-xs text-[#B45309]">
          Could not load saved member data: {hydrationError}
        </p>
      ) : isHydrating && scopedMembers.length === 0 ? (
        <p className="text-xs text-[#84918D]">Loading members saved in your organization…</p>
      ) : null}

      {/* Top 4 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Total Members" value={scopedMembers.length} delta="Across scope" deltaType="neutral" icon={Users} />
        <KpiCard title="Active Members" value={activeCount} delta="Healthy" icon={UserCheck} accent />
        <KpiCard title="Inactive / Expired" value={inactiveCount} delta="Win-back" deltaType="down" icon={UserX} />
        <KpiCard title="Expiring Soon" value={expiringSoonCount} delta="Renewal focus" deltaType="neutral" icon={Clock} />
      </div>

      {/* Segmentation & Attribute Filters */}
      <MemberFilters
        filters={filters}
        onChange={(next) => {
          setFilters(next);
          setSelectedIds([]);
        }}
        plans={gymPlans}
        counts={segmentCounts}
      />

      {/* Members Table */}
      <MemberTable
        members={filteredMembers}
        selectedIds={selectedIds}
        onSelectionChange={setSelectedIds}
        onBulkExport={(ids) => {
          const subset = filteredMembers.filter((m) => ids.includes(m.id));
          exportMembersCsv(subset, "pulsefit-selected-members.csv");
          toast.success(`Exported ${subset.length} selected members`);
        }}
        onBulkWhatsApp={() => setBulkWaOpen(true)}
        onEdit={(m) => openDialog(m, "edit")}
        onRenew={(m) => openDialog(m, "renew")}
        onFreeze={(m) => openDialog(m, "freeze")}
        onTransfer={(m) => openDialog(m, "transfer")}
        onChangeTrainer={(m) => openDialog(m, "trainer")}
        onUpdateStatus={(m) => openDialog(m, "status")}
        onDelete={(m) => openDialog(m, "delete")}
      />

      <MemberActionDialogs
        key={`${dialogMember?.id ?? "none"}-${dialogKind ?? "none"}`}
        member={dialogMember}
        dialogKind={dialogKind}
        onClose={() => {
          setDialogKind(null);
          setDialogMember(null);
        }}
        plans={gymPlans}
        trainers={gymTrainers}
        branches={gymBranches}
      />

      <BulkWhatsAppDialog
        open={bulkWaOpen}
        onOpenChange={setBulkWaOpen}
        selectedCount={selectedIds.length}
        onSend={(msg) => {
          bulkSendWhatsApp(selectedIds, msg);
          toast.success(`Simulated bulk WhatsApp dispatch to ${selectedIds.length} members`);
          setSelectedIds([]);
        }}
      />
    </div>
  );
}
