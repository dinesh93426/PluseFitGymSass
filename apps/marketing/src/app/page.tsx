import { BRAND } from '@fitledger/shared';

export default function MarketingHome() {
  return (
    <main className="mx-auto flex min-h-screen max-w-5xl flex-col justify-center px-6 py-20">
      <p className="text-sm font-semibold uppercase tracking-wider text-primary">
        India &amp; GCC Gym SaaS
      </p>
      <h1 className="mt-3 text-5xl font-extrabold tracking-tight">{BRAND.productName}</h1>
      <p className="mt-4 max-w-2xl text-xl text-muted-foreground">{BRAND.tagline}</p>
      <div className="mt-8 flex flex-wrap gap-3 text-sm text-muted-foreground">
        <span className="rounded-md border px-3 py-1.5">UPI &amp; AutoPay</span>
        <span className="rounded-md border px-3 py-1.5">GST &amp; GCC VAT Invoices</span>
        <span className="rounded-md border px-3 py-1.5">WhatsApp-First Automation</span>
        <span className="rounded-md border px-3 py-1.5">Arabic RTL Ready</span>
      </div>
    </main>
  );
}

