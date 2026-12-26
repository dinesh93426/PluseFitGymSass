import crypto from "node:crypto";
import QRCode from "qrcode";
import { env } from "../../config/env";
import { AppError } from "../../utils/apiResponse";

export const DEFAULT_WHATSAPP_PAYMENT_TEMPLATE = [
  "Hello, I want to complete my membership payment.",
  "",
  "Member Name: {{memberName}}",
  "Member ID: {{memberCode}}",
  "Gym: {{gymName}}",
  "Branch: {{branchName}}",
  "Plan: {{planName}}",
  "Pending Amount: {{pendingAmount}}",
  "",
  "Please share the payment instructions.",
].join("\n");

/**
 * Normalizes a phone number to comparable digits (last 10 digits for India/local numbers).
 */
export function normalizePhoneDigits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length > 10 && digits.startsWith("91") && digits.length === 12) {
    return digits;
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  return digits;
}

export function extractLocal10Digits(raw: string): string {
  const digits = raw.replace(/[^0-9]/g, "");
  return digits.length > 10 ? digits.slice(-10) : digits;
}

/**
 * Validates and normalizes a WhatsApp Business phone number for wa.me URL generation.
 */
export function validateWhatsAppNumber(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) {
    digits = digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    return `91${digits}`;
  }
  if (digits.length >= 11 && digits.length <= 15) {
    return digits;
  }
  return null;
}

export function generateNumericOtp(length = 6): string {
  let otp = "";
  for (let i = 0; i < length; i++) {
    otp += crypto.randomInt(0, 10).toString();
  }
  return otp;
}

export function hashOtp(otp: string, phoneNormalized: string, branchId: string): string {
  return crypto
    .createHash("sha256")
    .update(`${branchId}:${phoneNormalized}:${otp}:${env.jwtAccessSecret}`)
    .digest("hex");
}

export function formatInrAmount(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export function renderWhatsAppPaymentMessage(
  template: string | null | undefined,
  vars: {
    memberName: string;
    memberCode: string;
    gymName: string;
    branchName: string;
    planName: string;
    pendingAmount: number;
    paymentRef: string;
  }
): string {
  const tpl = template && template.trim().length > 10 ? template : DEFAULT_WHATSAPP_PAYMENT_TEMPLATE;
  return tpl
    .replaceAll("{{memberName}}", vars.memberName)
    .replaceAll("{{memberCode}}", vars.memberCode)
    .replaceAll("{{gymName}}", vars.gymName)
    .replaceAll("{{branchName}}", vars.branchName)
    .replaceAll("{{planName}}", vars.planName)
    .replaceAll("{{pendingAmount}}", formatInrAmount(vars.pendingAmount))
    .replaceAll("{{paymentRef}}", vars.paymentRef);
}

export function buildWhatsAppClickToChatUrl(whatsappNumber: string, message: string): string {
  const normalized = validateWhatsAppNumber(whatsappNumber);
  if (!normalized) {
    throw new AppError("The gym's WhatsApp Business number is not properly configured.", 400, [], "WHATSAPP_NOT_CONFIGURED");
  }
  return `https://wa.me/${normalized}?text=${encodeURIComponent(message)}`;
}

export function buildPortalQrUrl(rawToken: string): string {
  const base = (env.MEMBER_PORTAL_URL || "http://localhost:3002").replace(/\/+$/, "");
  return `${base}/?qr=${encodeURIComponent(rawToken)}`;
}

export async function generateQrDataUrl(url: string): Promise<string> {
  return QRCode.toDataURL(url, {
    width: 360,
    margin: 2,
    errorCorrectionLevel: "H",
    color: {
      dark: "#075B55",
      light: "#FFFFFF",
    },
  });
}

export async function generateQrSvg(url: string): Promise<string> {
  return QRCode.toString(url, {
    type: "svg",
    margin: 2,
    errorCorrectionLevel: "H",
    color: {
      dark: "#075B55",
      light: "#FFFFFF",
    },
  });
}
