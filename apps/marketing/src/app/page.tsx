'use client';

import React, { useState } from 'react';
import { BRAND } from '@fitledger/shared';

export default function MarketingHome() {
  const [region, setRegion] = useState<'IN' | 'GCC'>('IN');
  const [branches, setBranches] = useState(1);
  const [demoName, setDemoName] = useState('');
  const [demoPhone, setDemoPhone] = useState('');
  const [demoSubmitted, setDemoSubmitted] = useState(false);

  const monthlyCost =
    region === 'IN'
      ? 1999 + Math.max(0, branches - 1) * 1499
      : 499 + Math.max(0, branches - 1) * 249;
  const currencySymbol = region === 'IN' ? '₹' : 'AED ';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: BRAND.productName,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web, iOS, Android',
    description: BRAND.tagline,
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />

      <header className="border-b">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <span className="text-xl font-bold text-primary">{BRAND.productName}</span>
          <nav className="flex items-center gap-6 text-sm font-medium">
            <a href="#features" className="hover:text-primary">Features</a>
            <a href="#pricing" className="hover:text-primary">Pricing</a>
            <a href="#faq" className="hover:text-primary">FAQ</a>
            <a
              href="#demo"
              className="rounded-md bg-primary px-4 py-2 text-primary-foreground"
            >
              Start 15-Day Free Trial
            </a>
          </nav>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-6 py-20">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">
            Built for Gyms, Yoga/Pilates, CrossFit &amp; Studios in India &amp; GCC
          </p>
          <h1 className="mt-4 max-w-3xl text-5xl font-extrabold tracking-tight">
            {BRAND.tagline}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            Renew members in 20 seconds at reception, automate WhatsApp fee reminders, issue GST &amp; GCC VAT invoices, and track every branch from your phone.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="#demo" className="inline-flex h-12 items-center rounded-md bg-primary px-6 font-semibold text-primary-foreground">
              Start 15-Day Free Trial (No Card Required)
            </a>
            <a
              href="https://wa.me/919000000000"
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-12 items-center rounded-md border px-6 font-semibold hover:bg-muted"
            >
              Chat on WhatsApp
            </a>
          </div>
        </section>

        <section id="features" className="border-y bg-muted/30 py-16">
          <div className="mx-auto grid max-w-6xl gap-6 px-6 sm:grid-cols-2 lg:grid-cols-3">
            {[
              { title: 'UPI & AutoPay Billing', desc: 'Collect split cash/UPI/card, partial dues, Razorpay links, and UPI AutoPay mandates.' },
              { title: 'GST & GCC VAT Ready', desc: 'Gap-free FY invoice sequences, CGST/SGST/IGST, UAE/KSA VAT, GSTR-1 & Tally exports.' },
              { title: 'WhatsApp-First Automation', desc: 'Expiry nudges (7/3/1d), invoice PDFs, win-back campaigns, and two-way shared inbox.' },
              { title: 'QR, Kiosk & Biometrics', desc: 'Dynamic rotating member QR, offline mobile check-ins, and ZKTeco/eSSL/Hikvision adapters.' },
              { title: 'Assistive AI Insights', desc: 'Explainable churn risk scores, weekly plain-language summaries, and workout/diet drafts.' },
              { title: 'English + Regional + Arabic RTL', desc: 'Full support for English, Hindi, Malayalam, Tamil, and Arabic RTL layouts.' },
            ].map((f) => (
              <div key={f.title} className="rounded-xl border bg-card p-6">
                <h2 className="font-bold">{f.title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{f.desc}</p>
              </div>
            ))}
          </div>
        </section>

        <section id="pricing" className="mx-auto max-w-4xl px-6 py-16">
          <h2 className="text-3xl font-bold">Simple, Branch-Based Pricing Calculator</h2>
          <div className="mt-6 rounded-xl border bg-card p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setRegion('IN')}
                  className={`h-10 rounded-md px-4 text-sm font-medium ${region === 'IN' ? 'bg-primary text-primary-foreground' : 'border'}`}
                >
                  India (INR / GST)
                </button>
                <button
                  type="button"
                  onClick={() => setRegion('GCC')}
                  className={`h-10 rounded-md px-4 text-sm font-medium ${region === 'GCC' ? 'bg-primary text-primary-foreground' : 'border'}`}
                >
                  GCC (AED / VAT)
                </button>
              </div>
              <div className="flex items-center gap-3 text-sm">
                <label htmlFor="branch-count">Branches:</label>
                <input
                  id="branch-count"
                  type="number"
                  min={1}
                  max={50}
                  value={branches}
                  onChange={(e) => setBranches(Math.max(1, Number(e.target.value) || 1))}
                  className="h-10 w-20 rounded-md border px-3 text-center"
                />
              </div>
            </div>
            <div className="text-4xl font-extrabold">
              {currencySymbol}
              {monthlyCost.toLocaleString()}
              <span className="text-base font-normal text-muted-foreground"> / month</span>
            </div>
          </div>
        </section>

        <section id="faq" className="border-t bg-muted/20 py-14">
          <div className="mx-auto max-w-4xl px-6 space-y-4">
            <h2 className="text-2xl font-bold">Frequently Asked Questions</h2>
            <div className="rounded-lg border bg-card p-4">
              <div className="font-semibold">Can we import our existing Excel/CSV member list?</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Yes — upload your CSV with dry-run validation, phone duplicate detection, downloadable error report, and 1-click batch rollback.
              </p>
            </div>
            <div className="rounded-lg border bg-card p-4">
              <div className="font-semibold">Does check-in work when internet drops at reception?</div>
              <p className="mt-1 text-sm text-muted-foreground">
                Yes — the Expo Staff app queues offline check-ins and syncs idempotently once connectivity returns.
              </p>
            </div>
          </div>
        </section>

        <section id="demo" className="mx-auto max-w-xl px-6 py-16">
          <h2 className="text-2xl font-bold">Book a Personalized Demo</h2>
          {demoSubmitted ? (
            <div className="mt-4 rounded-lg bg-success/15 p-4 text-sm text-success">
              Thank you, {demoName}! Our India/GCC onboarding team will reach out on {demoPhone} shortly.
            </div>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setDemoSubmitted(true);
              }}
              className="mt-4 space-y-3 rounded-xl border bg-card p-6"
            >
              <input
                required
                placeholder="Your Name & Gym Name"
                value={demoName}
                onChange={(e) => setDemoName(e.target.value)}
                className="h-11 w-full rounded-md border px-3 text-sm"
              />
              <input
                required
                placeholder="WhatsApp / Mobile Number"
                value={demoPhone}
                onChange={(e) => setDemoPhone(e.target.value)}
                className="h-11 w-full rounded-md border px-3 text-sm"
              />
              <button type="submit" className="h-11 w-full rounded-md bg-primary font-semibold text-primary-foreground">
                Request Live Demo
              </button>
            </form>
          )}
        </section>
      </main>
    </div>
  );
}
