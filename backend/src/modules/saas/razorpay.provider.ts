import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "../../config/env";
import { AppError } from "../../utils/apiResponse";

const RAZORPAY_API = "https://api.razorpay.com/v1";

export interface RazorpaySubscription {
  id: string;
  status: string;
  short_url?: string;
  customer_id?: string;
  current_start?: number;
  current_end?: number;
}

function assertConfigured() {
  if (!env.isRazorpayConfigured) {
    throw new AppError("Razorpay is not configured. Contact the FitBoat administrator.", 503);
  }
}

async function request<T>(
  path: string,
  method: "POST" | "PATCH",
  body: Record<string, unknown>
): Promise<T> {
  assertConfigured();
  const credentials = Buffer.from(`${env.RAZORPAY_KEY_ID}:${env.RAZORPAY_KEY_SECRET}`).toString("base64");
  const response = await fetch(`${RAZORPAY_API}${path}`, {
    method,
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as
      | { error?: { description?: string; code?: string } }
      | null;
    throw new AppError(
      payload?.error?.description ?? "Razorpay could not process the subscription request",
      response.status >= 400 && response.status < 500 ? 422 : 502,
      [],
      payload?.error?.code ?? "PAYMENT_PROVIDER_ERROR"
    );
  }

  return (await response.json()) as T;
}

export async function createRecurringSubscription(params: {
  planId: string;
  organizationId: string;
  organizationName: string;
  billingEmail: string;
  billingPeriodEnd: Date;
}) {
  const startAt = Math.max(
    Math.floor(Date.now() / 1000) + 60,
    Math.floor(params.billingPeriodEnd.getTime() / 1000)
  );
  return request<RazorpaySubscription>("/subscriptions", "POST", {
    plan_id: params.planId,
    total_count: 120,
    customer_notify: 1,
    start_at: startAt,
    notes: {
      organization_id: params.organizationId,
      organization_name: params.organizationName.slice(0, 100),
    },
  });
}

export async function cancelRecurringSubscription(providerSubscriptionId: string) {
  return request<RazorpaySubscription>(
    `/subscriptions/${encodeURIComponent(providerSubscriptionId)}/cancel`,
    "POST",
    { cancel_at_cycle_end: 1 }
  );
}

export async function scheduleRecurringPlanChange(params: {
  providerSubscriptionId: string;
  planId: string;
  scheduleAt: "now" | "cycle_end";
}) {
  return request<RazorpaySubscription>(
    `/subscriptions/${encodeURIComponent(params.providerSubscriptionId)}`,
    "PATCH",
    {
      plan_id: params.planId,
      schedule_change_at: params.scheduleAt,
      customer_notify: true,
    }
  );
}

export async function resumeRecurringSubscription(providerSubscriptionId: string) {
  return request<RazorpaySubscription>(
    `/subscriptions/${encodeURIComponent(providerSubscriptionId)}/resume`,
    "POST",
    { resume_at: "now" }
  );
}

export function verifyRazorpayWebhookSignature(rawBody: Buffer, signature: string): boolean {
  if (!env.isRazorpayWebhookConfigured) {
    throw new AppError("Razorpay webhook verification is not configured", 503);
  }

  const expected = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest();
  const provided = Buffer.from(signature, "hex");
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}
