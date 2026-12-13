"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowRight, Bell, CheckCheck } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { useGymStore } from "@/store/useGymStore";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export default function NotificationsPage() {
  const notifications = useGymStore((s) => s.notifications);
  const markNotificationRead = useGymStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useGymStore((s) => s.markAllNotificationsRead);

  const [category, setCategory] = useState<string>("All");
  const [prefs, setPrefs] = useState({
    churnAlerts: true,
    paymentReceipts: true,
    leadInstant: true,
    dailyDigest: true,
  });

  const categories = ["All", "AI Alert", "Payment", "Renewal", "Lead", "System"];
  const filtered = notifications.filter((n) => category === "All" || n.category === category);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notifications & Alert Centre"
        description="Real-time operational alerts, AI risk notifications, and channel routing rules."
        actions={
          <Button
            variant="outline"
            onClick={() => {
              markAllNotificationsRead();
              toast.success("All notifications marked as read");
            }}
          >
            <CheckCheck className="h-4 w-4" />
            Mark All Read
          </Button>
        }
      />

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-8">
          <div className="flex flex-wrap gap-2">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                  category === cat
                    ? "border-[#075B55] bg-[#E8F3EF] text-[#075B55]"
                    : "border-[#E4EAE5] bg-white text-[#84918D] hover:bg-[#EEF2EA]"
                )}
              >
                {cat}
              </button>
            ))}
          </div>

          <Card className="divide-y divide-[#EEF2EA]">
            {filtered.length === 0 ? (
              <div className="p-10 text-center text-sm text-[#84918D]">No alerts in this category.</div>
            ) : (
              filtered.map((n) => (
                <div
                  key={n.id}
                  className={cn("flex items-start justify-between gap-4 p-4", !n.read && "bg-[#E8F3EF]")}
                >
                  <div className="flex items-start gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E4EAE5] bg-white">
                      <Bell className={cn("h-4 w-4", !n.read ? "text-[#075B55]" : "text-[#84918D]")} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-[#202C2B]">{n.title}</p>
                        <Badge variant="neutral">{n.category}</Badge>
                      </div>
                      <p className="mt-1 text-xs text-[#84918D]">{n.description}</p>
                      <p className="mt-1 text-[11px] text-[#A3ADA8]">{n.timestamp}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {!n.read && (
                      <Button size="sm" variant="ghost" onClick={() => markNotificationRead(n.id)}>
                        Mark read
                      </Button>
                    )}
                    {n.href && (
                      <Link href={n.href}>
                        <Button size="sm" variant="outline">
                          Open <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </Link>
                    )}
                  </div>
                </div>
              ))
            )}
          </Card>
        </div>

        <Card className="lg:col-span-4 h-fit">
          <CardHeader>
            <CardTitle>Alert Routing Preferences</CardTitle>
            <CardDescription>Configure push, email &amp; WhatsApp owner alerts</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {[
              { key: "churnAlerts" as const, label: "AI Churn & Leakage Alerts", desc: "Notify owner immediately on high-risk flags" },
              { key: "paymentReceipts" as const, label: "UPI & Razorpay Settlements", desc: "Real-time collection alerts" },
              { key: "leadInstant" as const, label: "New Lead & Trial Alerts", desc: "Ping branch manager on new inquiries" },
              { key: "dailyDigest" as const, label: "Daily 9 PM Executive Digest", desc: "End-of-day revenue & check-in summary" },
            ].map((item) => (
              <div key={item.key} className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs font-semibold text-[#202C2B]">{item.label}</p>
                  <p className="text-[11px] text-[#84918D]">{item.desc}</p>
                </div>
                <Switch
                  checked={prefs[item.key]}
                  onCheckedChange={(v) => {
                    setPrefs((p) => ({ ...p, [item.key]: v }));
                    toast.success("Notification preference saved");
                  }}
                />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
