"use client";

import React, { useState } from "react";
import { Mail, MessageSquareText, Plus, Save, ShieldOff, Smartphone, Trash2 } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { CommunicationChannel } from "@/types/gym";
import { TEMPLATE_CATEGORIES } from "./marketing-helpers";
import { toast } from "sonner";

export function CommunicationSettingsView() {
  const { activeGymId } = useTenantContext();
  const commSettings = useGymStore((s) => s.commSettings);
  const waTemplates = useGymStore((s) => s.waTemplates);
  const optOuts = useGymStore((s) => s.optOuts);
  const updateCommSettings = useGymStore((s) => s.updateCommSettings);
  const addOptOut = useGymStore((s) => s.addOptOut);
  const removeOptOut = useGymStore((s) => s.removeOptOut);

  const [form, setForm] = useState(commSettings);

  // Add Opt-out form
  const [optName, setOptName] = useState("");
  const [optPhone, setOptPhone] = useState("");
  const [optReason, setOptReason] = useState("Member opted out via desk / STOP");
  const [optChannel, setOptChannel] = useState<CommunicationChannel>("WhatsApp");

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updateCommSettings(form);
    toast.success("Communication & automation settings saved locally");
  };

  const handleAddOptOut = (e: React.FormEvent) => {
    e.preventDefault();
    if (!optName.trim() || !optPhone.trim()) return;
    addOptOut({
      gymId: activeGymId,
      name: optName.trim(),
      phone: optPhone.trim(),
      channels: [optChannel],
      reason: optReason.trim() || "Unsubscribed",
      entityType: "Member",
    });
    toast.success(`Added ${optName} to opt-out list (excluded from future campaigns)`);
    setOptName("");
    setOptPhone("");
  };

  return (
    <div className="space-y-6">
      <form onSubmit={handleSaveSettings} className="space-y-6">
        {/* Business Profile & Channel Integration Setup */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <MessageSquareText className="h-4 w-4 text-[#075B55]" />
                  WhatsApp Setup (Demo)
                </CardTitle>
                <Badge variant="info">Sandbox</Badge>
              </div>
              <CardDescription>Business profile & WhatsApp sender ID</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Business Profile Name</Label>
                <Input
                  value={form.businessProfileName}
                  onChange={(e) => setForm({ ...form, businessProfileName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>WhatsApp Display Name</Label>
                <Input
                  value={form.whatsappDisplayName}
                  onChange={(e) => setForm({ ...form, whatsappDisplayName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>Business Phone (Sample)</Label>
                <Input
                  value={form.whatsappPhoneNumber}
                  onChange={(e) => setForm({ ...form, whatsappPhoneNumber: e.target.value })}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Smartphone className="h-4 w-4 text-[#0EA5E9]" />
                  SMS Integration (Demo)
                </CardTitle>
                <Switch
                  checked={form.smsEnabledDemo}
                  onCheckedChange={(v) => setForm({ ...form, smsEnabledDemo: v })}
                />
              </div>
              <CardDescription>TRAI DLT header & Entity ID (Indian SMS)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>DLT Sender ID (6 chars)</Label>
                <Input
                  value={form.smsSenderId}
                  onChange={(e) => setForm({ ...form, smsSenderId: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>DLT Principal Entity ID</Label>
                <Input
                  value={form.smsDltEntityId}
                  onChange={(e) => setForm({ ...form, smsDltEntityId: e.target.value })}
                />
              </div>
              <p className="text-[11px] text-[#84918D]">
                Simulated only — no live SMS gateway connected yet.
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Mail className="h-4 w-4 text-[#0B7168]" />
                  Email Campaign Settings (Demo)
                </CardTitle>
                <Switch
                  checked={form.emailEnabledDemo}
                  onCheckedChange={(v) => setForm({ ...form, emailEnabledDemo: v })}
                />
              </div>
              <CardDescription>Campaign sender identity and preferences</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label>Sender Name</Label>
                <Input
                  value={form.emailFromName}
                  onChange={(e) => setForm({ ...form, emailFromName: e.target.value })}
                />
              </div>
              <div className="space-y-1">
                <Label>From Address</Label>
                <Input
                  value={form.emailFromAddress}
                  onChange={(e) => setForm({ ...form, emailFromAddress: e.target.value })}
                />
              </div>
              <p className="text-[11px] text-[#84918D]">
                Verification and password-reset emails use the platform&apos;s Resend configuration. Receipts and newsletters in this screen are not wired to backend delivery.
              </p>
            </CardContent>
          </Card>
        </div>

        {/* Automation Limits, Consent & Notifications */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Automation Limits, Quiet Hours & Consent</CardTitle>
              <CardDescription>Guardrails to prevent over-messaging and respect member opt-outs</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label>Daily Limit / Member</Label>
                  <Input
                    type="number"
                    min={1}
                    max={10}
                    value={form.dailyAutomationLimitPerMember}
                    onChange={(e) =>
                      setForm({ ...form, dailyAutomationLimitPerMember: Number(e.target.value) || 1 })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label>Quiet Hours Start</Label>
                  <Input
                    type="time"
                    value={form.quietHoursStart}
                    onChange={(e) => setForm({ ...form, quietHoursStart: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label>Quiet Hours End</Label>
                  <Input
                    type="time"
                    value={form.quietHoursEnd}
                    onChange={(e) => setForm({ ...form, quietHoursEnd: e.target.value })}
                  />
                </div>
              </div>

              <div className="space-y-3 pt-1">
                <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
                  <div>
                    <p className="text-xs font-semibold text-[#202C2B]">Auto-exclude Opted-out Contacts</p>
                    <p className="text-[11px] text-[#84918D]">
                      Automatically removes unsubscribed members/leads from campaign audiences
                    </p>
                  </div>
                  <Switch
                    checked={form.autoExcludeOptOuts}
                    onCheckedChange={(v) => setForm({ ...form, autoExcludeOptOuts: v })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
                  <div>
                    <p className="text-xs font-semibold text-[#202C2B]">Require Explicit Promotional Opt-in</p>
                    <p className="text-[11px] text-[#84918D]">
                      Enforce opt-in consent before sending Marketing category templates
                    </p>
                  </div>
                  <Switch
                    checked={form.requireExplicitOptIn}
                    onCheckedChange={(v) => setForm({ ...form, requireExplicitOptIn: v })}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3">
                  <div>
                    <p className="text-xs font-semibold text-[#202C2B]">Notify Desk on Failed Deliveries</p>
                    <p className="text-[11px] text-[#84918D]">
                      Flag unreachable numbers in Notification Centre
                    </p>
                  </div>
                  <Switch
                    checked={form.notifyOnFailedDelivery}
                    onCheckedChange={(v) => setForm({ ...form, notifyOnFailedDelivery: v })}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Default Message Templates</CardTitle>
              <CardDescription>Default templates mapped to gym triggers</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
              {TEMPLATE_CATEGORIES.slice(0, 6).map((cat) => (
                <div key={cat} className="grid grid-cols-1 items-center gap-2 sm:grid-cols-2">
                  <span className="text-xs font-medium text-[#202C2B]">{cat}</span>
                  <SelectField
                    value={form.defaultTemplates[cat] ?? waTemplates[0]?.name ?? ""}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        defaultTemplates: { ...form.defaultTemplates, [cat]: e.target.value },
                      })
                    }
                    options={waTemplates.map((t) => ({ label: t.name, value: t.name }))}
                  />
                </div>
              ))}
            </CardContent>
          </Card>
        </div>

        <div className="flex justify-end">
          <Button type="submit">
            <Save className="h-4 w-4" />
            Save Communication Settings
          </Button>
        </div>
      </form>

      {/* Opt-Out / Unsubscribe Management */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <ShieldOff className="h-4 w-4 text-[#D96C6C]" />
            <CardTitle className="text-base">Opt-out & Unsubscribe Management</CardTitle>
          </div>
          <CardDescription>
            Contacts listed below are excluded from simulated campaigns and quick channel dispatches when auto-exclusion is active.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form onSubmit={handleAddOptOut} className="grid grid-cols-1 gap-3 rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5 sm:grid-cols-5">
            <Input
              value={optName}
              onChange={(e) => setOptName(e.target.value)}
              placeholder="Contact name"
              required
            />
            <Input
              value={optPhone}
              onChange={(e) => setOptPhone(e.target.value)}
              placeholder="+91 98XXX XXXXX"
              required
            />
            <SelectField
              value={optChannel}
              onChange={(e) => setOptChannel(e.target.value as CommunicationChannel)}
              options={[
                { label: "WhatsApp", value: "WhatsApp" },
                { label: "SMS", value: "SMS" },
                { label: "Email", value: "Email" },
              ]}
            />
            <Input
              value={optReason}
              onChange={(e) => setOptReason(e.target.value)}
              placeholder="Reason"
            />
            <Button type="submit" variant="outline">
              <Plus className="h-4 w-4" />
              Add Opt-out
            </Button>
          </form>

          <div className="divide-y divide-[#E4EAE5] rounded-lg border border-[#E4EAE5]">
            {optOuts.length === 0 ? (
              <p className="py-6 text-center text-xs text-[#84918D]">No opted-out contacts.</p>
            ) : (
              optOuts.map((o) => (
                <div key={o.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#202C2B]">{o.name}</span>
                      <span className="font-mono text-[#84918D]">{o.phone}</span>
                      <Badge variant="neutral">{o.entityType}</Badge>
                    </div>
                    <p className="mt-0.5 text-[#84918D]">
                      {o.reason} · Opted out {o.optedOutAt}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    {o.channels.map((ch) => (
                      <Badge key={ch} variant="danger">
                        {ch} Blocked
                      </Badge>
                    ))}
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-[#84918D] hover:text-[#202C2B]"
                      onClick={() => {
                        removeOptOut(o.id);
                        toast.success(`Removed ${o.name} from opt-out list`);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
