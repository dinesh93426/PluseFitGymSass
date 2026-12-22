import "dotenv/config";
import { prisma } from "../src/config/database";
import { seedWorkoutLibraryForOrg } from "../src/modules/fitness/fitness.service";

async function main() {
  const organizations = await prisma.organization.findMany({
    select: { id: true, name: true },
  });

  if (organizations.length === 0) {
    console.log("No organizations found. Skipping workout library seed.");
    return;
  }

  for (const org of organizations) {
    const res = await seedWorkoutLibraryForOrg(org.id);
    console.log(
      `Seeded workout library for "${org.name}" (${org.id}): ` +
        `exercisesCreated=${res.exercisesCreated}, plansCreated=${res.plansCreated}, plansSkipped=${res.plansSkipped}`
    );
  }
}

main()
  .catch((err) => {
    console.error("Failed to seed workout library:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
