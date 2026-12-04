export const BRAND = {
  productName: process.env.APP_NAME ?? 'FitLedger',
  domain: process.env.APP_DOMAIN ?? 'fitledger.io',
  tagline: 'Collect fees on time, know who is still training, and run every branch from your phone.',
  supportEmail: 'support@fitledger.io',
} as const;

