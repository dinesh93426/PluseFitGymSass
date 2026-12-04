'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BRAND } from '@fitledger/shared';
import { ApiRequestError, apiFetch, setStoredTokens } from '../../lib/api-client';
import { useUiPreferences } from '../../components/providers';

export default function SignupPage() {
  const router = useRouter();
  const { locale, t } = useUiPreferences();

  const [step, setStep] = useState<'phone' | 'details'>('phone');
  const [phone, setPhone] = useState('+9198');
  const [otpCode, setOtpCode] = useState('');
  const [debugOtp, setDebugOtp] = useState<string | null>(null);
  const [ownerName, setOwnerName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [branchName, setBranchName] = useState('Main Branch');
  const [countryCode, setCountryCode] = useState<'IN' | 'AE' | 'SA'>('IN');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const regionPresets = {
    IN: { currency: 'INR', timezone: 'Asia/Kolkata', taxRegime: 'INDIA_GST' },
    AE: { currency: 'AED', timezone: 'Asia/Dubai', taxRegime: 'GCC_VAT' },
    SA: { currency: 'SAR', timezone: 'Asia/Riyadh', taxRegime: 'GCC_VAT' },
  } as const;

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ sent: boolean; debugOtp?: string }>('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ phone, purpose: 'SIGNUP' }),
      });
      if (res.debugOtp) {
        setDebugOtp(res.debugOtp);
        setOtpCode(res.debugOtp);
      }
      setStep('details');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Unable to send OTP.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    const preset = regionPresets[countryCode];
    try {
      const res = await apiFetch<{ accessToken: string; refreshToken: string }>('/auth/signup', {
        method: 'POST',
        body: JSON.stringify({
          phone,
          otpCode,
          ownerName,
          ownerEmail: ownerEmail || undefined,
          businessName,
          branchName,
          countryCode,
          currency: preset.currency,
          timezone: preset.timezone,
          taxRegime: preset.taxRegime,
          locale,
        }),
      });
      setStoredTokens(res.accessToken, res.refreshToken);
      router.push('/dashboard');
    } catch (err) {
      setError(err instanceof ApiRequestError ? err.payload.message : 'Signup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-lg flex-col justify-center px-4 py-12">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-primary">{BRAND.productName}</h1>
        <p className="text-sm text-muted-foreground">{t('action.createAccount')} — no card required.</p>
      </div>

      <div className="rounded-xl border bg-card p-6 shadow-sm">
        {error && (
          <div role="alert" className="mb-4 rounded-md bg-destructive/10 p-3 text-sm text-destructive">
            {error}
          </div>
        )}

        {step === 'phone' ? (
          <form onSubmit={handleSendOtp} className="space-y-4">
            <div>
              <label htmlFor="signup-phone" className="mb-1 block text-sm font-medium">
                {t('auth.phoneLabel')}
              </label>
              <input
                id="signup-phone"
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
              className="h-11 w-full rounded-md bg-primary font-medium text-primary-foreground"
            >
              {loading ? 'Sending...' : t('auth.sendOtp')}
            </button>
          </form>
        ) : (
          <form onSubmit={handleSignup} className="space-y-4">
            {debugOtp && (
              <div className="rounded-md bg-primary/10 p-2.5 text-xs text-primary">
                Dev Mock OTP: <strong className="font-mono">{debugOtp}</strong>
              </div>
            )}
            <div>
              <label htmlFor="signup-otp" className="mb-1 block text-sm font-medium">
                {t('auth.otpLabel')}
              </label>
              <input
                id="signup-otp"
                required
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 font-mono text-sm"
              />
            </div>
            <div>
              <label htmlFor="signup-owner" className="mb-1 block text-sm font-medium">
                Your Name
              </label>
              <input
                id="signup-owner"
                required
                value={ownerName}
                onChange={(e) => setOwnerName(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="signup-email" className="mb-1 block text-sm font-medium">
                Email (optional)
              </label>
              <input
                id="signup-email"
                type="email"
                value={ownerEmail}
                onChange={(e) => setOwnerEmail(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
            <div>
              <label htmlFor="signup-biz" className="mb-1 block text-sm font-medium">
                Gym / Studio Name
              </label>
              <input
                id="signup-biz"
                required
                value={businessName}
                onChange={(e) => setBusinessName(e.target.value)}
                className="h-11 w-full rounded-md border bg-background px-3 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="signup-branch" className="mb-1 block text-sm font-medium">
                  First Branch
                </label>
                <input
                  id="signup-branch"
                  required
                  value={branchName}
                  onChange={(e) => setBranchName(e.target.value)}
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm"
                />
              </div>
              <div>
                <label htmlFor="signup-country" className="mb-1 block text-sm font-medium">
                  Country &amp; Tax
                </label>
                <select
                  id="signup-country"
                  value={countryCode}
                  onChange={(e) => setCountryCode(e.target.value as 'IN' | 'AE' | 'SA')}
                  className="h-11 w-full rounded-md border bg-background px-3 text-sm"
                >
                  <option value="IN">India (INR / GST)</option>
                  <option value="AE">UAE (AED / VAT 5%)</option>
                  <option value="SA">Saudi Arabia (SAR / VAT 15%)</option>
                </select>
              </div>
            </div>
            <button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-md bg-primary font-medium text-primary-foreground"
            >
              {loading ? 'Creating gym...' : t('action.createAccount')}
            </button>
          </form>
        )}

        <p className="mt-6 text-center text-sm text-muted-foreground">
          Already registered?{' '}
          <Link href="/login" className="font-medium text-primary underline">
            {t('action.signIn')}
          </Link>
        </p>
      </div>
    </main>
  );
}

