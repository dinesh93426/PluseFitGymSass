export type SupportedCurrency = 'INR' | 'AED' | 'SAR' | 'QAR' | 'KWD' | 'BHD' | 'OMR';

export interface CurrencyMeta {
  code: SupportedCurrency;
  symbol: string;
  minorUnitName: string;
  minorUnitDigits: 2 | 3;
  minorUnitFactor: 100 | 1000;
  defaultLocale: string;
}

export const CURRENCIES: Record<SupportedCurrency, CurrencyMeta> = {
  INR: {
    code: 'INR',
    symbol: '₹',
    minorUnitName: 'paise',
    minorUnitDigits: 2,
    minorUnitFactor: 100,
    defaultLocale: 'en-IN',
  },
  AED: {
    code: 'AED',
    symbol: 'AED',
    minorUnitName: 'fils',
    minorUnitDigits: 2,
    minorUnitFactor: 100,
    defaultLocale: 'en-AE',
  },
  SAR: {
    code: 'SAR',
    symbol: 'SAR',
    minorUnitName: 'halala',
    minorUnitDigits: 2,
    minorUnitFactor: 100,
    defaultLocale: 'en-SA',
  },
  QAR: {
    code: 'QAR',
    symbol: 'QAR',
    minorUnitName: 'dirham',
    minorUnitDigits: 2,
    minorUnitFactor: 100,
    defaultLocale: 'en-QA',
  },
  KWD: {
    code: 'KWD',
    symbol: 'KWD',
    minorUnitName: 'fils',
    minorUnitDigits: 3,
    minorUnitFactor: 1000,
    defaultLocale: 'en-KW',
  },
  BHD: {
    code: 'BHD',
    symbol: 'BHD',
    minorUnitName: 'fils',
    minorUnitDigits: 3,
    minorUnitFactor: 1000,
    defaultLocale: 'en-BH',
  },
  OMR: {
    code: 'OMR',
    symbol: 'OMR',
    minorUnitName: 'baisa',
    minorUnitDigits: 3,
    minorUnitFactor: 1000,
    defaultLocale: 'en-OM',
  },
};

export function formatMinorMoney(
  amountMinor: number,
  currency: SupportedCurrency = 'INR',
  locale?: string,
): string {
  const meta = CURRENCIES[currency];
  const major = amountMinor / meta.minorUnitFactor;
  return new Intl.NumberFormat(locale ?? meta.defaultLocale, {
    style: 'currency',
    currency: meta.code,
    minimumFractionDigits: meta.minorUnitDigits,
    maximumFractionDigits: meta.minorUnitDigits,
  }).format(major);
}

