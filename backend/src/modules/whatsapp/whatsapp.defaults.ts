import { WhatsAppTemplateCategory, WhatsAppTemplateStatus } from "@prisma/client";
import { prisma } from "../../config/database";

export interface DefaultGymTemplateSpec {
  templateKey: string;
  name: string;
  displayName: string;
  category: WhatsAppTemplateCategory;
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
    sampleValuesJson: { "1": "IronPeak Studio", "2": "Aarav", "3": "Annual Pro", "4": "2027-01-15" },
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
    sampleValuesJson: { "1": "Aarav", "2": "Quarterly Gold", "3": "IronPeak Studio", "4": "2026-12-20" },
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
    sampleValuesJson: { "1": "Priya", "2": "4500", "3": "Monthly Fit", "4": "IronPeak", "5": "2026-12-10" },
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
    sampleValuesJson: { "1": "Priya", "2": "5900", "3": "2026-12-12", "4": "IronPeak", "5": "PAY-1042" },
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
    sampleValuesJson: { "1": "Aarav", "2": "IronPeak Studio" },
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
    sampleValuesJson: { "1": "Riya", "2": "IronPeak", "3": "2026-12-14", "4": "07:00 AM" },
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
    sampleValuesJson: { "1": "Riya", "2": "IronPeak", "3": "07:00 AM" },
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
    sampleValuesJson: { "1": "Karan", "2": "IronPeak Studio" },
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
    sampleValuesJson: { "1": "Aarav", "2": "Annual Pro", "3": "IronPeak", "4": "2026-12-13" },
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
    sampleValuesJson: { "1": "Aarav", "2": "Annual Pro", "3": "IronPeak", "4": "2026-12-10" },
  },
];

/**
 * Seeds default WhatsApp templates as DRAFT (never auto-marked APPROVED so Meta approval is respected).
 */
export async function seedDefaultWhatsAppTemplatesForOrg(organizationId: string) {
  for (const tpl of DEFAULT_GYM_WHATSAPP_TEMPLATES) {
    await prisma.whatsAppTemplate.upsert({
      where: {
        organizationId_name_language: {
          organizationId,
          name: tpl.name,
          language: "en",
        },
      },
      update: {},
      create: {
        organizationId,
        name: tpl.name,
        displayName: tpl.displayName,
        templateKey: tpl.templateKey,
        category: tpl.category,
        language: "en",
        bodyText: tpl.bodyText,
        footerText: tpl.footerText,
        variables: [...tpl.variables],
        sampleValuesJson: tpl.sampleValuesJson,
        approvalStatus: WhatsAppTemplateStatus.DRAFT,
        isDefault: true,
      },
    });
  }
}
