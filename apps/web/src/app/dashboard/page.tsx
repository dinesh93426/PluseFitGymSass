'use client';

import React from 'react';
import Link from 'next/link';
import { AppShell, useMeQuery } from '../../components/app-shell';

export default function DashboardPage() {
  const { data: me } = useMeQuery();

  const onboardingSteps = [
    { label: 'Create gym account & first branch', done: true, href: '/settings/organization' },
    { label: 'Configure tax profile & branches', done: (me?.branches.length ?? 0) >= 1, href: '/settings/branches' },
    { label: 'Review staff roles & permissions', done: false, href: '/settings/roles' },
    { label: 'Inspect audit log & settings namespaces', done: false, href: '/settings/preferences' },
  ];

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Welcome back, {me?.user.fullName ?? 'Owner'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {me?.account?.businessName} · {me?.account?.currency} · {me?.account?.taxRegime}
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Account Status</div>
            <div className="mt-2 text-2xl font-bold">{me?.account?.status ?? '—'}</div>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Visible Branches</div>
            <div className="mt-2 text-2xl font-bold">{me?.branches.length ?? 0}</div>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Assigned Roles</div>
            <div className="mt-2 truncate text-lg font-semibold">{me?.roles.join(', ') || '—'}</div>
          </div>
          <div className="rounded-lg border bg-card p-5">
            <div className="text-xs font-medium text-muted-foreground">Granted Permissions</div>
            <div className="mt-2 text-2xl font-bold">{me?.permissions.length ?? 0}</div>
          </div>
        </div>

        <section className="rounded-lg border bg-card p-6">
          <h2 className="text-base font-semibold">M1 Foundation Checklist</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Verify organization setup, branch access boundaries, custom RBAC permissions, and audit trails.
          </p>
          <ul className="mt-4 space-y-2.5">
            {onboardingSteps.map((step) => (
              <li key={step.label} className="flex items-center justify-between rounded-md border px-4 py-3 text-sm">
                <div className="flex items-center gap-3">
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      step.done ? 'bg-success' : 'bg-warning'
                    }`}
                  />
                  <span>{step.label}</span>
                </div>
                <Link href={step.href} className="font-medium text-primary hover:underline">
                  Open
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </AppShell>
  );
}

