'use client';

import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { AppShell } from '../../../components/app-shell';
import { apiFetch } from '../../../lib/api-client';

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  actorUserId: string | null;
  branchId: string | null;
  beforeJson: unknown;
  afterJson: unknown;
  createdAt: string;
}

export default function AuditLogsPage() {
  const [actionFilter, setActionFilter] = useState('');
  const { data, isLoading } = useQuery<{ items: AuditRow[]; nextCursor: string | null }>({
    queryKey: ['audit-logs', actionFilter],
    queryFn: () =>
      apiFetch(`/audit-logs?limit=50${actionFilter ? `&action=${encodeURIComponent(actionFilter)}` : ''}`),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Immutable Audit Logs</h1>
            <p className="text-sm text-muted-foreground">
              Append-only trail of logins, role permission edits, branch updates, and settings changes.
            </p>
          </div>
          <input
            placeholder="Filter by action (e.g. branch.created)"
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="h-10 w-64 rounded-md border bg-background px-3 text-sm"
          />
        </div>

        {isLoading ? (
          <div className="h-48 animate-pulse rounded-lg border bg-muted" />
        ) : !data?.items.length ? (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No audit entries match this filter.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border bg-card">
            <table className="w-full text-start text-sm">
              <thead className="border-b bg-muted/50 text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-start">Time (UTC)</th>
                  <th className="px-4 py-3 text-start">Action</th>
                  <th className="px-4 py-3 text-start">Entity</th>
                  <th className="px-4 py-3 text-start">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((row) => (
                  <tr key={row.id}>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-muted-foreground">
                      {new Date(row.createdAt).toISOString()}
                    </td>
                    <td className="px-4 py-3 font-mono font-medium">{row.action}</td>
                    <td className="px-4 py-3 text-xs">
                      {row.entityType} ({row.entityId.slice(0, 10)})
                    </td>
                    <td className="max-w-md truncate px-4 py-3 font-mono text-xs text-muted-foreground">
                      {JSON.stringify(row.afterJson ?? row.beforeJson ?? {})}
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

