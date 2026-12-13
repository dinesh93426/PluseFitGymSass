"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { BusinessSettingsTabs } from "@/components/admin/business-settings-tabs";

export default function GymProfilePage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Business Settings & Gym Profile"
        description="Configure gym branding, GST invoicing rules, operational policies, notifications, and security settings."
      />
      <BusinessSettingsTabs />
    </div>
  );
}
