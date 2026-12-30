import { WhatsAppTemplateCategory, WhatsAppTemplateStatus } from "@prisma/client";
import { env } from "../../config/env";
import { AppError } from "../../utils/apiResponse";

export interface ProviderPhoneNumber {
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating?: string;
  status?: string;
}

export interface ProviderTemplateRecord {
  metaTemplateId: string;
  name: string;
  language: string;
  category: WhatsAppTemplateCategory;
  status: WhatsAppTemplateStatus;
  rejectedReason?: string | null;
  components?: unknown;
}

export interface SendProviderMessageInput {
  phoneNumberId: string;
  accessToken: string;
  toPhone: string;
  messageType: "TEXT" | "TEMPLATE" | "IMAGE" | "DOCUMENT";
  textBody?: string;
  templateName?: string;
  languageCode?: string;
  templateParameters?: Array<string | number>;
  mediaUrl?: string;
  mediaCaption?: string;
}

export interface ProviderSendMessageResult {
  metaMessageId: string;
  status: "SENT" | "ACCEPTED";
  rawResponse: Record<string, unknown>;
}

export interface ProviderConnectionTestResult {
  ok: boolean;
  phoneNumberId: string;
  displayPhoneNumber: string;
  verifiedName: string;
  qualityRating?: string;
  tokenExpiresAt?: Date | null;
  raw?: Record<string, unknown>;
}

export interface WhatsAppProviderAdapter {
  readonly providerName: "META_CLOUD" | "SANDBOX";
  exchangeEmbeddedSignupCode?(input: {
    authorizationCode: string;
  }): Promise<{ accessToken: string; expiresInSeconds?: number }>;
  completeEmbeddedSignup?(input: {
    wabaId: string;
    phoneNumberId: string;
    accessToken: string;
    registrationPin?: string;
    onboardingMode?: "NEW_NUMBER" | "EXISTING_NUMBER" | "COEXISTENCE";
  }): Promise<void>;
  requestVerificationCode?(input: {
    phoneNumberId: string;
    accessToken: string;
    codeMethod: "SMS" | "VOICE";
    language?: string;
  }): Promise<void>;
  verifyCode?(input: {
    phoneNumberId: string;
    accessToken: string;
    code: string;
  }): Promise<{ verified: boolean }>;
  fetchPhoneNumbers(input: { wabaId: string; accessToken: string }): Promise<ProviderPhoneNumber[]>;
  testConnection(input: {
    phoneNumberId: string;
    accessToken: string;
  }): Promise<ProviderConnectionTestResult>;
  sendMessage(input: SendProviderMessageInput): Promise<ProviderSendMessageResult>;
  fetchTemplates(input: { wabaId: string; accessToken: string }): Promise<ProviderTemplateRecord[]>;
  submitTemplate?(input: {
    wabaId: string;
    accessToken: string;
    name: string;
    category: WhatsAppTemplateCategory;
    language: string;
    bodyText: string;
    headerText?: string | null;
    footerText?: string | null;
    sampleValues?: string[];
  }): Promise<{ metaTemplateId: string; status: WhatsAppTemplateStatus }>;
}

function normalizeE164Digits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

function mapMetaTemplateStatus(rawStatus: string | undefined): WhatsAppTemplateStatus {
  switch ((rawStatus ?? "").toUpperCase()) {
    case "APPROVED":
      return "APPROVED";
    case "REJECTED":
      return "REJECTED";
    case "PAUSED":
      return "PAUSED";
    case "DISABLED":
      return "DISABLED";
    case "PENDING":
    case "IN_APPEAL":
      return "PENDING";
    default:
      return "PENDING";
  }
}

function mapMetaTemplateCategory(rawCategory: string | undefined): WhatsAppTemplateCategory {
  switch ((rawCategory ?? "").toUpperCase()) {
    case "MARKETING":
      return "MARKETING";
    case "AUTHENTICATION":
      return "AUTHENTICATION";
    default:
      return "UTILITY";
  }
}

/**
 * Official Meta WhatsApp Business Cloud API adapter (Graph API).
 * Never stores credentials internally; callers decrypt tokens immediately before invoking.
 */
export class MetaCloudWhatsAppProvider implements WhatsAppProviderAdapter {
  public readonly providerName = "META_CLOUD" as const;

  private baseUrl(path: string): string {
    const cleanBase = env.META_GRAPH_BASE_URL.replace(/\/+$/, "");
    return `${cleanBase}/${env.META_GRAPH_API_VERSION}/${path.replace(/^\/+/, "")}`;
  }

