import { prisma } from "../config/database";
import { logger } from "../utils/logger";
import { emailService, OutboundEmail } from "./email.service";

export type RenewalEmailStage =
  | "RENEWAL_REMINDER_7D"
  | "RENEWAL_REMINDER_3D"
  | "RENEWAL_REMINDER_1D"
  | "EXPIRY_NOTICE_0D";

export interface RenewalEmailTemplateInput {
  stage: RenewalEmailStage;
  gymName: string;
  gymLogoUrl?: string | null;
  gymEmail?: string | null;
  gymPhone?: string | null;
  branchName?: string | null;
  customerName: string;
  planName: string;
  expiryDateFormatted: string;
  renewalAmountFormatted: string;
  renewalInstructions?: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function toYmdInTimezone(date: Date, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: timeZone || "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

function diffCalendarDays(fromYmd: string, toYmd: string): number {
  const [fy, fm, fd] = fromYmd.split("-").map(Number);
  const [ty, tm, td] = toYmd.split("-").map(Number);
  if (!fy || !fm || !fd || !ty || !tm || !td) return 999;
  const fromUtc = Date.UTC(fy, fm - 1, fd);
  const toUtc = Date.UTC(ty, tm - 1, td);
  return Math.round((toUtc - fromUtc) / (24 * 60 * 60 * 1000));
}

export function resolveRenewalStage(daysRemaining: number): RenewalEmailStage | null {
  if (daysRemaining === 7) return "RENEWAL_REMINDER_7D";
  if (daysRemaining === 3) return "RENEWAL_REMINDER_3D";
  if (daysRemaining === 1) return "RENEWAL_REMINDER_1D";
  if (daysRemaining === 0) return "EXPIRY_NOTICE_0D";
  return null;
}

function formatMoney(amount: number, currency = "INR", locale = "en-IN"): string {
  try {
    return new Intl.NumberFormat(locale || "en-IN", {
      style: "currency",
      currency: currency || "INR",
      maximumFractionDigits: 0,
    }).format(amount);
  } catch {
    return `${currency} ${amount}`;
  }
}

function formatDisplayDate(date: Date, timeZone: string, locale = "en-IN"): string {
  try {
    return new Intl.DateTimeFormat(locale || "en-IN", {
      timeZone: timeZone || "Asia/Kolkata",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function buildMembershipRenewalEmailTemplate(
  input: RenewalEmailTemplateInput
): { subject: string; html: string; text: string } {
  const stageMeta: Record<
    RenewalEmailStage,
    { badge: string; badgeBg: string; badgeColor: string; heading: string; lead: string }
  > = {
    RENEWAL_REMINDER_7D: {
      badge: "7 DAYS LEFT",
      badgeBg: "#E8F3EF",
      badgeColor: "#075B55",
      heading: "Membership Renewal Reminder",
      lead: `Your ${input.planName} membership at ${input.gymName} will expire in 7 days.`,
    },
    RENEWAL_REMINDER_3D: {
      badge: "3 DAYS LEFT",
      badgeBg: "#FEF3C7",
      badgeColor: "#92400E",
      heading: "Upcoming Membership Expiration",
      lead: `Only 3 days remain on your ${input.planName} membership at ${input.gymName}.`,
    },
    RENEWAL_REMINDER_1D: {
      badge: "EXPIRES TOMORROW",
      badgeBg: "#FFEDD5",
      badgeColor: "#9A3412",
      heading: "Urgent: Membership Renewal Reminder",
      lead: `Your ${input.planName} membership at ${input.gymName} expires tomorrow.`,
    },
    EXPIRY_NOTICE_0D: {
      badge: "EXPIRES TODAY",
      badgeBg: "#FEE2E2",
      badgeColor: "#991B1B",
      heading: "Membership Expiration Notification",
      lead: `Your ${input.planName} membership at ${input.gymName} expires today.`,
    },
  };

  const meta = stageMeta[input.stage];
  const subject = `${meta.heading} — ${input.gymName}`;
  const instructions =
    input.renewalInstructions ||
    "Visit your gym reception desk, scan your branch Member Portal QR code, or contact our team using the details below to complete your renewal.";
  const contactParts = [
    input.branchName ? `Branch: ${input.branchName}` : null,
    input.gymPhone ? `Phone: ${input.gymPhone}` : null,
    input.gymEmail ? `Email: ${input.gymEmail}` : null,
  ].filter((part): part is string => Boolean(part));

  const safeGymName = escapeHtml(input.gymName);
  const safeCustomer = escapeHtml(input.customerName);
  const safePlan = escapeHtml(input.planName);
  const safeExpiry = escapeHtml(input.expiryDateFormatted);
  const safeAmount = escapeHtml(input.renewalAmountFormatted);
  const safeInstructions = escapeHtml(instructions);
  const safeLogoUrl =
    input.gymLogoUrl && /^https?:\/\//i.test(input.gymLogoUrl)
      ? escapeHtml(input.gymLogoUrl)
      : null;

  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#F4F5E9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#202C2B;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F4F5E9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#FFFFFF;border:1px solid #E4EAE5;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background:#075B55;padding:20px 24px;color:#FFFFFF;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    ${safeLogoUrl ? `<img src="${safeLogoUrl}" alt="${safeGymName}" width="40" height="40" style="border-radius:8px;vertical-align:middle;margin-right:10px;object-fit:cover;">` : ""}
                    <span style="font-size:18px;font-weight:700;vertical-align:middle;">${safeGymName}</span>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;background:${meta.badgeBg};color:${meta.badgeColor};font-size:11px;font-weight:700;padding:5px 10px;border-radius:999px;">${meta.badge}</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:24px;">
              <h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#202C2B;">${escapeHtml(meta.heading)}</h1>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#52615D;">Hi <strong>${safeCustomer}</strong>, ${escapeHtml(meta.lead)}</p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#F8FAF7;border:1px solid #E4EAE5;border-radius:12px;margin-bottom:18px;">
                <tr><td style="padding:12px 16px;font-size:13px;color:#647470;border-bottom:1px solid #E4EAE5;">Membership Plan</td><td align="right" style="padding:12px 16px;font-size:13px;font-weight:700;color:#202C2B;border-bottom:1px solid #E4EAE5;">${safePlan}</td></tr>
                <tr><td style="padding:12px 16px;font-size:13px;color:#647470;border-bottom:1px solid #E4EAE5;">Expiry Date</td><td align="right" style="padding:12px 16px;font-size:13px;font-weight:700;color:#202C2B;border-bottom:1px solid #E4EAE5;">${safeExpiry}</td></tr>
                <tr><td style="padding:12px 16px;font-size:13px;color:#647470;">Renewal Amount</td><td align="right" style="padding:12px 16px;font-size:15px;font-weight:700;color:#075B55;">${safeAmount}</td></tr>
              </table>
              <div style="background:#E8F3EF;border-radius:10px;padding:14px 16px;margin-bottom:18px;">
                <p style="margin:0 0 4px;font-size:12px;font-weight:700;color:#075B55;text-transform:uppercase;letter-spacing:0.06em;">Renewal Instructions</p>
                <p style="margin:0;font-size:13px;line-height:1.55;color:#202C2B;">${safeInstructions}</p>
              </div>
              ${
                contactParts.length
                  ? `<p style="margin:0;font-size:12px;line-height:1.6;color:#647470;"><strong>Gym Contact:</strong> ${escapeHtml(contactParts.join(" · "))}</p>`
                  : ""
              }
            </td>
          </tr>
          <tr>
            <td style="background:#F4F5E9;padding:14px 24px;border-top:1px solid #E4EAE5;font-size:11px;color:#647470;">
              Powered by <strong>FitBoat</strong> · Automated membership notification from ${safeGymName}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `${meta.heading} — ${input.gymName}`,
    "",
    `Hi ${input.customerName},`,
    meta.lead,
    "",
    `Membership Plan: ${input.planName}`,
    `Expiry Date: ${input.expiryDateFormatted}`,
    `Renewal Amount: ${input.renewalAmountFormatted}`,
    "",
    `Renewal Instructions: ${instructions}`,
    ...(contactParts.length ? [`Gym Contact: ${contactParts.join(" | ")}`] : []),
    "",
    "— Powered by FitBoat",
  ].join("\n");

  return { subject, html, text };
}

export async function runMembershipRenewalEmailSweep(organizationIdFilter?: string) {
  const now = new Date();
  const windowStart = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  const windowEnd = new Date(now.getTime() + 8 * 24 * 60 * 60 * 1000);

  const memberships = await prisma.membership.findMany({
    where: {
      status: { in: ["ACTIVE", "EXPIRED"] },
      endDate: { gte: windowStart, lte: windowEnd },
      ...(organizationIdFilter ? { organizationId: organizationIdFilter } : {}),
      organization: { deletedAt: null, status: { in: ["ACTIVE", "TRIAL"] } },
      member: { deletedAt: null },
    },
    select: {
      id: true,
      organizationId: true,
      memberId: true,
      endDate: true,
      finalAmountInr: true,
      organization: {
        select: {
          name: true,
          email: true,
          phone: true,
          logoUrl: true,
          timezone: true,
          currency: true,
          locale: true,
        },
      },
      branch: { select: { name: true, phone: true, email: true } },
      member: { select: { fullName: true, email: true } },
      membershipPlan: { select: { name: true, finalPriceInr: true, priceInr: true } },
    },
  });

  let scanned = 0;
  let sent = 0;
  let skippedDuplicate = 0;
  let skippedNoEmail = 0;
  let failed = 0;

  for (const membership of memberships) {
    scanned++;
    const tz = membership.organization.timezone || "Asia/Kolkata";
    const todayYmd = toYmdInTimezone(now, tz);
    const expiryYmd = toYmdInTimezone(membership.endDate, tz);
    const daysRemaining = diffCalendarDays(todayYmd, expiryYmd);
    const stage = resolveRenewalStage(daysRemaining);
    if (!stage) continue;

    const toEmail = membership.member.email?.trim();
    if (!toEmail) {
      skippedNoEmail++;
      continue;
    }

    const renewalAmount = Number(
      membership.membershipPlan.finalPriceInr ||
        membership.membershipPlan.priceInr ||
        membership.finalAmountInr ||
        0
    );
    const template = buildMembershipRenewalEmailTemplate({
      stage,
      gymName: membership.organization.name,
      gymLogoUrl: membership.organization.logoUrl,
      gymEmail: membership.branch.email || membership.organization.email,
      gymPhone: membership.branch.phone || membership.organization.phone,
      branchName: membership.branch.name,
      customerName: membership.member.fullName,
      planName: membership.membershipPlan.name,
      expiryDateFormatted: formatDisplayDate(
        membership.endDate,
        tz,
        membership.organization.locale || "en-IN"
      ),
      renewalAmountFormatted: formatMoney(
        renewalAmount,
        membership.organization.currency || "INR",
        membership.organization.locale || "en-IN"
      ),
    });

    const dedupeKey = `renewal-email:${membership.id}:${stage}:${expiryYmd}`;
    const result = await emailService.sendTransactionalEmail({
      to: toEmail,
      subject: template.subject,
      html: template.html,
      text: template.text,
      kind: stage as OutboundEmail["kind"],
      organizationId: membership.organizationId,
      memberId: membership.memberId,
      membershipId: membership.id,
      dedupeKey,
    });

    if (result.skippedDuplicate) {
      skippedDuplicate++;
    } else if (result.delivered) {
      sent++;
    } else {
      failed++;
    }
  }

  logger.info("Membership renewal email sweep finished", {
    scanned,
    sent,
    skippedDuplicate,
    skippedNoEmail,
    failed,
  });

  return { scanned, sent, skippedDuplicate, skippedNoEmail, failed };
}
