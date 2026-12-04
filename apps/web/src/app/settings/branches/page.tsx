'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '../../../components/app-shell';
import { ApiRequestError, apiFetch } from '../../../lib/api-client';

interface BranchRow {
  id: string;
  code: string;
  name: string;
  city: string | null;
  timezone: string;
  invoicePrefix: string;
  isActive: boolean;
}

export default function BranchesSettingsPage() {
  const queryClient = useQueryClient();
  const { data: branches, isLoading } = useQuery<BranchRow[]>({
    queryKey: ['branches'],
    queryFn: () => apiFetch<BranchRow[]>('/branches'),
  });

  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [city, setCity] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [error, setError] = useState<string | null>(null);

  const createBranch = useMutation({
    mutationFn: () =>
      apiFetch('/branches', {
        method: 'POST',
        body: JSON.stringify({ code, name, city: city || undefined, timezone }),
      }),
    onSuccess: () => {
      setCode('');
      setName('');
      setCity('');
      setError(null);
      void queryClient.invalidateQueries({ queryKey: ['branches'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
    onError: (err) => {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Unable to create branch.');
    },
  });

  const archiveBranch = useMutation({
    mutationFn: (id: string) => apiFetch(`/branches/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['branches'] });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Branches</h1>
          <p className="text-sm text-muted-foreground">
            Owners see all branches; non-owner staff are restricted to assigned branches.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createBranch.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-5 sm:grid-cols-5"
        >
          {error && (
            <div className="col-span-full rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {error}
            </div>
          )}
          <input
            required
            placeholder="Code (e.g. HSR)"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            placeholder="Branch Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            placeholder="City"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <select
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          >
            <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
            <option value="Asia/Dubai">Asia/Dubai (GST)</option>
            <option value="Asia/Riyadh">Asia/Riyadh (AST)</option>
          </select>
          <button
            type="submit"
            disabled={createBranch.isPending}
            className="h-11 rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground"
          >
            Add Branch
          </button>
        </form>

        {isLoading ? (
          <div className="h-32 animate-pulse rounded-lg border bg-muted" />
        ) : !branches || branches.length === 0 ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No branches yet. Add your first gym branch above.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-start text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">Code</th>
                  <th className="px-4 py-3 text-start">Name</th>
                  <th className="px-4 py-3 text-start">City</th>
                  <th className="px-4 py-3 text-start">Timezone</th>
                  <th className="px-4 py-3 text-start">Invoice Prefix</th>
                  <th className="px-4 py-3 text-end">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {branches.map((branch) => (
                  <tr key={branch.id}>
                    <td className="px-4 py-3 font-mono font-semibold">{branch.code}</td>
                    <td className="px-4 py-3">{branch.name}</td>
                    <td className="px-4 py-3 text-muted-foreground">{branch.city ?? '—'}</td>
                    <td className="px-4 py-3 text-muted-foreground">{branch.timezone}</td>
                    <td className="px-4 py-3 font-mono">{branch.invoicePrefix}</td>
                    <td className="px-4 py-3 text-end">
                      <button
                        type="button"
                        onClick={() => archiveBranch.mutate(branch.id)}
                        className="text-xs font-medium text-destructive hover:underline"
                      >
                        Archive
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

