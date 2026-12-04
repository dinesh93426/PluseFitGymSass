import { prisma } from '../src/index';

async function main() {
  // M0 baseline seed placeholder; full 3 demo gyms (single-branch India, 3-branch India, GCC Arabic)
  // will be populated across M1-M3.
  console.warn('Seed script initialized. Run after M1-M3 migrations to populate demo gyms.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

