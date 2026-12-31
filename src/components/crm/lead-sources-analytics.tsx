"use client";

import React, { useMemo, useState } from "react";
import { Award, IndianRupee, TrendingUp, Users } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { KpiCard } from "@/components/shared/kpi-card";
import { ChartCard } from "@/components/shared/chart-card";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SelectField } from "@/components/ui/select";
import { Branch, Lead } from "@/types/gym";
import { formatINR } from "@/lib/format";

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
  const [dateWindow, setDateWindow] = useState("dec");

  const sourceStats = useMemo(() => {
    const map: Record<string, { leads: number; converted: number; revenue: number; cpl: number }> = {};
    leads.forEach((l) => {
      const cur = map[l.source] ?? { leads: 0, converted: 0, revenue: 0, cpl: 0 };
      cur.leads += 1;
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
      convRate: Math.round((info.converted / info.leads) * 100),
      cpl: info.cpl,
      revenue: info.revenue,
    }));
  }, [leads]);

  const bestSource = useMemo(() => {
    if (!sourceStats.length) return null;
    return [...sourceStats].sort((a, b) => b.revenue - a.revenue || b.convRate - a.convRate)[0];
  }, [sourceStats]);

  const totalConvertedRev = sourceStats.reduce((s, x) => s + x.revenue, 0);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-white p-3.5">
        <p className="text-xs font-medium text-[#84918D]">
          Attribution &amp; Campaign ROI (Demo CPL Data)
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
              { label: "December 2026", value: "dec" },
              { label: "Q4 2026", value: "q4" },
            ]}
            className="w-36 h-8 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Best Performing Source" value={bestSource?.source ?? "Referral"} delta={`${bestSource?.convRate ?? 0}% conv.`} icon={Award} accent />
        <KpiCard title="Attributed Revenue" value={formatINR(totalConvertedRev)} icon={IndianRupee} accent />
        <KpiCard title="Tracked Sources" value={sourceStats.length} icon={Users} />
        <KpiCard title="Blended Avg CPL (Demo)" value="₹415" delta="-12% MoM" icon={TrendingUp} />
      </div>

      <ChartCard title="Leads & Converted Revenue by Source" description="Channel volume vs pipeline attribution">
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={sourceStats}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#EEF2EA" />
              <XAxis dataKey="source" tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "#84918D" }} axisLine={false} tickLine={false} width={36} />
              <Tooltip />
              <Bar dataKey="leads" name="Total Leads" fill="#202C2B" radius={[4, 4, 0, 0]} />
              <Bar dataKey="converted" name="Converted / Trial Done" fill="#075B55" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </ChartCard>

      <Card>
        <CardHeader>
          <CardTitle>Channel Performance Matrix</CardTitle>
          <CardDescription>Cost per lead (CPL) and converted revenue are demo figures</CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <div className="divide-y divide-[#EEF2EA] md:hidden">
            {sourceStats.map((s) => (
              <div key={s.source} className="py-3 space-y-1 text-xs">
                <div className="flex items-center justify-between font-semibold text-[#202C2B]">
                  <span>{s.source}</span>
                  <span className="font-mono text-[#075B55]">{formatINR(s.revenue)}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2 text-[11px] text-[#84918D]">
                  <span>{s.leads} leads · {s.converted} conv. ({s.convRate}%)</span>
                  <span>CPL: {s.cpl === 0 ? "Organic (₹0)" : formatINR(s.cpl)}</span>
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
                <th className="py-2.5 pr-4">Cost / Lead (Demo)</th>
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
                  <td className="py-3 pr-4 font-mono">{s.cpl === 0 ? "Organic (₹0)" : formatINR(s.cpl)}</td>
                  <td className="py-3 text-right font-mono font-semibold text-[#075B55]">{formatINR(s.revenue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
