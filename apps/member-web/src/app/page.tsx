import { BRAND } from '@fitledger/shared';

export default function MemberPortalHome() {
  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center px-6 py-16">
      <span className="inline-flex w-fit items-center rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
        Member Portal
      </span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight">{BRAND.productName} Member Hub</h1>
      <p className="mt-3 text-muted-foreground">
        Check plan status, pay dues via UPI/cards, book classes, and view workout &amp; diet plans.
      </p>
    </main>
  );
}

