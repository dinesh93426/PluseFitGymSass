import "dotenv/config";
import { PlatformAdminRole, PrismaClient } from "@prisma/client";
import { hashPassword } from "../src/utils/crypto";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.PLATFORM_ADMIN_BOOTSTRAP_EMAIL?.trim().toLowerCase();
  const fullName = process.env.PLATFORM_ADMIN_BOOTSTRAP_NAME?.trim();
  const password = process.env.PLATFORM_ADMIN_BOOTSTRAP_PASSWORD;
  if (!email || !fullName || !password || password.length < 12) {
    throw new Error(
      "Set PLATFORM_ADMIN_BOOTSTRAP_EMAIL, PLATFORM_ADMIN_BOOTSTRAP_NAME, and a 12+ character PLATFORM_ADMIN_BOOTSTRAP_PASSWORD."
    );
  }

  const passwordHash = await hashPassword(password);
  await prisma.$transaction(async (tx) => {
    const existing = await tx.user.findUnique({
      where: { email },
      select: { id: true, organizationId: true },
    });
    if (existing?.organizationId) {
      throw new Error("This email belongs to a gym user; it cannot be converted into a platform admin.");
    }

    const user = existing
      ? await tx.user.update({
          where: { id: existing.id },
          data: {
            fullName,
            passwordHash,
            status: "ACTIVE",
            emailVerifiedAt: new Date(),
            failedLoginAttempts: 0,
            lockedUntil: null,
          },
        })
      : await tx.user.create({
          data: {
            fullName,
            email,
            passwordHash,
            status: "ACTIVE",
            emailVerifiedAt: new Date(),
            organizationId: null,
          },
        });

    await tx.platformAdminGrant.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        role: PlatformAdminRole.SUPER_ADMIN,
        mustChangePassword: true,
      },
      update: {
        role: PlatformAdminRole.SUPER_ADMIN,
        mustChangePassword: true,
        revokedAt: null,
      },
    });
    await tx.platformAuditLog.create({
      data: {
        actorUserId: null,
        action: "PLATFORM_ADMIN_BOOTSTRAPPED",
        targetType: "User",
        targetId: user.id,
        metadata: { role: PlatformAdminRole.SUPER_ADMIN },
      },
    });
  });

  console.info("Platform SUPER_ADMIN provisioned. The password must be changed at first login.");
}

main()
  .catch((error: unknown) => {
    console.error("Platform admin provisioning failed:", error instanceof Error ? error.message : "unknown error");
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
