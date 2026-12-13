import { Prisma, TaxMode } from "@prisma/client";
import { AppError } from "../../utils/apiResponse";

/**
 * Converts a rupee value (number, string, or Prisma.Decimal) into exact integer paise
 * using decimal string parsing so IEEE-754 floating-point drift cannot occur.
 */
export function toPaise(value: number | string | Prisma.Decimal | null | undefined): number {
  if (value === null || value === undefined) return 0;
  const raw = typeof value === "object" ? value.toString() : String(value);
  const trimmed = raw.trim();
  if (!trimmed) return 0;

  if (!/^-?\d+(\.\d+)?$/.test(trimmed)) {
    throw new AppError(`Invalid monetary value: ${raw}`, 400);
  }

  const negative = trimmed.startsWith("-");
  const unsigned = negative ? trimmed.slice(1) : trimmed;
  const [wholePart = "0", fracPart = ""] = unsigned.split(".");

  const paddedFrac = (fracPart + "000").slice(0, 3);
  let paise = Number(wholePart) * 100 + Number(paddedFrac.slice(0, 2));
  const roundDigit = Number(paddedFrac[2]);
  if (roundDigit >= 5) {
    paise += 1;
  }

  return negative ? -paise : paise;
}

/**
 * Converts integer paise back to exact 2-decimal rupee number / Prisma Decimal string.
 */
