"use client";

import React from "react";
import { PageHeader } from "@/components/shared/page-header";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AdvancedAnalyticsView } from "@/components/admin/advanced-analytics";
import { DataExportCenter } from "@/components/admin/data-export-center";

export default function AnalyticsPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Advanced Business Analytics & Exports"
        description="Executive revenue, P&L, membership retention, attendance, CRM, staff analytics, and centralized CSV/JSON exports (Demo Data)."
      />
      <Tabs defaultValue="analytics" className="space-y-5">
        <TabsList className="bg-white border border-[#E4EAE5]">
          <TabsTrigger value="analytics">Business Analytics</TabsTrigger>
          <TabsTrigger value="exports">Data Export & Reports</TabsTrigger>
        </TabsList>
        <TabsContent value="analytics">
          <AdvancedAnalyticsView />
        </TabsContent>
        <TabsContent value="exports">
          <DataExportCenter />
        </TabsContent>
      </Tabs>
    </div>
  );
}
