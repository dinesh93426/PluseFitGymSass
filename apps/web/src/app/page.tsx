import Link from 'next/link';
import { BRAND } from '@fitledger/shared';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <span className="inline-flex w-fit items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        Staff &amp; Owner Console
      </span>
      <h1 className="mt-4 text-4xl font-bold tracking-tight">{BRAND.productName}</h1>
      <p className="mt-3 text-lg text-muted-foreground">{BRAND.tagline}</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Link
          href="/login"
          className="inline-flex h-11 items-center rounded-md bg-primary px-5 text-sm font-medium text-primary-foreground"
        >
          Sign in with OTP
        </Link>
        <Link
          href="/signup"
          className="inline-flex h-11 items-center rounded-md border px-5 text-sm font-medium hover:bg-muted"
        >
          Start 15-day free trial
        </Link>
        <Link
          href="/dashboard"
          className="inline-flex h-11 items-center rounded-md border px-5 text-sm font-medium hover:bg-muted"
        >
          Open Dashboard
        </Link>
      </div>
    </main>
  );
}
