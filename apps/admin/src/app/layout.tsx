import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BRAND } from '@fitledger/shared';
import './globals.css';

export const metadata: Metadata = {
  title: `${BRAND.productName} — Platform Super-Admin`,
  description: 'Tenant management, SaaS billing, entitlements, and DPDP operations.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}

