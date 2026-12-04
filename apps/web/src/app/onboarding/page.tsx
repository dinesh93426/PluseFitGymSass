'use client';

import React from 'react';
import Link from 'next/link';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

const STEPS = [
  { step: 1, title: 'Business Profile & Tax Regime', href: '/settings/organization', desc: 'Set GSTIN/TRN, currency, and default timezone.' },
  { step: 2, title: 'Branches & Reception Prefixes', href: '/settings/branches', desc: 'Configure branch invoice & member code prefixes.' },
  { step: 3, title: 'Membership Plans', href: '/plans', desc: 'Add monthly, quarterly, PT, and class packs.' },
  { step: 4, title: 'Staff & RBAC Permissions', href: '/settings/roles', desc: 'Review branch manager, receptionist, trainer, and accountant access.' },
  { step: 5, title: 'Import Existing Members', href: '/members', desc: 'Upload CSV with dry-run validation & duplicate checks.' },
  { step: 6, title: 'WhatsApp Test Reminder', href: '/comms', desc: 'Send a test reminder and verify message credits.' },
];

export default function OnboardingPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const currentStep = me?.account?.onboardingStep ?? 1;

  const updateStep = useMutation({
    mutationFn: (step: number) =>
      apiFetch('/accounts/onboarding', {
        method: 'PATCH',
        body: JSON.stringify({ onboardingStep: step, onboardingCompleted: step >= 6 }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] }),
  });

  return (
    <AppShell>
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Gym Setup Wizard</h1>
          <p className="text-sm text-muted-foreground">
            Step {currentStep} of 6 {me?.account?.onboardingCompleted ? '· Completed!' : ''}
          </p>
        </div>

        <div className="space-y-3">
          {STEPS.map((s) => {
            const done = currentStep >= s.step;
            return (
              <div key={s.step} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border bg-card p-5">
                <div>
                  <div className="flex items-center gap-2 font-semibold">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                        done ? 'bg-success text-success-foreground' : 'bg-muted'
                      }`}
                    >
                      {s.step}
                    </span>
                    <span>{s.title}</span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{s.desc}</p>
                </div>
                <div className="flex items-center gap-3">
                  <Link href={s.href} className="text-xs font-semibold text-primary underline">
                    Configure
                  </Link>
                  <button
                    type="button"
                    onClick={() => updateStep.mutate(s.step)}
                    className="h-9 rounded-md border px-3 text-xs font-medium hover:bg-muted"
                  >
                    {done ? 'Done' : 'Mark Complete'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </AppShell>
  );
}

