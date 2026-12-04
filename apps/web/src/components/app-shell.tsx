'use client';

import React, { useEffect, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Building2,
  Calendar,
  CreditCard,
  Dumbbell,
  FileText,
  GitBranch,
  HelpCircle,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MessageSquare,
  Moon,
  Plug,
  ShieldCheck,
  Sliders,
  Sparkles,
  Sun,
  Tag,
  UserPlus,
  Users,
} from 'lucide-react';
import { BRAND, LOCALES, SUPPORTED_LOCALES, type SupportedLocale } from '@fitledger/shared';
import { apiFetch, clearStoredTokens, getStoredTokens } from '../lib/api-client';
import { useUiPreferences } from './providers';

export interface MeResponse {
  user: {
    id: string;
    fullName: string;
    phone: string;
    email: string | null;
    preferredLocale: string;
    isPlatformAdmin: boolean;
  };
  account: {
    id: string;
    slug: string;
    businessName: string;
    currency: string;
    defaultTimezone: string;
    taxRegime: string;
    status: string;
    trialEndsAt: string | null;
    isDemoMode: boolean;
    onboardingStep: number;
    onboardingCompleted: boolean;
  } | null;
  branches: Array<{
    id: string;
    code: string;
    name: string;
    city: string | null;
    timezone: string;
    isActive: boolean;
  }>;
  roles: string[];
  permissions: string[];
  allBranches: boolean;
}

export function useMeQuery() {
  const tokens = getStoredTokens();
  return useQuery<MeResponse>({
    queryKey: ['auth', 'me'],
    queryFn: () => apiFetch<MeResponse>('/auth/me'),
    enabled: Boolean(tokens.accessToken),
    retry: false,
  });
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { locale, setLocale, t, dark, toggleDark, activeBranchId, setActiveBranchId } =
    useUiPreferences();
  const { data: me, isLoading, isError } = useMeQuery();

  useEffect(() => {
    const tokens = getStoredTokens();
    if (!tokens.accessToken || isError) {
      router.replace('/login');
    }
  }, [isError, router]);

  useEffect(() => {
    if (me?.branches && me.branches.length > 0 && !me.allBranches && activeBranchId === 'ALL') {
      setActiveBranchId(me.branches[0]!.id);
    }
  }, [me, activeBranchId, setActiveBranchId]);

  const handleLogout = async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST' });
    } catch {
      // Ignore network errors on logout
    }
    clearStoredTokens();
    queryClient.clear();
    router.replace('/login');
  };

  if (isLoading || !me) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          <p className="text-sm text-muted-foreground">Loading workspace...</p>
        </div>
      </div>
    );
  }

  const perms = new Set(me.permissions);
  const can = (p: string) => me.user.isPlatformAdmin || perms.has(p);

  const navItems = [
    { href: '/dashboard', label: t('nav.dashboard'), icon: LayoutDashboard, show: true },
    { href: '/onboarding', label: t('nav.onboarding'), icon: ListChecks, show: can('account.settings.update') },
    { href: '/members', label: t('nav.members'), icon: Users, show: can('member.view') },
    { href: '/plans', label: t('nav.plans'), icon: Tag, show: can('plan.view') },
    { href: '/billing', label: t('nav.billing'), icon: CreditCard, show: can('invoice.view') || can('payment.view') },
    { href: '/attendance', label: t('nav.attendance'), icon: Activity, show: can('attendance.view') },
    { href: '/crm', label: t('nav.crm'), icon: UserPlus, show: can('lead.view') },
    { href: '/scheduling', label: t('nav.scheduling'), icon: Calendar, show: can('booking.manage') || can('pt.manage') },
    { href: '/comms', label: t('nav.comms'), icon: MessageSquare, show: can('comms.inbox.view') },
    { href: '/operations', label: t('nav.operations'), icon: Dumbbell, show: can('training.program.manage') || can('retail.pos.sell') },
    { href: '/insights', label: t('nav.insights'), icon: Sparkles, show: can('ai.use') || can('payroll.view') },
    { href: '/integrations', label: t('nav.integrations'), icon: Plug, show: can('integration.manage') },
    { href: '/help', label: t('nav.help'), icon: HelpCircle, show: true },
    { href: '/settings/organization', label: t('nav.organization'), icon: Building2, show: can('account.settings.view') },
    { href: '/settings/branches', label: t('nav.branches'), icon: GitBranch, show: can('branch.view') },
    { href: '/settings/roles', label: t('nav.roles'), icon: ShieldCheck, show: can('role.manage') },
    { href: '/settings/preferences', label: t('nav.preferences'), icon: Sliders, show: can('account.settings.view') },
    { href: '/settings/audit-logs', label: t('nav.auditLogs'), icon: FileText, show: can('audit.view') },
  ].filter((item) => item.show);

  const trialDaysLeft =
    me.account?.status === 'TRIALING' && me.account.trialEndsAt
      ? Math.max(0, Math.ceil((new Date(me.account.trialEndsAt).getTime() - Date.now()) / 86400000))
      : null;

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <aside className="hidden w-64 shrink-0 border-e bg-card md:flex md:flex-col">
        <div className="border-b px-5 py-4">
          <div className="text-lg font-bold tracking-tight text-primary">{BRAND.productName}</div>
          <div className="truncate text-xs text-muted-foreground">
            {me.account?.businessName ?? 'Platform'}
          </div>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label="Primary Navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex min-h-[40px] items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t p-3">
          <div className="mb-2 px-2">
            <div className="truncate text-sm font-medium">{me.user.fullName}</div>
            <div className="truncate text-xs text-muted-foreground">{me.roles.join(', ')}</div>
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="flex min-h-[40px] w-full items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            <span>{t('action.signOut')}</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {trialDaysLeft !== null && (
          <div className="bg-warning/20 px-4 py-2 text-center text-xs font-medium text-foreground">
            Free Trial: {trialDaysLeft} day{trialDaysLeft === 1 ? '' : 's'} remaining — full access enabled, no card required.
          </div>
        )}

        <header className="flex h-16 items-center justify-between gap-4 border-b bg-card px-4 md:px-6">
          <div className="flex items-center gap-3">
            <label htmlFor="branch-switcher" className="sr-only">
              Active Branch
            </label>
            <select
              id="branch-switcher"
              value={activeBranchId}
              onChange={(e) => setActiveBranchId(e.target.value)}
              className="h-10 rounded-md border bg-background px-3 text-sm"
            >
              {me.allBranches && <option value="ALL">All Branches ({me.branches.length})</option>}
              {me.branches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name} ({b.code})
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="locale-switcher" className="sr-only">
              Language
            </label>
            <select
              id="locale-switcher"
              value={locale}
              onChange={(e) => setLocale(e.target.value as SupportedLocale)}
              className="h-10 rounded-md border bg-background px-2.5 text-sm"
            >
              {SUPPORTED_LOCALES.map((code) => (
                <option key={code} value={code}>
                  {LOCALES[code].nativeLabel}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={toggleDark}
              aria-label="Toggle dark mode"
              className="flex h-10 w-10 items-center justify-center rounded-md border hover:bg-muted"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