  private async graphRequest<T>(
    path: string,
    accessToken: string,
    init?: RequestInit
  ): Promise<T> {
    const response = await fetch(this.baseUrl(path), {
      ...init,
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
    });

    const json = (await response.json().catch(() => ({}))) as Record<string, unknown>;
    if (!response.ok) {
      const errObj = (json.error as Record<string, unknown> | undefined) ?? {};
      const msg =
        typeof errObj.message === "string"
          ? errObj.message
          : `Meta Cloud API HTTP ${response.status}`;
      const code = errObj.code ? String(errObj.code) : String(response.status);
      throw new AppError(`WhatsApp provider error [${code}]: ${msg}`, response.status >= 500 ? 502 : 400);
    }

    return json as T;
  }

  async exchangeEmbeddedSignupCode(input: {
    authorizationCode: string;
  }): Promise<{ accessToken: string; expiresInSeconds?: number }> {
    if (!env.META_APP_ID || !env.META_APP_SECRET) {
      throw new AppError("Meta Embedded Signup is not configured on the server", 503);
    }
    const url = new URL(this.baseUrl("oauth/access_token"));
    url.searchParams.set("client_id", env.META_APP_ID);
    url.searchParams.set("client_secret", env.META_APP_SECRET);
    url.searchParams.set("code", input.authorizationCode);
    const response = await fetch(url, { method: "GET" });
    const result = (await response.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!response.ok || !result.access_token) {
      throw new AppError(result.error?.message ?? "Meta authorization code exchange failed", 400);
    }
    return {
      accessToken: result.access_token,
      ...(typeof result.expires_in === "number" ? { expiresInSeconds: result.expires_in } : {}),
    };
  }

  async completeEmbeddedSignup(input: {
    wabaId: string;
    phoneNumberId: string;
    accessToken: string;
    registrationPin?: string;
    onboardingMode?: "NEW_NUMBER" | "EXISTING_NUMBER" | "COEXISTENCE";
  }): Promise<void> {
    await this.graphRequest(`${input.wabaId}/subscribed_apps`, input.accessToken, {
      method: "POST",
    });
    // Coexistence numbers stay connected via the WhatsApp Business App and skip Cloud PIN overwrite unless explicitly supplied
    if (input.onboardingMode !== "COEXISTENCE" && input.registrationPin) {
      await this.graphRequest(`${input.phoneNumberId}/register`, input.accessToken, {
        method: "POST",
        body: JSON.stringify({
          messaging_product: "whatsapp",
          pin: input.registrationPin,
        }),
      });
    }
  }

  async requestVerificationCode(input: {
    phoneNumberId: string;
    accessToken: string;
    codeMethod: "SMS" | "VOICE";
    language?: string;
  }): Promise<void> {
    await this.graphRequest(`${input.phoneNumberId}/request_code`, input.accessToken, {
      method: "POST",
      body: JSON.stringify({
        code_method: input.codeMethod,
        language: input.language ?? "en_US",
      }),
    });
  }

  async verifyCode(input: {
    phoneNumberId: string;
    accessToken: string;
    code: string;
  }): Promise<{ verified: boolean }> {
    const res = await this.graphRequest<{ success?: boolean }>(
      `${input.phoneNumberId}/verify_code`,
      input.accessToken,
      {
        method: "POST",
        body: JSON.stringify({ code: input.code }),
      }
    );
    return { verified: res.success !== false };
  }

  async fetchPhoneNumbers(input: {
    wabaId: string;
    accessToken: string;
  }): Promise<ProviderPhoneNumber[]> {
    const data = await this.graphRequest<{
      data?: Array<{
        id: string;
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
        code_verification_status?: string;
      }>;
    }>(`${input.wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,code_verification_status`, input.accessToken);

    return (data.data ?? []).map((p) => ({
      phoneNumberId: p.id,
      displayPhoneNumber: p.display_phone_number ?? "",
      verifiedName: p.verified_name ?? "WhatsApp Business",
      qualityRating: p.quality_rating,
      status: p.code_verification_status,
    }));
  }

  async testConnection(input: {
    phoneNumberId: string;
    accessToken: string;
  }): Promise<ProviderConnectionTestResult> {
    const phoneInfo = await this.graphRequest<{
      id?: string;
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
    }>(`${input.phoneNumberId}?fields=id,display_phone_number,verified_name,quality_rating`, input.accessToken);

    return {
      ok: Boolean(phoneInfo.id),
      phoneNumberId: phoneInfo.id ?? input.phoneNumberId,
      displayPhoneNumber: phoneInfo.display_phone_number ?? "",
      verifiedName: phoneInfo.verified_name ?? "WhatsApp Business",
      qualityRating: phoneInfo.quality_rating,
      raw: phoneInfo as unknown as Record<string, unknown>,
    };
  }

