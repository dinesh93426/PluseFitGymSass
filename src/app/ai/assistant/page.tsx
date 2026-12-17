"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  GitBranch,
  LayoutDashboard,
  MessageSquare,
  Settings2,
  ShieldAlert,
  Sparkles,
  Users,
} from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AiDashboard } from "@/components/ai/ai-dashboard";
import { AiCopilotChat } from "@/components/ai/ai-copilot-chat";
import { AiRecommendationCenter } from "@/components/ai/ai-recommendation-center";
import {
  AiLeadIntelligenceView,
  SmartAttendanceIntelligenceView,
} from "@/components/ai/ai-lead-and-attendance-intel";
import {
  AiAutomationSuggestionsView,
  AiSettingsView,
} from "@/components/ai/ai-automations-and-settings";
import { useTenantContext } from "@/hooks/useFilteredData";

export default function AiAssistantPage() {
  const { activeGym } = useTenantContext();
  const [activeTab, setActiveTab] = useState("dashboard");

  return (
    <div className="space-y-6">
      <PageHeader
        title="AI Business Intelligence & Copilot"
        description={`Ask the AI assistant about authorized gym data for ${activeGym?.name}. Forecasts and recommendation dashboards remain rules-based.`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href="/ai/retention">
              <Button variant="outline" size="sm">
                <ShieldAlert className="h-3.5 w-3.5 text-[#075B55]" />
                Churn Prediction
              </Button>
            </Link>
            <Link href="/ai/forecasting">
              <Button variant="outline" size="sm">
                Revenue Forecast
              </Button>
            </Link>
            <Link href="/ai/leakage">
              <Button variant="outline" size="sm">
                Leakage Audit
              </Button>
            </Link>
          </div>
        }
      />

      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-5">
        <TabsList className="flex flex-wrap h-auto gap-1">
          <TabsTrigger value="dashboard" className="gap-1.5">
            <LayoutDashboard className="h-3.5 w-3.5" />
            AI Dashboard
          </TabsTrigger>
          <TabsTrigger value="assistant" className="gap-1.5">
            <MessageSquare className="h-3.5 w-3.5" />
            AI Business Assistant
          </TabsTrigger>
          <TabsTrigger value="recommendations" className="gap-1.5">
            <Sparkles className="h-3.5 w-3.5" />
            Recommendation Center
          </TabsTrigger>
          <TabsTrigger value="leads" className="gap-1.5">
            <Users className="h-3.5 w-3.5" />
            Lead Intelligence
          </TabsTrigger>
          <TabsTrigger value="attendance" className="gap-1.5">
            <Activity className="h-3.5 w-3.5" />
            Attendance Intelligence
          </TabsTrigger>
          <TabsTrigger value="automations" className="gap-1.5">
            <GitBranch className="h-3.5 w-3.5" />
            Automation Suggestions
          </TabsTrigger>
          <TabsTrigger value="settings" className="gap-1.5">
            <Settings2 className="h-3.5 w-3.5" />
            AI Settings
          </TabsTrigger>
        </TabsList>

        <TabsContent value="dashboard">
          <AiDashboard onNavigateTab={setActiveTab} />
        </TabsContent>

        <TabsContent value="assistant">
          <AiCopilotChat />
        </TabsContent>

        <TabsContent value="recommendations">
          <AiRecommendationCenter />
        </TabsContent>

        <TabsContent value="leads">
          <AiLeadIntelligenceView />
        </TabsContent>

        <TabsContent value="attendance">
          <SmartAttendanceIntelligenceView />
        </TabsContent>

        <TabsContent value="automations">
          <AiAutomationSuggestionsView />
        </TabsContent>

        <TabsContent value="settings">
          <AiSettingsView />
        </TabsContent>
      </Tabs>
    </div>
  );
}
