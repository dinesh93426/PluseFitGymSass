'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMinorMoney, type SupportedCurrency } from '@fitledger/shared';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

export default function OperationsPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const currency = (me?.account?.currency ?? 'INR') as SupportedCurrency;

  const [prodName, setProdName] = useState('');
  const [sku, setSku] = useState('');
  const [priceMajor, setPriceMajor] = useState('1999');

  const { data: products } = useQuery<
    Array<{ id: string; name: string; variants: Array<{ id: string; sku: string; priceMinor: number; stockQty: number }> }>
  >({
    queryKey: ['retail', 'products'],
    queryFn: () => apiFetch('/retail/products'),
    enabled: Boolean(me),
  });

  const { data: programs } = useQuery<Array<{ id: string; name: string; weeks: number; daysPerWeek: number }>>({
    queryKey: ['training', 'programs'],
    queryFn: () => apiFetch('/training/programs'),
    enabled: Boolean(me),
  });

  const createProduct = useMutation({
    mutationFn: () =>
      apiFetch('/retail/products', {
        method: 'POST',
        body: JSON.stringify({
          name: prodName,
          sku,
          priceMinor: Math.round(Number(priceMajor) * 100),
          stockQty: 20,
        }),
      }),
    onSuccess: () => {
      setProdName('');
      setSku('');
      void queryClient.invalidateQueries({ queryKey: ['retail', 'products'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Training Programs &amp; Retail POS</h1>
          <p className="text-sm text-muted-foreground">
            Manage workout templates, supplements/merchandise inventory, lockers, and equipment.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createProduct.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Product Name"
            value={prodName}
            onChange={(e) => setProdName(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            placeholder="SKU (e.g. WHEY-1KG)"
            value={sku}
            onChange={(e) => setSku(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            type="number"
            placeholder="Price"
            value={priceMajor}
            onChange={(e) => setPriceMajor(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <button
            type="submit"
            className="h-11 rounded-md bg-primary text-sm font-medium text-primary-foreground"
          >
            Add Retail Product
          </button>
        </form>

        <div className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-lg border bg-card p-5">
            <h2 className="mb-3 font-semibold">Retail Inventory ({products?.length ?? 0})</h2>
            <div className="space-y-2 text-sm">
              {products?.map((p) => (
                <div key={p.id} className="flex items-center justify-between border-b pb-2">
                  <span>
                    {p.name} <span className="font-mono text-xs text-muted-foreground">({p.variants[0]?.sku})</span>
                  </span>
                  <span>
                    {formatMinorMoney(p.variants[0]?.priceMinor ?? 0, currency)} · Stock:{' '}
                    {p.variants[0]?.stockQty ?? 0}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-lg border bg-card p-5">
            <h2 className="mb-3 font-semibold">Workout Programs ({programs?.length ?? 0})</h2>
            <div className="space-y-2 text-sm">
              {programs?.map((prg) => (
                <div key={prg.id} className="flex items-center justify-between border-b pb-2">
                  <span>{prg.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {prg.weeks}w · {prg.daysPerWeek}d/wk
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}