  async sendMessage(input: SendProviderMessageInput): Promise<ProviderSendMessageResult> {
    const to = normalizeE164Digits(input.toPhone);
    const body: Record<string, unknown> = {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
    };

    if (input.messageType === "TEXT") {
      body.type = "text";
      body.text = { preview_url: false, body: input.textBody ?? "" };
    } else if (input.messageType === "IMAGE") {
      body.type = "image";
      body.image = { link: input.mediaUrl, ...(input.mediaCaption ? { caption: input.mediaCaption } : {}) };
    } else if (input.messageType === "DOCUMENT") {
      body.type = "document";
      body.document = { link: input.mediaUrl, ...(input.mediaCaption ? { caption: input.mediaCaption } : {}) };
    } else {
      body.type = "template";
      const components =
        input.templateParameters && input.templateParameters.length > 0
          ? [
              {
                type: "body",
                parameters: input.templateParameters.map((val) => ({
                  type: "text",
                  text: String(val),
                })),
              },
            ]
          : [];
      body.template = {
        name: input.templateName,
        language: { code: input.languageCode ?? "en" },
        ...(components.length > 0 ? { components } : {}),
      };
    }

    const res = await this.graphRequest<{
      messages?: Array<{ id: string; message_status?: string }>;
    }>(`${input.phoneNumberId}/messages`, input.accessToken, {
      method: "POST",
      body: JSON.stringify(body),
    });

    const msgId = res.messages?.[0]?.id;
    if (!msgId) {
      throw new AppError("Meta Cloud API did not return a message identifier", 502);
    }

    return {
      metaMessageId: msgId,
      status: res.messages?.[0]?.message_status === "accepted" ? "ACCEPTED" : "SENT",
      rawResponse: res as unknown as Record<string, unknown>,
    };
  }

  async fetchTemplates(input: {
    wabaId: string;
    accessToken: string;
  }): Promise<ProviderTemplateRecord[]> {
    const res = await this.graphRequest<{
      data?: Array<{
        id: string;
        name: string;
        language?: string;
        category?: string;
        status?: string;
        rejected_reason?: string;
        components?: unknown;
      }>;
    }>(`${input.wabaId}/message_templates?limit=100`, input.accessToken);

    return (res.data ?? []).map((t) => ({
      metaTemplateId: t.id,
      name: t.name,
      language: t.language ?? "en",
      category: mapMetaTemplateCategory(t.category),
      status: mapMetaTemplateStatus(t.status),
      rejectedReason: t.rejected_reason ?? null,
      components: t.components,
    }));
  }

  async submitTemplate(input: {
    wabaId: string;
    accessToken: string;
    name: string;
    category: WhatsAppTemplateCategory;
    language: string;
    bodyText: string;
    headerText?: string | null;
    footerText?: string | null;
    sampleValues?: string[];
  }): Promise<{ metaTemplateId: string; status: WhatsAppTemplateStatus }> {
    const components: Array<Record<string, unknown>> = [];
    if (input.headerText) {
      components.push({ type: "HEADER", format: "TEXT", text: input.headerText });
    }
    const placeholderMatches = Array.from(input.bodyText.matchAll(/\{\{(\d+)\}\}/g));
    const maxVarIndex = placeholderMatches.reduce(
      (max, m) => Math.max(max, Number(m[1] ?? 0)),
      0
    );
    const bodyComponent: Record<string, unknown> = { type: "BODY", text: input.bodyText };
    if (maxVarIndex > 0) {
      const defaults = ["Aarav Sharma", "Gold Plan", "VYQORA Gym", "31 Dec 2026", "500"];
      const samples = Array.from({ length: maxVarIndex }, (_, idx) => {
        const provided = input.sampleValues?.[idx];
        return provided && provided.trim().length > 0
          ? provided.trim()
          : (defaults[idx] ?? `Sample ${idx + 1}`);
      });
      bodyComponent.example = { body_text: [samples] };
    }
    components.push(bodyComponent);
    if (input.footerText) {
      components.push({ type: "FOOTER", text: input.footerText });
    }

    const res = await this.graphRequest<{ id: string; status?: string }>(
      `${input.wabaId}/message_templates`,
      input.accessToken,
      {
        method: "POST",
        body: JSON.stringify({
          name: input.name,
          category: input.category,
          language: input.language,
          components,
        }),
      }
    );

    return {
      metaTemplateId: res.id,
      status: mapMetaTemplateStatus(res.status),
    };
  }
}

let customProviderOverride: WhatsAppProviderAdapter | null = null;

export function setWhatsAppProviderAdapter(adapter: WhatsAppProviderAdapter | null) {
  customProviderOverride = adapter;
}

export function getWhatsAppProviderAdapter(): WhatsAppProviderAdapter {
  if (customProviderOverride) return customProviderOverride;
  return new MetaCloudWhatsAppProvider();
}
