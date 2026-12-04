'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { useUiPreferences } from '../../components/providers';
import { apiFetch } from '../../lib/api-client';

interface LeadRow {
  id: string;
  fullName: string;
  phone: string;
  priority: string;
  convertedMemberId: string | null;
  stage: { code: string; name: string };
  source: { name: string } | null;
}

export default function CrmPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const { activeBranchId } = useUiPreferences();
  const branchId = activeBranchId !== 'ALL' ? activeBranchId : (me?.branches[0]?.id ?? '');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('+91');
  const [sourceName, setSourceName] = useState('Instagram');

  const { data } = useQuery<{ items: LeadRow[] }>({
    queryKey: ['leads', activeBranchId],
    queryFn: () => apiFetch(`/leads${activeBranchId !== 'ALL' ? `?branchId=${activeBranchId}` : ''}`),
    enabled: Boolean(me),
  });

  const addLead = useMutation({
    mutationFn: () =>
      apiFetch('/leads', {
        method: 'POST',
        body: JSON.stringify({ branchId, fullName, phone, sourceName, priority: 'HIGH' }),
      }),
    onSuccess: () => {
      setFullName('');
      setPhone('+91');
      void queryClient.invalidateQueries({ queryKey: ['leads'] });
    },
  });

  const convertLead = useMutation({
    mutationFn: (id: string) => apiFetch(`/leads/${id}/convert`, { method: 'POST' }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['leads'] });
      void queryClient.invalidateQueries({ queryKey: ['members'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Leads &amp; Sales Funnel (CRM)</h1>
          <p className="text-sm text-muted-foreground">
            Capture enquiries, track stages, and convert hot leads into members in one click.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            addLead.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-4"
        >
          <input
            required
            placeholder="Lead Name"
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
          <select
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            className="h-11 rounded-md border bg-background px-3 text-sm"
          >
            <option value="Instagram">Instagram</option>
            <option value="Walk-in">Walk-in</option>
            <option value="Google Business">Google Business</option>
            <option value="WhatsApp">WhatsApp</option>
          </select>
          <button
            type="submit"
            disabled={!branchId || addLead.isPending}
            className="h-11 rounded-md bg-primary text-sm font-medium text-primary-foreground"
          >
            Add Lead
          </button>
        </form>

        <div className="overflow-x-auto rounded-lg border bg-card">
          <table className="w-full text-start text-sm">
            <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 text-start">Name</th>
                <th className="px-4 py-3 text-start">Phone</th>
                <th className="px-4 py-3 text-start">Source</th>
                <th className="px-4 py-3 text-start">Stage</th>
                <th className="px-4 py-3 text-end">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data?.items.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3 font-medium">{l.fullName}</td>
                  <td className="px-4 py-3 font-mono text-xs">{l.phone}</td>
                  <td className="px-4 py-3 text-xs">{l.source?.name ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className="rounded bg-muted px-2 py-0.5 text-xs">{l.stage.name}</span>
                  </td>
                  <td className="px-4 py-3 text-end">
                    {l.convertedMemberId ? (
                      <span className="text-xs text-success">Converted</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => convertLead.mutate(l.id)}
                        className="text-xs font-semibold text-primary underline"
                      >
                        Convert to Member
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}

