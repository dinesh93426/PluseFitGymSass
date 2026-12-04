import { BRAND } from '@fitledger/shared';

export default function AdminHome() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-6 py-16">
      <span className="inline-flex w-fit items-center rounded-full bg-destructive/10 px-3 py-1 text-xs font-semibold text-destructive">
        Internal Platform Super-Admin
      </span>
      <h1 className="mt-4 text-3xl font-bold tracking-tight">{BRAND.productName} Control Plane</h1>
      <p className="mt-3 text-muted-foreground">
        Tenants, MRR/ARR, feature flags, WhatsApp approvals, DLQ replay, and DPDP export/delete workflows.
      </p>
    </main>
  );
}

