import { prisma } from "../src/config/database";

/**
 * Upgrades an organization created via `/api/v1/auth/register-organization`
 * from the default `STARTER` trial (which caps branches at 1 and gates
 * CRM/WhatsApp/AI) to the `PRO` plan so multi-branch and feature integration
 * tests can exercise their target modules.
 */
export async function grantProPlanForTest(organizationId: string): Promise<void> {
  const proPlan = await prisma.subscriptionPlan.findUnique({
    where: { code: "PRO" },
  });
  if (!proPlan) {
    throw new Error("PRO SubscriptionPlan not found in test database. Run prisma/seed.ts first.");
  }

  await prisma.organization.update({
    where: { id: organizationId },
    data: { status: "ACTIVE" },
  });

  await prisma.organizationSubscription.updateMany({
    where: { organizationId },
    data: {
      subscriptionPlanId: proPlan.id,
      status: "ACTIVE",
    },
  });

  await prisma.whatsAppWallet.upsert({
    where: { organizationId },
    create: {
      organizationId,
      balanceCredits: 500,
      totalCredited: 500,
    },
    update: {
      balanceCredits: 500,
      totalCredited: 500,
      autoPaused: false,
      adminSuspended: false,
      pauseReason: null,
    },
  });
}
