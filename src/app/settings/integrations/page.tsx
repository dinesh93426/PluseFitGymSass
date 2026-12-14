"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { IntegrationsMarketplace } from "@/components/admin/integrations-marketplace";

export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations Center"
        description="Manage organization integrations, including a dedicated WhatsApp Business Cloud API connection."
      />
      <IntegrationsMarketplace />
    </div>
  );
}
