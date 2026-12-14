import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const DEMO_ORGANIZATION_SLUG = "ironpeak-athletics-demo";
const SEEDED_TEMPLATE_SAMPLES: Record<string, Record<string, string>> = {
  gym_welcome_member: { "1": "IronPeak Studio", "2": "Aarav", "3": "Annual Pro", "4": "2027-01-15" },
  gym_membership_renewal_reminder: {
    "1": "Aarav",
    "2": "Quarterly Gold",
    "3": "IronPeak Studio",
    "4": "2026-12-20",
  },
  gym_payment_due_reminder: {
    "1": "Priya",
    "2": "4500",
    "3": "Monthly Fit",
    "4": "IronPeak",
    "5": "2026-12-10",
  },
  gym_payment_confirmation: {
    "1": "Priya",
    "2": "5900",
    "3": "2026-12-12",
    "4": "IronPeak",
    "5": "PAY-1042",
  },
  gym_birthday_greeting: { "1": "Aarav", "2": "IronPeak Studio" },
  gym_trial_booking_confirmation: { "1": "Riya", "2": "IronPeak", "3": "2026-12-14", "4": "07:00 AM" },
  gym_trial_session_reminder: { "1": "Riya", "2": "IronPeak", "3": "07:00 AM" },
  gym_lead_followup: { "1": "Karan", "2": "IronPeak Studio" },
  gym_membership_expiring_notice: { "1": "Aarav", "2": "Annual Pro", "3": "IronPeak", "4": "2026-12-13" },
  gym_membership_expired_notice: { "1": "Aarav", "2": "Annual Pro", "3": "IronPeak", "4": "2026-12-10" },
};

function matchesSeededSamples(value: unknown, expected: Record<string, string>): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const entries = Object.entries(value);
  return (
    entries.length === Object.keys(expected).length &&
    entries.every(([key, item]) => typeof item === "string" && expected[key] === item)
  );
}

async function main() {
  if (process.env.CONFIRM_DEMO_DATA_CLEANUP !== "all-nonproduction-seed-data") {
    throw new Error(
      "Set CONFIRM_DEMO_DATA_CLEANUP=all-nonproduction-seed-data to remove known demo seed data."
    );
  }

  const [clearedTemplateCount, organization] = await prisma.$transaction(async (tx) => {
    const templates = await tx.whatsAppTemplate.findMany({
      where: {
        isDefault: true,
        name: { in: Object.keys(SEEDED_TEMPLATE_SAMPLES) },
      },
      select: { id: true, name: true, sampleValuesJson: true },
    });
    let clearedTemplateCount = 0;
    for (const template of templates) {
      const expected = SEEDED_TEMPLATE_SAMPLES[template.name];
      if (expected && matchesSeededSamples(template.sampleValuesJson, expected)) {
        const result = await tx.whatsAppTemplate.updateMany({
          where: { id: template.id },
          data: { sampleValuesJson: {} },
        });
        clearedTemplateCount += result.count;
      }
    }

    const organization = await tx.organization.findUnique({
      where: { slug: DEMO_ORGANIZATION_SLUG },
      select: { id: true },
    });
    if (organization) {
      await tx.organization.delete({ where: { id: organization.id } });
    }

    return [clearedTemplateCount, organization] as const;
  });

  if (!organization) {
    console.info(`No ${DEMO_ORGANIZATION_SLUG} organization found.`);
  } else {
    console.info(`Deleted ${DEMO_ORGANIZATION_SLUG} and its organization-scoped records.`);
  }

  console.info(`Cleared seeded sample values from ${clearedTemplateCount} default WhatsApp templates.`);
}

main()
  .catch((error: unknown) => {
    console.error("Demo data cleanup failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
