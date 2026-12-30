"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  FileText,
  GitBranch,
  History,
  ImagePlus,
  LayoutDashboard,
  Megaphone,
  MessageSquareText,
  Settings2,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { MarketingDashboard } from "@/components/marketing/marketing-dashboard";
import { WhatsAppBusinessView } from "@/components/marketing/whatsapp-business-view";
import { AutomationWorkflows } from "@/components/marketing/automation-workflows";
import { TemplatesManager } from "@/components/marketing/templates-manager";
import { MessageHistoryView } from "@/components/marketing/message-history-view";
import { MarketingAnalyticsView } from "@/components/marketing/marketing-analytics-view";
import { CommunicationSettingsView } from "@/components/marketing/communication-settings-view";
import { useGymStore } from "@/store/useGymStore";

export default function WhatsAppAutomationPage() {
  const [activeTab, setActiveTab] = useState("business");
  const waAutomations = useGymStore((s) => s.waAutomations);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const waLogs = useGymStore((s) => s.waLogs);

  return (
    <div className="space-y-6">
      <PageHeader
        title="WhatsApp Automation"
        description="Centralized VYQORA WhatsApp service: monitor your credit wallet, enable reminder schedules, and track member delivery history."
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/campaigns?offer=1">
              <Button>
                <ImagePlus className="h-4 w-4" />
                Send Offer Image
              </Button>
            </Link>
            <Link href="/campaigns">
              <Button variant="outline">
                <Megaphone className="h-4 w-4 text-[#075B55]" />
                Campaigns & Segments
              </Button>
            </Link>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="dashboard" className="gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            Dashboard
          </TabsTrigger>
          <TabsTrigger value="business" className="gap-1.5">
            <MessageSquareText className="h-3.5 w-3.5" />
            WhatsApp Automation &amp; Wallet
          </TabsTrigger>
          <TabsTrigger value="workflows" className="gap-1.5">
            <GitBranch className="h-3.5 w-3.5" />
            Workflows ({waAutomations.length})
          </TabsTrigger>
          <TabsTrigger value="templates" className="gap-1.5">
            <FileText className="h-3.5 w-3.5" />
            Templates ({waTemplates.length})
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            Message History ({waLogs.length})
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Analytics
          </TabsTrigger>
          <TabsTrigger value="settings" className="gap-1.5">
            <Settings2 className="h-3.5 w-3.5" />
            Settings & Opt-Outs
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <MarketingDashboard onNavigateTab={setActiveTab} />
        </TabsContent>

        <TabsContent value="business">
          <WhatsAppBusinessView />
        </TabsContent>

        <TabsContent value="workflows">
          <AutomationWorkflows />
        </TabsContent>

        <TabsContent value="templates">
          <TemplatesManager />
        </TabsContent>

        <TabsContent value="history">
          <MessageHistoryView />
        </TabsContent>

        <TabsContent value="analytics">
          <MarketingAnalyticsView />
        </TabsContent>

        <TabsContent value="settings">
          <CommunicationSettingsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
