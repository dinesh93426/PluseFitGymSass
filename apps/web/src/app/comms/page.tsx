'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatMinorMoney } from '@fitledger/shared';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

export default function CommsPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();

  const [recipient, setRecipient] = useState('+919845011101');
  const [body, setBody] = useState('Hi! Your gym membership renewal reminder.');

  const { data: wallet } = useQuery<{ balanceMinor: number; isLowBalance: boolean }>({
    queryKey: ['comms', 'wallet'],
    queryFn: () => apiFetch('/comms/wallet'),
    enabled: Boolean(me),
  });

  const { data: logs } = useQuery<
    Array<{ id: string; channel: string; recipient: string; status: string; bodyPreview: string | null }>
  >({
    queryKey: ['comms', 'logs'],
    queryFn: () => apiFetch('/comms/logs'),
    enabled: Boolean(me),
  });

  const sendMsg = useMutation({
    mutationFn: () =>
      apiFetch('/comms/send', {
        method: 'POST',
        headers: { 'idempotency-key': `ui_send_${Date.now()}` },
        body: JSON.stringify({ channel: 'WHATSAPP', recipient, body }),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['comms'] });
    },
  });

  const topup = useMutation({
    mutationFn: () =>
      apiFetch('/comms/wallet/topup', {
        method: 'POST',
        body: JSON.stringify({ amountMinor: 50000, description: 'Wallet Topup' }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['comms', 'wallet'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">WhatsApp, SMS &amp; Credit Wallet</h1>
            <p className="text-sm text-muted-foreground">
              Automated expiry/dues journeys, bulk campaigns, shared inbox, and message logs.
            </p>
          </div>
          <div className="flex items-center gap-3 rounded-lg border bg-card px-4 py-2">
            <div className="text-sm">
              Credits: <strong>{formatMinorMoney(wallet?.balanceMinor ?? 0, 'INR')}</strong>
            </div>
            <button
              type="button"
              onClick={() => topup.mutate()}
              className="rounded bg-primary px-3 py-1 text-xs font-medium text-primary-foreground"
            >
              + ₹500
            </button>
          </div>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMsg.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-5 sm:grid-cols-4"
        >
          <input
            required
            value={recipient}
            onChange={(e) => setRecipient(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm sm:col-span-2"
          />
          <button
            type="submit"
            disabled={sendMsg.isPending}
            className="h-11 rounded-md bg-primary text-sm font-medium text-primary-foreground"
          >
            Send WhatsApp
          </button>
        </form>

        <div className="rounded-lg border bg-card p-5">
          <h2 className="mb-3 text-sm font-semibold">Recent Message Logs</h2>
          <div className="space-y-2 text-sm">
            {logs?.map((l) => (
              <div key={l.id} className="flex items-center justify-between border-b pb-2">
                <span>
                  <strong>{l.channel}</strong> → {l.recipient}: {l.bodyPreview}
                </span>
                <span className="font-mono text-xs">{l.status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

