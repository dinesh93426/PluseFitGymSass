"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { IntegrationsMarketplace } from "@/components/admin/integrations-marketplace";
import { WhatsAppPaymentSettingsCard } from "@/components/admin/whatsapp-payment-settings-card";

export default function IntegrationsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Integrations Center"
        description="Manage organization integrations, including your WhatsApp Business number for Member Portal payments and Cloud API connection."
      />
      <WhatsAppPaymentSettingsCard />
      <IntegrationsMarketplace />
    </div>
  );
}
