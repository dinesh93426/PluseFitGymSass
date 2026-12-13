"use client";

import React, { useState } from "react";
import { Building2, Check, FileUp, Lock, Shield, Smartphone } from "lucide-react";
import { useTenantContext } from "@/hooks/useFilteredData";
import { useGymStore } from "@/store/useGymStore";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SelectField } from "@/components/ui/select";
import { toast } from "sonner";

const DEMO_LOGIN_HISTORY = [
  { id: "lh-1", device: "Chrome on Windows 11", location: "Bengaluru, IN", ip: "49.205.•••.12", time: "Today, 09:42 AM", status: "Success" },
  { id: "lh-2", device: "Safari on iPhone 15 Pro", location: "Bengaluru, IN", ip: "49.205.•••.18", time: "Yesterday, 07:15 PM", status: "Success" },
  { id: "lh-3", device: "Edge on MacBook Pro", location: "Mumbai, IN", ip: "103.88.•••.41", time: "09 Dec 2026, 02:10 PM", status: "Success" },
];

export function BusinessSettingsTabs() {
  const { activeGym } = useTenantContext();
  const updateGymProfile = useGymStore((s) => s.updateGymProfile);
  const businessSettings = useGymStore((s) => s.businessSettings);
  const updateBusinessSettings = useGymStore((s) => s.updateBusinessSettings);

  // General form local state seeded from activeGym
  const [name, setName] = useState(activeGym.name);
  const [legalName, setLegalName] = useState(activeGym.legalName);
  const [address, setAddress] = useState(activeGym.address);
  const [city, setCity] = useState(activeGym.city);
  const [phone, setPhone] = useState(activeGym.phone);
  const [email, setEmail] = useState(activeGym.email);
  const [website, setWebsite] = useState(activeGym.website);
  const [tagline, setTagline] = useState(activeGym.tagline);
  const [gstin, setGstin] = useState(activeGym.gstin);
  const [logoName, setLogoName] = useState("pulsefit-brand-mark.svg");

  // Security demo state
  const [currentPwd, setCurrentPwd] = useState("");
  const [newPwd, setNewPwd] = useState("");
  const [activeSessions, setActiveSessions] = useState([
    { id: "ses-1", label: "Current Browser · Windows Chrome", lastSeen: "Active now", current: true },
    { id: "ses-2", label: "Owner Mobile App · Bengaluru", lastSeen: "18 mins ago", current: false },
  ]);

  const handleSaveGeneral = (e: React.FormEvent) => {
    e.preventDefault();
    updateGymProfile(activeGym.id, { name, legalName, address, city, phone, email, website, tagline, gstin });
    toast.success(`General & brand profile saved for ${name}.`);
  };

  return (
    <Tabs defaultValue="general" className="space-y-5">
      <TabsList className="flex flex-wrap h-auto gap-1 bg-white border border-[#E4EAE5] p-1">
        <TabsTrigger value="general">General</TabsTrigger>
        <TabsTrigger value="business">Business & GST</TabsTrigger>
        <TabsTrigger value="operations">Operations & Rules</TabsTrigger>
        <TabsTrigger value="notifications">Notifications</TabsTrigger>
        <TabsTrigger value="security">Security & Sessions</TabsTrigger>
      </TabsList>

      {/* General Tab */}
      <TabsContent value="general">
        <Card className="max-w-3xl border-[#E4EAE5] p-6">
          <form onSubmit={handleSaveGeneral} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EEF2EA] pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E8F3EF] border border-[#075B55]/20">
                  <Building2 className="h-6 w-6 text-[#075B55]" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#202C2B]">{name}</h3>
                  <p className="text-xs text-[#84918D]">Logo file: {logoName} (placeholder)</p>
                </div>
              </div>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[#E4EAE5] bg-white px-3 py-1.5 text-xs font-medium text-[#202C2B] hover:bg-[#EEF2EA]">
                <FileUp className="h-3.5 w-3.5 text-[#075B55]" />
                Upload Logo
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      setLogoName(file.name);
                      toast.success(`Logo placeholder updated to ${file.name}`);
                    }
                  }}
                />
              </label>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Gym Display Name</Label>
                <Input value={name} onChange={(e) => setName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Registered Legal Entity</Label>
                <Input value={legalName} onChange={(e) => setLegalName(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Business Phone</Label>
                <Input value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Official Email</Label>
                <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Website</Label>
                <Input value={website} onChange={(e) => setWebsite(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label>Headquarters City</Label>
                <Input value={city} onChange={(e) => setCity(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Business Address</Label>
              <Input value={address} onChange={(e) => setAddress(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Business Description / Tagline</Label>
              <Input value={tagline} onChange={(e) => setTagline(e.target.value)} />
            </div>

            <div className="flex justify-end pt-2">
              <Button type="submit" className="bg-[#075B55] text-white hover:bg-[#064943]">
                Save General Settings
              </Button>
            </div>
          </form>
        </Card>
      </TabsContent>

      {/* Business & GST Tab */}
      <TabsContent value="business">
        <Card className="max-w-3xl border-[#E4EAE5] p-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Currency</Label>
              <SelectField
                value={businessSettings.currency}
                onChange={(e) => updateBusinessSettings({ currency: e.target.value as "INR (₹)" })}
                options={[{ label: "INR (₹) — Indian Rupee", value: "INR (₹)" }]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Time Zone</Label>
              <SelectField
                value={businessSettings.timezone}
                onChange={(e) =>
                  updateBusinessSettings({ timezone: e.target.value as "Asia/Kolkata (IST)" | "UTC" })
                }
                options={[
                  { label: "Asia/Kolkata (IST +05:30)", value: "Asia/Kolkata (IST)" },
                  { label: "UTC", value: "UTC" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Date Format</Label>
              <SelectField
                value={businessSettings.dateFormat}
                onChange={(e) =>
                  updateBusinessSettings({ dateFormat: e.target.value as "DD/MM/YYYY" | "YYYY-MM-DD" })
                }
                options={[
                  { label: "DD/MM/YYYY (Indian Standard)", value: "DD/MM/YYYY" },
                  { label: "YYYY-MM-DD (ISO)", value: "YYYY-MM-DD" },
                ]}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Financial Year</Label>
              <SelectField
                value={businessSettings.financialYear}
                onChange={(e) =>
                  updateBusinessSettings({
                    financialYear: e.target.value as "April – March" | "January – December",
                  })
                }
                options={[
                  { label: "April – March (Indian FY)", value: "April – March" },
                  { label: "January – December", value: "January – December" },
                ]}
              />
            </div>
          </div>

          <div className="rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-4 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-[#202C2B]">GST Invoicing Configuration (Demo)</p>
                <p className="text-xs text-[#84918D]">Enable CGST + SGST calculation on membership invoices</p>
              </div>
              <Switch
                checked={businessSettings.gstEnabled}
                onCheckedChange={(c) => updateBusinessSettings({ gstEnabled: c })}
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-xs">GSTIN Placeholder</Label>
                <Input value={gstin} onChange={(e) => setGstin(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">GST Rate (%)</Label>
                <Input
                  type="number"
                  value={businessSettings.gstRatePct}
                  onChange={(e) => updateBusinessSettings({ gstRatePct: Number(e.target.value) || 18 })}
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs">Invoice Prefix</Label>
                <Input
                  value={businessSettings.invoicePrefix}
                  onChange={(e) => updateBusinessSettings({ invoicePrefix: e.target.value })}
                />
              </div>
            </div>
            <div className="space-y-1.5 max-w-[200px]">
              <Label className="text-xs">Next Invoice Sequence #</Label>
              <Input
                type="number"
                value={businessSettings.nextInvoiceSequence}
                onChange={(e) =>
                  updateBusinessSettings({ nextInvoiceSequence: Number(e.target.value) || 1001 })
                }
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => {
                updateGymProfile(activeGym.id, { gstin });
                toast.success("Business & GST configuration updated.");
              }}
            >
              Save Business Settings
            </Button>
          </div>
        </Card>
      </TabsContent>

      {/* Operations Tab */}
      <TabsContent value="operations">
        <Card className="max-w-3xl border-[#E4EAE5] p-6 space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Weekday Opening Hours</Label>
              <Input
                value={businessSettings.openingHoursWeekday}
                onChange={(e) => updateBusinessSettings({ openingHoursWeekday: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Weekend Opening Hours</Label>
              <Input
                value={businessSettings.openingHoursWeekend}
                onChange={(e) => updateBusinessSettings({ openingHoursWeekend: e.target.value })}
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Declared Gym Holidays (YYYY-MM-DD)</Label>
            <Input
              value={businessSettings.holidayDates}
              onChange={(e) => updateBusinessSettings({ holidayDates: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 rounded-lg border border-[#E4EAE5] p-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label className="text-xs">Max Freeze Days / Year</Label>
              <Input
                type="number"
                value={businessSettings.maxFreezeDaysPerYear}
                onChange={(e) =>
                  updateBusinessSettings({ maxFreezeDaysPerYear: Number(e.target.value) || 30 })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Renewal Reminder (Days Before)</Label>
              <Input
                type="number"
                value={businessSettings.autoRenewalReminderDays}
                onChange={(e) =>
                  updateBusinessSettings({ autoRenewalReminderDays: Number(e.target.value) || 7 })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Grace Check-in Days</Label>
              <Input
                type="number"
                value={businessSettings.graceCheckInDays}
                onChange={(e) =>
                  updateBusinessSettings({ graceCheckInDays: Number(e.target.value) || 0 })
                }
              />
            </div>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-4">
            <div>
              <p className="text-sm font-medium text-[#202C2B]">Allow Membership Freeze Policy</p>
              <p className="text-xs text-[#84918D]">Members can freeze plans up to annual cap</p>
            </div>
            <Switch
              checked={businessSettings.allowMembershipFreeze}
              onCheckedChange={(c) => updateBusinessSettings({ allowMembershipFreeze: c })}
            />
          </div>

          <div className="flex justify-end">
            <Button
              className="bg-[#075B55] text-white hover:bg-[#064943]"
              onClick={() => toast.success("Operations & membership rules saved.")}
            >
              Save Operations Rules
            </Button>
          </div>
        </Card>
      </TabsContent>

      {/* Notifications Tab */}
      <TabsContent value="notifications">
        <Card className="max-w-2xl border-[#E4EAE5] p-6 space-y-4">
          <h3 className="text-sm font-semibold text-[#202C2B]">Channel Alert Preferences (Demo)</h3>
          {[
            { key: "notifyEmail" as const, title: "Email Notifications", desc: "Invoices, daily summaries & leakage digests" },
            { key: "notifyWhatsApp" as const, title: "WhatsApp Alerts", desc: "Renewal reminders, missed visits & payment links" },
            { key: "notifySms" as const, title: "DLT SMS Fallback", desc: "Critical OTPs & payment receipts when WhatsApp is offline" },
            { key: "notifyInApp" as const, title: "In-App Notification Centre", desc: "Live check-in denials, trial bookings & approvals" },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-4">
              <div>
                <p className="text-sm font-medium text-[#202C2B]">{item.title}</p>
                <p className="text-xs text-[#84918D]">{item.desc}</p>
              </div>
              <Switch
                checked={businessSettings[item.key]}
                onCheckedChange={(c) => {
                  updateBusinessSettings({ [item.key]: c });
                  toast.success(`${item.title} ${c ? "enabled" : "disabled"}.`);
                }}
              />
            </div>
          ))}
        </Card>
      </TabsContent>

      {/* Security Tab */}
      <TabsContent value="security" className="space-y-4">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card className="border-[#E4EAE5] p-6 space-y-4">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 text-[#075B55]" />
              <h3 className="text-sm font-semibold text-[#202C2B]">Password & Two-Factor Auth (UI Prototype)</h3>
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] p-3.5">
              <div className="flex items-center gap-2.5">
                <Smartphone className="h-4 w-4 text-[#075B55]" />
                <div>
                  <p className="text-sm font-medium text-[#202C2B]">Two-Factor Authentication (2FA)</p>
                  <p className="text-xs text-[#84918D]">Authenticator / SMS OTP verification on login</p>
                </div>
              </div>
              <Switch
                checked={businessSettings.twoFactorEnabled}
                onCheckedChange={(c) => {
                  updateBusinessSettings({ twoFactorEnabled: c });
                  toast.success(`2FA ${c ? "enabled" : "disabled"} in demo UI.`);
                }}
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Current Password (Demo)</Label>
              <Input type="password" value={currentPwd} onChange={(e) => setCurrentPwd(e.target.value)} placeholder="••••••••" />
              <Label className="text-xs">New Password (Demo)</Label>
              <Input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="Minimum 12 characters" />
            </div>
            <div className="flex items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-2 text-xs text-[#84918D]">
                <Shield className="h-3.5 w-3.5" />
                Session timeout: {businessSettings.sessionTimeoutMins} mins
              </div>
              <Button
                size="sm"
                className="bg-[#075B55] text-white hover:bg-[#064943]"
                onClick={() => {
                  setCurrentPwd("");
                  setNewPwd("");
                  toast.success("Password update simulated (backend auth handles real credentials).");
                }}
              >
                Update Password (Demo)
              </Button>
            </div>
          </Card>

          <Card className="border-[#E4EAE5] p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[#202C2B]">Active Sessions & Login History</h3>
            <div className="space-y-2">
              {activeSessions.map((ses) => (
                <div key={ses.id} className="flex items-center justify-between rounded-lg border border-[#E4EAE5] p-3 text-xs">
                  <div>
                    <p className="font-medium text-[#202C2B]">{ses.label}</p>
                    <p className="text-[#84918D]">{ses.lastSeen}</p>
                  </div>
                  {ses.current ? (
                    <Badge variant="success">
                      <Check className="mr-1 h-3 w-3" />
                      Current
                    </Badge>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setActiveSessions((prev) => prev.filter((s) => s.id !== ses.id));
                        toast.success("Session revoked (Demo).");
                      }}
                    >
                      Revoke
                    </Button>
                  )}
                </div>
              ))}
            </div>
            <div className="border-t border-[#EEF2EA] pt-3 space-y-2">
              <p className="text-xs font-medium text-[#84918D]">Recent Login History (Demo)</p>
              {DEMO_LOGIN_HISTORY.map((lh) => (
                <div key={lh.id} className="flex items-center justify-between text-xs text-[#84918D]">
                  <span>{lh.device} · {lh.location} ({lh.ip})</span>
                  <span className="text-[#84918D]">{lh.time}</span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </TabsContent>
    </Tabs>
  );
}
