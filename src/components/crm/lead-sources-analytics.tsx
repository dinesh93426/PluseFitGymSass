"use client";

import React, { useMemo, useState } from "react";
import { Award, IndianRupee, TrendingUp, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SelectField } from "@/components/ui/select";
import { Branch, Lead } from "@/types/gym";
import { formatINR, getLocalYmd } from "@/lib/format";

export function LeadSourcesAnalyticsView({
  leads,
  branches,
  activeBranchId,
  onBranchChange,
}: {
  leads: Lead[];
  branches: Branch[];
  activeBranchId: string;
  onBranchChange: (id: string) => void;
}) {
  const [dateWindow, setDateWindow] = useState("30d");

  const filteredLeads = useMemo(() => {
    const today = getLocalYmd();
    if (dateWindow === "month") {
      return leads.filter((l) => l.createdAt?.startsWith(today.slice(0, 7)));
    }
    if (dateWindow === "30d") {
      const cutoff = getLocalYmd(-29);
      return leads.filter((l) => !l.createdAt || l.createdAt >= cutoff);
    }
    if (dateWindow === "90d") {
      const cutoff = getLocalYmd(-89);
      return leads.filter((l) => !l.createdAt || l.createdAt >= cutoff);
    }
    return leads;
  }, [leads, dateWindow]);

  const sourceStats = useMemo(() => {
    const map: Record<string, { leads: number; converted: number; revenue: number; pipelineValue: number }> = {};
    filteredLeads.forEach((l) => {
      const cur = map[l.source] ?? { leads: 0, converted: 0, revenue: 0, pipelineValue: 0 };
      cur.leads += 1;
      cur.pipelineValue += l.estimatedValue;
      if (l.stage === "Converted" || l.stage === "Trial Completed") {
        cur.converted += 1;
        cur.revenue += l.estimatedValue;
      }
      map[l.source] = cur;
    });
    return Object.entries(map).map(([source, info]) => ({
      source,
      leads: info.leads,
      converted: info.converted,
      convRate: info.leads > 0 ? Math.round((info.converted / info.leads) * 100) : 0,
      pipelineValue: info.pipelineValue,
      revenue: info.revenue,
    }));
  }, [filteredLeads]);

  const bestSource = useMemo(() => {
    if (!sourceStats.length) return null;
    return [...sourceStats].sort((a, b) => b.revenue - a.revenue || b.convRate - a.convRate)[0];
  }, [sourceStats]);

  const totalConvertedRev = sourceStats.reduce((s, x) => s + x.revenue, 0);
  const totalPipelineVal = sourceStats.reduce((s, x) => s + x.pipelineValue, 0);
  const avgLeadValue = filteredLeads.length > 0 ? Math.round(totalPipelineVal / filteredLeads.length) : 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-white p-3.5">
        <p className="text-xs font-medium text-[#84918D]">
          Live Lead Attribution &amp; Pipeline Value
        </p>
        <div className="flex gap-2">
          <SelectField
            aria-label="Branch"
            value={activeBranchId}
            onChange={(e) => onBranchChange(e.target.value)}
            options={[
              { label: `All Branches (${branches.length})`, value: "all" },
              ...branches.map((b) => ({ label: b.name, value: b.id })),
            ]}
            className="w-44 h-8 text-xs"
          />
          <SelectField
            aria-label="Period"
            value={dateWindow}
            onChange={(e) => setDateWindow(e.target.value)}
            options={[
              { label: "Last 30 Days", value: "30d" },
              { label: "This Month", value: "month" },
              { label: "Last 90 Days", value: "90d" },
              { label: "All Time", value: "all" },
            ]}
            className="w-36 h-8 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Best Performing Source"
          value={bestSource?.source ?? "None yet"}
          delta={bestSource ? `${bestSource.convRate}% conv.` : undefined}
          icon={Award}
          accent
        />
        <KpiCard title="Attributed Revenue" value={formatINR(totalConvertedRev)} icon={IndianRupee} accent />
        <KpiCard title="Tracked Sources" value={sourceStats.length} icon={Users} />
        <KpiCard title="Avg Lead Value" value={formatINR(avgLeadValue)} subtitle="estimated pipeline" icon={TrendingUp} />
      </div>

      <ChartCard title="Leads & Converted Revenue by Source" description="Channel volume vs pipeline attribution">
        <div className="h-64">
          {sourceStats.length === 0 ? (
            <div className="flex h-full items-center justify-center text-xs text-[#84918D]">
              No leads recorded for this period yet.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={sourceStats}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
                <XAxis dataKey="source" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={36} />
                <Tooltip />
                <Bar dataKey="leads" name="Total Leads" fill="#202C2B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="converted" name="Converted / Trial Done" fill="#075B55" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>
      </ChartCard>

      <Card>
        <CardHeader>
          <CardTitle>Channel Performance Matrix</CardTitle>
          <CardDescription>Live conversion metrics calculated from captured leads</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {sourceStats.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#84918D]">No source records available yet.</p>
          ) : (
            <>
              <div className="divide-y divide-[#EEF2EA] md:hidden">
                {sourceStats.map((s) => (
                  <div key={s.source} className="py-3 space-y-1 text-xs">
                    <div className="flex items-center justify-between font-semibold text-[#202C2B]">
                      <span>{s.source}</span>
                      <span className="font-mono text-[#075B55]">{formatINR(s.revenue)}</span>
                    </div>
                    <div className="flex flex-wrap justify-between gap-2 text-[11px] text-[#84918D]">
                      <span>{s.leads} leads · {s.converted} conv. ({s.convRate}%)</span>
                      <span>Pipeline: {formatINR(s.pipelineValue)}</span>
                    </div>
                  </div>
                ))}
              </div>
              <table className="hidden w-full text-left text-xs md:table">
                <thead>
                  <tr className="border-b border-[#E4EAE5] text-[#84918D] uppercase text-[10px]">
                    <th className="py-2.5 pr-4">Lead Source</th>
                    <th className="py-2.5 pr-4">Leads</th>
                    <th className="py-2.5 pr-4">Conversions</th>
                    <th className="py-2.5 pr-4">Conv. Rate</th>
                    <th className="py-2.5 pr-4">Pipeline Value</th>
                    <th className="py-2.5 text-right">Converted Revenue</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EEF2EA]">
                  {sourceStats.map((s) => (
                    <tr key={s.source}>
                      <td className="py-3 pr-4 font-semibold text-[#202C2B]">{s.source}</td>
                      <td className="py-3 pr-4 font-mono">{s.leads}</td>
                      <td className="py-3 pr-4 font-mono">{s.converted}</td>
                      <td className="py-3 pr-4 font-mono text-[#27845C] font-semibold">{s.convRate}%</td>
                      <td className="py-3 pr-4 font-mono">{formatINR(s.pipelineValue)}</td>
                      <td className="py-3 text-right font-mono font-semibold text-[#075B55]">{formatINR(s.revenue)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
