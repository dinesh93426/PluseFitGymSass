'use client';

import React, { useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

export default function InsightsPage() {
  const { data: me } = useMeQuery();
  const [nlQuery, setNlQuery] = useState("members who haven't visited in 21 days and owe money");

  const { data: insights } = useQuery<{ summary: string; suggestedActions: string[] }>({
    queryKey: ['ai', 'insights'],
    queryFn: () => apiFetch('/ai/insights'),
    enabled: Boolean(me),
  });

  const churnMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        evaluated: number;
        atRiskCount: number;
        atRisk: Array<{ memberId: string; fullName: string; churnRiskScore: number; reasons: string[] }>;
      }>('/ai/churn/recompute', { method: 'POST' }),
  });

  const nlMutation = useMutation({
    mutationFn: () =>
      apiFetch<{
        interpretedFilters: Record<string, unknown>;
        count: number;
        items: Array<{ id: string; fullName: string; phone: string }>;
      }>('/ai/nl-search', {
        method: 'POST',
        body: JSON.stringify({ query: nlQuery }),
      }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Assistive AI Insights &amp; Payroll</h1>
          <p className="text-sm text-muted-foreground">
            Explainable churn risk scores, weekly insights, and natural-language member queries.
          </p>
        </div>

        {insights && (
          <section className="rounded-lg border bg-card p-5 space-y-2">
            <h2 className="font-semibold">Weekly Plain-Language Insights</h2>
            <p className="text-sm">{insights.summary}</p>
            <ul className="list-disc ps-5 text-xs text-muted-foreground">
              {insights.suggestedActions.map((a) => (
                <li key={a}>{a}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="rounded-lg border bg-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold">Explainable Churn Risk</h2>
            <button
              type="button"
              onClick={() => churnMutation.mutate()}
              className="h-10 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
            >
              Recompute Churn Scores
            </button>
          </div>

          {churnMutation.data && (
            <div className="space-y-2 text-sm">
              <p className="text-xs text-muted-foreground">
                Evaluated {churnMutation.data.evaluated} members · {churnMutation.data.atRiskCount}{' '}
                at risk
              </p>
              {churnMutation.data.atRisk.map((m) => (
                <div key={m.memberId} className="rounded border p-3">
                  <div className="flex justify-between font-semibold">
                    <span>{m.fullName}</span>
                    <span className="text-destructive">Score: {m.churnRiskScore}/100</span>
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    Reasons: {m.reasons.join(' · ')}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border bg-card p-5 space-y-3">
          <h2 className="font-semibold">Natural Language Member Search</h2>
          <div className="flex gap-2">
            <input
              value={nlQuery}
              onChange={(e) => setNlQuery(e.target.value)}
              className="h-11 flex-1 rounded-md border bg-background px-3 text-sm"
            />
            <button
              type="button"
              onClick={() => nlMutation.mutate()}
              className="h-11 rounded-md border px-5 text-sm font-medium hover:bg-muted"
            >
              Search
            </button>
          </div>
          {nlMutation.data && (
            <div className="text-xs text-muted-foreground">
              Interpreted: <code>{JSON.stringify(nlMutation.data.interpretedFilters)}</code> ·{' '}
              {nlMutation.data.count} match(es)
            </div>
          )}
        </section>
      </div>
    </AppShell>
  );
}

