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
  LogOut,
  MapPin,
  ScrollText,
  Settings2,
  ShieldCheck,
  Users,
  Settings,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useAdminAuth } from "@/auth/admin-auth-provider";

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
  { label: "Credit transactions", href: "/credit-transactions", icon: ScrollText, permission: "credits.read" },
  { label: "Subscriptions", href: "/subscriptions", icon: CreditCard, permission: "subscriptions.read" },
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

  const nav = (
    <nav className="space-y-1 px-3 py-5">
      {navigation
        .filter((item) => {
          if (item.superAdminOnly && user?.role !== "SUPER_ADMIN") return false;
          const permissions = rolePermissions[user?.role ?? ""] ?? [];
          return !item.permission || permissions.includes("*") || permissions.includes(item.permission);
        })
        .map((item) => {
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
              className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                active
                  ? "bg-[#e8f7f4] text-[#075c59]"
                  : "text-[#647779] hover:bg-[#f1f8f6] hover:text-[#173f40]"
              }`}
            >
              <Icon size={17} />
              <span className="flex-1">{item.label}</span>
              {active && <ChevronRight size={14} />}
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
    <div className="min-h-screen bg-[#f5f8f6] lg:flex">
      {mobileOpen && (
        <button
          type="button"
          className="fixed inset-0 z-30 bg-[#102e30]/40 lg:hidden"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r bg-white transition-transform lg:static lg:translate-x-0 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex h-[76px] items-center gap-3 border-b px-5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#087c78] text-lg font-bold text-white">
            F
          </div>
          <div>
            <p className="text-sm font-bold tracking-tight text-[#173f40]">FitBoat</p>
            <p className="text-[11px] font-medium text-[#718587]">Platform control center</p>
          </div>
        </div>
        <div className="px-5 pt-5">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9aacab]">
            Administration
          </p>
        </div>
        {nav}
        <div className="mt-auto border-t p-4">
          <div className="mb-3 flex items-center gap-3 rounded-xl bg-[#f5f8f6] p-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-[#c8eee4] text-sm font-bold text-[#075c59]">
              {user?.fullName.slice(0, 1).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-[#173f40]">{user?.fullName}</p>
              <p className="truncate text-[10px] text-[#718587]">{user?.role.replaceAll("_", " ")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-sm text-[#687c7e] hover:bg-[#f5f8f6]"
          >
            <LogOut size={16} />
            Sign out
          </button>
        </div>
      </aside>

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-[76px] items-center justify-between border-b bg-white/95 px-4 backdrop-blur md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border p-2.5 text-[#416264] lg:hidden"
              aria-label="Open navigation"
            >
              <Activity size={18} />
            </button>
            <div>
              <p className="text-xs font-medium text-[#8a9b9b]">FitBoat / Platform</p>
              <p className="text-sm font-semibold text-[#173f40]">
                {navigation.find((item) => item.href === pathname)?.label ?? "Organization details"}
              </p>
            </div>
          </div>
          <div className="hidden items-center gap-2 rounded-full border bg-[#fbfdfc] px-3 py-1.5 sm:flex">
            <span className="h-2 w-2 rounded-full bg-[#26a879]" />
            <span className="text-xs font-medium text-[#647779]">Secure admin session</span>
            <Banknote className="ml-1 text-[#8ca4a2]" size={14} />
          </div>
        </header>
        <main className="w-full flex-1 p-4 md:p-8">
          <div className="mx-auto max-w-[1500px]">{children}</div>
        </main>
      </div>
    </div>
  );
}
