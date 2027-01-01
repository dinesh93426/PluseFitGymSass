import {
  ConsentStatus,
  WhatsAppMessageStatus,
  WhatsAppTemplateCategory,
  WhatsAppTemplateStatus,
} from "@prisma/client";
import { z } from "zod";

const phoneSchema = z
  .string()
  .trim()
  .min(8, "Valid phone number is required")
  .max(24)
  .regex(/^[+\d][\d\s-]{6,22}$/, "Valid phone number required");

export const connectWhatsAppSchema = z.object({
  wabaId: z.string().trim().min(5, "WhatsApp Business Account ID is required").max(80),
  phoneNumberId: z.string().trim().min(5, "Phone Number ID is required").max(80),
  businessId: z.string().trim().max(80).optional(),
  onboardingMode: z.enum(["NEW_NUMBER", "EXISTING_NUMBER", "COEXISTENCE"]).default("NEW_NUMBER"),
  coexistenceEnabled: z.boolean().default(false),
  displayPhoneNumber: phoneSchema.optional(),
  verifiedBusinessName: z.string().trim().min(2).max(120).optional(),
  accessToken: z.string().trim().min(16, "Valid Meta access token is required").max(2048),
  tokenExpiresAt: z
    .string()
    .trim()
    .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid tokenExpiresAt date" })
    .optional(),
  verifyWithProvider: z.boolean().default(true),
});

export const embeddedSignupSchema = z
  .object({
    authorizationCode: z.string().trim().min(20).max(4096),
    wabaId: z.string().trim().min(5).max(80),
    phoneNumberId: z.string().trim().min(5).max(80),
    businessId: z.string().trim().max(80).optional(),
    onboardingMode: z.enum(["NEW_NUMBER", "EXISTING_NUMBER", "COEXISTENCE"]).default("NEW_NUMBER"),
    enableCoexistence: z.boolean().default(false),
    registrationPin: z
      .string()
      .regex(/^\d{6}$/, "WhatsApp Cloud API PIN must be six digits")
      .optional(),
  })
  .refine(
    (d) => d.onboardingMode === "COEXISTENCE" || Boolean(d.registrationPin),
    { message: "Six-digit Cloud API PIN is required for standard number registration", path: ["registrationPin"] }
  );

export const requestPhoneVerificationSchema = z.object({
  codeMethod: z.enum(["SMS", "VOICE"]).default("SMS"),
  language: z.string().trim().min(2).max(16).default("en_US"),
});

export const confirmPhoneVerificationSchema = z.object({
  code: z.string().trim().regex(/^\d{4,8}$/, "Enter the numeric verification code from Meta"),
});

const mediaReferenceSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (value) => /^https?:\/\//i.test(value) || /^meta-media:[a-zA-Z0-9._-]+$/.test(value),
    { message: "Must be an uploaded Meta media reference or an HTTP(S) URL" }
  );

export const sendWhatsAppMessageSchema = z
  .object({
    branchId: z.string().uuid().optional(),
    memberId: z.string().uuid().optional(),
    leadId: z.string().uuid().optional(),
    recipientPhone: phoneSchema.optional(),
    messageType: z.enum(["TEXT", "TEMPLATE", "IMAGE", "DOCUMENT"]).default("TEMPLATE"),
    templateId: z.string().uuid().optional(),
    templateName: z.string().trim().max(120).optional(),
    language: z.string().trim().min(2).max(16).default("en"),
    templateParameters: z.array(z.union([z.string(), z.number()])).max(20).default([]),
    textBody: z.string().trim().min(1).max(4096).optional(),
    mediaUrl: mediaReferenceSchema.optional(),
    mediaCaption: z.string().trim().max(1024).optional(),
    scheduledFor: z
      .string()
      .trim()
      .refine((v) => !Number.isNaN(Date.parse(v)), { message: "Invalid scheduledFor timestamp" })
      .optional(),
    idempotencyKey: z.string().trim().min(4).max(120).optional(),
  })
  .refine((d) => Boolean(d.memberId || d.leadId || d.recipientPhone), {
    message: "One of memberId, leadId, or recipientPhone is required",
  })
  .refine(
    (d) =>
      d.messageType !== "TEMPLATE" || Boolean(d.templateId || d.templateName),
    { message: "templateId or templateName is required when messageType is TEMPLATE" }
  )
  .refine(
    (d) => d.messageType !== "TEXT" || Boolean(d.textBody),
    { message: "textBody is required when messageType is TEXT" }
  )
  .refine(
    (d) => (d.messageType !== "IMAGE" && d.messageType !== "DOCUMENT") || Boolean(d.mediaUrl),
    { message: "mediaUrl is required for media messages" }
  );

