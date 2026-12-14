"use client";

import React, { useEffect, useState } from "react";
import { Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  attendanceService,
  type AttendanceSettingsData,
} from "@/services/attendance.service";
import { toast } from "sonner";

type BooleanSettingKey = {
  [K in keyof AttendanceSettingsData]: AttendanceSettingsData[K] extends boolean ? K : never;
}[keyof AttendanceSettingsData];

const booleanSettings: Array<{
  key: BooleanSettingKey;
  title: string;
  description: string;
}> = [
  {
    key: "allowExpiredOverride",
    title: "Allow expired membership override",
    description: "Permit authorized staff to admit a member with an expired membership.",
  },
  {
    key: "allowFrozenCheckIn",
    title: "Allow frozen membership check-in",
    description: "Allow entry while a membership is frozen.",
  },
  {
    key: "allowPendingPaymentCheckIn",
    title: "Allow check-in with pending payment",
    description: "Allow entry when the membership has an outstanding balance.",
  },
  {
    key: "enforceBranchMatch",
    title: "Enforce branch match",
    description: "Require the check-in branch to match the member's permitted branch.",
  },
  {
    key: "requireBranchSpecificQr",
    title: "Require branch-specific QR",
    description: "Only accept QR credentials issued for the check-in branch.",
  },
  {
    key: "notifyOnCheckIn",
    title: "Notify on check-in",
    description: "Send an organization notification after a successful check-in.",
  },
  {
    key: "notifyOnCheckOut",
    title: "Notify on check-out",
    description: "Send an organization notification after a member checks out.",
  },
  {
    key: "notifyOnRejectedCheckIn",
    title: "Notify on rejected check-in",
    description: "Alert staff when membership rules reject entry.",
  },
];

export function AttendanceSettingsView() {
  const [settings, setSettings] = useState<AttendanceSettingsData | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void attendanceService
      .getSettings()
      .then((result) => {
        if (active) {
          setSettings(result);
          setLoadError(null);
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(error instanceof Error ? error.message : "Could not load attendance settings.");
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const updateSetting = <K extends keyof AttendanceSettingsData>(
    key: K,
    value: AttendanceSettingsData[K]
  ) => {
    setSettings((current) => (current ? { ...current, [key]: value } : current));
  };

  const saveSettings = async () => {
    if (!settings) return;
    setIsSaving(true);
    try {
      const updated = await attendanceService.updateSettings(settings);
      setSettings(updated);
      toast.success("Attendance settings saved.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save attendance settings.");
    } finally {
      setIsSaving(false);
    }
  };

  if (!settings) {
    return (
      <Card className="p-6 text-sm text-[#84918D]">
        {loadError ? `Attendance settings could not be loaded: ${loadError}` : "Loading attendance settings…"}
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Membership Access Rules</CardTitle>
            <CardDescription>Organization-wide limits and automatic attendance rules.</CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1">
              <Label>Grace Period (Days)</Label>
              <Input
                type="number"
                min={0}
                max={90}
                value={settings.gracePeriodDays}
                onChange={(event) => updateSetting("gracePeriodDays", Number(event.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label>Maximum Occupancy per Branch</Label>
              <Input
                type="number"
                min={1}
                max={10000}
                value={settings.maxOccupancyPerBranch}
                onChange={(event) => updateSetting("maxOccupancyPerBranch", Number(event.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label>Auto Check-Out After (Hours)</Label>
              <Input
                type="number"
                min={1}
                max={48}
                value={settings.autoCheckoutHours}
                onChange={(event) => updateSetting("autoCheckoutHours", Number(event.target.value))}
              />
            </div>
            <div className="space-y-1">
              <Label>Inactive Alert Threshold (Days)</Label>
              <Input
                type="number"
                min={3}
                max={180}
                value={settings.lowAttendanceInactiveDays}
                onChange={(event) => updateSetting("lowAttendanceInactiveDays", Number(event.target.value))}
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <Label>Attendance Decline Alert Threshold (%)</Label>
              <Input
                type="number"
                min={10}
                max={95}
                value={settings.declineDropPctThreshold}
                onChange={(event) => updateSetting("declineDropPctThreshold", Number(event.target.value))}
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Check-In Permissions &amp; Notifications</CardTitle>
            <CardDescription>Changes are saved to this organization&apos;s attendance settings.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {booleanSettings.map((setting) => (
              <div
                key={setting.key}
                className="flex items-center justify-between gap-4 rounded-lg border border-[#E4EAE5] p-3"
              >
                <div>
                  <p className="text-xs font-semibold text-[#202C2B]">{setting.title}</p>
                  <p className="text-[11px] text-[#84918D]">{setting.description}</p>
                </div>
                <Switch
                  checked={settings[setting.key]}
                  onCheckedChange={(checked) => updateSetting(setting.key, checked)}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="flex justify-end">
        <Button onClick={() => void saveSettings()} disabled={isSaving}>
          <Save className="h-3.5 w-3.5" />
          {isSaving ? "Saving..." : "Save Attendance Settings"}
        </Button>
      </div>
    </div>
  );
}
