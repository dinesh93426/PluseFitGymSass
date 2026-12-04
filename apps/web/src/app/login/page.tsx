'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BRAND, LOCALES, SUPPORTED_LOCALES, type SupportedLocale } from '@fitledger/shared';
import { ApiRequestError, apiFetch, setStoredTokens } from '../../lib/api-client';
import { useUiPreferences } from '../../components/providers';

interface LoginResponse {
  requiresAccountSelection: boolean;
  accounts?: Array<{ accountId: string; businessName: string; slug: string }>;
  accessToken?: string;
  refreshToken?: string;
}

export default function LoginPage() {
  const router = useRouter();
  const { locale, setLocale, t } = useUiPreferences();

  const [mode, setMode] = useState<'otp' | 'password'>('otp');
  const [phone, setPhone] = useState('+919845011101');
  const [otpSent, setOtpSent] = useState(false);
  const [debugOtp, setDebugOtp] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [accountChoices, setAccountChoices] = useState<
    Array<{ accountId: string; businessName: string; slug: string }>
  >([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string | undefined>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRequestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ sent: boolean; debugOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone, purpose: 'LOGIN' }),
      });
      setOtpSent(true);
      if (res.debugOtp) {
        setDebugOtp(res.debugOtp);
        setCode(res.debugOtp);
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Unable to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e: React.FormEvent, accountIdOverride?: string) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<LoginResponse>('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          code,
          purpose: 'LOGIN',
          accountId: accountIdOverride ?? selectedAccountId,
        }),
      });
      if (res.requiresAccountSelection && res.accounts) {
        setAccountChoices(res.accounts);
        return;
      }
      if (res.accessToken && res.refreshToken) {
        setStoredTokens(res.accessToken, res.refreshToken);
        router.push('/dashboard');
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.payload.message : 'OTP verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<LoginResponse>('/auth/login/password', {
        method: 'POST',
        body: JSON.stringify({ identifier, password, accountId: selectedAccountId }),
      });
      if (res.requiresAccountSelection && res.accounts) {
        setAccountChoices(res.accounts);
        return;
      }
      if (res.accessToken && res.refreshToken) {
        setStoredTokens(res.accessToken, res.refreshToken);
        router.push('/dashboard');
      }
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-4 py-12">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-primary">{BRAND.productName}</h1>
          <p className="text-xs text-muted-foreground">Staff &amp; Owner Console</p>
        </div>
        <select
          aria-label="Language"
          value={locale}
          onChange={(e) => setLocale(e.target.value as SupportedLocale)}
          className="h-9 rounded-md border bg-background px-2 text-xs"
        >
          {SUPPORTED_LOCALES.map((c) => (
            <option key={c} value={c}>
              {LOCALES[c].nativeLabel}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-sm">
        <div className="mb-5 flex gap-2 rounded-lg bg-muted p-1">
          <button
            type="button"
            onClick={() => {
              setMode('otp');
              setError(null);
            }}
            className={`min-h-[40px] flex-1 rounded-md text-sm font-medium ${
              mode === 'otp' ? 'bg-background shadow-sm' : 'text-muted-foreground'
            }`}
          >
            Phone OTP
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('password');
              setError(null);
            }}
            className={`min-h-[40px] flex-1 rounded-md text-sm font-medium ${
              mode === 'password' ? 'bg-background shadow-sm' : 'text-muted-foreground'
            }`}
          >
            Password
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {accountChoices.length > 0 && (
          <div className="mb-4 space-y-2 rounded-md border p-3">
            <p className="text-xs font-semibold">Select gym account:</p>
            {accountChoices.map((acc) => (
              <button
                key={acc.accountId}
                type="button"
                onClick={(e) => {
                  setSelectedAccountId(acc.accountId);
                  if (mode === 'otp') void handleVerifyOtp(e, acc.accountId);
                }}
                className="flex w-full items-center justify-between rounded border px-3 py-2 text-start text-sm hover:bg-muted"
              >
                <span>{acc.businessName}</span>
                <span className="text-xs text-muted-foreground">{acc.slug}</span>
              </button>
            ))}
          </div>
        )}

        {mode === 'otp' ? (
          !otpSent ? (
            <form onSubmit={handleRequestOtp} className="space-y-4">
              <div>
                <label htmlFor="login-phone" className="mb-1 block text-sm font-medium">
                  {t('auth.phoneLabel')}
                </label>
                <input
                  id="login-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+919845011101"
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-md bg-primary font-medium text-primary-foreground disabled:opacity-50"
              >
                {loading ? 'Sending...' : t('auth.sendOtp')}
              </button>
            </form>
          ) : (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              {debugOtp && (
                <div className="rounded-md bg-primary/10 p-2.5 text-xs text-primary">
                  Dev Mock OTP: <strong className="font-mono">{debugOtp}</strong>
                </div>
              )}
              <div>
                <label htmlFor="login-otp" className="mb-1 block text-sm font-medium">
                  {t('auth.otpLabel')}
                </label>
                <input
                  id="login-otp"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className="h-11 w-full rounded-md border bg-background px-3 font-mono text-base tracking-widest"
                />
              </div>
              <button
                type="submit"
                disabled={loading}
                className="h-11 w-full rounded-md bg-primary font-medium text-primary-foreground disabled:opacity-50"
              >
                {loading ? 'Verifying...' : t('auth.verifyOtp')}
              </button>
              <button
                type="button"
                onClick={() => setOtpSent(false)}
                className="w-full text-xs text-muted-foreground underline"
              >
                Change phone number
              </button>
            </form>
          )
        ) : (
          <form onSubmit={handlePasswordLogin} className="space-y-4">
            <div>
              <label htmlFor="login-id" className="mb-1 block text-sm font-medium">
                Phone or Email
              </label>
              <input
                id="login-id"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="login-pw" className="mb-1 block text-sm font-medium">
                Password
              </label>
              <input
                id="login-pw"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-md bg-primary font-medium text-primary-foreground disabled:opacity-50"
            >
              {loading ? 'Signing in...' : t('action.signIn')}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          New gym?{' '}
          <Link href="/signup" className="font-medium text-primary underline">
            {t('action.createAccount')}
          </Link>
        </p>
      </div>
    </main>
  );
}

