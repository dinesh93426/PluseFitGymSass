import { BRAND } from '@fitledger/shared';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <span className="inline-flex w-fit items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        Staff &amp; Owner Console
      </span>
      <h1 className="mt-4 text-4xl font-bold tracking-tight">{BRAND.productName}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{BRAND.tagline}</p>
      <div className="mt-8 rounded-lg border bg-card p-6 text-sm text-muted-foreground">
        M0 Foundation initialized. Authentication, branch switcher, reception quick-renew, and billing consoles will be wired in M1–M3.
      </div>
    </main>
  );
}

