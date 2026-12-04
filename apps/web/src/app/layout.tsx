import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { BRAND } from '@fitledger/shared';
import { Providers } from '../components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: `${BRAND.productName} — Staff & Owner Console`,
  description: BRAND.tagline,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" dir="ltr">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

