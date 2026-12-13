import "dotenv/config";
import { PrismaClient, Gender, LeadSource, MemberStatus } from "@prisma/client";
import { provisionOrganizationRbac, SYSTEM_ROLE_SLUGS } from "../src/modules/rbac/permissions";
import { hashPassword } from "../src/utils/crypto";

const prisma = new PrismaClient();

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Demo seed data is disabled in production.");
  }
  if (process.env.ALLOW_DEMO_SEED !== "true") {
    throw new Error("Set ALLOW_DEMO_SEED=true to explicitly opt in to creating demo records.");
  }

  console.log("Seeding explicitly requested development demo data...");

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

  // 1. Platform Subscription Plan
  const enterprisePlan = await prisma.subscriptionPlan.upsert({
    where: { code: "ENTERPRISE" },
    update: {},
    create: {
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
  });

  // 2. Demo Gym Organization
  const org = await prisma.organization.upsert({
    where: { slug: "ironpeak-athletics-demo" },
    update: {},
    create: {
      name: "IronPeak Athletics (Demo)",
      legalName: "IronPeak Wellness & Athletics Pvt. Ltd.",
      slug: "ironpeak-athletics-demo",
      gstin: "29AABCI4821M1Z5",
      email: "ops@ironpeak.demo",
      phone: "+91 80 4128 9900",
      website: "https://ironpeak.demo",
      address: "100 Feet Road, HAL 2nd Stage, Indiranagar",
      city: "Bengaluru",
      state: "Karnataka",
      tagline: "Strength, Conditioning & Metabolic Performance",
    },
  });

  // 3. Organization Subscription
  const existingSub = await prisma.organizationSubscription.findFirst({
    where: { organizationId: org.id },
  });
  if (!existingSub) {
    await prisma.organizationSubscription.create({
      data: {
        organizationId: org.id,
        subscriptionPlanId: enterprisePlan.id,
        cycle: "MONTHLY",
        status: "ACTIVE",
        currentPeriodStart: new Date("2026-12-01T00:00:00.000Z"),
        currentPeriodEnd: new Date("2027-01-01T00:00:00.000Z"),
      },
    });
  }

  // 4. Two Demo Branches
  const indiranagar = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: "BLR-IND" } },
    update: {},
    create: {
      organizationId: org.id,
      code: "BLR-IND",
      name: "Indiranagar Flagship",
      city: "Bengaluru",
      address: "100 Feet Road, Indiranagar, Bengaluru 560038",
      phone: "+91 98450 11220",
      email: "indiranagar@ironpeak.demo",
      managerName: "Rohan Deshmukh",
      openingDate: new Date("2024-04-12T00:00:00.000Z"),
      capacity: 450,
      monthlyRevenueTarget: 950000,
      openHours: "05:30 AM - 10:30 PM",
    },
  });

  const koramangala = await prisma.branch.upsert({
    where: { organizationId_code: { organizationId: org.id, code: "BLR-KOR" } },
    update: {},
    create: {
      organizationId: org.id,
      code: "BLR-KOR",
      name: "Koramangala Studio",
      city: "Bengaluru",
      address: "80 Feet Road, 4th Block, Koramangala 560034",
      phone: "+91 98450 33440",
      email: "koramangala@ironpeak.demo",
      managerName: "Meera Nair",
      openingDate: new Date("2025-01-18T00:00:00.000Z"),
      capacity: 320,
      monthlyRevenueTarget: 680000,
      openHours: "06:00 AM - 10:00 PM",
    },
  });

  // 5. Roles & Permissions (all 7 system roles + full permission catalog)
  const roleMap = await prisma.$transaction((tx) => provisionOrganizationRbac(tx, org.id), {
    timeout: 20000,
    maxWait: 10000,
  });
  const ownerRoleId = roleMap.get(SYSTEM_ROLE_SLUGS.GYM_OWNER)!;
  const managerRoleId = roleMap.get(SYSTEM_ROLE_SLUGS.BRANCH_MANAGER)!;

  // 6. Demo Users (with bcrypt hashed demo password)
  const demoPasswordHash = await hashPassword("DemoPass@123");

  const demoOwner = await prisma.user.upsert({
    where: { email: "siddharth.demo@ironpeak.demo" },
    update: { roleId: ownerRoleId, allBranchesAccess: true },
    create: {
      organizationId: org.id,
      branchId: indiranagar.id,
      roleId: ownerRoleId,
      fullName: "Siddharth Rao (Demo Owner)",
      email: "siddharth.demo@ironpeak.demo",
      phone: "+91 98450 00101",
      passwordHash: demoPasswordHash,
      emailVerifiedAt: new Date(),
      allBranchesAccess: true,
      status: "ACTIVE",
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: demoOwner.id, roleId: ownerRoleId } },
    update: {},
    create: { userId: demoOwner.id, roleId: ownerRoleId },
  });
  await prisma.userBranch.upsert({
    where: { userId_branchId: { userId: demoOwner.id, branchId: indiranagar.id } },
    update: {},
    create: { userId: demoOwner.id, branchId: indiranagar.id },
  });

  const demoManager = await prisma.user.upsert({
    where: { email: "rohan.demo@ironpeak.demo" },
    update: { roleId: managerRoleId },
    create: {
      organizationId: org.id,
      branchId: indiranagar.id,
      roleId: managerRoleId,
      fullName: "Rohan Deshmukh (Demo Manager)",
      email: "rohan.demo@ironpeak.demo",
      phone: "+91 98450 11220",
      passwordHash: demoPasswordHash,
      emailVerifiedAt: new Date(),
      allBranchesAccess: false,
      status: "ACTIVE",
    },
  });
  await prisma.userRole.upsert({
    where: { userId_roleId: { userId: demoManager.id, roleId: managerRoleId } },
    update: {},
    create: { userId: demoManager.id, roleId: managerRoleId },
  });
  await prisma.userBranch.upsert({
    where: { userId_branchId: { userId: demoManager.id, branchId: indiranagar.id } },
    update: {},
    create: { userId: demoManager.id, branchId: indiranagar.id },
  });

  // 7. Demo Membership Plans
  const monthlyPlan = await prisma.membershipPlan.upsert({
    where: { organizationId_code: { organizationId: org.id, code: "MTH-BASE" } },
    update: {},
    create: {
      organizationId: org.id,
      code: "MTH-BASE",
      name: "Monthly Starter",
      category: "Standard",
      durationValue: 1,
      durationUnit: "MONTHS",
      durationDays: 30,
      priceInr: 1000,
      setupFeeInr: 250,
      defaultDiscountInr: 0,
      gstPct: 18,
      finalPriceInr: 1475,
      freezeLimitDays: 7,
      freezeAvailable: true,
      transferAvailable: false,
      groupClassAccess: true,
      accessScope: "Single Branch",
      description: "Full gym floor and locker access for 30 days.",
    },
  });

  const annualPlan = await prisma.membershipPlan.upsert({
    where: { organizationId_code: { organizationId: org.id, code: "ANN-ELITE" } },
    update: {},
    create: {
      organizationId: org.id,
      code: "ANN-ELITE",
      name: "Annual All-Access",
      category: "Premium",
      durationValue: 1,
      durationUnit: "YEARS",
      durationDays: 365,
      priceInr: 9000,
      setupFeeInr: 0,
      defaultDiscountInr: 0,
      gstPct: 18,
      finalPriceInr: 10620,
      freezeLimitDays: 45,
      freezeAvailable: true,
      transferAvailable: true,
      ptSessionsIncluded: 2,
      personalTrainingAccess: true,
      groupClassAccess: true,
      lockerAccess: true,
      accessScope: "All Branches",
      description: "Unlimited multi-branch access, group classes & 2 PT assessments.",
    },
  });

  // 8. Demo Trainers
  const trainerVikram = await prisma.trainer.upsert({
    where: { organizationId_employeeCode: { organizationId: org.id, employeeCode: "TRN-101" } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: indiranagar.id,
      employeeCode: "TRN-101",
      fullName: "Vikramjeet Singh",
      phone: "+91 98450 99812",
      email: "vikram.demo@ironpeak.demo",
      specialty: "Strength & Conditioning",
      experienceYears: 7,
      commissionPct: 25,
    },
  });

  const trainerAnanya = await prisma.trainer.upsert({
    where: { organizationId_employeeCode: { organizationId: org.id, employeeCode: "TRN-102" } },
    update: {},
    create: {
      organizationId: org.id,
      branchId: koramangala.id,
      employeeCode: "TRN-102",
      fullName: "Ananya Iyer",
      phone: "+91 98450 88214",
      email: "ananya.demo@ironpeak.demo",
      specialty: "Yoga & Weight Loss",
      experienceYears: 5,
      commissionPct: 22,
    },
  });

  // 9. Demo Members + Historical Memberships
  const demoMembers: Array<{
    code: string;
    name: string;
    email: string;
    phone: string;
    gender: Gender;
    branchId: string;
    trainerId: string;
    planId: string;
    planPrice: number;
    status: MemberStatus;
    source: LeadSource;
  }> = [
    {
      code: "IP-1301",
      name: "Aarav Sharma",
      email: "aarav.demo@example.in",
      phone: "+91 98451 22310",
      gender: "MALE",
      branchId: indiranagar.id,
      trainerId: trainerVikram.id,
      planId: annualPlan.id,
      planPrice: 9000,
      status: "ACTIVE",
      source: "INSTAGRAM",
    },
    {
      code: "IP-1302",
      name: "Diya Menon",
      email: "diya.demo@example.in",
      phone: "+91 98452 33411",
      gender: "FEMALE",
      branchId: koramangala.id,
      trainerId: trainerAnanya.id,
      planId: monthlyPlan.id,
      planPrice: 1000,
      status: "EXPIRING_SOON",
      source: "REFERRAL",
    },
  ];

  for (const dm of demoMembers) {
    const member = await prisma.member.upsert({
      where: { organizationId_memberCode: { organizationId: org.id, memberCode: dm.code } },
      update: {},
      create: {
        organizationId: org.id,
        branchId: dm.branchId,
        assignedTrainerId: dm.trainerId,
        memberCode: dm.code,
        firstName: dm.name.split(" ")[0] ?? dm.name,
        lastName: dm.name.split(" ").slice(1).join(" ") || null,
        fullName: dm.name,
        email: dm.email,
        phone: dm.phone,
        gender: dm.gender,
        city: "Bengaluru",
        fitnessGoal: "Strength & Conditioning",
        source: dm.source,
        status: dm.status,
      },
    });

    const existingMembership = await prisma.membership.findFirst({
      where: { organizationId: org.id, memberId: member.id },
    });
    if (!existingMembership) {
      await prisma.membership.create({
        data: {
          organizationId: org.id,
          branchId: dm.branchId,
          memberId: member.id,
          membershipPlanId: dm.planId,
          startDate: new Date("2026-12-01T00:00:00.000Z"),
          endDate: new Date(dm.planId === annualPlan.id ? "2027-12-01T00:00:00.000Z" : "2026-12-31T00:00:00.000Z"),
          basePriceInr: dm.planPrice,
          taxAmountInr: Math.round(dm.planPrice * 0.18),
          finalAmountInr: dm.planPrice,
          paymentStatus: "PAID",
          status: "ACTIVE",
        },
      });
    }
  }

  console.log("Seed completed successfully.");
}

main()
  .catch((err) => {
    console.error("Seed failed:", err instanceof Error ? err.message : "Unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
