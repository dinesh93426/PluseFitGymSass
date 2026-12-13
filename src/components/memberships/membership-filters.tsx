"use client";

import React from "react";
import { RotateCcw, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { MembershipPlan } from "@/types/gym";

export interface MembershipFilterState {
  query: string;
  status: string;
  planId: string;
  paymentStatus: string;
}

export function MembershipFilters({
  filters,
  onChange,
  plans,
}: {
  filters: MembershipFilterState;
  onChange: (next: MembershipFilterState) => void;
  plans: MembershipPlan[];
}) {
  const dirty =
    filters.query !== "" ||
    filters.status !== "all" ||
    filters.planId !== "all" ||
    filters.paymentStatus !== "all";

  return (
    <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E4EAE5] bg-white p-4 sm:grid-cols-2 lg:grid-cols-12">
      <div className="relative lg:col-span-5">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
        <Input
          value={filters.query}
          onChange={(e) => onChange({ ...filters, query: e.target.value })}
          placeholder="Search membership ID, member name, or plan..."
          className="pl-9"
        />
      </div>

      <div className="lg:col-span-2">
        <SelectField
          aria-label="Membership status filter"
          value={filters.status}
          onChange={(e) => onChange({ ...filters, status: e.target.value })}
          options={[
            { label: "All Statuses", value: "all" },
            { label: "Active", value: "Active" },
            { label: "Expiring Soon", value: "Expiring Soon" },
            { label: "Frozen", value: "Frozen" },
            { label: "Expired", value: "Expired" },
          ]}
        />
      </div>

      <div className="lg:col-span-2">
        <SelectField
          aria-label="Membership plan filter"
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
          aria-label="Payment status filter"
          value={filters.paymentStatus}
          onChange={(e) => onChange({ ...filters, paymentStatus: e.target.value })}
          options={[
            { label: "All Payments", value: "all" },
            { label: "Paid", value: "Paid" },
            { label: "Partial", value: "Partial" },
            { label: "Pending", value: "Pending" },
          ]}
        />
      </div>

      <div className="lg:col-span-1">
        <Button
          type="button"
          variant="outline"
          disabled={!dirty}
          onClick={() =>
            onChange({ query: "", status: "all", planId: "all", paymentStatus: "all" })
          }
          className="w-full"
          title="Reset filters"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </Button>
      </div>
    </div>
  );
}
