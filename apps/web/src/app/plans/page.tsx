'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMinorMoney, type SupportedCurrency } from '@fitledger/shared';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

interface PlanRow {
  id: string;
  name: string;
  planType: string;
  priceMinor: number;
  durationMonths: number | null;
  durationDays: number | null;
  taxRateBps: number;
}

export default function PlansPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const currency = (me?.account?.currency ?? 'INR') as SupportedCurrency;

  const { data: plans, isLoading } = useQuery<PlanRow[]>({
    queryKey: ['plans'],
    queryFn: () => apiFetch<PlanRow[]>('/plans'),
  });

  const [name, setName] = useState('');
  const [priceMajor, setPriceMajor] = useState('2999');
  const [months, setMonths] = useState('3');

  const createPlan = useMutation({
    mutationFn: () =>
      apiFetch('/plans', {
        method: 'POST',
        body: JSON.stringify({
          name,
          planType: 'DURATION',
          priceMinor: Math.round(Number(priceMajor) * 100),
          durationMonths: Number(months),
          taxRateBps: me?.account?.taxRegime === 'GCC_VAT' ? 500 : 1800,
          taxInclusive: true,
        }),
      }),
    onSuccess: () => {
      setName('');
      void queryClient.invalidateQueries({ queryKey: ['plans'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Membership Plans</h1>
          <p className="text-sm text-muted-foreground">
            Duration, visit packs, PT packs, class packs, and recurring plans.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createPlan.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Plan Name (e.g. Quarterly Pro)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            type="number"
            placeholder="Price (Major Units)"
            value={priceMajor}
            onChange={(e) => setPriceMajor(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            type="number"
            placeholder="Months"
            value={months}
            onChange={(e) => setMonths(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <button
            type="submit"
            disabled={createPlan.isPending}
            className="h-11 rounded-md bg-primary text-sm font-medium text-primary-foreground"
          >
            Create Plan
          </button>
        </form>

        {isLoading ? (
          <div className="h-32 animate-pulse rounded-lg border bg-muted" />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {plans?.map((p) => (
              <div key={p.id} className="rounded-lg border bg-card p-5">
                <div className="text-xs font-semibold text-primary">{p.planType}</div>
                <div className="mt-1 text-lg font-bold">{p.name}</div>
                <div className="mt-2 text-2xl font-bold">{formatMinorMoney(p.priceMinor, currency)}</div>
                <div className="mt-1 text-xs text-muted-foreground">
                  {p.durationMonths ? `${p.durationMonths} months` : `${p.durationDays ?? 0} days`} ·
                  Tax {(p.taxRateBps / 100).toFixed(1)}%
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}

