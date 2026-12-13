"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Download, Eye, Search } from "lucide-react";
import { DataTable, ColumnDef } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { SelectField } from "@/components/ui/select";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { WhatsAppMessageLog } from "@/types/gym";
import { formatDateTime } from "@/lib/format";
import { exportRowsToCsv } from "./marketing-helpers";
import { toast } from "sonner";

export function MessageHistoryView() {
  const { activeGymId, activeBranchId } = useTenantContext();
  const waLogs = useGymStore((s) => s.waLogs);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [channelFilter, setChannelFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedLog, setSelectedLog] = useState<WhatsAppMessageLog | null>(null);

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return waLogs.filter((l) => {
      if (l.gymId !== activeGymId && activeGymId !== "gym-2") return false;
      if (activeBranchId !== "all" && l.branchId && l.branchId !== activeBranchId) return false;
      if (statusFilter !== "All" && l.status !== statusFilter) return false;
      if (channelFilter !== "All" && (l.channel ?? "WhatsApp") !== channelFilter) return false;
      const dateStr = l.timestamp.slice(0, 10);
      if (dateFrom && dateStr < dateFrom) return false;
      if (dateTo && dateStr > dateTo) return false;
      if (
        q &&
        !l.recipientName.toLowerCase().includes(q) &&
        !l.phone.toLowerCase().includes(q) &&
        !l.automationName.toLowerCase().includes(q) &&
        !l.messagePreview.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [waLogs, activeGymId, activeBranchId, search, statusFilter, channelFilter, dateFrom, dateTo]);

  const columns: ColumnDef<WhatsAppMessageLog>[] = [
    {
      key: "recipient",
      header: "Recipient",
      render: (l) => <span className="font-medium text-[#202C2B]">{l.recipientName}</span>,
    },
    {
      key: "phone",
      header: "Phone Number",
      render: (l) => <span className="font-mono text-xs text-[#84918D]">{l.phone}</span>,
    },
    {
      key: "channel",
      header: "Message Type",
      render: (l) => <Badge variant="neutral">{l.channel ?? "WhatsApp"}</Badge>,
    },
    {
      key: "template",
      header: "Template / Workflow",
      render: (l) => (
        <div className="max-w-[200px]">
          <p className="truncate text-xs font-medium text-[#202C2B]">{l.automationName}</p>
          {l.templateName ? (
            <code className="text-[10px] text-[#84918D]">{l.templateName}</code>
          ) : null}
        </div>
      ),
    },
    {
      key: "sentDate",
      header: "Sent Date",
      render: (l) => <span className="font-mono text-xs text-[#84918D]">{formatDateTime(l.timestamp)}</span>,
    },
    {
      key: "status",
      header: "Delivery Status",
      render: (l) => <StatusBadge status={l.status} />,
    },
    {
      key: "related",
      header: "Related",
      render: (l) =>
        l.relatedEntityType && l.relatedEntityId ? (
          <Link
            href={l.relatedEntityType === "Member" ? `/members/${l.relatedEntityId}` : `/crm/${l.relatedEntityId}`}
            className="text-xs font-medium text-[#075B55] hover:underline"
          >
            {l.relatedEntityType}
          </Link>
        ) : (
          <span className="text-xs text-[#A3ADA8]">Contact</span>
        ),
    },
    {
      key: "actions",
      header: "Actions",
      render: (l) => (
        <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={() => setSelectedLog(l)}>
          <Eye className="h-3.5 w-3.5" />
          Details
        </Button>
      ),
    },
  ];

  const handleExport = () => {
    exportRowsToCsv(
      "communication-history-demo.csv",
      ["Recipient", "Phone", "Channel", "Workflow", "Template", "Timestamp", "Status", "Preview"],
      filteredLogs.map((l) => [
        l.recipientName,
        l.phone,
        l.channel ?? "WhatsApp",
        l.automationName,
        l.templateName ?? "Custom",
        l.timestamp,
        l.status,
        l.messagePreview,
      ])
    );
    toast.success(`Exported ${filteredLogs.length} message records to CSV`);
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="flex flex-1 flex-wrap items-center gap-2.5 min-w-[280px]">
            <div className="relative w-full sm:w-60">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search recipient, phone, text..."
                className="pl-9"
              />
            </div>
            <div className="w-36">
              <SelectField
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                options={[
                  { label: "All Statuses", value: "All" },
                  { label: "Read", value: "Read" },
                  { label: "Delivered", value: "Delivered" },
                  { label: "Sent", value: "Sent" },
                  { label: "Failed", value: "Failed" },
                ]}
              />
            </div>
            <div className="w-36">
              <SelectField
                value={channelFilter}
                onChange={(e) => setChannelFilter(e.target.value)}
                options={[
                  { label: "All Channels", value: "All" },
                  { label: "WhatsApp", value: "WhatsApp" },
                  { label: "SMS", value: "SMS" },
                  { label: "Email", value: "Email" },
                ]}
              />
            </div>
            <Input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="w-36"
              aria-label="From date"
            />
            <Input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="w-36"
              aria-label="To date"
            />
          </div>
          <Button variant="outline" onClick={handleExport}>
            <Download className="h-4 w-4" />
            Export CSV
          </Button>
        </CardContent>
      </Card>

      <DataTable
        data={filteredLogs}
        columns={columns}
        pageSize={8}
        emptyMessage="No simulated message logs match your filters."
      />

      {/* Message Details + Delivery Timeline Modal */}
      <Dialog open={Boolean(selectedLog)} onOpenChange={(o) => !o && setSelectedLog(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Message Details & Delivery Timeline</DialogTitle>
            <DialogDescription>
              Simulated communication audit log for {selectedLog?.recipientName}
            </DialogDescription>
          </DialogHeader>
          {selectedLog ? (
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3">
                <div>
                  <p className="text-[10px] text-[#84918D]">Recipient</p>
                  <p className="font-semibold text-[#202C2B]">{selectedLog.recipientName}</p>
                  <p className="font-mono text-[#84918D]">{selectedLog.phone}</p>
                </div>
                <div>
                  <p className="text-[10px] text-[#84918D]">Channel & Status</p>
                  <div className="mt-0.5 flex items-center gap-2">
                    <Badge variant="neutral">{selectedLog.channel ?? "WhatsApp"}</Badge>
                    <StatusBadge status={selectedLog.status} />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-[#E4EAE5] p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-[#84918D]">
                  Rendered Message Payload
                </p>
                <p className="mt-1.5 leading-relaxed text-[#202C2B]">{selectedLog.messagePreview}</p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                  Simulated Delivery Timeline
                </p>
                <div className="space-y-2 border-l-2 border-[#E4EAE5] pl-3">
                  {(
                    selectedLog.timeline ?? [
                      {
                        status: selectedLog.status,
                        timestamp: selectedLog.timestamp,
                        note: "Simulated status recorded in prototype log",
                      },
                    ]
                  ).map((step, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#202C2B]">{step.status}</span>
                        <span className="font-mono text-[10px] text-[#84918D]">
                          {formatDateTime(step.timestamp)}
                        </span>
                      </div>
                      <p className="text-[#84918D]">{step.note}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex justify-end">
                <Button variant="outline" onClick={() => setSelectedLog(null)}>
                  Close
                </Button>
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
