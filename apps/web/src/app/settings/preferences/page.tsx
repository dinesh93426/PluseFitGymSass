'use client';

import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '../../../components/app-shell';
import { useUiPreferences } from '../../../components/providers';
import { ApiRequestError, apiFetch } from '../../../lib/api-client';

const NAMESPACES = ['billing', 'access', 'notifications', 'branding', 'policies'] as const;

export default function PreferencesSettingsPage() {
  const queryClient = useQueryClient();
  const { activeBranchId } = useUiPreferences();
  const [namespace, setNamespace] = useState<(typeof NAMESPACES)[number]>('policies');
  const [jsonText, setJsonText] = useState('{}');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const branchQuery = activeBranchId !== 'ALL' ? `?branchId=${activeBranchId}` : '';
  const { data, isLoading } = useQuery<{
    effective: Record<string, unknown>;
  }>({
    queryKey: ['settings', namespace, activeBranchId],
    queryFn: () => apiFetch(`/settings/${namespace}${branchQuery}`),
  });

  useEffect(() => {
    if (data) {
      setJsonText(JSON.stringify(data.effective, null, 2));
    }
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => {
      const parsed = JSON.parse(jsonText) as Record<string, unknown>;
      return apiFetch(`/settings/${namespace}`, {
        method: 'PUT',
        body: JSON.stringify({
          branchId: activeBranchId === 'ALL' ? null : activeBranchId,
          data: parsed,
        }),
      });
    },
    onSuccess: () => {
      setMessage(`Saved "${namespace}" settings.`);
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['settings', namespace] });
    },
    onError: (err) => {
      setMessage(null);
      setError(
        err instanceof SyntaxError
          ? 'Invalid JSON syntax.'
          : err instanceof ApiRequestError
            ? err.payload.message
            : 'Save failed.',
      );
    },
  });

  return (
    <AppShell>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Configuration Namespaces</h1>
          <p className="text-sm text-muted-foreground">
            Scope: {activeBranchId === 'ALL' ? 'Account Default' : `Branch Override (${activeBranchId})`}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {NAMESPACES.map((ns) => (
            <button
              key={ns}
              type="button"
              onClick={() => setNamespace(ns)}
              className={`h-10 rounded-md px-4 text-sm font-medium capitalize ${
                namespace === ns ? 'bg-primary text-primary-foreground' : 'border bg-card'
              }`}
            >
              {ns}
            </button>
          ))}
        </div>

        <div className="space-y-4 rounded-lg border bg-card p-6">
          {message && <div className="rounded-md bg-success/10 p-3 text-sm text-success">{message}</div>}
          {error && (
            <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">{error}</div>
          )}

          {isLoading ? (
            <div className="h-48 animate-pulse rounded bg-muted" />
          ) : (
            <textarea
              rows={12}
              value={jsonText}
              onChange={(e) => setJsonText(e.target.value)}
              className="w-full rounded-md border bg-background p-3 font-mono text-xs"
            />
          )}

          <button
            type="button"
            disabled={mutation.isPending}
            onClick={() => mutation.mutate()}
            className="h-11 rounded-md bg-primary px-6 text-sm font-medium text-primary-foreground"
          >
            Save {namespace}
          </button>
        </div>
      </div>
    </AppShell>
  );
}

