"use client";

import React from "react";
import { Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useGymStore } from "@/store/useGymStore";
import { ALL_LEAD_STAGES } from "./leads-table-and-kanban";
import { LEAD_SOURCES } from "./lead-form";
import { toast } from "sonner";

export function CrmSettingsView() {
  const settings = useGymStore((s) => s.crmSettings);
  const updateCrmSettings = useGymStore((s) => s.updateCrmSettings);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Assignment &amp; Duplicate Detection</CardTitle>
            <CardDescription>Prevent duplicate leads and automate counselor routing</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Round-Robin Lead Assignment</p>
                <p className="text-[#84918D]">Distribute incoming web/Instagram leads evenly across staff</p>
              </div>
              <Switch
                checked={settings.autoAssignRoundRobin}
                onCheckedChange={(v) => updateCrmSettings({ autoAssignRoundRobin: v })}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Duplicate Phone Detection</p>
                <p className="text-[#84918D]">Block creating leads with an existing Indian mobile number</p>
              </div>
              <Switch
                checked={settings.duplicateCheckPhone}
                onCheckedChange={(v) => updateCrmSettings({ duplicateCheckPhone: v })}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Duplicate Email Detection</p>
                <p className="text-[#84918D]">Block creating leads with an existing email address</p>
              </div>
              <Switch
                checked={settings.duplicateCheckEmail}
                onCheckedChange={(v) => updateCrmSettings({ duplicateCheckEmail: v })}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Follow-up &amp; Trial Booking Rules</CardTitle>
            <CardDescription>SLA timers and paid trial defaults</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Follow-up Reminder SLA (Hrs)</Label>
                <Input
                  type="number"
                  min={1}
                  max={72}
                  value={settings.followUpReminderHours}
                  onChange={(e) => updateCrmSettings({ followUpReminderHours: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label>Default Trial Duration (Min)</Label>
                <Input
                  type="number"
                  min={20}
                  max={120}
                  value={settings.defaultTrialDurationMin}
                  onChange={(e) => updateCrmSettings({ defaultTrialDurationMin: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Allow Paid Trial Passes</p>
                <p className="text-[#84918D]">Enable 1-on-1 paid assessment trials alongside free trials</p>
              </div>
              <Switch
                checked={settings.allowPaidTrials}
                onCheckedChange={(v) => updateCrmSettings({ allowPaidTrials: v })}
              />
            </div>

            <div className="space-y-1">
              <Label>Default Paid Trial Fee (₹)</Label>
              <Input
                type="number"
                min={99}
                value={settings.defaultTrialFeeInr}
                onChange={(e) => updateCrmSettings({ defaultTrialFeeInr: Number(e.target.value) })}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Configured Pipeline Stages &amp; Lead Sources</CardTitle>
            <CardDescription>Active CRM stages and attribution channels</CardDescription>
          </div>
          <Button size="sm" onClick={() => toast.success("Saved CRM preferences locally")}>
            <Save className="h-3.5 w-3.5" />
            Save CRM Settings
          </Button>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
          <div className="space-y-2">
            <p className="font-semibold text-[#202C2B]">Pipeline Stages ({ALL_LEAD_STAGES.length})</p>
            <div className="flex flex-wrap gap-1.5">
              {ALL_LEAD_STAGES.map((st) => (
                <span key={st} className="rounded-full border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-1 font-medium">
                  {st}
                </span>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <p className="font-semibold text-[#202C2B]">Lead Sources ({LEAD_SOURCES.length})</p>
            <div className="flex flex-wrap gap-1.5">
              {LEAD_SOURCES.map((src) => (
                <span key={src} className="rounded-full border border-[#A8D5C8] bg-[#E8F3EF] px-3 py-1 font-medium text-[#075B55]">
                  {src}
                </span>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
