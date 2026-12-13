"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  Bell,
  CalendarDays,
  CreditCard,
  Dumbbell,
  Home,
  IdCard,
  LogOut,
  Receipt,
  User,
  UserCheck,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Member } from "@/types/gym";
import { getInitials } from "@/lib/format";
import { useGymStore } from "@/store/useGymStore";

export type PortalTab =
  | "home"
  | "membership"
  | "fitness"
  | "classes"
  | "attendance"
  | "payments"
  | "progress"
  | "trainer"
  | "notifications"
  | "profile";

interface PortalShellProps {
  member: Member;
  activeTab: PortalTab;
  onSelectTab: (tab: PortalTab) => void;
  children: React.ReactNode;
}

const DESKTOP_NAV: { id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "membership", label: "My Membership & Card", icon: IdCard },
  { id: "fitness", label: "Workout & Diet Plans", icon: Dumbbell },
  { id: "classes", label: "Class Booking", icon: CalendarDays },
  { id: "attendance", label: "Attendance History", icon: UserCheck },
  { id: "payments", label: "Payments & Invoices", icon: CreditCard },
  { id: "progress", label: "Fitness Progress", icon: Activity },
  { id: "trainer", label: "My Trainer", icon: User },
  { id: "notifications", label: "Notifications", icon: Bell },
  { id: "profile", label: "Profile & Settings", icon: User },
];

const MOBILE_BOTTOM_NAV: { id: PortalTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: "home", label: "Home", icon: Home },
  { id: "fitness", label: "Workout", icon: Dumbbell },
  { id: "classes", label: "Classes", icon: CalendarDays },
  { id: "payments", label: "Payments", icon: Receipt },
  { id: "profile", label: "Profile", icon: User },
];

export function PortalShell({ member, activeTab, onSelectTab, children }: PortalShellProps) {
  const logoutPortalMember = useGymStore((s) => s.logoutPortalMember);
  const memberNotifItems = useGymStore((s) => s.memberNotifItems);

  const unreadCount = memberNotifItems.filter((n) => n.memberId === member.id && !n.read).length;

  return (
    <div className="min-h-screen bg-[#F4F5E9] flex flex-col lg:flex-row pb-16 lg:pb-0">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-[#E4EAE5] lg:bg-white lg:sticky lg:top-0 lg:h-screen">
        <div className="flex h-14 items-center gap-2.5 border-b border-[#064943] bg-[#075B55] px-4 text-white">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B7168] border border-white/15 text-white">
            <Dumbbell className="h-4 w-4 text-[#A8D5C8]" />
          </div>
          <div>
            <p className="text-sm font-bold text-white leading-none">PulseFit Member</p>
            <p className="mt-0.5 text-[10px] text-[#A8D5C8]">Self-Service Portal</p>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? "bg-[#E8F3EF] text-[#075B55] font-semibold"
                    : "text-[#84918D] hover:bg-[#EEF2EA] hover:text-[#202C2B]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="h-4 w-4 shrink-0" />
                  {item.label}
                </span>
                {item.id === "notifications" && unreadCount > 0 ? (
                  <span className="rounded-full bg-[#075B55] px-1.5 py-0.5 text-[10px] font-bold text-white">
                    {unreadCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        <div className="border-t border-[#E4EAE5] p-3 space-y-2">
          <Link href="/">
            <Button variant="ghost" size="sm" className="w-full justify-start text-xs text-[#84918D]">
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Owner Console
            </Button>
          </Link>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start text-xs"
            onClick={() => logoutPortalMember()}
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out ({member.memberCode})
          </Button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Deep Teal Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#064943] bg-[#075B55] px-4 text-white lg:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B7168] border border-white/15 text-[#A8D5C8] lg:hidden">
              <Dumbbell className="h-4 w-4" />
            </div>
            <div>
              <p className="text-sm font-semibold text-white leading-none">
                {DESKTOP_NAV.find((i) => i.id === activeTab)?.label ?? "Member Home"}
              </p>
              <p className="mt-0.5 text-[11px] text-[#A8D5C8]">{member.currentPlanName}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Badge variant="warning" className="hidden sm:inline-flex">
              Member Demo
            </Badge>
            <button
              type="button"
              onClick={() => onSelectTab("notifications")}
              className="relative flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0B7168] text-[#DCECE5] hover:bg-[#064943] cursor-pointer"
              aria-label="Member Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F2D77A] px-1 text-[10px] font-bold text-[#202C2B]">
                  {unreadCount}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              onClick={() => onSelectTab("profile")}
              className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#0B7168] px-2 py-1 text-xs cursor-pointer hover:bg-[#064943]"
            >
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#A8D5C8] text-[10px] font-bold text-[#064943]">
                {getInitials(member.fullName)}
              </span>
              <span className="hidden sm:inline font-semibold text-white">{member.fullName.split(" ")[0]}</span>
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 p-4 lg:p-6">
          <div className="mx-auto max-w-5xl space-y-6">{children}</div>
        </main>
      </div>

      {/* Fixed Mobile Bottom Navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-[#E4EAE5] bg-white lg:hidden">
        {MOBILE_BOTTOM_NAV.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`flex flex-col items-center justify-center py-2 text-[10px] font-medium cursor-pointer ${
                active ? "text-[#075B55] font-semibold" : "text-[#84918D]"
              }`}
            >
              <Icon className="h-4 w-4 mb-0.5" />
              {item.label}
            </button>
          );
        })}
      </nav>
    </div>
  );
}
