import { deflateSync } from "node:zlib";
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
  headerType?: string | null;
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
  templateHeaderType?: string | null;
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
  uploadMedia?(input: {
    phoneNumberId: string;
    accessToken: string;
    buffer: Buffer;
    mimeType: string;
    fileName: string;
  }): Promise<{ mediaId: string }>;
  fetchTemplates(input: { wabaId: string; accessToken: string }): Promise<ProviderTemplateRecord[]>;
  submitTemplate?(input: {
    wabaId: string;
    accessToken: string;
    name: string;
    category: WhatsAppTemplateCategory;
    language: string;
    bodyText: string;
    headerType?: string | null;
    headerText?: string | null;
    headerHandle?: string | null;
    footerText?: string | null;
    sampleValues?: string[];
  }): Promise<{ metaTemplateId: string; status: WhatsAppTemplateStatus }>;
}

const PNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const combined = Buffer.concat([typeBuf, data]);
  let crc = 0xffffffff;
  for (let i = 0; i < combined.length; i += 1) {
    crc = PNG_CRC_TABLE[(crc ^ combined[i]!) & 0xff]! ^ (crc >>> 8);
  }
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function buildSamplePromoPng(width = 128, height = 128): Buffer {
  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * stride;
    raw[rowStart] = 0;
    for (let x = 0; x < width; x += 1) {
      const px = rowStart + 1 + x * 3;
      raw[px] = 15;
      raw[px + 1] = 76;
      raw[px + 2] = 69;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", deflateSync(raw)),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

function extractHeaderType(components: unknown): string | null {
  if (!Array.isArray(components)) return null;
  for (const item of components) {
    if (item && typeof item === "object") {
      const rec = item as Record<string, unknown>;
      if (String(rec.type ?? "").toUpperCase() === "HEADER") {
        const format = String(rec.format ?? "").toUpperCase();
        return format || null;
      }
    }
  }
  return null;
}

function normalizeE164Digits(phone: string): string {
  const digits = phone.replace(/[^0-9]/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

/**
 * Meta Cloud API rejects template text parameters (#132018) containing
 * newline/tab characters or more than 4 consecutive spaces.
 */
function sanitizeMetaTemplateParam(val: unknown): string {
  const normalized = String(val ?? "")
    .replace(/[\r\n\t]+/g, " · ")
    .replace(/ {2,}/g, " ")
    .trim()
    .slice(0, 900);
  return normalized.length > 0 ? normalized : "-";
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
      const mediaRef = input.mediaUrl?.startsWith("meta-media:")
        ? { id: input.mediaUrl.slice("meta-media:".length) }
        : { link: input.mediaUrl };
      body.image = { ...mediaRef, ...(input.mediaCaption ? { caption: input.mediaCaption } : {}) };
    } else if (input.messageType === "DOCUMENT") {
      body.type = "document";
      const mediaRef = input.mediaUrl?.startsWith("meta-media:")
        ? { id: input.mediaUrl.slice("meta-media:".length) }
        : { link: input.mediaUrl };
      body.document = { ...mediaRef, ...(input.mediaCaption ? { caption: input.mediaCaption } : {}) };
    } else {
      body.type = "template";
      const components: Array<Record<string, unknown>> = [];
      if (String(input.templateHeaderType ?? "").toUpperCase() === "IMAGE") {
        if (!input.mediaUrl) {
          throw new AppError("Offer image is required for IMAGE-header WhatsApp templates", 400);
        }
        const imagePayload = input.mediaUrl.startsWith("meta-media:")
          ? { id: input.mediaUrl.slice("meta-media:".length) }
          : { link: input.mediaUrl };
        components.push({
          type: "header",
          parameters: [{ type: "image", image: imagePayload }],
        });
      }
      if (input.templateParameters && input.templateParameters.length > 0) {
        components.push({
          type: "body",
          parameters: input.templateParameters.map((val) => ({
            type: "text",
            text: sanitizeMetaTemplateParam(val),
          })),
        });
      }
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

  async uploadMedia(input: {
    phoneNumberId: string;
    accessToken: string;
    buffer: Buffer;
    mimeType: string;
    fileName: string;
  }): Promise<{ mediaId: string }> {
    const form = new FormData();
    form.append("messaging_product", "whatsapp");
    form.append("type", input.mimeType);
    form.append(
      "file",
      new Blob([new Uint8Array(input.buffer)], { type: input.mimeType }),
      input.fileName
    );

    const response = await fetch(this.baseUrl(`${input.phoneNumberId}/media`), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
      },
      body: form,
    });

    const json = (await response.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string; code?: number };
    };
    if (!response.ok || !json.id) {
      const code = json.error?.code ? String(json.error.code) : String(response.status);
      const msg = json.error?.message ?? `Meta media upload HTTP ${response.status}`;
      throw new AppError(`WhatsApp media upload error [${code}]: ${msg}`, response.status >= 500 ? 502 : 400);
    }

    return { mediaId: json.id };
  }

  private async uploadSampleImageHandleForTemplate(accessToken: string): Promise<string> {
    if (!env.META_APP_ID) {
      throw new AppError(
        "META_APP_ID is required to auto-submit IMAGE-header templates to Meta. Create the IMAGE template in Meta WhatsApp Manager and click Sync Templates.",
        400
      );
    }
    const pngBuffer = buildSamplePromoPng(128, 128);
    const sessionRes = await this.graphRequest<{ id?: string }>(
      `${env.META_APP_ID}/uploads?file_length=${pngBuffer.length}&file_type=image/png`,
      accessToken,
      { method: "POST" }
    );
    if (!sessionRes.id) {
      throw new AppError("Meta Resumable Upload session did not return an upload ID", 502);
    }

    const uploadRes = await fetch(this.baseUrl(sessionRes.id), {
      method: "POST",
      headers: {
        Authorization: `OAuth ${accessToken}`,
        file_offset: "0",
        "Content-Type": "application/octet-stream",
      },
      body: new Uint8Array(pngBuffer),
    });
    const uploadJson = (await uploadRes.json().catch(() => ({}))) as {
      h?: string;
      error?: { message?: string };
    };
    if (!uploadRes.ok || !uploadJson.h) {
      throw new AppError(
        uploadJson.error?.message ?? "Failed to upload sample header image for Meta template",
        502
      );
    }
    return uploadJson.h;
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
      headerType: extractHeaderType(t.components),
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
    headerType?: string | null;
    headerText?: string | null;
    headerHandle?: string | null;
    footerText?: string | null;
    sampleValues?: string[];
  }): Promise<{ metaTemplateId: string; status: WhatsAppTemplateStatus }> {
    const components: Array<Record<string, unknown>> = [];
    if (String(input.headerType ?? "").toUpperCase() === "IMAGE") {
      const handle = input.headerHandle || (await this.uploadSampleImageHandleForTemplate(input.accessToken));
      components.push({
        type: "HEADER",
        format: "IMAGE",
        example: { header_handle: [handle] },
      });
    } else if (input.headerText) {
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
