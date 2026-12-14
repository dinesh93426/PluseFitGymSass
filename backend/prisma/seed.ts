import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  const defaultPlans = [
    {
      code: "STARTER",
      name: "Starter",
      description: "Core tools for a single-location gym",
      monthlyPriceInr: 2999,
      annualPriceInr: 29990,
      maxBranches: 1,
      maxMembers: 300,
      maxStaff: 5,
      maxWhatsappMessages: 0,
      maxAiTokensPerMonth: 0,
      storageGb: 10,
      sortOrder: 1,
      features: ["Members", "Memberships", "Payment tracking", "Attendance", "Basic reports"],
      entitlements: {
        crm: false,
        whatsappAutomation: false,
        staffManagement: false,
        workoutDiet: false,
        aiAssistant: false,
        predictiveInsights: false,
        advancedAnalytics: false,
        multiBranch: false,
        advancedAutomation: false,
        dataExport: true,
      },
    },
    {
      code: "GROWTH",
      name: "Growth",
      description: "CRM, engagement, and team tools for growing gyms",
      monthlyPriceInr: 6999,
      annualPriceInr: 69990,
      maxBranches: 1,
      maxMembers: 1500,
      maxStaff: 25,
      maxWhatsappMessages: 10000,
      maxAiTokensPerMonth: 0,
      storageGb: 50,
      sortOrder: 2,
      features: ["Everything in Starter", "CRM & leads", "WhatsApp automation", "Staff & trainers", "Workout & diet management", "Advanced reports"],
      entitlements: {
        crm: true,
        whatsappAutomation: true,
        staffManagement: true,
        workoutDiet: true,
        aiAssistant: false,
        predictiveInsights: false,
        advancedAnalytics: false,
        multiBranch: false,
        advancedAutomation: false,
        dataExport: true,
      },
    },
    {
      code: "PRO",
      name: "Pro",
      description: "AI and multi-branch operations for larger businesses",
      monthlyPriceInr: 14999,
      annualPriceInr: 149990,
      maxBranches: -1,
      maxMembers: -1,
      maxStaff: -1,
      maxWhatsappMessages: -1,
      maxAiTokensPerMonth: 100000,
      storageGb: 250,
      sortOrder: 3,
      features: ["Everything in Growth", "AI business assistant", "Predictive insights", "Advanced analytics", "Multi-branch management", "Advanced automation", "Priority support"],
      entitlements: {
        crm: true,
        whatsappAutomation: true,
        staffManagement: true,
        workoutDiet: true,
        aiAssistant: true,
        predictiveInsights: true,
        advancedAnalytics: true,
        multiBranch: true,
        advancedAutomation: true,
        dataExport: true,
      },
    },
    {
      code: "ENTERPRISE",
      name: "Enterprise",
      description: "Multi-branch Gym OS with AI insights, CRM, WhatsApp & biometric hooks",
      monthlyPriceInr: 14999,
      annualPriceInr: 152990,
      maxBranches: 50,
      maxMembers: 25000,
      features: ["Unlimited Branches", "CRM Kanban", "WhatsApp Automation", "AI Copilot"],
      entitlements: {
        crm: true,
        whatsappAutomation: true,
        staffManagement: true,
        workoutDiet: true,
        aiAssistant: true,
        predictiveInsights: true,
        advancedAnalytics: true,
        multiBranch: true,
        advancedAutomation: true,
        dataExport: true,
      },
    },
  ];

  for (const plan of defaultPlans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {},
      create: {
        ...plan,
        trialDays: 14,
        trialEligible: true,
        features: plan.features,
        entitlements: plan.entitlements,
      },
    });
  }

  console.info("Platform subscription plans are ready.");
}

main()
  .catch((error: unknown) => {
    console.error("Platform plan seeding failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
