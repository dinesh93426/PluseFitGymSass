'use client';

import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AppShell, useMeQuery } from '../../components/app-shell';
import { apiFetch } from '../../lib/api-client';

export default function IntegrationsPage() {
  const queryClient = useQueryClient();
  const { data: me } = useMeQuery();
  const [keyName, setKeyName] = useState('');
  const [createdKeyOnce, setCreatedKeyOnce] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState('https://example.com/webhooks/fitledger');

  const { data: apiKeys } = useQuery<Array<{ id: string; name: string; keyPrefix: string; scopes: string[] }>>({
    queryKey: ['integrations', 'api-keys'],
    queryFn: () => apiFetch('/integrations/api-keys'),
    enabled: Boolean(me),
  });

  const { data: webhooks } = useQuery<Array<{ id: string; url: string; events: string[] }>>({
    queryKey: ['integrations', 'webhooks'],
    queryFn: () => apiFetch('/integrations/webhooks'),
    enabled: Boolean(me),
  });

  const createKey = useMutation({
    mutationFn: () =>
      apiFetch<{ plainTextKeyOnce: string }>('/integrations/api-keys', {
        method: 'POST',
        body: JSON.stringify({ name: keyName, scopes: ['members:read', 'leads:write'] }),
      }),
    onSuccess: (res) => {
      setCreatedKeyOnce(res.plainTextKeyOnce);
      setKeyName('');
      void queryClient.invalidateQueries({ queryKey: ['integrations', 'api-keys'] });
    },
  });

  const createWebhook = useMutation({
    mutationFn: () =>
      apiFetch('/integrations/webhooks', {
        method: 'POST',
        body: JSON.stringify({
          url: webhookUrl,
          events: ['member.created', 'membership.renewed', 'payment.succeeded', 'attendance.checked_in'],
        }),
      }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['integrations', 'webhooks'] }),
  });

  const slug = me?.account?.slug ?? 'your-gym';
  const apiBase = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Public API, Webhooks &amp; Embeddable Widgets</h1>
          <p className="text-sm text-muted-foreground">
            Connect Zapier/Make triggers, signed HMAC webhooks, and website enquiry/pricing widgets.
          </p>
        </div>

        {createdKeyOnce && (
          <div className="rounded-md bg-warning/20 p-3 text-xs">
            Copy your API key now (shown once): <code className="font-mono font-bold">{createdKeyOnce}</code>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-lg border bg-card p-5 space-y-4">
            <h2 className="font-semibold">API Keys</h2>
            <div className="flex gap-2">
              <input
                placeholder="Key Name (e.g. Zapier Production)"
                value={keyName}
                onChange={(e) => setKeyName(e.target.value)}
                className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
              />
              <button
                type="button"
                disabled={!keyName.trim()}
                onClick={() => createKey.mutate()}
                className="h-10 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
              >
                Create Key
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {apiKeys?.map((k) => (
                <div key={k.id} className="flex justify-between border-b pb-2">
                  <span>{k.name} (<code className="font-mono">{k.keyPrefix}...</code>)</span>
                  <span className="text-muted-foreground">{k.scopes.join(', ')}</span>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-lg border bg-card p-5 space-y-4">
            <h2 className="font-semibold">Webhook Endpoints</h2>
            <div className="flex gap-2">
              <input
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className="h-10 flex-1 rounded-md border bg-background px-3 text-sm"
              />
              <button
                type="button"
                onClick={() => createWebhook.mutate()}
                className="h-10 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
              >
                Add Endpoint
              </button>
            </div>
            <div className="space-y-2 text-xs">
              {webhooks?.map((w) => (
                <div key={w.id} className="flex justify-between border-b pb-2">
                  <span className="truncate font-mono">{w.url}</span>
                  <span className="text-muted-foreground">{w.events.length} events</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        <section className="rounded-lg border bg-card p-5 space-y-2">
          <h2 className="font-semibold">Embeddable Website Widget Endpoints</h2>
          <pre className="overflow-x-auto rounded bg-muted p-3 font-mono text-xs">
{`GET  ${apiBase}/public/widgets/${slug}/config
POST ${apiBase}/public/widgets/${slug}/enquiry`}
          </pre>
        </section>
      </div>
    </AppShell>
  );
}

