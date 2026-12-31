"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Bell,
  Building2,
  Check,
  ChevronDown,
  ChevronRight,
  LogOut,
  MapPin,
  Menu,
  Search,
  Settings,
  User,
} from "lucide-react";
import { ROUTE_TITLES } from "@/config/navigation";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { useTenantContext } from "@/hooks/useFilteredData";
import { notificationsService } from "@/services/notifications.service";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const { activeGym, activeBranchId, activeBranch, gymBranches, activeRole } = useTenantContext();
  const authUser = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);
  const setAuthBranch = useAuthStore((s) => s.setSelectedBranchId);
  const setActiveBranch = useGymStore((s) => s.setActiveBranch);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);
  const setMobileNavOpen = useGymStore((s) => s.setMobileNavOpen);
  const setCommandSearchOpen = useGymStore((s) => s.setCommandSearchOpen);
  const notifications = useGymStore((s) => s.notifications);
  const markNotificationRead = useGymStore((s) => s.markNotificationRead);
  const markAllNotificationsRead = useGymStore((s) => s.markAllNotificationsRead);

  const initials = (authUser?.fullName || "PulseFit User")
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || "")
    .join("");

  const handleSelectBranch = (branchId: string) => {
    setAuthBranch(branchId);
    setActiveBranch(branchId);
    void hydrateFromBackend(branchId);
  };

  const handleSignOut = async () => {
    await logout();
    toast.success("Signed out");
    router.replace("/login");
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const routeMeta =
    ROUTE_TITLES[pathname] ??
    (pathname === "/members/new"
      ? { title: "Add New Member", group: "Gym Management" }
      : pathname.startsWith("/members/")
        ? { title: "Member Profile", group: "Gym Management" }
        : pathname.startsWith("/memberships/")
          ? { title: "Membership Details", group: "Gym Management" }
          : pathname.startsWith("/payments/")
            ? { title: "Payment Details", group: "Business" }
            : pathname.startsWith("/attendance/")
              ? { title: "Member Attendance Profile", group: "Gym Management" }
              : pathname.startsWith("/crm/")
                ? { title: "Lead Details", group: "Business" }
                : pathname.startsWith("/staff/")
                  ? { title: "Staff & Trainer Profile", group: "Team Management" }
                  : pathname.startsWith("/settings/branches/")
                    ? { title: "Branch Performance Details", group: "Settings" }
                    : { title: "Workspace", group: "PulseFit OS" });

  return (
    <header className="app-top-nav sticky top-0 z-30 flex min-h-14 items-center justify-between gap-2 border-b border-[#064943] bg-[#075B55] px-3 pt-[env(safe-area-inset-top)] text-white sm:gap-3 sm:px-4 lg:px-6">
      {/* Left: Mobile Trigger + Breadcrumb */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg border border-white/15 bg-[#0B7168] p-2 text-white hover:bg-[#064943] lg:hidden cursor-pointer"
          aria-label="Open menu"
        >
          <Menu className="h-5 w-5" />
        </button>

        <nav className="flex items-center gap-1.5 text-xs min-w-0 flex-1">
          <Link href="/" className="hidden md:inline text-[#A8D5C8] hover:text-white truncate">
            {routeMeta.group}
          </Link>
          <ChevronRight className="hidden md:inline h-3.5 w-3.5 text-[#A8D5C8]/70 shrink-0" />
          <span className="font-semibold text-white truncate text-xs sm:text-sm">{routeMeta.title}</span>
        </nav>
      </div>

      {/* Center / Right Controls */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {/* Global Search Trigger */}
        <button
          type="button"
          onClick={() => setCommandSearchOpen(true)}
          aria-label="Global search"
          className="flex min-h-10 min-w-10 sm:h-9 items-center gap-2 rounded-xl border border-white/15 bg-[#0B7168] px-2.5 sm:px-3 text-xs text-[#DCECE5] hover:bg-[#064943] hover:text-white transition-colors sm:w-48 md:w-64 justify-center sm:justify-between cursor-pointer"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="h-4 w-4 sm:h-3.5 sm:w-3.5 text-[#A8D5C8] shrink-0" />
            <span className="hidden sm:inline truncate">Search members, leads, pages...</span>
          </span>
          <kbd className="hidden md:inline-flex rounded border border-white/20 bg-[#075B55] px-1.5 py-0.5 font-mono text-[10px] text-[#A8D5C8]">
            ⌘K
          </kbd>
        </button>

        {/* Gym + Branch Selector */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Select branch"
              className="flex min-h-10 sm:h-9 items-center gap-1.5 sm:gap-2 rounded-xl border border-white/15 bg-[#0B7168] px-2 sm:px-2.5 text-xs font-medium text-white hover:bg-[#064943] transition-colors cursor-pointer"
            >
              <MapPin className="h-3.5 w-3.5 text-[#A8D5C8] shrink-0" />
              <span className="hidden md:inline max-w-[150px] truncate">
                {activeBranch ? activeBranch.name : `${activeGym?.name} · All`}
              </span>
              <span className="hidden xs:inline md:hidden max-w-[54px] truncate">
                {activeBranch ? activeBranch.code : "All"}
              </span>
              <ChevronDown className="h-3.5 w-3.5 text-[#A8D5C8]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-64">
            <DropdownMenuLabel>Organization</DropdownMenuLabel>
            <DropdownMenuItem disabled>
              <Building2 className="h-3.5 w-3.5 text-[#075B55]" />
              <span className="flex-1 truncate font-medium text-[#202C2B]">
                {activeGym?.name || "PulseFit Organization"}
              </span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel>Filter Branch</DropdownMenuLabel>
            {authUser?.allBranchesAccess !== false && (
              <DropdownMenuItem onClick={() => handleSelectBranch("all")}>
                <span className="flex-1">All Branches ({gymBranches.length})</span>
                {activeBranchId === "all" && <Check className="h-3.5 w-3.5 text-[#075B55]" />}
              </DropdownMenuItem>
            )}
            {gymBranches.map((br) => (
              <DropdownMenuItem key={br.id} onClick={() => handleSelectBranch(br.id)}>
                <div className="flex-1 min-w-0">
                  <p className="truncate">{br.name}</p>
                  <p className="text-[10px] text-[#84918D]">{br.city} · {br.code}</p>
                </div>
                {br.id === activeBranchId && <Check className="h-3.5 w-3.5 text-[#075B55]" />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Settings Quick Link */}
        <Link
          href="/settings/profile"
          className="hidden sm:flex h-9 w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0B7168] text-[#DCECE5] hover:bg-[#064943] hover:text-white transition-colors"
          aria-label="Business Settings"
          title="Business Settings"
        >
          <Settings className="h-4 w-4" />
        </Link>

        {/* Notification Centre */}
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="relative flex min-h-10 min-w-10 sm:h-9 sm:w-9 items-center justify-center rounded-xl border border-white/15 bg-[#0B7168] text-[#DCECE5] hover:bg-[#064943] hover:text-white transition-colors cursor-pointer"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#F2D77A] px-1 text-[10px] font-bold text-[#202C2B] tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(92vw,24rem)]">
            <div className="flex items-center justify-between border-b border-[#E4EAE5] px-4 py-3">
              <div>
                <p className="text-sm font-semibold text-[#202C2B]">Notifications</p>
                <p className="text-[11px] text-[#84918D]">{unreadCount} unread alerts</p>
              </div>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    markAllNotificationsRead();
                    void notificationsService.markAllRead().catch(() => undefined);
                  }}
                  className="text-xs font-medium text-[#075B55] hover:underline cursor-pointer"
                >
                  Mark all read
                </button>
              )}
            </div>
            <div className="max-h-80 divide-y divide-[#EEF2EA] overflow-y-auto">
              {notifications.slice(0, 6).map((n) => (
                <Link
                  key={n.id}
                  href={n.href ?? "/notifications"}
                  onClick={() => {
                    markNotificationRead(n.id);
                    void notificationsService.markRead(n.id).catch(() => undefined);
                  }}
                  className={cn(
                    "block px-4 py-3 transition-colors hover:bg-[#EEF2EA]/60",
                    !n.read && "bg-[#E8F3EF]/60"
                  )}
                >
                  <div className="flex items-start justify-between gap-2">
                    <p className="text-xs font-semibold text-[#202C2B]">{n.title}</p>
                    {!n.read && <span className="mt-1 h-2 w-2 shrink-0 rounded-full bg-[#075B55]" />}
                  </div>
                  <p className="mt-0.5 text-xs text-[#84918D] line-clamp-2">{n.description}</p>
                  <p className="mt-1 text-[10px] text-[#A3ADA8]">{n.timestamp}</p>
                </Link>
              ))}
            </div>
            <div className="border-t border-[#E4EAE5] p-2 text-center">
              <Link
                href="/notifications"
                className="block rounded-lg py-1.5 text-xs font-medium text-[#075B55] hover:bg-[#E8F3EF]"
              >
                View all notifications
              </Link>
            </div>
          </PopoverContent>
        </Popover>

        {/* User Profile & Session Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Account menu"
              className="flex min-h-10 sm:h-9 items-center gap-1.5 sm:gap-2 rounded-xl border border-white/15 bg-[#0B7168] pl-1.5 pr-2 sm:pr-2.5 hover:bg-[#064943] transition-colors cursor-pointer"
            >
              <div className="flex h-6 w-6 items-center justify-center rounded-lg bg-[#A8D5C8] text-[11px] font-bold text-[#064943]">
                {initials}
              </div>
              <div className="hidden sm:block text-left">
                <p className="text-xs font-semibold leading-none text-white">
                  {authUser?.fullName || "PulseFit User"}
                </p>
                <p className="mt-0.5 text-[10px] leading-none text-[#A8D5C8] font-medium">
                  {activeRole}
                </p>
              </div>
              <ChevronDown className="h-3.5 w-3.5 text-[#A8D5C8]" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-56">
            <DropdownMenuLabel className="font-normal">
              <p className="text-xs font-semibold text-[#202C2B]">{authUser?.fullName}</p>
              <p className="truncate text-[11px] text-[#84918D]">{authUser?.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/settings/profile">
                <User className="h-3.5 w-3.5 text-[#84918D]" />
                <span>Gym Profile & Settings</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void handleSignOut()} className="text-[#D96C6C]">
              <LogOut className="h-3.5 w-3.5" />
              <span>Sign Out</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
