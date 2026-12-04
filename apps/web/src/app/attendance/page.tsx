'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { useUiPreferences } from '../../components/providers';
import { apiFetch } from '../../lib/api-client';

interface CheckInResult {
  allowed: boolean;
  decision: string;
  reasons: string[];
  warnings: string[];
  attendance: {
    id: string;
    member: { fullName: string; memberCode: string; status: string };
  };
}

export default function AttendancePage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const { activeBranchId } = useUiPreferences();
  const branchId = activeBranchId !== 'ALL' ? activeBranchId : (me?.branches[0]?.id ?? '');

  const [kioskMode, setKioskMode] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [lastResult, setLastResult] = useState<CheckInResult | null>(null);

  const { data: today } = useQuery<{
    activeCount: number;
    items: Array<{ id: string; decision: string; checkInAt: string; member: { fullName: string; memberCode: string } }>;
  }>({
    queryKey: ['attendance', 'today', branchId],
    queryFn: () => apiFetch(`/attendance/today?branchId=${branchId}`),
    enabled: Boolean(branchId),
  });

  const { data: members } = useQuery<{ items: Array<{ id: string; fullName: string; memberCode: string }> }>({
    queryKey: ['members', 'for-checkin'],
    queryFn: () => apiFetch('/members?limit=50'),
    enabled: Boolean(me),
  });

  const checkIn = useMutation({
    mutationFn: () =>
      apiFetch<CheckInResult>('/attendance/check-in', {
        method: 'POST',
        body: JSON.stringify({ branchId, memberId, method: 'MANUAL' }),
      }),
    onSuccess: (res) => {
      setLastResult(res);
      void queryClient.invalidateQueries({ queryKey: ['attendance', 'today'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Attendance &amp; Reception Kiosk</h1>
            <p className="text-sm text-muted-foreground">
              Live occupancy: <strong>{today?.activeCount ?? 0}</strong> checked in right now.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setKioskMode((k) => !k)}
            className={`h-10 rounded-md px-4 text-sm font-medium ${
              kioskMode ? 'bg-primary text-primary-foreground' : 'border bg-card'
            }`}
          >
            {kioskMode ? 'Exit Kiosk Mode' : 'Enter Kiosk Mode'}
          </button>
        </div>

        <div className={`rounded-xl border bg-card p-6 ${kioskMode ? 'border-2 border-primary py-12' : ''}`}>
          <div className="flex flex-wrap gap-3">
            <select
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
              className="h-12 flex-1 rounded-md border bg-background px-3 text-base"
            >
              <option value="">Select member to check in...</option>
              {members?.items.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.fullName} ({m.memberCode})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!memberId || !branchId || checkIn.isPending}
              onClick={() => checkIn.mutate()}
              className="h-12 rounded-md bg-primary px-8 text-base font-semibold text-primary-foreground disabled:opacity-50"
            >
              Check In
            </button>
          </div>

          {lastResult && (
            <div
              className={`mt-6 rounded-lg p-5 ${
                lastResult.allowed
                  ? 'bg-success/15 text-success'
                  : 'bg-destructive/15 text-destructive'
              }`}
            >
              <div className="text-xl font-bold">
                {lastResult.allowed ? 'ACCESS GRANTED' : 'ACCESS DENIED'} —{' '}
                {lastResult.attendance.member.fullName} ({lastResult.attendance.member.memberCode})
              </div>
              {lastResult.reasons.length > 0 && (
                <div className="mt-1 text-sm">Reasons: {lastResult.reasons.join(', ')}</div>
              )}
              {lastResult.warnings.length > 0 && (
                <div className="mt-1 text-sm">Warnings: {lastResult.warnings.join(', ')}</div>
              )}
            </div>
          )}
        </div>

        <div className="rounded-lg border bg-card p-5">
          <h2 className="mb-3 text-sm font-semibold">Today&apos;s Check-ins</h2>
          <div className="space-y-2 text-sm">
            {today?.items.map((row) => (
              <div key={row.id} className="flex items-center justify-between border-b pb-2">
                <span>
                  {row.member.fullName} <span className="text-xs text-muted-foreground">({row.member.memberCode})</span>
                </span>
                <span className="font-mono text-xs">{row.decision}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}

