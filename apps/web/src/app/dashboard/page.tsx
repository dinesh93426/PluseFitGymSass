'use client';

import React from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { formatMinorMoney, type SupportedCurrency } from '@fitledger/shared';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { useUiPreferences } from '../../components/providers';
import { apiFetch } from '../../lib/api-client';

interface DashboardKpis {
  todayCollectionMinor: number;
  cashCollectionMinor: number;
  digitalCollectionMinor: number;
  newMembersToday: number;
  renewalsToday: number;
  expiringSoonCount: number;
  totalDuesMinor: number;
  checkInsToday: number;
  liveOccupancy: number;
  activeMembers: number;
  expiredMembers: number;
  openLeads: number;
  ownerSummaryText: string;
}

export default function DashboardPage() {
  const { data: me } = useMeQuery();
  const { activeBranchId } = useUiPreferences();
  const branchParam = activeBranchId !== 'ALL' ? `?branchId=${activeBranchId}` : '';

  const { data: kpis } = useQuery<DashboardKpis>({
    queryKey: ['reports', 'dashboard', activeBranchId],
    queryFn: () => apiFetch<DashboardKpis>(`/reports/dashboard${branchParam}`),
    enabled: Boolean(me),
  });

  const currency = (me?.account?.currency ?? 'INR') as SupportedCurrency;

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome back, {me?.user.fullName ?? 'Owner'}
            </h1>
            <p className="text-sm text-muted-foreground">
              {me?.account?.businessName} · {currency} · {me?.account?.taxRegime}
            </p>
          </div>
          <div className="flex gap-2">
            <Link
              href="/members"
              className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Quick Add / Renew
            </Link>
            <Link
              href="/attendance"
              className="inline-flex h-10 items-center rounded-md border px-4 text-sm font-medium hover:bg-muted"
            >
              Kiosk Check-in
            </Link>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Today&apos;s Collections</div>
            <div className="mt-2 text-2xl font-bold">
              {formatMinorMoney(kpis?.todayCollectionMinor ?? 0, currency)}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Cash {formatMinorMoney(kpis?.cashCollectionMinor ?? 0, currency)} · Digital{' '}
              {formatMinorMoney(kpis?.digitalCollectionMinor ?? 0, currency)}
            </div>
          </div>

          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Pending Dues</div>
            <div className="mt-2 text-2xl font-bold text-destructive">
              {formatMinorMoney(kpis?.totalDuesMinor ?? 0, currency)}
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              {kpis?.expiringSoonCount ?? 0} plans expiring in 7 days
            </div>
          </div>

          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Check-ins Today</div>
            <div className="mt-2 text-2xl font-bold">{kpis?.checkInsToday ?? 0}</div>
            <div className="mt-1 text-xs text-muted-foreground">
              Live occupancy: {kpis?.liveOccupancy ?? 0} · Active members: {kpis?.activeMembers ?? 0}
            </div>
          </div>

          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Growth &amp; Funnel</div>
            <div className="mt-2 text-2xl font-bold">
              {kpis?.newMembersToday ?? 0} joins · {kpis?.renewalsToday ?? 0} renewals
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Open leads: {kpis?.openLeads ?? 0} · Expired: {kpis?.expiredMembers ?? 0}
            </div>
          </div>
        </div>

        {kpis?.ownerSummaryText && (
          <section className="rounded-lg border bg-card p-5">
            <h2 className="text-sm font-semibold">Daily Owner Summary</h2>
            <p className="mt-1 text-sm text-muted-foreground">{kpis.ownerSummaryText}</p>
          </section>
        )}
      </div>
    </AppShell>
  );
}
