"use client";

import React from "react";
import { Save } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useGymStore } from "@/store/useGymStore";
import { Branch } from "@/types/gym";
import { toast } from "sonner";

export function AttendanceSettingsView({ branches }: { branches: Branch[] }) {
  const settings = useGymStore((s) => s.attendanceSettings);
  const updateSettings = useGymStore((s) => s.updateAttendanceSettings);
  const updateBranch = useGymStore((s) => s.updateBranch);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Club Hours & Access Rules */}
        <Card>
          <CardHeader>
            <CardTitle>Club Hours &amp; Check-In Restrictions</CardTitle>
            <CardDescription>Global operating window and duplicate-scan guardrails</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Gym Opening Time</Label>
                <Input
                  type="time"
                  value={settings.openTime}
                  onChange={(e) => updateSettings({ openTime: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Gym Closing Time</Label>
                <Input
                  type="time"
                  value={settings.closeTime}
                  onChange={(e) => updateSettings({ closeTime: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Allowed Check-in Start</Label>
                <Input
                  type="time"
                  value={settings.allowedCheckInStart}
                  onChange={(e) => updateSettings({ allowedCheckInStart: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Allowed Check-in End</Label>
                <Input
                  type="time"
                  value={settings.allowedCheckInEnd}
                  onChange={(e) => updateSettings({ allowedCheckInEnd: e.target.value })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Prevent Duplicate Check-ins</p>
                <p className="text-[#84918D]">Block re-entry while member is already checked in</p>
              </div>
              <Switch
                checked={settings.preventDuplicateCheckIn}
                onCheckedChange={(v) => updateSettings({ preventDuplicateCheckIn: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Duplicate Cooldown (Hours)</Label>
                <Input
                  type="number"
                  min={1}
                  max={24}
                  value={settings.duplicateCooldownHours}
                  onChange={(e) => updateSettings({ duplicateCooldownHours: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label>Maximum Floor Occupancy</Label>
                <Input
                  type="number"
                  min={20}
                  max={1000}
                  value={settings.maxOccupancy}
                  onChange={(e) => updateSettings({ maxOccupancy: Number(e.target.value) })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Auto Checkout, QR & Notification Rules */}
        <Card>
          <CardHeader>
            <CardTitle>QR, Auto-Checkout &amp; Alerts</CardTitle>
            <CardDescription>Configure automated session expiry and staff notifications</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Automatic Checkout</p>
                <p className="text-[#84918D]">Auto-close sessions after max workout duration</p>
              </div>
              <Switch
                checked={settings.autoCheckoutEnabled}
                onCheckedChange={(v) => updateSettings({ autoCheckoutEnabled: v })}
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Auto-Checkout After (Min)</Label>
                <Input
                  type="number"
                  min={30}
                  max={360}
                  value={settings.autoCheckoutMinutes}
                  onChange={(e) => updateSettings({ autoCheckoutMinutes: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label>Dynamic QR Refresh (Sec)</Label>
                <Input
                  type="number"
                  min={10}
                  max={120}
                  value={settings.qrRefreshSeconds}
                  onChange={(e) => updateSettings({ qrRefreshSeconds: Number(e.target.value) })}
                />
              </div>
            </div>

            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
              <div>
                <p className="font-semibold text-[#202C2B]">Notify Manager on Denied Scan</p>
                <p className="text-[#84918D]">Instant alert on expired or due-blocked turnstile scans</p>
              </div>
              <Switch
                checked={settings.notifyOnDeniedScan}
                onCheckedChange={(v) => updateSettings({ notifyOnDeniedScan: v })}
              />
            </div>

            <div className="space-y-1">
              <Label>Inactivity Alert Threshold (Days)</Label>
              <Input
                type="number"
                min={3}
                max={60}
                value={settings.notifyOnInactiveDays}
                onChange={(e) => updateSettings({ notifyOnInactiveDays: Number(e.target.value) })}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Branch-Specific Attendance Settings */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Branch-Specific Operating Hours &amp; Capacity</CardTitle>
            <CardDescription>Adjust per-club capacity and hours independently</CardDescription>
          </div>
          <Button size="sm" onClick={() => toast.success("Saved all attendance settings locally")}>
            <Save className="h-3.5 w-3.5" />
            Save All Settings
          </Button>
        </CardHeader>
        <CardContent className="space-y-3 text-xs">
          {branches.map((br) => (
            <div key={br.id} className="grid grid-cols-1 gap-3 rounded-lg border border-[#E4EAE5] p-3 sm:grid-cols-3 sm:items-center">
              <div>
                <p className="font-semibold text-[#202C2B]">{br.name}</p>
                <p className="text-[#84918D] font-mono">{br.code} · {br.city}</p>
              </div>
              <div className="space-y-1">
                <Label>Open Hours</Label>
                <Input
                  value={br.openHours}
                  onChange={(e) => updateBranch(br.id, { openHours: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Club Capacity</Label>
                <Input
                  type="number"
                  value={br.capacity}
                  onChange={(e) => updateBranch(br.id, { capacity: Number(e.target.value) })}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
