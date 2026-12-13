import { Router } from "express";
import { checkDatabaseHealth, prisma } from "../../config/database";
import { checkRedisHealth } from "../../jobs/redis";
import { authenticate, requireAnyPermission, requireOrganization } from "../../middleware/auth";
import { sendSuccess } from "../../utils/apiResponse";

const router = Router();

router.get("/", async (_req, res) => {
  const [database, redis] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);

  if (database === "connected") {
    return res.status(200).json({
      success: true,
      message: "Gym SaaS API is running",
      database: "connected",
      redis,
      uptimeSeconds: Math.round(process.uptime()),
    });
  }

  return res.status(503).json({
    success: false,
    message:
      database === "not_configured"
        ? "Gym SaaS API is running; set DATABASE_URL and DIRECT_URL in .env to connect Cloud PostgreSQL."
        : "Gym SaaS API is running; Cloud PostgreSQL is currently unreachable.",
    database,
    redis,
  });
});

router.get(
  "/workers",
  authenticate,
  requireOrganization,
  requireAnyPermission("organizations.view", "analytics.view", "automations.view"),
  async (req, res, next) => {
    try {
      const [redis, grouped] = await Promise.all([
        checkRedisHealth(),
        prisma.backgroundJobRecord.groupBy({
          by: ["status"],
          where: { organizationId: req.auth!.organizationId },
          _count: { _all: true },
        }),
      ]);

      const counts: Record<string, number> = {
        QUEUED: 0,
        SCHEDULED: 0,
        PROCESSING: 0,
        RETRYING: 0,
        COMPLETED: 0,
        FAILED: 0,
        CANCELLED: 0,
      };
      for (const row of grouped) {
        counts[row.status] = row._count._all;
      }

      return sendSuccess(res, "Worker health and job queue summary retrieved", {
        redis,
        jobs: counts,
      });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
