'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

export default function HelpPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');

  const { data: help } = useQuery<{
    guides: Array<{ id: string; title: string; category: string }>;
    changelog: Array<{ version: string; date: string; notes: string }>;
  }>({
    queryKey: ['platform', 'help'],
    queryFn: () => apiFetch('/platform/help'),
  });

  const { data: tickets } = useQuery<Array<{ id: string; subject: string; status: string; priority: string }>>({
    queryKey: ['platform', 'tickets'],
    queryFn: () => apiFetch('/platform/tickets'),
    enabled: Boolean(me),
  });

  const submitTicket = useMutation({
    mutationFn: () =>
      apiFetch('/platform/tickets', {
        method: 'POST',
        body: JSON.stringify({ subject, description, priority: 'MEDIUM' }),
      }),
    onSuccess: () => {
      setSubject('');
      setDescription('');
      void queryClient.invalidateQueries({ queryKey: ['platform', 'tickets'] });
    },
  });

  return (
    <AppShell>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Help Centre &amp; Support</h1>
          <p className="text-sm text-muted-foreground">
            Onboarding guides, product changelog, and direct support tickets.
          </p>
        </div>

        <section className="rounded-lg border bg-card p-5 space-y-2">
          <h2 className="font-semibold">Quick Guides</h2>
          {help?.guides.map((g) => (
            <div key={g.id} className="flex justify-between border-b pb-2 text-sm">
              <span>{g.title}</span>
              <span className="text-xs text-muted-foreground">{g.category}</span>
            </div>
          ))}
        </section>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitTicket.mutate();
          }}
          className="rounded-lg border bg-card p-5 space-y-3"
        >
          <h2 className="font-semibold">Submit Support Ticket</h2>
          <input
            required
            placeholder="Subject"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            className="h-11 w-full rounded-md border bg-background px-3 text-sm"
          />
          <textarea
            required
            rows={3}
            placeholder="Describe your question or issue..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full rounded-md border bg-background p-3 text-sm"
          />
          <button
            type="submit"
            disabled={submitTicket.isPending}
            className="h-10 rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground"
          >
            Submit Ticket
          </button>
        </form>

        <section className="rounded-lg border bg-card p-5 space-y-2">
          <h2 className="font-semibold">Your Support Tickets ({tickets?.length ?? 0})</h2>
          {tickets?.map((t) => (
            <div key={t.id} className="flex justify-between border-b pb-2 text-sm">
              <span>{t.subject}</span>
              <span className="font-mono text-xs">{t.status}</span>
            </div>
          ))}
        </section>
      </div>
    </AppShell>
  );
}

