"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  CreditCard,
  Crown,
  Dumbbell,
  LifeBuoy,
  Rocket,
  Upload,
  FileText,
  IndianRupee,
  Kanban,
  LayoutDashboard,
  LineChart,
  MapPin,
  Megaphone,
  MessageSquareText,
  Plug,
  Receipt,
  ScanLine,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserCog,
  Users,
  Utensils,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { SIDEBAR_NAV } from "@/config/navigation";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<string, LucideIcon> = {
  LayoutDashboard,
  BarChart3,
  Users,
  CreditCard,
  ScanLine,
  CalendarDays,
  Kanban,
  IndianRupee,
  FileText,
  Receipt,
  MessageSquareText,
  Megaphone,
  Bell,
  Dumbbell,
  UserCog,
  Wallet,
  ClipboardList,
  Activity,
  Utensils,
  TrendingUp,
  Sparkles,
  ShieldAlert,
  LineChart,
  AlertTriangle,
  Building2,
  MapPin,
  ShieldCheck,
  Plug,
  Crown,
  Upload,
  Rocket,
  LifeBuoy,
};

function SidebarList({
  collapsed,
  onNavigate,
}: {
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const canAccessRoute = useAuthStore((s) => s.canAccessRoute);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);

  return (
    <div className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5">
      {SIDEBAR_NAV.map((group) => {
        const visibleItems = isAuthenticated
          ? group.items.filter((item) => canAccessRoute(item.href))
          : group.items;
        if (visibleItems.length === 0) return null;

        return (
        <div key={group.group}>
          {!collapsed && (
            <p className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-wider text-[#A3ADA8]">
              {group.group}
            </p>
          )}
          <div className="space-y-0.5">
            {visibleItems.map((item) => {
              const Icon = ICON_MAP[item.iconName] ?? LayoutDashboard;
              const isActive =
                item.href === "/"
                  ? pathname === "/"
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={onNavigate}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "app-sidebar-link group relative flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-[13px] font-medium transition-all duration-150",
                    isActive
                      ? "bg-[#E8F3EF] text-[#075B55] font-semibold"
                      : "text-[#84918D] hover:bg-[#EEF2EA] hover:text-[#202C2B]",
                    collapsed && "justify-center px-2"
                  )}
                >
                  {isActive && (
                    <span className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#075B55]" />
                  )}
                  <Icon
                    className={cn(
                      "h-4 w-4 shrink-0 transition-colors",
                      isActive ? "text-[#075B55]" : "text-[#84918D] group-hover:text-[#202C2B]"
                    )}
                  />
                  {!collapsed && (
                    <>
                      <span className="flex-1 truncate">{item.label}</span>
                      {item.badge && (
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 text-[10px] font-semibold",
                            item.badge === "AI"
                              ? "bg-[#075B55] text-white"
                              : "bg-[#DCECE5] text-[#075B55]"
                          )}
                        >
                          {item.badge}
                        </span>
                      )}
                    </>
                  )}
                </Link>
              );
            })}
          </div>
        </div>
        );
      })}
    </div>
  );
}

export function SidebarNav() {
  const sidebarCollapsed = useGymStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useGymStore((s) => s.toggleSidebar);
  const mobileNavOpen = useGymStore((s) => s.mobileNavOpen);
  const setMobileNavOpen = useGymStore((s) => s.setMobileNavOpen);
  const gyms = useGymStore((s) => s.gyms);
  const activeGymId = useGymStore((s) => s.activeGymId);
  const activeGym = gyms.find((g) => g.id === activeGymId) ?? gyms[0];

  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={cn(
          "app-sidebar hidden lg:flex flex-col shrink-0 border-r border-[#E4EAE5] bg-white transition-all duration-200",
          sidebarCollapsed ? "w-[68px]" : "w-[248px]"
        )}
      >
        <div className="app-sidebar-brand flex h-14 items-center justify-between border-b border-[#064943] bg-[#075B55] px-3 text-white">
          <Link href="/" className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#0B7168] border border-white/15 text-white font-bold text-sm shadow-xs">
              P
            </div>
            {!sidebarCollapsed && (
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-white">
                  FitBoat
                </p>
                <p className="truncate text-[10px] text-[#A8D5C8]">{activeGym?.name}</p>
              </div>
            )}
          </Link>
          <button
            type="button"
            onClick={toggleSidebar}
            className="rounded-lg p-1 text-[#A8D5C8] hover:bg-[#0B7168] hover:text-white cursor-pointer"
            aria-label="Toggle sidebar"
          >
            {sidebarCollapsed ? (
              <ChevronRight className="h-4 w-4" />
            ) : (
              <ChevronLeft className="h-4 w-4" />
            )}
          </button>
        </div>

        <SidebarList collapsed={sidebarCollapsed} />

        {!sidebarCollapsed && (
          <div className="border-t border-[#E4EAE5] p-3">
            <div className="rounded-xl border border-[#DCECE5] bg-[#E8F3EF]/60 p-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-semibold text-[#075B55]">
                  {activeGym?.subscriptionTier} Plan
                </span>
                <span className="inline-flex h-2 w-2 rounded-full bg-[#27845C]" />
              </div>
              <p className="mt-0.5 text-[11px] text-[#84918D]">
                WhatsApp Cloud & eSSL Sync Active
              </p>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#064943]/35"
            onClick={() => setMobileNavOpen(false)}
          />
          <aside className="app-sidebar relative z-10 flex w-[264px] flex-col bg-white border-r border-[#E4EAE5] h-full shadow-xl">
            <div className="app-sidebar-brand flex h-14 items-center justify-between border-b border-[#064943] bg-[#075B55] px-4 text-white">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#0B7168] border border-white/15 text-white font-bold text-sm">
                  P
                </div>
                <div>
                  <p className="text-sm font-bold text-white">
                    FitBoat
                  </p>
                  <p className="text-[10px] text-[#A8D5C8]">{activeGym?.name}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg p-2.5 text-[#A8D5C8] hover:bg-[#0B7168] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <SidebarList collapsed={false} onNavigate={() => setMobileNavOpen(false)} />
          </aside>
        </div>
      )}
    </>
  );
}
