'use client';

import React, { useState } from 'react';
import { BRAND, formatMinorMoney } from '@fitledger/shared';

const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/v1';

interface PortalData {
  linked: boolean;
  member?: {
    id: string;
    fullName: string;
    memberCode: string;
    status: string;
    creditBalanceMinor: number;
    homeBranch: { name: string };
  };
  qrToken?: string | null;
  memberships?: Array<{
    id: string;
    status: string;
    endDate: string | null;
    plan: { name: string };
  }>;
  invoices?: Array<{
    id: string;
    invoiceNumber: string;
    totalMinor: number;
    dueMinor: number;
    status: string;
  }>;
  gyms?: Array<{ memberId: string; accountId: string; businessName: string }>;
}

export default function MemberPortalHome() {
  const [phone, setPhone] = useState('+919845011101');
  const [otp, setOtp] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [portal, setPortal] = useState<PortalData | null>(null);
  const [referralCode, setReferralCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requestOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch(`${API_BASE}/auth/otp/request`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, purpose: 'LOGIN' }),
    });
    const data = (await res.json()) as { debugOtp?: string; message?: string };
    if (!res.ok) return setError(data.message ?? 'Failed to send OTP');
    if (data.debugOtp) setOtp(data.debugOtp);
    setOtpSent(true);
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const res = await fetch(`${API_BASE}/auth/otp/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, code: otp, purpose: 'LOGIN' }),
    });
    const data = (await res.json()) as { accessToken?: string; message?: string };
    if (!res.ok || !data.accessToken) return setError(data.message ?? 'Invalid OTP');
    setToken(data.accessToken);

    const meRes = await fetch(`${API_BASE}/portal/me`, {
      headers: { Authorization: `Bearer ${data.accessToken}` },
    });
    setPortal((await meRes.json()) as PortalData);
  };

  const loadReferral = async () => {
    if (!token) return;
    const res = await fetch(`${API_BASE}/portal/referral-link`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await res.json()) as { code: string };
    setReferralCode(data.code);
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-12">
      <span className="inline-flex w-fit items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        Member Portal
      </span>
      <h1 className="mt-3 text-3xl font-bold tracking-tight">{BRAND.productName} Member Hub</h1>

      {!token ? (
        <div className="mt-6 rounded-xl border bg-card p-6 space-y-4">
          {error && <div className="rounded bg-destructive/10 p-3 text-sm text-destructive">{error}</div>}
          {!otpSent ? (
            <form onSubmit={requestOtp} className="space-y-3">
              <label className="block text-sm font-medium">Mobile Number (E.164)</label>
              <input
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="h-11 w-full rounded-md border px-3 text-sm"
              />
              <button type="submit" className="h-11 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground">
                Send OTP
              </button>
            </form>
          ) : (
            <form onSubmit={verifyOtp} className="space-y-3">
              <label className="block text-sm font-medium">6-digit OTP</label>
              <input
                value={otp}
                onChange={(e) => setOtp(e.target.value)}
                className="h-11 w-full rounded-md border px-3 font-mono text-sm"
              />
              <button type="submit" className="h-11 w-full rounded-md bg-primary text-sm font-medium text-primary-foreground">
                Sign In to Portal
              </button>
            </form>
          )}
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {portal?.linked && portal.member ? (
            <>
              <div className="rounded-xl border bg-card p-6">
                <div className="text-lg font-bold">{portal.member.fullName}</div>
                <div className="text-xs text-muted-foreground">
                  {portal.member.memberCode} · {portal.member.homeBranch.name} · {portal.member.status}
                </div>
                {portal.qrToken && (
                  <div className="mt-4 rounded-md bg-muted p-3 font-mono text-xs">
                    Dynamic QR Check-in Token: {portal.qrToken}
                  </div>
                )}
              </div>

              <div className="rounded-xl border bg-card p-6">
                <h2 className="font-semibold">Memberships</h2>
                <div className="mt-2 space-y-2 text-sm">
                  {portal.memberships?.map((m) => (
                    <div key={m.id} className="flex justify-between border-b pb-2">
                      <span>{m.plan.name}</span>
                      <span className="text-xs text-muted-foreground">
                        {m.status} {m.endDate ? `· Ends ${m.endDate.slice(0, 10)}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border bg-card p-6">
                <h2 className="font-semibold">Invoices &amp; Dues</h2>
                <div className="mt-2 space-y-2 text-sm">
                  {portal.invoices?.map((inv) => (
                    <div key={inv.id} className="flex justify-between border-b pb-2">
                      <span className="font-mono">{inv.invoiceNumber}</span>
                      <span>
                        {formatMinorMoney(inv.totalMinor, 'INR')} (Due:{' '}
                        {formatMinorMoney(inv.dueMinor, 'INR')})
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border bg-card p-6 flex items-center justify-between">
                <div>
                  <h2 className="font-semibold">Refer a Friend</h2>
                  <p className="text-xs text-muted-foreground">
                    {referralCode ? `Your referral code: ${referralCode}` : 'Generate your unique referral reward code'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void loadReferral()}
                  className="h-10 rounded-md bg-primary px-4 text-xs font-medium text-primary-foreground"
                >
                  Get Referral Code
                </button>
              </div>
            </>
          ) : (
            <div className="rounded-xl border bg-card p-6 text-sm text-muted-foreground">
              Signed in successfully. No linked member record found for this account yet.
            </div>
          )}
        </div>
      )}
    </main>
  );
}
