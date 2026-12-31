"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Banknote,
  Building2,
  ChevronRight,
  Coins,
  CreditCard,
  ChartNoAxesCombined,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  MapPin,
  Menu,
  MessageSquareText,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
  Settings,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState } from "react";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { VyqoraLogoMark, VyqoraWordmark } from "@/components/vyqora-logo";

const navigation: Array<{
  label: string;
  href: string;
  icon: LucideIcon;
  permission?: string;
  superAdminOnly?: boolean;
}> = [
  { label: "Overview", href: "/", icon: LayoutDashboard, permission: "dashboard.read" },
  { label: "Gym organizations", href: "/organizations", icon: Building2, permission: "organizations.read" },
  { label: "Customer acquisition", href: "/sales", icon: Users, permission: "sales.read" },
  { label: "Branch management", href: "/branches", icon: MapPin, permission: "branches.read" },
  { label: "Credit management", href: "/credits", icon: Coins, permission: "credits.read" },
  { label: "WhatsApp & Billing", href: "/whatsapp", icon: MessageSquareText, permission: "credits.read" },
  { label: "Credit transactions", href: "/credit-transactions", icon: ScrollText, permission: "credits.read" },
  { label: "Subscriptions", href: "/subscriptions", icon: CreditCard, permission: "subscriptions.read" },
  { label: "Complaints", href: "/complaints", icon: LifeBuoy, permission: "organizations.read" },
  { label: "Plans & limits", href: "/plans", icon: Settings2, permission: "plans.read" },
  { label: "Revenue", href: "/revenue", icon: ChartNoAxesCombined, permission: "revenue.read" },
  { label: "Admin users", href: "/admin-users", icon: Users, superAdminOnly: true, permission: "adminUsers.read" },
  { label: "Audit logs", href: "/audit-logs", icon: ShieldCheck, permission: "audit.read" },
  { label: "Settings", href: "/settings", icon: Settings },
];

const rolePermissions: Record<string, string[]> = {
  SUPER_ADMIN: ["*"],
  OPERATIONS_ADMIN: ["dashboard.read", "organizations.read", "organizations.manage", "branches.read", "branches.manage", "credits.read", "subscriptions.read", "plans.read", "audit.read"],
  BILLING_ADMIN: ["dashboard.read", "organizations.read", "credits.read", "credits.manage", "subscriptions.read", "subscriptions.manage", "plans.read", "plans.manage", "revenue.read", "audit.read"],
  SUPPORT_ADMIN: ["dashboard.read", "organizations.read", "organizations.manage", "branches.read", "credits.read", "subscriptions.read", "audit.read"],
  VIEWER: ["dashboard.read", "organizations.read", "branches.read", "credits.read", "subscriptions.read", "plans.read", "revenue.read", "audit.read"],
};

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname() ?? "/";
  const router = useRouter();
  const { user, logout } = useAdminAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  const permittedNav = navigation.filter((item) => {
    if (item.superAdminOnly && user?.role !== "SUPER_ADMIN") return false;
    const permissions = rolePermissions[user?.role ?? ""] ?? [];
    return !item.permission || permissions.includes("*") || permissions.includes(item.permission);
  });

  const mobileQuickNav = permittedNav.filter((item) =>
    ["/", "/organizations", "/branches", "/subscriptions", "/settings"].includes(item.href),
  );

  const nav = (
    <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
      {permittedNav.map((item) => {
        const Icon = item.icon;
        const active =
          item.href === "/"
            ? pathname === "/"
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            onClick={() => setMobileOpen(false)}
            className={`flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition ${
              active
                ? "bg-white/15 text-white shadow-sm"
                : "text-white/75 hover:bg-white/10 hover:text-white"
            }`}
          >
            <Icon size={17} className={active ? "text-[#A8D5C8]" : "text-white/70"} />
            <span className="flex-1 truncate">{item.label}</span>
            {active && <ChevronRight size={14} className="text-[#A8D5C8]" />}
          </Link>
        );
      })}
    </nav>
  );

  const signOut = async () => {
    await logout();
    router.replace("/login");
  };

  return (
    <div className="min-h-screen bg-[#F4F5E9] lg:flex">
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-[#042A27]/60 backdrop-blur-[1px] lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[min(82vw,264px)] flex-col bg-[#064943] text-white shadow-xl transition-transform duration-200 ease-out lg:static lg:translate-x-0 lg:shadow-none ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-16 lg:h-[74px] items-center justify-between gap-2 border-b border-white/10 px-4 lg:px-5">
          <div className="flex items-center gap-3 min-w-0">
            <VyqoraLogoMark className="h-9 w-9 lg:h-10 lg:w-10 shrink-0 shadow-sm" />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold tracking-tight text-white">
                <VyqoraWordmark variant="light" />
              </p>
              <p className="truncate text-[11px] font-medium text-[#A8D5C8]">Platform control center</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-lg text-white/80 hover:bg-white/10 lg:hidden"
            aria-label="Close navigation"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 pt-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#A8D5C8]/75">
            Administration
          </p>
        </div>
        {nav}
        <div className="mt-auto border-t border-white/10 p-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-white/10 p-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#A8D5C8] text-sm font-bold text-[#064943]">
              {user?.fullName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-white">{user?.fullName}</p>
              <p className="truncate text-[10px] text-[#A8D5C8]">{user?.role.replaceAll("_", " ")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex min-h-10 w-full items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex min-h-16 lg:min-h-[74px] items-center justify-between gap-2 border-b border-[#E4EAE5] bg-white/95 px-3 sm:px-4 pt-[env(safe-area-inset-top)] backdrop-blur md:px-8">
          <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-xl border border-[#E4EAE5] bg-white p-2.5 text-[#202C2B] hover:bg-[#F4F5E9] lg:hidden"
              aria-label="Open navigation"
            >
              <Menu size={18} />
            </button>
            <div className="min-w-0">
              <p className="truncate text-[11px] font-medium text-[#84918D]">VYQORA / Platform</p>
              <p className="truncate text-sm font-semibold text-[#202C2B]">
                {navigation.find((item) => item.href === pathname)?.label ?? "Organization details"}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2 rounded-full border border-[#E4EAE5] bg-[#F4F5E9]/70 px-2.5 sm:px-3 py-1.5">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            <span className="hidden text-xs font-medium text-[#202C2B] sm:inline">Secure admin session</span>
            <span className="text-xs font-medium text-[#202C2B] sm:hidden">Admin</span>
            <Banknote className="text-[#075B55]" size={14} />
          </div>
        </header>
        <main className="w-full flex-1 p-3 sm:p-4 pb-24 md:p-8 lg:pb-8">
          <div className="mx-auto max-w-[1500px]">{children}</div>
        </main>
        <nav
          aria-label="Mobile quick navigation"
          className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-around border-t border-[#E4EAE5] bg-white/95 px-1 py-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] backdrop-blur lg:hidden"
        >
          {mobileQuickNav.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const shortLabel =
              item.href === "/"
                ? "Home"
                : item.href === "/organizations"
                  ? "Gyms"
                  : item.href === "/branches"
                    ? "Branches"
                    : item.href === "/subscriptions"
                      ? "Billing"
                      : "Settings";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1 text-[10px] font-semibold transition ${
                  active ? "bg-[#E8F3EF] text-[#075B55]" : "text-[#84918D] hover:text-[#202C2B]"
                }`}
              >
                <Icon size={17} />
                <span className="truncate">{shortLabel}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
