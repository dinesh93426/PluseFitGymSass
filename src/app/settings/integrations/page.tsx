"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { IntegrationsMarketplace } from "@/components/admin/integrations-marketplace";

export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations Center"
        description="Connect payment gateways, messaging providers, analytics, cloud storage, accounting, and access hardware (Simulated Demo)."
      />
      <IntegrationsMarketplace />
    </div>
  );
}
