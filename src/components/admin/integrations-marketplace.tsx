"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  CheckCircle2,
  CreditCard,
  Database,
  FileSpreadsheet,
  Lock,
  MessageSquareText,
  Plug,
  ScanLine,
  Search,
  Settings2,
} from "lucide-react";
import { useGymStore } from "@/store/useGymStore";
import { IntegrationCategory, IntegrationItem } from "@/types/gym";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";

const CATEGORY_ICON: Record<IntegrationCategory, React.ElementType> = {
  Payments: CreditCard,
  Messaging: MessageSquareText,
  Analytics: BarChart3,
  Storage: Database,
  Accounting: FileSpreadsheet,
  Hardware: ScanLine,
};

const CATEGORIES: ("All" | IntegrationCategory)[] = [
  "All",
  "Payments",
  "Messaging",
  "Analytics",
  "Storage",
  "Accounting",
  "Hardware",
];

function IntegrationConfigDialog({
  item,
  open,
  onOpenChange,
  onSave,
}: {
  item: IntegrationItem | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSave: (id: string, config: Record<string, string>, connect: boolean) => void;
}) {
  const [draftConfig, setDraftConfig] = useState<Record<string, string>>(
    item?.maskedConfig ?? { "Endpoint / Identifier": "demo-placeholder-••••" }
  );

  if (!item) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[480px]">
        <DialogHeader>
          <DialogTitle>Configure {item.name}</DialogTitle>
          <DialogDescription>
            Demo configuration with masked placeholders. Never enter live production secrets in frontend prototypes.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-2 text-xs text-[#84918D]">
            <Lock className="h-3.5 w-3.5 text-[#075B55]" />
            <span>Secrets are masked (`••••`) and simulated locally until backend vault integration.</span>
          </div>
          {Object.entries(draftConfig).map(([key, value]) => (
            <div key={key} className="space-y-1.5">
              <Label className="text-xs">{key}</Label>
              <Input
                value={value}
                onChange={(e) => setDraftConfig((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            className="bg-[#075B55] text-white hover:bg-[#064943]"
            onClick={() => {
              onSave(item.id, draftConfig, true);
              onOpenChange(false);
            }}
          >
            Save & Simulate Connect
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function IntegrationsMarketplace() {
  const integrations = useGymStore((s) => s.integrations);
  const toggleIntegration = useGymStore((s) => s.toggleIntegration);
  const updateIntegrationConfig = useGymStore((s) => s.updateIntegrationConfig);

  const [category, setCategory] = useState<"All" | IntegrationCategory>("All");
  const [query, setQuery] = useState("");
  const [configItem, setConfigItem] = useState<IntegrationItem | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return integrations.filter((item) => {
      if (category !== "All" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.provider.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q)
      );
    });
  }, [integrations, category, query]);

  const connectedCount = integrations.filter((i) => i.connected).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-white p-4">
        <div className="flex items-center gap-2.5">
          <Plug className="h-5 w-5 text-[#075B55]" />
          <div>
            <p className="text-sm font-semibold text-[#202C2B]">
              {connectedCount} of {integrations.length} Integrations Active (Simulated)
            </p>
            <p className="text-xs text-[#84918D]">
              Masked placeholder configs only — no external API keys are exposed or transmitted.
            </p>
          </div>
        </div>
        <div className="relative w-full sm:w-[260px]">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#A3ADA8]" />
          <Input
            placeholder="Search integrations..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="pl-9 bg-white"
          />
        </div>
      </div>

      <Card className="flex flex-wrap items-center justify-between gap-4 border-[#A8D5C8] bg-[#E8F3EF]/60 p-4">
        <div className="flex items-start gap-3">
          <MessageSquareText className="mt-0.5 h-5 w-5 text-[#075B55]" />
          <div>
            <p className="text-sm font-semibold text-[#202C2B]">WhatsApp Business Cloud API</p>
            <p className="mt-1 text-xs text-[#84918D]">
              Connect and manage this organization&apos;s own Meta WABA, templates, consent, campaigns, and delivery status.
            </p>
          </div>
        </div>
        <Link href="/whatsapp">
          <Button variant="outline">Manage WhatsApp Business</Button>
        </Link>
      </Card>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap gap-2">
        {CATEGORIES.map((cat) => (
          <Button
            key={cat}
            size="sm"
            variant={category === cat ? "default" : "outline"}
            className={category === cat ? "bg-[#075B55] text-white hover:bg-[#064943]" : "bg-white"}
            onClick={() => setCategory(cat)}
          >
            {cat}
          </Button>
        ))}
      </div>

      {/* Cards Grid */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {filtered.map((item) => {
          const Icon = CATEGORY_ICON[item.category] ?? Plug;
          return (
            <Card key={item.id} className="flex flex-col justify-between border-[#E4EAE5] p-5 space-y-4">
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#E4EAE5] bg-[#EEF2EA]">
                      <Icon className="h-5 w-5 text-[#075B55]" />
                    </div>
                    <div>
                      <h3 className="text-sm font-semibold text-[#202C2B]">{item.name}</h3>
                      <p className="text-[11px] text-[#84918D]">{item.provider}</p>
                    </div>
                  </div>
                  <Switch
                    checked={item.connected}
                    onCheckedChange={() => {
                      toggleIntegration(item.id);
                      toast.success(
                        `${item.name} ${item.connected ? "disconnected" : "connected (Demo Simulation)"}.`
                      );
                    }}
                  />
                </div>
                <p className="text-xs leading-relaxed text-[#84918D]">{item.description}</p>
              </div>

              <div className="flex items-center justify-between border-t border-[#EEF2EA] pt-3">
                <div className="flex items-center gap-1.5">
                  <Badge variant={item.connected ? "success" : "neutral"}>
                    {item.connected && <CheckCircle2 className="mr-1 h-3 w-3" />}
                    {item.connected ? "Connected (Demo)" : "Not Connected"}
                  </Badge>
                  <Badge variant="neutral" className="text-[10px]">{item.category}</Badge>
                </div>
                <Button size="sm" variant="outline" onClick={() => setConfigItem(item)}>
                  <Settings2 className="mr-1 h-3.5 w-3.5" />
                  Configure
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      <IntegrationConfigDialog
        key={configItem?.id ?? "closed"}
        item={configItem}
        open={Boolean(configItem)}
        onOpenChange={(o) => !o && setConfigItem(null)}
        onSave={(id, config, connect) => {
          updateIntegrationConfig(id, config, connect);
          toast.success("Integration demo configuration saved.");
        }}
      />
    </div>
  );
}