export const listWhatsAppMessagesQuerySchema = z.object({
  branchId: z.string().uuid().optional(),
  memberId: z.string().uuid().optional(),
  leadId: z.string().uuid().optional(),
  status: z.nativeEnum(WhatsAppMessageStatus).optional(),
  direction: z.enum(["OUTBOUND", "INBOUND"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const upsertWhatsAppConsentSchema = z
  .object({
    memberId: z.string().uuid().optional(),
    leadId: z.string().uuid().optional(),
    phone: phoneSchema.optional(),
    transactionalStatus: z.nativeEnum(ConsentStatus).optional(),
    promotionalStatus: z.nativeEnum(ConsentStatus).optional(),
    optedOut: z.boolean().optional(),
    optOutReason: z.string().trim().max(250).nullable().optional(),
    optInSource: z.string().trim().max(80).optional(),
  })
  .refine((d) => Boolean(d.memberId || d.leadId || d.phone), {
    message: "One of memberId, leadId, or phone is required",
  });

export const createWhatsAppTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .regex(/^[a-z0-9_]+$/, "Meta template name must be lowercase alphanumeric with underscores"),
  displayName: z.string().trim().min(2).max(160),
  templateKey: z.string().trim().max(80).optional(),
  category: z.nativeEnum(WhatsAppTemplateCategory).default("UTILITY"),
  language: z.string().trim().min(2).max(16).default("en"),
  headerType: z.enum(["NONE", "TEXT", "IMAGE", "DOCUMENT"]).optional(),
  headerText: z.string().trim().max(60).nullable().optional(),
  bodyText: z.string().trim().min(5).max(1024),
  footerText: z.string().trim().max(60).nullable().optional(),
  variables: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  sampleValuesJson: z.record(z.string()).default({}),
  submitToMeta: z.boolean().default(false),
});

export const updateWhatsAppTemplateSchema = z.object({
  displayName: z.string().trim().min(2).max(160).optional(),
  category: z.nativeEnum(WhatsAppTemplateCategory).optional(),
  headerText: z.string().trim().max(60).nullable().optional(),
  bodyText: z.string().trim().min(5).max(1024).optional(),
  footerText: z.string().trim().max(60).nullable().optional(),
  variables: z.array(z.string().trim().min(1).max(60)).max(20).optional(),
  sampleValuesJson: z.record(z.string()).optional(),
});

export const listWhatsAppTemplatesQuerySchema = z.object({
  category: z.nativeEnum(WhatsAppTemplateCategory).optional(),
  approvalStatus: z.nativeEnum(WhatsAppTemplateStatus).optional(),
  q: z.string().trim().max(120).optional(),
});

export const uploadWhatsAppMediaSchema = z.object({
  fileName: z.string().trim().min(1).max(160).default("offer-image.jpg"),
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
  dataBase64: z.string().trim().min(16).max(2_000_000),
});

export const createWhatsAppCampaignSchema = z.object({
  name: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  templateId: z.string().uuid(),
  audienceType: z.enum([
    "ALL_MEMBERS",
    "ACTIVE_MEMBERS",
    "EXPIRED_MEMBERSHIPS",
    "UPCOMING_RENEWALS",
    "INACTIVE_MEMBERS",
    "SELECTED_MEMBERS",
  ]),
  memberIds: z.array(z.string().uuid()).max(1000).default([]),
  branchId: z.string().uuid().optional(),
  renewalWithinDays: z.coerce.number().int().min(1).max(90).default(14),
  inactiveDays: z.coerce.number().int().min(1).max(365).default(30),
  mediaUrl: mediaReferenceSchema.optional(),
  offerDetails: z.string().trim().max(900, "Offer text must be 900 characters or fewer (Meta template limit)").optional(),
  offerValidTill: z.string().trim().max(120).optional(),
  autoOptInMembers: z.boolean().default(false),
  scheduledFor: z
    .string()
    .trim()
    .refine((value) => !Number.isNaN(Date.parse(value)), { message: "Invalid scheduledFor timestamp" })
    .optional(),
  idempotencyKey: z.string().trim().min(4).max(120),
}).refine(
  (value) => value.audienceType !== "SELECTED_MEMBERS" || value.memberIds.length > 0,
  { message: "Choose at least one member for a selected-member campaign", path: ["memberIds"] }
);

export const listWhatsAppCampaignsQuerySchema = z.object({
  status: z.enum(["DRAFT", "SCHEDULED", "RUNNING", "COMPLETED", "PAUSED", "FAILED"]).optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const sendTestWhatsAppMessageSchema = z.object({
  recipientPhone: phoneSchema,
  messageType: z.enum(["TEMPLATE", "TEXT"]).default("TEMPLATE"),
  templateName: z.string().trim().min(1).max(120).default("hello_world"),
  languageCode: z.string().trim().min(2).max(16).default("en_US"),
  templateParameters: z.array(z.union([z.string(), z.number()])).max(20).default([]),
  textBody: z.string().trim().min(1).max(1024).optional(),
});

export const toggleCentralizedScheduleSchema = z.object({
  scheduleKey: z.enum(["ALL", "RENEWAL_7D", "RENEWAL_3D", "RENEWAL_1D", "EXPIRY_0D", "BIRTHDAY"]),
  enabled: z.boolean(),
});

export type ConnectWhatsAppInput = z.infer<typeof connectWhatsAppSchema>;
export type SendTestWhatsAppMessageInput = z.infer<typeof sendTestWhatsAppMessageSchema>;
export type SendWhatsAppMessageInput = z.infer<typeof sendWhatsAppMessageSchema>;
export type ListWhatsAppMessagesQuery = z.infer<typeof listWhatsAppMessagesQuerySchema>;
export type UpsertWhatsAppConsentInput = z.infer<typeof upsertWhatsAppConsentSchema>;
export type CreateWhatsAppTemplateInput = z.infer<typeof createWhatsAppTemplateSchema>;
export type UpdateWhatsAppTemplateInput = z.infer<typeof updateWhatsAppTemplateSchema>;
export type ListWhatsAppTemplatesQuery = z.infer<typeof listWhatsAppTemplatesQuerySchema>;
export type CreateWhatsAppCampaignInput = z.infer<typeof createWhatsAppCampaignSchema>;
export type ListWhatsAppCampaignsQuery = z.infer<typeof listWhatsAppCampaignsQuerySchema>;
export type UploadWhatsAppMediaInput = z.infer<typeof uploadWhatsAppMediaSchema>;
