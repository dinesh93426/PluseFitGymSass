import { WhatsAppTemplateCategory, WhatsAppTemplateStatus } from "@prisma/client";
import { prisma } from "../../config/database";

export interface DefaultGymTemplateSpec {
  templateKey: string;
  name: string;
  displayName: string;
  category: WhatsAppTemplateCategory;
  headerType?: string | null;
  bodyText: string;
  footerText: string;
  variables: string[];
  sampleValuesJson: Record<string, string>;
}

export const DEFAULT_GYM_WHATSAPP_TEMPLATES: readonly DefaultGymTemplateSpec[] = [
  {
    templateKey: "WELCOME_MEMBER",
    name: "gym_welcome_member",
    displayName: "Welcome Message",
    category: "UTILITY",
    bodyText:
      "Welcome to {{1}}, {{2}}! Your {{3}} membership is active until {{4}}. Reply HELP anytime.",
    footerText: "PulseFit Gym Management",
    variables: ["gym_name", "member_name", "membership_plan", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "RENEWAL_REMINDER_7D",
    name: "gym_renewal_reminder_7d",
    displayName: "7-Day Membership Expiry Reminder",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your {{2}} membership at {{3}} expires in 7 days ({{4}}). Renew early to avoid any interruption.",
    footerText: "Reply STOP to opt out",
    variables: ["member_name", "membership_plan", "gym_name", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "RENEWAL_REMINDER_3D",
    name: "gym_renewal_reminder_3d",
    displayName: "3-Day Membership Expiry Reminder",
    category: "UTILITY",
    bodyText:
      "Reminder {{1}}: only 3 days left on your {{2}} plan at {{3}} (expires {{4}}). Renew now to keep training seamlessly.",
    footerText: "Reply STOP to opt out",
    variables: ["member_name", "membership_plan", "gym_name", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "RENEWAL_REMINDER",
    name: "gym_membership_renewal_reminder",
    displayName: "Membership Renewal Reminder",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your {{2}} plan at {{3}} expires on {{4}}. Renew early to keep your streak uninterrupted!",
    footerText: "Reply STOP to opt out",
    variables: ["member_name", "membership_plan", "gym_name", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "PAYMENT_REMINDER",
    name: "gym_payment_due_reminder",
    displayName: "Payment Reminder",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, a payment of INR {{2}} for {{3}} at {{4}} is due since {{5}}. Contact the front desk for assistance.",
    footerText: "Accounts & Billing",
    variables: ["member_name", "amount_due", "membership_plan", "gym_name", "due_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "PAYMENT_CONFIRMATION",
    name: "gym_payment_confirmation",
    displayName: "Payment Confirmation",
    category: "UTILITY",
    bodyText:
      "Thank you {{1}}! We received INR {{2}} on {{3}} at {{4}} (Receipt #{{5}}).",
    footerText: "Thank you for training with us",
    variables: ["member_name", "amount_paid", "payment_date", "gym_name", "receipt_ref"],
    sampleValuesJson: {},
  },
  {
    templateKey: "BIRTHDAY_GREETING",
    name: "gym_birthday_greeting",
    displayName: "Birthday Greeting",
    category: "MARKETING",
    bodyText:
      "Happy Birthday, {{1}}! Team {{2}} wishes you strength, health, and new personal records this year.",
    footerText: "Reply STOP to unsubscribe",
    variables: ["member_name", "gym_name"],
    sampleValuesJson: {},
  },
  {
    templateKey: "TRIAL_BOOKING_CONFIRMATION",
    name: "gym_trial_booking_confirmation",
    displayName: "Trial Booking Confirmation",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your trial session at {{2}} is confirmed for {{3}} at {{4}}. Please bring training shoes.",
    footerText: "See you on the floor",
    variables: ["lead_name", "gym_name", "trial_date", "trial_time"],
    sampleValuesJson: {},
  },
  {
    templateKey: "TRIAL_REMINDER",
    name: "gym_trial_session_reminder",
    displayName: "Trial Session Reminder",
    category: "UTILITY",
    bodyText:
      "Reminder {{1}}: your trial workout at {{2}} starts in 2 hours ({{3}}). Reply if you need to reschedule.",
    footerText: "PulseFit Bookings",
    variables: ["lead_name", "gym_name", "trial_time"],
    sampleValuesJson: {},
  },
  {
    templateKey: "LEAD_FOLLOW_UP",
    name: "gym_lead_followup",
    displayName: "Lead Follow-Up",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, thanks for reaching out to {{2}}! Let us know a good time to share membership plans tailored to your goals.",
    footerText: "Reply STOP to opt out",
    variables: ["lead_name", "gym_name"],
    sampleValuesJson: {},
  },
  {
    templateKey: "MEMBERSHIP_EXPIRING_NOTICE",
    name: "gym_membership_expiring_notice",
    displayName: "Membership Expiry Notification",
    category: "UTILITY",
    bodyText:
      "Heads up {{1}}! Your {{2}} plan at {{3}} expires tomorrow ({{4}}). Visit or message us to renew seamlessly.",
    footerText: "Membership Desk",
    variables: ["member_name", "membership_plan", "gym_name", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "MEMBERSHIP_EXPIRED_NOTICE",
    name: "gym_membership_expired_notice",
    displayName: "Membership Expired Notification",
    category: "UTILITY",
    bodyText:
      "Hi {{1}}, your {{2}} membership at {{3}} expired on {{4}}. Renew anytime to regain gym check-in access.",
    footerText: "We look forward to welcoming you back",
    variables: ["member_name", "membership_plan", "gym_name", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "POST_EXPIRY_FOLLOWUP_3D",
    name: "gym_post_expiry_followup_3d",
    displayName: "3-Day Post-Expiry Follow-Up",
    category: "UTILITY",
    bodyText:
      "We miss you at {{3}}, {{1}}! Your {{2}} plan expired on {{4}}. Message us to reactivate your membership today.",
    footerText: "Reply STOP to opt out",
    variables: ["member_name", "membership_plan", "gym_name", "expiry_date"],
    sampleValuesJson: {},
  },
  {
    templateKey: "PROMOTIONAL_OFFER",
    name: "gym_special_offer_promo",
    displayName: "Special Offer Image + Text",
    category: "MARKETING",
    headerType: "IMAGE",
    bodyText:
      "Hi {{1}}, special offer at {{2}}! {{3}} Offer valid till {{4}}. Reply or visit us today.",
    footerText: "Reply STOP to opt out",
    variables: ["member_name", "gym_name", "offer_details", "offer_valid_till"],
    sampleValuesJson: {
      member_name: "Aarav Sharma",
      gym_name: "VYQORA Gym",
      offer_details: "Flat 20% off annual renewal this week!",
      offer_valid_till: "31 Dec 2026",
    },
  },
];

/**
 * Seeds default WhatsApp templates as DRAFT (never auto-marked APPROVED so Meta approval is respected).
 */
export async function seedDefaultWhatsAppTemplatesForOrg(organizationId: string) {
  await prisma.whatsAppTemplate.createMany({
    data: DEFAULT_GYM_WHATSAPP_TEMPLATES.map((tpl) => ({
      organizationId,
      name: tpl.name,
      displayName: tpl.displayName,
      templateKey: tpl.templateKey,
      category: tpl.category,
      language: "en",
      headerType: tpl.headerType ?? null,
      bodyText: tpl.bodyText,
      footerText: tpl.footerText,
      variables: [...tpl.variables],
      sampleValuesJson: tpl.sampleValuesJson,
      approvalStatus: WhatsAppTemplateStatus.DRAFT,
      isDefault: true,
    })),
    skipDuplicates: true,
  });
}
