'use client';

import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { formatMinorMoney, type SupportedCurrency } from '@fitledger/shared';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch, getStoredTokens } from '../../lib/api-client';

interface InvoiceRow {
  id: string;
  invoiceNumber: string;
  totalMinor: number;
  paidMinor: number;
  dueMinor: number;
  status: string;
  issuedAt: string;
  member: { fullName: string; phone: string } | null;
}

export default function BillingPage() {
  const { data: me } = useMeQuery();
  const currency = (me?.account?.currency ?? 'INR') as SupportedCurrency;

  const { data: invoices, isLoading } = useQuery<InvoiceRow[]>({
    queryKey: ['billing', 'invoices'],
    queryFn: () => apiFetch<InvoiceRow[]>('/billing/invoices'),
  });

  const { data: dues } = useQuery<{
    buckets: { days1to7: number; days8to30: number; days31to60: number; days60Plus: number };
  }>({
    queryKey: ['billing', 'dues'],
    queryFn: () => apiFetch('/billing/dues'),
  });

  const downloadAuthenticated = async (path: string, filename: string) => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/v1';
    const { accessToken } = getStoredTokens();
    const res = await fetch(`${apiBase}${path}`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Billing, Dues &amp; GST/VAT Invoices</h1>
            <p className="text-sm text-muted-foreground">
              Gap-free sequential invoices, aging buckets, PDF receipts, and Tally/GSTR-1 exports.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void downloadAuthenticated('/billing/exports/gstr1.csv', 'gstr1-sales.csv')}
              className="h-10 rounded-md border px-3 text-sm font-medium hover:bg-muted"
            >
              Export GSTR-1 CSV
            </button>
            <button
              type="button"
              onClick={() => void downloadAuthenticated('/billing/exports/tally.xml', 'tally-vouchers.xml')}
              className="h-10 rounded-md border px-3 text-sm font-medium hover:bg-muted"
            >
              Export Tally XML
            </button>
          </div>
        </div>

        {dues && (
          <div className="grid gap-3 sm:grid-cols-4">
            <div className="rounded-lg border bg-card p-4">
              <div className="text-xs text-muted-foreground">Overdue 1–7d</div>
              <div className="mt-1 text-lg font-bold">{formatMinorMoney(dues.buckets.days1to7, currency)}</div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="text-xs text-muted-foreground">Overdue 8–30d</div>
              <div className="mt-1 text-lg font-bold">{formatMinorMoney(dues.buckets.days8to30, currency)}</div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="text-xs text-muted-foreground">Overdue 31–60d</div>
              <div className="mt-1 text-lg font-bold">{formatMinorMoney(dues.buckets.days31to60, currency)}</div>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="text-xs text-muted-foreground">Overdue 60+d</div>
              <div className="mt-1 text-lg font-bold text-destructive">
                {formatMinorMoney(dues.buckets.days60Plus, currency)}
              </div>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="h-40 animate-pulse rounded-lg border bg-muted" />
        ) : !invoices?.length ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No invoices yet. Renew a member or create a sale to generate sequential tax invoices.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-start text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">Invoice #</th>
                  <th className="px-4 py-3 text-start">Member</th>
                  <th className="px-4 py-3 text-start">Total</th>
                  <th className="px-4 py-3 text-start">Due</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-end">PDF</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{inv.invoiceNumber}</td>
                    <td className="px-4 py-3">{inv.member?.fullName ?? 'Walk-in'}</td>
                    <td className="px-4 py-3">{formatMinorMoney(inv.totalMinor, currency)}</td>
                    <td className="px-4 py-3 text-destructive">
                      {formatMinorMoney(inv.dueMinor, currency)}
                    </td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-muted px-2 py-0.5 text-xs">{inv.status}</span>
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() =>
                          void downloadAuthenticated(`/billing/invoices/${inv.id}/pdf`, `${inv.invoiceNumber}.pdf`)
                        }
                        className="text-xs font-semibold text-primary underline"
                      >
                        PDF
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}

