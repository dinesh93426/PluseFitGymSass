export type TaxRegimeType = 'NONE' | 'INDIA_GST' | 'GCC_VAT';

export interface TaxLineInput {
  quantity: number;
  unitMinor: number;
  discountMinor?: number;
  taxRateBps: number;
  taxInclusive: boolean;
}

export interface ComputedInvoiceTotals {
  subtotalMinor: number;
  discountMinor: number;
  taxableMinor: number;
  cgstMinor: number;
  sgstMinor: number;
  igstMinor: number;
  vatMinor: number;
  roundOffMinor: number;
  totalMinor: number;
  lineResults: Array<{
    taxableMinor: number;
    taxMinor: number;
    totalMinor: number;
  }>;
}

export function computeInvoiceTaxTotals(
  items: TaxLineInput[],
  options: {
    taxRegime: TaxRegimeType;
    branchStateCode?: string | null;
    placeOfSupply?: string | null;
    invoiceDiscountMinor?: number;
    roundToNearestMajorUnit?: boolean;
    minorUnitFactor?: number;
  },
): ComputedInvoiceTotals {
  let subtotalMinor = 0;
  let itemDiscountSum = 0;
  let taxableMinor = 0;
  let totalTaxMinor = 0;

  const lineResults = items.map((item) => {
    const grossLine = item.unitMinor * item.quantity;
    const lineDisc = Math.min(item.discountMinor ?? 0, grossLine);
    const netLine = grossLine - lineDisc;
    subtotalMinor += grossLine;
    itemDiscountSum += lineDisc;

    if (options.taxRegime === 'NONE' || item.taxRateBps <= 0) {
      taxableMinor += netLine;
      return { taxableMinor: netLine, taxMinor: 0, totalMinor: netLine };
    }

    if (item.taxInclusive) {
      const base = Math.round((netLine * 10000) / (10000 + item.taxRateBps));
      const tax = netLine - base;
      taxableMinor += base;
      totalTaxMinor += tax;
      return { taxableMinor: base, taxMinor: tax, totalMinor: netLine };
    } else {
      const tax = Math.round((netLine * item.taxRateBps) / 10000);
      taxableMinor += netLine;
      totalTaxMinor += tax;
      return { taxableMinor: netLine, taxMinor: tax, totalMinor: netLine + tax };
    }
  });

  const extraDiscount = Math.min(options.invoiceDiscountMinor ?? 0, taxableMinor + totalTaxMinor);
  const preRoundTotal = Math.max(0, taxableMinor + totalTaxMinor - extraDiscount);

  let roundOffMinor = 0;
  let totalMinor = preRoundTotal;
  if (options.roundToNearestMajorUnit && options.minorUnitFactor && options.minorUnitFactor > 1) {
    const factor = options.minorUnitFactor;
    const rounded = Math.round(preRoundTotal / factor) * factor;
    roundOffMinor = rounded - preRoundTotal;
    totalMinor = rounded;
  }

  let cgstMinor = 0;
  let sgstMinor = 0;
  let igstMinor = 0;
  let vatMinor = 0;

  if (options.taxRegime === 'INDIA_GST') {
    const isInterState =
      Boolean(options.placeOfSupply) &&
      Boolean(options.branchStateCode) &&
      options.placeOfSupply !== options.branchStateCode;
    if (isInterState) {
      igstMinor = totalTaxMinor;
    } else {
      cgstMinor = Math.floor(totalTaxMinor / 2);
      sgstMinor = totalTaxMinor - cgstMinor;
    }
  } else if (options.taxRegime === 'GCC_VAT') {
    vatMinor = totalTaxMinor;
  }

  return {
    subtotalMinor,
    discountMinor: itemDiscountSum + extraDiscount,
    taxableMinor,
    cgstMinor,
    sgstMinor,
    igstMinor,
    vatMinor,
    roundOffMinor,
    totalMinor,
    lineResults,
  };
}

export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

