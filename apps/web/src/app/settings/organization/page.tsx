'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '../../../components/app-shell';
import { ApiRequestError, apiFetch } from '../../../lib/api-client';

interface AccountData {
  id: string;
  businessName: string;
  legalName: string | null;
  ownerEmail: string | null;
  defaultTimezone: string;
  defaultLocale: string;
  taxRegime: string;
  taxRegistrationNo: string | null;
  isDemoMode: boolean;
  aiFeaturesEnabled: boolean;
}

export default function OrganizationSettingsPage() {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery<AccountData>({
    queryKey: ['account', 'current'],
    queryFn: () => apiFetch<AccountData>('/accounts/current'),
  });

  const [form, setForm] = useState({
    businessName: '',
    legalName: '',
    ownerEmail: '',
    defaultTimezone: 'Asia/Kolkata',
    taxRegime: 'INDIA_GST',
    taxRegistrationNo: '',
    isDemoMode: false,
    aiFeaturesEnabled: true,
  });
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setForm({
      businessName: data.businessName,
      legalName: data.legalName ?? '',
      ownerEmail: data.ownerEmail ?? '',
      defaultTimezone: data.defaultTimezone,
      taxRegime: data.taxRegime,
      taxRegistrationNo: data.taxRegistrationNo ?? '',
      isDemoMode: data.isDemoMode,
      aiFeaturesEnabled: data.aiFeaturesEnabled,
    });
  }, [data]);

  const mutation = useMutation({
    mutationFn: () =>
      apiFetch('/accounts/current', {
        method: 'PATCH',
        body: JSON.stringify({
          businessName: form.businessName,
          legalName: form.legalName || null,
          ownerEmail: form.ownerEmail || null,
          defaultTimezone: form.defaultTimezone,
          taxRegime: form.taxRegime,
          taxRegistrationNo: form.taxRegistrationNo || null,
          isDemoMode: form.isDemoMode,
          aiFeaturesEnabled: form.aiFeaturesEnabled,
        }),
      }),
    onSuccess: () => {
      setSavedMsg('Organization settings saved and audited.');
      setErrorMsg(null);
      void queryClient.invalidateQueries({ queryKey: ['account', 'current'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
    onError: (err) => {
      setErrorMsg(err instanceof ApiRequestError ? err.payload.message : 'Update failed.');
      setSavedMsg(null);
    },
  });

  return (
    <AppShell>
      <div className="max-w-2xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Organization Settings</h1>
          <p className="text-sm text-muted-foreground">
            Manage gym legal identity, tax regime (India GST / GCC VAT), timezone, and demo mode.
          </p>
        </div>

        {isLoading ? (
          <div className="h-48 animate-pulse rounded-lg border bg-muted" />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate();
            }}
            className="space-y-4 rounded-lg border bg-card p-6"
          >
            {savedMsg && (
              <div className="rounded-md bg-success/10 p-3 text-sm text-success">{savedMsg}</div>
            )}
            {errorMsg && (
              <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
                {errorMsg}
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium">Business Name</label>
              <input
                required
                value={form.businessName}
                onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Legal Entity Name</label>
                <input
                  value={form.legalName}
                  onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">Owner Email</label>
                <input
                  type="email"
                  value={form.ownerEmail}
                  onChange={(e) => setForm({ ...form, ownerEmail: e.target.value })}
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-sm font-medium">Tax Regime</label>
                <select
                  value={form.taxRegime}
                  onChange={(e) => setForm({ ...form, taxRegime: e.target.value })}
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="INDIA_GST">India GST</option>
                  <option value="GCC_VAT">GCC VAT</option>
                  <option value="NONE">No Tax</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-sm font-medium">GSTIN / GCC TRN</label>
                <input
                  value={form.taxRegistrationNo}
                  onChange={(e) => setForm({ ...form, taxRegistrationNo: e.target.value })}
                  className="h-11 w-full rounded-md border bg-background px-3 font-mono text-sm"
                />
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.isDemoMode}
                  onChange={(e) => setForm({ ...form, isDemoMode: e.target.checked })}
                />
                <span>Enable sample/demo mode</span>
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={form.aiFeaturesEnabled}
                  onChange={(e) => setForm({ ...form, aiFeaturesEnabled: e.target.checked })}
                />
                <span>Enable assistive AI features</span>
              </label>
            </div>

            <button
              type="submit"
              disabled={mutation.isPending}
              className="h-11 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground"
            >
              {mutation.isPending ? 'Saving...' : 'Save Organization'}
            </button>
          </form>
        )}
      </div>
    </AppShell>
  );
}

