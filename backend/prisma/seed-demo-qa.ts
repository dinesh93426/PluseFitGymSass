import "dotenv/config";
import bcrypt from "bcrypt";
import { PrismaClient } from "@prisma/client";
import { seedWorkoutLibraryForOrg } from "../src/modules/fitness/fitness.service";

const prisma = new PrismaClient();

const DEMO_SLUGS = ["qa-pulsefit-gym", "qa-ironcore-fitness", "qa-powerzone-gym"];
const DEMO_ADMIN_EMAIL = "qa-superadmin@vyqora.demo";

async function resetDemoEnvironment() {
  const demoOrgs = await prisma.organization.findMany({
    where: { slug: { in: DEMO_SLUGS } },
    select: { id: true },
  });
  const orgIds = demoOrgs.map((o) => o.id);
  if (orgIds.length > 0) {
    await prisma.organization.deleteMany({
      where: { id: { in: orgIds } },
    });
  }
  await prisma.user.deleteMany({
    where: { email: DEMO_ADMIN_EMAIL },
  });
  console.log(`Reset complete: removed ${orgIds.length} demo organizations and QA super admin.`);
}

async function seedDemoEnvironment() {
  const passwordHash = await bcrypt.hash("VyqoraQA!2026", 10);

  // 1. Super Admin (User + PlatformAdminGrant)
  const adminUser = await prisma.user.upsert({
    where: { email: DEMO_ADMIN_EMAIL },
    update: { fullName: "VYQORA QA Super Admin", passwordHash, status: "ACTIVE", emailVerifiedAt: new Date() },
    create: {
      email: DEMO_ADMIN_EMAIL,
      passwordHash,
      fullName: "VYQORA QA Super Admin",
      status: "ACTIVE",
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.platformAdminGrant.upsert({
    where: { userId: adminUser.id },
    update: { role: "SUPER_ADMIN", revokedAt: null },
    create: { userId: adminUser.id, role: "SUPER_ADMIN" },
  });

  // Ensure subscription plans exist
  const starterPlan = await prisma.subscriptionPlan.findFirst({ where: { code: "STARTER" } });
  const growthPlan = await prisma.subscriptionPlan.findFirst({ where: { code: "GROWTH" } });
  const proPlan = await prisma.subscriptionPlan.findFirst({ where: { code: "PRO" } });

  const orgSpecs = [
    {
      slug: "qa-pulsefit-gym",
      name: "PulseFit Gym",
      ownerEmail: "qa-owner-pulsefit@vyqora.demo",
      ownerName: "Vikramaditya Nair",
      ownerPhone: "+919000000001",
      subPlanId: growthPlan?.id ?? starterPlan?.id,
      branches: [
        { code: "PF-MAIN", name: "PulseFit Main Branch", city: "Bengaluru", phone: "+919000000011" },
        { code: "PF-NORTH", name: "PulseFit North Branch", city: "Bengaluru", phone: "+919000000012" },
      ],
    },
    {
      slug: "qa-ironcore-fitness",
      name: "IronCore Fitness",
      ownerEmail: "qa-owner-ironcore@vyqora.demo",
      ownerName: "Meera Krishnan",
      ownerPhone: "+919000000002",
      subPlanId: proPlan?.id ?? starterPlan?.id,
      branches: [
        { code: "IC-MAIN", name: "IronCore Main Branch", city: "Chennai", phone: "+919000000021" },
      ],
    },
    {
      slug: "qa-powerzone-gym",
      name: "PowerZone Gym",
      ownerEmail: "qa-owner-powerzone@vyqora.demo",
      ownerName: "Rohan Deshmukh",
      ownerPhone: "+919000000003",
      subPlanId: starterPlan?.id,
      branches: [
        { code: "PZ-MAIN", name: "PowerZone Main Branch", city: "Pune", phone: "+919000000031" },
      ],
    },
  ];

  const firstNames = [
    "Aarav", "Diya", "Kabir", "Ananya", "Vivaan",
    "Ishita", "Aditya", "Nisha", "Rishi", "Kavya",
    "Siddharth", "Pooja", "Karan", "Sneha", "Nikhil",
    "Riya", "Pranav", "Tanvi", "Harsh", "Shruti",
  ];

  let memberCounter = 1;
  const createdOrgs: Array<{ id: string; name: string; branchIds: string[] }> = [];

  for (const spec of orgSpecs) {
    let org = await prisma.organization.findFirst({ where: { slug: spec.slug } });
    if (!org) {
      org = await prisma.organization.create({
        data: {
          name: spec.name,
          legalName: spec.name,
          slug: spec.slug,
          phone: spec.ownerPhone,
          email: spec.ownerEmail,
          currency: "INR",
          timezone: "Asia/Kolkata",
          onboardingCompleted: true,
          onboardingStep: 14,
        },
      });
    }

    // Owner user + GYM_OWNER role
    let owner = await prisma.user.findFirst({
      where: { organizationId: org.id, email: spec.ownerEmail },
    });
    if (!owner) {
      owner = await prisma.user.create({
        data: {
          organizationId: org.id,
          email: spec.ownerEmail,
          phone: spec.ownerPhone,
          fullName: spec.ownerName,
          passwordHash,
          allBranchesAccess: true,
          status: "ACTIVE",
          emailVerifiedAt: new Date(),
        },
      });
    }
    const ownerRole = await prisma.role.upsert({
      where: { organizationId_slug: { organizationId: org.id, slug: "GYM_OWNER" } },
      update: {},
      create: { organizationId: org.id, name: "Gym Owner", slug: "GYM_OWNER", isSystem: true },
    });
    await prisma.userRole.upsert({
      where: { userId_roleId: { userId: owner.id, roleId: ownerRole.id } },
      update: {},
      create: { userId: owner.id, roleId: ownerRole.id },
    });

    if (spec.subPlanId) {
      const existingSub = await prisma.organizationSubscription.findFirst({
        where: { organizationId: org.id },
      });
      if (!existingSub) {
        await prisma.organizationSubscription.create({
          data: {
            organizationId: org.id,
            subscriptionPlanId: spec.subPlanId,
            status: "ACTIVE",
            cycle: "MONTHLY",
            currentPeriodStart: new Date(),
            currentPeriodEnd: new Date(Date.now() + 30 * 86400000),
          },
        });
      }
    }

    // Branches
    const branchRecords = [];
    for (const b of spec.branches) {
      let branch = await prisma.branch.findFirst({
        where: { organizationId: org.id, code: b.code },
      });
      if (!branch) {
        branch = await prisma.branch.create({
          data: {
            organizationId: org.id,
            code: b.code,
            name: b.name,
            city: b.city,
            address: `${b.name}, MG Road`,
            phone: b.phone,
            openHours: "05:30 AM - 10:30 PM",
          },
        });
      }
      branchRecords.push(branch);
    }

    // 5 Membership Plans
    const planTemplates = [
      { name: "Monthly Membership", durationDays: 30, priceInr: 1500 },
      { name: "Quarterly Membership", durationDays: 90, priceInr: 4000 },
      { name: "Half-Yearly Membership", durationDays: 180, priceInr: 7500 },
      { name: "Annual Membership", durationDays: 365, priceInr: 13500 },
      { name: "Personal Training", durationDays: 30, priceInr: 6000 },
    ];
    const orgPlans = [];
    for (const pt of planTemplates) {
      let mp = await prisma.membershipPlan.findFirst({
        where: { organizationId: org.id, name: pt.name },
      });
      if (!mp) {
        mp = await prisma.membershipPlan.create({
          data: {
            organizationId: org.id,
            code: pt.name.toUpperCase().replace(/[^A-Z0-9]+/g, "_"),
            name: pt.name,
            durationDays: pt.durationDays,
            durationValue: pt.durationDays,
            durationUnit: "DAYS",
            priceInr: pt.priceInr,
            finalPriceInr: pt.priceInr,
            allowedBranchIds: branchRecords.map((b) => b.id),
            isActive: true,
          },
        });
      }
      orgPlans.push(mp);
    }

    // Seed Workout Library + Diet Plan
    await seedWorkoutLibraryForOrg(org.id, owner.id);
    const firstWorkout = await prisma.workoutPlan.findFirst({
      where: { organizationId: org.id, deletedAt: null },
    });

    let dietPlan = await prisma.dietPlan.findFirst({
      where: { organizationId: org.id, name: "Balanced 6-Day Fitness Diet" },
    });
    if (!dietPlan) {
      dietPlan = await prisma.dietPlan.create({
        data: {
          organizationId: org.id,
          name: "Balanced 6-Day Fitness Diet",
          description: "High-protein Indian fitness nutrition plan.",
          preference: "Vegetarian",
          goal: "Body Recomposition",
          calories: 2100,
          proteinGrams: 135,
          carbsGrams: 230,
          fatsGrams: 60,
          meals: {
            create: [
              { organizationId: org.id, mealName: "Breakfast", mealTiming: "08:00 AM", orderIndex: 0 },
              { organizationId: org.id, mealName: "Lunch", mealTiming: "01:30 PM", orderIndex: 1 },
              { organizationId: org.id, mealName: "Evening Snack", mealTiming: "05:30 PM", orderIndex: 2 },
              { organizationId: org.id, mealName: "Dinner", mealTiming: "08:30 PM", orderIndex: 3 },
            ],
          },
        },
      });
    }

    // Distribute 20 members across the 4 total branches (5 per branch)
    for (const branch of branchRecords) {
      for (let i = 0; i < 5; i += 1) {
        const idx = memberCounter;
        memberCounter += 1;
        const memberCode = `DEMO-${String(idx).padStart(4, "0")}`;
        const phone = `+91900000${String(1000 + idx)}`;
        const fullName = `${firstNames[(idx - 1) % firstNames.length]} Demo`;

        const existingMember = await prisma.member.findFirst({
          where: { organizationId: org.id, memberCode },
        });
        if (existingMember) continue;

        const plan = orgPlans[i % orgPlans.length]!;
        const scenario = i; // 0: Full Paid, 1: Partial, 2: Pending, 3: Expired, 4: Renewed
        const now = new Date();
        const startDate =
          scenario === 3 ? new Date(now.getTime() - 45 * 86400000) : new Date(now.getTime() - 5 * 86400000);
        const endDate =
          scenario === 3
            ? new Date(now.getTime() - 10 * 86400000)
            : new Date(now.getTime() + plan.durationDays * 86400000);

        const member = await prisma.member.create({
          data: {
            organizationId: org.id,
            branchId: branch.id,
            memberCode,
            fullName,
            phone,
            email: `demo.member.${idx}@vyqora.demo`,
            status: scenario === 3 ? "EXPIRED" : "ACTIVE",
            joinDate: startDate,
          },
        });

        const totalAmt = Number(plan.priceInr);
        const paidAmt = scenario === 0 || scenario === 4 ? totalAmt : scenario === 1 ? Math.round(totalAmt / 2) : 0;
        const dueAmt = Math.max(0, totalAmt - paidAmt);

        const membership = await prisma.membership.create({
          data: {
            organizationId: org.id,
            branchId: branch.id,
            memberId: member.id,
            membershipPlanId: plan.id,
            startDate,
            endDate,
            basePriceInr: totalAmt,
            finalAmountInr: totalAmt,
            status: scenario === 3 ? "EXPIRED" : dueAmt > 0 ? "PENDING_PAYMENT" : "ACTIVE",
            paymentStatus: dueAmt === 0 ? "PAID" : paidAmt > 0 ? "PARTIALLY_PAID" : "PENDING",
          },
        });

        await prisma.invoice.create({
          data: {
            organizationId: org.id,
            branchId: branch.id,
            memberId: member.id,
            membershipId: membership.id,
            invoiceNo: `DEMO-INV-${idx}`,
            subtotalInr: totalAmt,
            totalInr: totalAmt,
            amountPaidInr: paidAmt,
            balanceDueInr: dueAmt,
            dueDate: endDate,
            status: dueAmt === 0 ? "PAID" : paidAmt > 0 ? "PARTIALLY_PAID" : "PENDING",
          },
        });

        if (paidAmt > 0) {
          await prisma.payment.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              memberId: member.id,
              membershipId: membership.id,
              receiptNo: `DEMO-RCPT-${idx}`,
              amountInr: paidAmt,
              method: idx % 2 === 0 ? "UPI" : "CASH",
              status: "PAID",
            },
          });
        }

        if (firstWorkout) {
          await prisma.workoutPlanAssignment.create({
            data: {
              organizationId: org.id,
              branchId: branch.id,
              workoutPlanId: firstWorkout.id,
              memberId: member.id,
              startDate,
              endDate,
              status: "ACTIVE",
            },
          });
        }

        await prisma.dietPlanAssignment.create({
          data: {
            organizationId: org.id,
            branchId: branch.id,
            dietPlanId: dietPlan.id,
            memberId: member.id,
            startDate,
            endDate,
            status: "ACTIVE",
          },
        });
      }
    }

    createdOrgs.push({
      id: org.id,
      name: org.name,
      branchIds: branchRecords.map((b) => b.id),
    });
  }

  console.log(`Seeded QA demo environment: ${createdOrgs.length} organizations, ${memberCounter - 1} demo members.`);
}

async function main() {
  const isReset = process.argv.includes("--reset");
  const isResetOnly = process.argv.includes("--reset-only");
  if (isReset || isResetOnly) {
    await resetDemoEnvironment();
  }
  if (!isResetOnly) {
    await seedDemoEnvironment();
  }
}

main()
  .catch((err) => {
    console.error("QA demo seed error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
