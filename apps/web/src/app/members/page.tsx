'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMinorMoney, type SupportedCurrency } from '@fitledger/shared';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { useUiPreferences } from '../../components/providers';
import { ApiRequestError, apiFetch, getStoredTokens } from '../../lib/api-client';

interface MemberRow {
  id: string;
  memberCode: string;
  fullName: string;
  phone: string;
  status: string;
  branchId: string;
  homeBranch: { id: string; code: string; name: string };
  memberships: Array<{ id: string; status: string; endDate: string | null; plan: { name: string } }>;
}

interface PlanRow {
  id: string;
  name: string;
  priceMinor: number;
  taxRateBps: number;
  taxInclusive: boolean;
  hsnSac: string | null;
}

export default function MembersPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const { activeBranchId } = useUiPreferences();
  const branchId = activeBranchId !== 'ALL' ? activeBranchId : (me?.branches[0]?.id ?? '');
  const currency = (me?.account?.currency ?? 'INR') as SupportedCurrency;

  const [q, setQ] = useState('');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [renewMember, setRenewMember] = useState<MemberRow | null>(null);
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [payMethod, setPayMethod] = useState<'UPI' | 'CASH' | 'CARD'>('UPI');
  const [lastInvoiceId, setLastInvoiceId] = useState<string | null>(null);
  const [csvText, setCsvText] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data: membersData, isLoading } = useQuery<{ items: MemberRow[] }>({
    queryKey: ['members', q, activeBranchId],
    queryFn: () => {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (activeBranchId !== 'ALL') params.set('branchId', activeBranchId);
      return apiFetch(`/members?${params.toString()}`);
    },
    enabled: Boolean(me),
  });

  const { data: plans } = useQuery<PlanRow[]>({
    queryKey: ['plans'],
    queryFn: () => apiFetch<PlanRow[]>('/plans'),
    enabled: Boolean(me),
  });

  const addMember = useMutation({
    mutationFn: () =>
      apiFetch('/members', {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          fullName,
          phone,
          consents: [{ purpose: 'WHATSAPP', granted: true, version: 'v1' }],
        }),
      }),
    onSuccess: () => {
      setFullName('');
      setPhone('+91');
      setError(null);
      setFeedback('Member added successfully.');
      void queryClient.invalidateQueries({ queryKey: ['members'] });
    },
    onError: (err) => {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Could not add member.');
    },
  });

  const quickRenewAndPay = useMutation({
    mutationFn: async () => {
      if (!renewMember) throw new Error('No member selected');
      const plan = plans?.find((p) => p.id === (selectedPlanId || plans[0]?.id));
      if (!plan) throw new Error('Please create a plan first.');

      await apiFetch('/memberships/renew', {
        method: 'POST',
        body: JSON.stringify({
          branchId: renewMember.branchId,
          memberId: renewMember.id,
          planId: plan.id,
          gapMode: 'FROM_TODAY',
        }),
      });

      return apiFetch<{ invoice: { id: string; invoiceNumber: string } }>('/billing/invoices', {
        method: 'POST',
        headers: { 'idempotency-key': `renew_${renewMember.id}_${Date.now()}` },
        body: JSON.stringify({
          branchId: renewMember.branchId,
          memberId: renewMember.id,
          items: [
            {
              itemType: 'MEMBERSHIP',
              description: plan.name,
              hsnSac: plan.hsnSac ?? '999723',
              quantity: 1,
              unitMinor: plan.priceMinor,
              taxRateBps: plan.taxRateBps,
              taxInclusive: plan.taxInclusive,
            },
          ],
          payments: [{ method: payMethod, amountMinor: plan.priceMinor }],
        }),
      });
    },
    onSuccess: (res) => {
      setLastInvoiceId(res.invoice.id);
      setFeedback(`Renewed & collected payment! Invoice ${res.invoice.invoiceNumber} generated.`);
      setRenewMember(null);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['members'] });
      void queryClient.invalidateQueries({ queryKey: ['reports'] });
    },
    onError: (err) => {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Quick renew failed.');
    },
  });

  const importCsv = useMutation({
    mutationFn: async () => {
      const preview = await apiFetch<{ id: string; validRows: number; errorRows: number }>(
        '/imports/members/preview',
        {
          method: 'POST',
          body: JSON.stringify({ branchId, csvContent: csvText, mapping: {} }),
        },
      );
      return apiFetch<{ importedCount: number }>(`/imports/${preview.id}/commit`, {
        method: 'POST',
      });
    },
    onSuccess: (res) => {
      setCsvText('');
      setFeedback(`Imported ${res.importedCount} member(s) from CSV.`);
      void queryClient.invalidateQueries({ queryKey: ['members'] });
    },
    onError: (err) => {
      setError(err instanceof ApiRequestError ? err.payload.message : 'CSV import failed.');
    },
  });

  const openInvoicePdf = async (invoiceId: string) => {
    const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/v1';
    const { accessToken } = getStoredTokens();
    const res = await fetch(`${apiBase}/billing/invoices/${invoiceId}/pdf`, {
      headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    window.open(url, '_blank');
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Members &amp; 20-Second Reception Renew</h1>
            <p className="text-sm text-muted-foreground">
              Search by name, phone, or member ID; add members, renew plans, and issue GST/VAT invoices.
            </p>
          </div>
          <input
            placeholder="Search name, phone, member code..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-10 w-72 rounded-md border bg-background px-3 text-sm"
          />
        </div>

        {feedback && (
          <div className="flex items-center justify-between rounded-md bg-success/10 p-3 text-sm text-success">
            <span>{feedback}</span>
            {lastInvoiceId && (
              <button
                type="button"
                onClick={() => void openInvoicePdf(lastInvoiceId)}
                className="font-semibold underline"
              >
                Download Invoice PDF
              </button>
            )}
          </div>
        )}
        {error && (
          <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            addMember.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Member Full Name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            placeholder="+919876543210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <button
            type="submit"
            disabled={addMember.isPending || !branchId}
            className="h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Add Member
          </button>
        </form>

        {renewMember && (
          <div className="rounded-lg border-2 border-primary bg-card p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">
                Quick Renew &amp; Pay: {renewMember.fullName} ({renewMember.memberCode})
              </h2>
              <button
                type="button"
                onClick={() => setRenewMember(null)}
                className="text-xs text-muted-foreground underline"
              >
                Cancel
              </button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <select
                value={selectedPlanId || plans?.[0]?.id || ''}
                onChange={(e) => setSelectedPlanId(e.target.value)}
                className="h-11 rounded-md border bg-background px-3 text-sm"
              >
                {plans?.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} — {formatMinorMoney(p.priceMinor, currency)}
                  </option>
                ))}
              </select>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as 'UPI' | 'CASH' | 'CARD')}
                className="h-11 rounded-md border bg-background px-3 text-sm"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="CARD">Card</option>
              </select>
              <button
                type="button"
                disabled={quickRenewAndPay.isPending}
                onClick={() => quickRenewAndPay.mutate()}
                className="h-11 rounded-md bg-primary font-medium text-primary-foreground"
              >
                {quickRenewAndPay.isPending ? 'Processing...' : 'Collect & Generate Invoice'}
              </button>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="h-40 animate-pulse rounded-lg border bg-muted" />
        ) : !membersData?.items.length ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No members found. Add your first member above or import via CSV.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-start text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">Code</th>
                  <th className="px-4 py-3 text-start">Name</th>
                  <th className="px-4 py-3 text-start">Phone</th>
                  <th className="px-4 py-3 text-start">Status</th>
                  <th className="px-4 py-3 text-start">Active Plan</th>
                  <th className="px-4 py-3 text-end">Reception</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {membersData.items.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3 font-mono text-xs font-semibold">{m.memberCode}</td>
                    <td className="px-4 py-3 font-medium">{m.fullName}</td>
                    <td className="px-4 py-3 font-mono text-xs">{m.phone}</td>
                    <td className="px-4 py-3">
                      <span className="rounded bg-muted px-2 py-0.5 text-xs font-medium">
                        {m.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {m.memberships[0]?.plan.name ?? 'No active plan'}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => setRenewMember(m)}
                        className="rounded-md bg-primary/10 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/20"
                      >
                        Renew &amp; Pay
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <section className="rounded-lg border bg-card p-5 space-y-3">
          <h2 className="text-sm font-semibold">Bulk CSV Import (Dry-run + Duplicate Check)</h2>
          <textarea
            rows={3}
            placeholder={'fullName,phone,email\nAarav Mehta,+919811122233,aarav@example.com'}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full rounded-md border bg-background p-3 font-mono text-xs"
          />
          <button
            type="button"
            disabled={!csvText.trim() || importCsv.isPending}
            onClick={() => importCsv.mutate()}
            className="h-10 rounded-md border px-4 text-sm font-medium hover:bg-muted"
          >
            Preview &amp; Import CSV
          </button>
        </section>
      </div>
    </AppShell>
  );
}

