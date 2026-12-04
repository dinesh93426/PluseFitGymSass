import type { ApiError } from '@fitledger/shared';

export interface FitLedgerClientConfig {
  baseUrl: string;
  getAccessToken?: () => Promise<string | null> | string | null;
}

export class FitLedgerApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly payload: ApiError,
  ) {
    super(payload.message);
    this.name = 'FitLedgerApiError';
  }
}

export class FitLedgerClient {
  constructor(private readonly config: FitLedgerClientConfig) {}

  async health(): Promise<{ status: string; timestamp: string }> {
    const res = await fetch(`${this.config.baseUrl.replace(/\/$/, '')}/health`);
    if (!res.ok) {
      throw new Error(`Health check failed with status ${res.status}`);
    }
    return (await res.json()) as { status: string; timestamp: string };
  }
}

