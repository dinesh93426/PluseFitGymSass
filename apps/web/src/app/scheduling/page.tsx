'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { useUiPreferences } from '../../components/providers';
import { apiFetch } from '../../lib/api-client';

interface SessionRow {
  id: string;
  startsAt: string;
  capacity: number;
  bookings: Array<{ id: string }>;
  waitlist: Array<{ id: string }>;
  schedule: { classType: { name: string }; room: { name: string } | null };
}

export default function SchedulingPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const { activeBranchId } = useUiPreferences();
  const branchId = activeBranchId !== 'ALL' ? activeBranchId : (me?.branches[0]?.id ?? '');

  const [className, setClassName] = useState('Morning HIIT');
  const [capacity, setCapacity] = useState('15');

  const { data: sessions } = useQuery<SessionRow[]>({
    queryKey: ['scheduling', 'sessions', activeBranchId],
    queryFn: () =>
      apiFetch(`/scheduling/sessions${activeBranchId !== 'ALL' ? `?branchId=${activeBranchId}` : ''}`),
    enabled: Boolean(me),
  });

  const createSession = useMutation({
    mutationFn: () =>
      apiFetch('/scheduling/sessions', {
        method: 'POST',
        body: JSON.stringify({
          branchId,
          className,
          capacity: Number(capacity),
          startsAt: new Date(Date.now() + 86_400_000).toISOString(),
        }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['scheduling'] }),
  });

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Classes, Waitlists &amp; PT Sessions</h1>
          <p className="text-sm text-muted-foreground">
            Schedule group classes with automatic waitlist promotion and PT pack tracking.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createSession.mutate();
          }}
          className="grid gap-3 rounded-lg border bg-card p-4 sm:grid-cols-3"
        >
          <input
            required
            value={className}
            onChange={(e) => setClassName(e.target.value)}
            placeholder="Class Name"
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <input
            required
            type="number"
            value={capacity}
            onChange={(e) => setCapacity(e.target.value)}
            placeholder="Capacity"
            className="h-11 rounded-md border bg-background px-3 text-sm"
          />
          <button
            type="submit"
            disabled={!branchId}
            className="h-11 rounded-md bg-primary text-sm font-medium text-primary-foreground"
          >
            Schedule Class (Tomorrow)
          </button>
        </form>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sessions?.map((s) => (
            <div key={s.id} className="rounded-lg border bg-card p-5">
              <div className="font-semibold">{s.schedule.classType.name}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                {new Date(s.startsAt).toLocaleString()}
              </div>
              <div className="mt-3 text-sm">
                Booked: <strong>{s.bookings.length}</strong> / {s.capacity} · Waitlist:{' '}
                <strong>{s.waitlist.length}</strong>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppShell>
  );
}