export function paiseToRupeeString(paise: number): string {
  const rounded = Math.round(paise);
  const negative = rounded < 0;
  const abs = Math.abs(rounded);
  const rupees = Math.floor(abs / 100);
  const rem = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${rupees}.${rem}`;
}

export function paiseToRupeeNumber(paise: number): number {
  return Number(paiseToRupeeString(paise));
}

function toBasisPoints(pct: number | string | Prisma.Decimal): number {
  return toPaise(pct); // 18.00% -> 1800 bps, 12.50% -> 1250 bps
}

function qtyToMilliUnits(qty: number | string | Prisma.Decimal): number {
  const raw = typeof qty === "object" ? qty.toString() : String(qty);
  const trimmed = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    throw new AppError(`Invalid quantity: ${raw}`, 400);
  }
  const [whole = "0", frac = ""] = trimmed.split(".");
  const padded = (frac + "0000").slice(0, 4);
  let milli = Number(whole) * 1000 + Number(padded.slice(0, 3));
  if (Number(padded[3]) >= 5) milli += 1;
  return milli;
}

export interface GstLineInput {
  description: string;
  hsnSacCode?: string | null;
  membershipPlanId?: string | null;
  quantity: number | string;
  unitPriceInr: number | string;
  discountInr?: number | string;
  taxRatePct?: number | string;
  taxMode?: TaxMode;
}

export interface ComputedGstLine {
  description: string;
  hsnSacCode: string | null;
  membershipPlanId: string | null;
  quantity: string;
  unitPricePaise: number;
  grossPaise: number;
  discountPaise: number;
  taxRatePct: string;
  taxMode: TaxMode;
  taxablePaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxPaise: number;
  lineTotalPaise: number;
}

export interface ComputedInvoiceTotals {
  items: ComputedGstLine[];
  subtotalPaise: number;
  discountPaise: number;
  taxableTotalPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  taxTotalPaise: number;
  totalPaise: number;
  isInterState: boolean;
}

function splitGstPaise(
  taxPaise: number,
  isInterState: boolean
): { cgstPaise: number; sgstPaise: number; igstPaise: number } {
  if (taxPaise <= 0) {
    return { cgstPaise: 0, sgstPaise: 0, igstPaise: 0 };
  }
  if (isInterState) {
    return { cgstPaise: 0, sgstPaise: 0, igstPaise: taxPaise };
  }
  const cgstPaise = Math.floor(taxPaise / 2);
  const sgstPaise = taxPaise - cgstPaise;
  return { cgstPaise, sgstPaise, igstPaise: 0 };
}

/**
 * Calculates single item + invoice-level Indian GST strictly using integer paise.
 * Supports tax-exclusive, tax-inclusive, item-level + invoice-level discounts,
 * intra-state (CGST + SGST), and inter-state (IGST).
 */
export function calculateInvoiceGstPaise(params: {
  items: GstLineInput[];
  invoiceDiscountInr?: number | string;
  defaultTaxRatePct: number | string;
  defaultTaxMode: TaxMode;
  gstEnabled: boolean;
  isInterState: boolean;
}): ComputedInvoiceTotals {
  if (params.items.length === 0) {
    throw new AppError("Invoice must contain at least one line item", 400);
  }

  const prepped = params.items.map((item) => {
    const qtyMilli = qtyToMilliUnits(item.quantity);
    if (qtyMilli <= 0) {
      throw new AppError("Item quantity must be greater than zero", 400);
    }

    const unitPricePaise = toPaise(item.unitPriceInr);
    if (unitPricePaise < 0) {
      throw new AppError("Item unit price cannot be negative", 400);
    }

    const grossPaise = Math.round((unitPricePaise * qtyMilli) / 1000);
    const itemDiscountPaise = toPaise(item.discountInr ?? 0);
    if (itemDiscountPaise < 0 || itemDiscountPaise > grossPaise) {
      throw new AppError(
        `Item discount (${paiseToRupeeString(itemDiscountPaise)}) cannot exceed item gross (${paiseToRupeeString(grossPaise)})`,
        400
      );
    }

    const taxRateBps = params.gstEnabled
      ? toBasisPoints(item.taxRatePct ?? params.defaultTaxRatePct)
      : 0;
    if (taxRateBps < 0 || taxRateBps > 10000) {
      throw new AppError("Tax rate must be between 0% and 100%", 400);
    }

    return {
      item,
      qtyMilli,
      unitPricePaise,
      grossPaise,
      itemDiscountPaise,
      netBeforeInvoiceDiscountPaise: grossPaise - itemDiscountPaise,
      taxRateBps,
      taxMode: item.taxMode ?? params.defaultTaxMode,
    };
  });

  const extraInvoiceDiscountPaise = toPaise(params.invoiceDiscountInr ?? 0);
  if (extraInvoiceDiscountPaise < 0) {
    throw new AppError("Invoice discount cannot be negative", 400);
  }

  const totalNetAfterItemDiscounts = prepped.reduce(
    (sum, p) => sum + p.netBeforeInvoiceDiscountPaise,
    0
  );
  if (extraInvoiceDiscountPaise > totalNetAfterItemDiscounts) {
    throw new AppError(
      `Invoice discount (${paiseToRupeeString(extraInvoiceDiscountPaise)}) exceeds net subtotal (${paiseToRupeeString(totalNetAfterItemDiscounts)})`,
      400
    );
  }

  // Apportion extra invoice-level discount proportionally in integer paise
  let remainingExtraDiscount = extraInvoiceDiscountPaise;
  const computedItems: ComputedGstLine[] = prepped.map((p, idx) => {
    let extraDiscShare = 0;
    if (extraInvoiceDiscountPaise > 0 && totalNetAfterItemDiscounts > 0) {
      if (idx === prepped.length - 1) {
        extraDiscShare = Math.min(remainingExtraDiscount, p.netBeforeInvoiceDiscountPaise);
      } else {
        extraDiscShare = Math.floor(
          (extraInvoiceDiscountPaise * p.netBeforeInvoiceDiscountPaise) /
            totalNetAfterItemDiscounts
        );
        remainingExtraDiscount -= extraDiscShare;
      }
    }

    const effectiveDiscountPaise = p.itemDiscountPaise + extraDiscShare;
    const netAmountPaise = p.grossPaise - effectiveDiscountPaise;

    let taxablePaise: number;
    let taxPaise: number;
    let lineTotalPaise: number;

    if (p.taxRateBps === 0) {
      taxablePaise = netAmountPaise;
      taxPaise = 0;
      lineTotalPaise = netAmountPaise;
    } else if (p.taxMode === "INCLUSIVE") {
      lineTotalPaise = netAmountPaise;
      taxablePaise = Math.round((lineTotalPaise * 10000) / (10000 + p.taxRateBps));
      taxPaise = lineTotalPaise - taxablePaise;
    } else {
      taxablePaise = netAmountPaise;
      taxPaise = Math.round((taxablePaise * p.taxRateBps) / 10000);
      lineTotalPaise = taxablePaise + taxPaise;
    }

    const { cgstPaise, sgstPaise, igstPaise } = splitGstPaise(taxPaise, params.isInterState);

    return {
      description: p.item.description,
      hsnSacCode: p.item.hsnSacCode ?? null,
      membershipPlanId: p.item.membershipPlanId ?? null,
      quantity: (p.qtyMilli / 1000).toFixed(2),
      unitPricePaise: p.unitPricePaise,
      grossPaise: p.grossPaise,
      discountPaise: effectiveDiscountPaise,
      taxRatePct: (p.taxRateBps / 100).toFixed(2),
      taxMode: p.taxMode,
      taxablePaise,
      cgstPaise,
      sgstPaise,
      igstPaise,
      taxPaise,
      lineTotalPaise,
    };
  });

  const subtotalPaise = computedItems.reduce((s, i) => s + i.grossPaise, 0);
  const discountPaise = computedItems.reduce((s, i) => s + i.discountPaise, 0);
  const taxableTotalPaise = computedItems.reduce((s, i) => s + i.taxablePaise, 0);
  const cgstPaise = computedItems.reduce((s, i) => s + i.cgstPaise, 0);
  const sgstPaise = computedItems.reduce((s, i) => s + i.sgstPaise, 0);
  const igstPaise = computedItems.reduce((s, i) => s + i.igstPaise, 0);
  const taxTotalPaise = cgstPaise + sgstPaise + igstPaise;
  const totalPaise = taxableTotalPaise + taxTotalPaise;

  return {
    items: computedItems,
    subtotalPaise,
    discountPaise,
    taxableTotalPaise,
    cgstPaise,
    sgstPaise,
    igstPaise,
    taxTotalPaise,
    totalPaise,
    isInterState: params.isInterState,
  };
}

export function resolveInterState(
  businessState?: string | null,
  customerOrSupplyState?: string | null
): boolean {
  const b = (businessState ?? "").trim().toLowerCase();
  const c = (customerOrSupplyState ?? "").trim().toLowerCase();
  if (!b || !c) return false;
  return b !== c;
}
