"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { BranchesOverview } from "@/components/admin/branches-overview";

export default function BranchManagementPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Multi-Branch Management"
        description="Monitor branch performance, manage locations, assign staff, and inspect branch-level financials."
      />
      <BranchesOverview />
    </div>
  );
}
