"use client";

import React from "react";
import { RotateCcw, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { MembershipPlan } from "@/types/gym";
import { cn } from "@/lib/utils";

export type MemberSegment =
  | "all"
  | "active"
  | "expired"
  | "expiring_7"
  | "expiring_30"
  | "inactive"
  | "pending_dues"
  | "no_trainer";

export interface MemberFilterState {
  query: string;
  segment: MemberSegment;
  status: string;
  planId: string;
  joiningWindow: string;
}

const SEGMENTS: { key: MemberSegment; label: string }[] = [
  { key: "all", label: "All Members" },
  { key: "active", label: "Active" },
  { key: "expiring_7", label: "Expiring in 7d" },
  { key: "expiring_30", label: "Expiring in 30d" },
  { key: "expired", label: "Expired" },
  { key: "inactive", label: "Inactive" },
  { key: "pending_dues", label: "Pending Dues" },
  { key: "no_trainer", label: "No Trainer" },
];

export function MemberFilters({
  filters,
  onChange,
  plans,
  counts,
}: {
  filters: MemberFilterState;
  onChange: (next: MemberFilterState) => void;
  plans: MembershipPlan[];
  counts: Record<MemberSegment, number>;
}) {
  const hasFilters =
    filters.query !== "" ||
    filters.segment !== "all" ||
    filters.status !== "all" ||
    filters.planId !== "all" ||
    filters.joiningWindow !== "all";

  return (
    <div className="space-y-3 rounded-xl border border-[#E4EAE5] bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)]">
      {/* Smart Segmentation Pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {SEGMENTS.map((seg) => {
          const active = filters.segment === seg.key;
          return (
            <button
              key={seg.key}
              type="button"
              onClick={() => onChange({ ...filters, segment: seg.key })}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                active
                  ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                  : "border-[#E4EAE5] bg-[#EEF2EA] text-[#84918D] hover:bg-white hover:text-[#202C2B]"
              )}
            >
              <span>{seg.label}</span>
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.2 text-[10px] font-semibold tabular-nums",
                  active ? "bg-[#075B55] text-white" : "bg-white text-[#84918D] border border-[#E4EAE5]"
                )}
              >
                {counts[seg.key]}
              </span>
            </button>
          );
        })}
      </div>

      {/* Search + Attribute Filters */}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
        <div className="relative lg:col-span-5">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
          <Input
            value={filters.query}
            onChange={(e) => onChange({ ...filters, query: e.target.value })}
            placeholder="Search by full name, Member ID (IP-1042), or phone..."
            className="pl-9"
          />
        </div>

        <div className="lg:col-span-2">
          <SelectField
            aria-label="Filter by status"
            value={filters.status}
            onChange={(e) => onChange({ ...filters, status: e.target.value })}
            options={[
              { label: "All Statuses", value: "all" },
              { label: "Active", value: "Active" },
              { label: "Expiring Soon", value: "Expiring Soon" },
              { label: "Expired", value: "Expired" },
              { label: "Frozen", value: "Frozen" },
              { label: "Suspended", value: "Suspended" },
            ]}
          />
        </div>

        <div className="lg:col-span-2">
          <SelectField
            aria-label="Filter by membership plan"
            value={filters.planId}
            onChange={(e) => onChange({ ...filters, planId: e.target.value })}
            options={[
              { label: "All Plans", value: "all" },
              ...plans.map((p) => ({ label: p.name, value: p.id })),
            ]}
          />
        </div>

        <div className="lg:col-span-2">
          <SelectField
            aria-label="Filter by joining date"
            value={filters.joiningWindow}
            onChange={(e) => onChange({ ...filters, joiningWindow: e.target.value })}
            options={[
              { label: "Any Join Date", value: "all" },
              { label: "Joined Last 30 Days", value: "30d" },
              { label: "Joined Last 90 Days", value: "90d" },
              { label: "Joined in 2026", value: "2026" },
              { label: "Joined 2024–2025", value: "older" },
            ]}
          />
        </div>

        <div className="lg:col-span-1 flex justify-end">
          <Button
            type="button"
            variant="outline"
            disabled={!hasFilters}
            onClick={() =>
              onChange({
                query: "",
                segment: "all",
                status: "all",
                planId: "all",
                joiningWindow: "all",
              })
            }
            className="w-full"
            title="Reset all filters"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
