"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BarChart3, Filter, History, Megaphone, MessageSquareText } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CampaignsManager } from "@/components/marketing/campaigns-manager";
import { AudienceSegmentation } from "@/components/marketing/audience-segmentation";
import { MarketingAnalyticsView } from "@/components/marketing/marketing-analytics-view";
import { MessageHistoryView } from "@/components/marketing/message-history-view";
import { useGymStore } from "@/store/useGymStore";

export default function CampaignsPage() {
  const [activeTab, setActiveTab] = useState("campaigns");
  const [selectedSegmentForCampaign, setSelectedSegmentForCampaign] = useState<string | undefined>(undefined);
  const [campaignComposerKey, setCampaignComposerKey] = useState(0);

  const waCampaigns = useGymStore((s) => s.waCampaigns);
  const audienceSegments = useGymStore((s) => s.audienceSegments);

  const handleUseSegment = (segName: string) => {
    setSelectedSegmentForCampaign(segName);
    setCampaignComposerKey((k) => k + 1);
    setActiveTab("campaigns");
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campaigns & Audience Segmentation"
        description="Build targeted member/lead segments, launch simulated multi-channel campaigns, and measure ROI."
        actions={
          <Link href="/whatsapp">
            <Button variant="outline">
              <MessageSquareText className="h-4 w-4 text-[#075B55]" />
              Automations & Templates
            </Button>
          </Link>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="campaigns" className="gap-1.5">
            <Megaphone className="h-3.5 w-3.5" />
            Campaigns ({waCampaigns.length})
          </TabsTrigger>
          <TabsTrigger value="segments" className="gap-1.5">
            <Filter className="h-3.5 w-3.5" />
            Audience Segmentation ({audienceSegments.length})
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-1.5">
            <BarChart3 className="h-3.5 w-3.5" />
            Marketing Analytics
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-3.5 w-3.5" />
            Communication History
          </TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns">
          <CampaignsManager
            key={campaignComposerKey}
            preselectedSegmentName={selectedSegmentForCampaign}
          />
        </TabsContent>

        <TabsContent value="segments">
          <AudienceSegmentation onUseSegmentForCampaign={handleUseSegment} />
        </TabsContent>

        <TabsContent value="analytics">
          <MarketingAnalyticsView />
        </TabsContent>

        <TabsContent value="history">
          <MessageHistoryView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
