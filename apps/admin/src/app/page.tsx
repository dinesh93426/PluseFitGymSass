'use client';

import React, { useState } from 'react';
import { BRAND, formatMinorMoney } from '@fitledger/shared';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

interface TenantRow {
  id: string;
  slug: string;
  businessName: string;
  ownerPhone: string;
  currency: string;
  status: string;
  _count: { branches: number; members: number; invoices: number };
}

interface AnalyticsDto {
  totalTenants: number;
  activeTenants: number;
  trialingTenants: number;
  suspendedTenants: number;
  mrrMinor: number;
  arrMinor: number;
  openTickets: number;
}

export default function AdminHome() {
  const [identifier, setIdentifier] = useState('admin@fitledger.io');
  const [password, setPassword] = useState('');
  const [token, setToken] = useState<string | null>(null);
  const [analytics, setAnalytics] = useState<AnalyticsDto | null>(null);
  const [tenants, setTenants] = useState<TenantRow[]>([]);
  const [flags, setFlags] = useState<Array<{ id: string; key: string; isEnabled: boolean; accountId: string | null }>>([]);
  const [queues, setQueues] = useState<Array<{ queue: string; schedule: string; description: string }>>([]);
  const [flagKey, setFlagKey] = useState('');
  const [impersonationNote, setImpersonationNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = async (accessToken: string) => {
    const headers = { Authorization: `Bearer ${accessToken}` };
    const [aRes, tRes, fRes, qRes] = await Promise.all([
      fetch(`${API_BASE}/platform/analytics`, { headers }),
      fetch(`${API_BASE}/platform/tenants`, { headers }),
      fetch(`${API_BASE}/platform/feature-flags`, { headers }),
      fetch(`${API_BASE}/platform/jobs/queues`, { headers }),
    ]);
    if (!aRes.ok) throw new Error('Platform admin privileges required.');
    setAnalytics((await aRes.json()) as AnalyticsDto);
    setTenants((await tRes.json()) as TenantRow[]);
    setFlags((await fRes.json()) as typeof flags);
    setQueues((await qRes.json()) as typeof queues);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch(`${API_BASE}/auth/login/password`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier, password }),
      });
      const json = (await res.json()) as { accessToken?: string; message?: string };
      if (!res.ok || !json.accessToken) throw new Error(json.message ?? 'Login failed');
      await loadDashboard(json.accessToken);
      setToken(json.accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    }
  };

  const toggleFlag = async (key: string, nextVal: boolean) => {
    if (!token) return;
    await fetch(`${API_BASE}/platform/feature-flags`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ key, isEnabled: nextVal }),
    });
    await loadDashboard(token);
  };

  const impersonateTenant = async (accountId: string) => {
    if (!token) return;
    const res = await fetch(`${API_BASE}/platform/tenants/${accountId}/impersonate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ reason: 'Super-admin support diagnostic check' }),
    });
    const data = (await res.json()) as { accountSlug: string; expiresAt: string };
    setImpersonationNote(
      `Audited impersonation token issued for ${data.accountSlug} (expires ${data.expiresAt}).`,
    );
  };

  return (
    <main className="mx-auto min-h-screen max-w-6xl px-6 py-10">
      <div className="mb-8 flex items-center justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive">
            Platform Super-Admin
          </span>
          <h1 className="mt-2 text-3xl font-bold tracking-tight">{BRAND.productName} Control Plane</h1>
        </div>
        {token && (
          <button
            type="button"
            onClick={() => setToken(null)}
            className="h-10 rounded-md border px-4 text-sm font-medium"
          >
            Sign out
          </button>
        )}
      </div>

      {!token ? (
        <form onSubmit={handleLogin} className="max-w-md space-y-4 rounded-xl border bg-card p-6">
          {error && <div className="rounded bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
          <div>
            <label className="mb-1 block text-sm font-medium">Admin Email or Phone</label>
            <input
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              className="h-11 w-full rounded-md border px-3 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium">Password</label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-11 w-full rounded-md border px-3 text-sm"
            />
          </div>
          <button type="submit" className="h-11 w-full rounded-md bg-primary font-medium text-primary-foreground">
            Sign In to Control Plane
          </button>
        </form>
      ) : (
        <div className="space-y-8">
          {impersonationNote && (
            <div className="rounded-md bg-warning/20 p-3 text-sm font-medium">{impersonationNote}</div>
          )}

          <div className="grid gap-4 sm:grid-cols-4">
            <div className="rounded-lg border bg-card p-5">
              <div className="text-xs text-muted-foreground">MRR</div>
              <div className="mt-1 text-2xl font-bold">{formatMinorMoney(analytics?.mrrMinor ?? 0, 'INR')}</div>
            </div>
            <div className="rounded-lg border bg-card p-5">
              <div className="text-xs text-muted-foreground">ARR</div>
              <div className="mt-1 text-2xl font-bold">{formatMinorMoney(analytics?.arrMinor ?? 0, 'INR')}</div>
            </div>
            <div className="rounded-lg border bg-card p-5">
              <div className="text-xs text-muted-foreground">Tenants</div>
              <div className="mt-1 text-2xl font-bold">
                {analytics?.totalTenants ?? 0} ({analytics?.activeTenants ?? 0} active)
              </div>
            </div>
            <div className="rounded-lg border bg-card p-5">
              <div className="text-xs text-muted-foreground">Open Support Tickets</div>
              <div className="mt-1 text-2xl font-bold">{analytics?.openTickets ?? 0}</div>
            </div>
          </div>

          <section className="rounded-lg border bg-card p-5">
            <h2 className="mb-3 font-semibold">Tenants Directory</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 text-start">Gym</th>
                    <th className="py-2 text-start">Phone</th>
                    <th className="py-2 text-start">Usage</th>
                    <th className="py-2 text-start">Status</th>
                    <th className="py-2 text-end">Support</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tenants.map((t) => (
                    <tr key={t.id}>
                      <td className="py-2.5 font-medium">
                        {t.businessName} <span className="text-xs text-muted-foreground">({t.slug})</span>
                      </td>
                      <td className="py-2.5 font-mono text-xs">{t.ownerPhone}</td>
                      <td className="py-2.5 text-xs">
                        {t._count.branches} branches · {t._count.members} members · {t._count.invoices} invoices
                      </td>
                      <td className="py-2.5 text-xs">{t.status}</td>
                      <td className="py-2.5 text-end">
                        <button
                          type="button"
                          onClick={() => void impersonateTenant(t.id)}
                          className="text-xs font-semibold text-primary underline"
                        >
                          Impersonate (Audited)
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-lg border bg-card p-5 space-y-3">
              <h2 className="font-semibold">Feature Flags</h2>
              <div className="flex gap-2">
                <input
                  placeholder="Flag key (e.g. ai.whatsapp_v2)"
                  value={flagKey}
                  onChange={(e) => setFlagKey(e.target.value)}
                  className="h-10 flex-1 rounded-md border px-3 text-sm"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (flagKey.trim()) void toggleFlag(flagKey.trim(), true);
                    setFlagKey('');
                  }}
                  className="h-10 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
                >
                  Enable Flag
                </button>
              </div>
              <div className="space-y-2 text-sm">
                {flags.map((f) => (
                  <div key={f.id} className="flex items-center justify-between border-b pb-1.5">
                    <span className="font-mono text-xs">{f.key}</span>
                    <button
                      type="button"
                      onClick={() => void toggleFlag(f.key, !f.isEnabled)}
                      className="text-xs font-semibold underline"
                    >
                      {f.isEnabled ? 'Enabled' : 'Disabled'}
                    </button>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-lg border bg-card p-5 space-y-2">
              <h2 className="font-semibold">Background Job Queues (BullMQ)</h2>
              {queues.map((q) => (
                <div key={q.queue} className="flex items-center justify-between border-b pb-2 text-xs">
                  <div>
                    <div className="font-mono font-semibold">{q.queue}</div>
                    <div className="text-muted-foreground">{q.description}</div>
                  </div>
                  <span className="font-mono">{q.schedule}</span>
                </div>
              ))}
            </section>
          </div>
        </div>
      )}
    </main>
  );
}
