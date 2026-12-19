"use client";

import React, { useEffect, useState } from "react";
import { MessageSquareText, Save } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { memberPortalService } from "@/services/member-portal.service";

export function WhatsAppPaymentSettingsCard() {
  const [number, setNumber] = useState("");
  const [template, setTemplate] = useState("");
  const [connectedApiNumber, setConnectedApiNumber] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        const res = await memberPortalService.getWhatsAppPaymentSettings();
        setNumber(res.whatsappBusinessNumber || res.connectedCloudApiNumber || "");
        setTemplate(res.whatsappPaymentTemplate || res.defaultTemplate);
        setConnectedApiNumber(res.connectedCloudApiNumber);
      } catch {
        // ignore if user lacks permission
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function handleSave() {
    setSaving(true);
    try {
      await memberPortalService.saveWhatsAppPaymentSettings({
        whatsappBusinessNumber: number.trim(),
        whatsappPaymentTemplate: template.trim() || undefined,
      });
      toast.success("WhatsApp payment request settings saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save WhatsApp settings");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return <Card className="p-6 border-[#E4EAE5] h-40 animate-pulse bg-[#EEF2EA]" />;
  }

  return (
    <Card className="p-6 border-[#E4EAE5] space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-[#202C2B]">
            <MessageSquareText className="h-5 w-5 text-[#075B55]" />
            Member Portal WhatsApp Payment Integration
          </h3>
          <p className="mt-1 text-xs text-[#84918D]">
            When members click &ldquo;Pay Through WhatsApp&rdquo; in the Member Portal, WhatsApp opens with this configured number and message template. Payments remain Pending until verified by your team.
          </p>
        </div>
        <Badge variant={number ? "success" : "warning"}>
          {number ? "Configured" : "Pending Setup"}
        </Badge>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="waPayNum">Gym Owner WhatsApp Business Number</Label>
          <Input
            id="waPayNum"
            placeholder="e.g. 919876543210"
            value={number}
            onChange={(e) => setNumber(e.target.value)}
          />
          <p className="text-[11px] text-[#84918D]">
            Include country code without spaces (e.g. 91 for India).
            {connectedApiNumber ? ` Connected Cloud API: ${connectedApiNumber}` : ""}
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="waPayTpl">Pre-filled WhatsApp Payment Message Template</Label>
        <Textarea
          id="waPayTpl"
          rows={8}
          value={template}
          onChange={(e) => setTemplate(e.target.value)}
          className="font-mono text-xs"
        />
        <p className="text-[11px] text-[#84918D]">
          Supported placeholders:{" "}
          <code className="font-mono">{"{{memberName}}"}</code>,{" "}
          <code className="font-mono">{"{{memberCode}}"}</code>,{" "}
          <code className="font-mono">{"{{gymName}}"}</code>,{" "}
          <code className="font-mono">{"{{branchName}}"}</code>,{" "}
          <code className="font-mono">{"{{planName}}"}</code>,{" "}
          <code className="font-mono">{"{{pendingAmount}}"}</code>,{" "}
          <code className="font-mono">{"{{paymentRef}}"}</code>
        </p>
      </div>

      <div className="flex justify-end">
        <Button
          size="sm"
          className="bg-[#075B55] text-white hover:bg-[#064A45]"
          disabled={saving}
          onClick={() => void handleSave()}
        >
          <Save className="mr-1.5 h-4 w-4" />
          Save WhatsApp Payment Config
        </Button>
      </div>
    </Card>
  );
}
