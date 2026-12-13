import express from "express";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import swaggerUi from "swagger-ui-express";
import { checkDatabaseHealth } from "./config/database";
import { env } from "./config/env";
import { openApiSpec } from "./config/swagger";
import { checkRedisHealth } from "./jobs/redis";
import { apiRateLimiter } from "./middleware/rateLimiter";
import { requestLogger } from "./middleware/requestLogger";
import { attachTenantContext } from "./middleware/tenantContext";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler";
import v1Router from "./routes/v1";

export function createApp() {
  const app = express();

  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  app.use(helmet());
  app.use(
    cors({
      origin: env.corsOrigins,
      credentials: true,
    })
  );
  app.use(
    express.json({
      limit: env.REQUEST_BODY_LIMIT,
      verify: (req, _res, buf) => {
        (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
      },
    })
  );
  app.use(express.urlencoded({ extended: true, limit: env.REQUEST_BODY_LIMIT }));
  app.use(cookieParser());
  app.use(requestLogger);
  app.use("/api", apiRateLimiter);
  app.use(attachTenantContext);

  app.get("/", (_req, res) => {
    return res.status(200).json({
      success: true,
      message: "FitBoat / PulseFit OS Backend API is running",
      data: {
        docs: "/api/docs",
        health: "/health",
        ready: "/ready",
        apiBase: "/api/v1",
      },
      meta: null,
    });
  });

  app.get("/health", (_req, res) => {
    return res.status(200).json({
      success: true,
      message: "PulseFit OS API is alive",
      data: {
        status: "ok",
        environment: env.NODE_ENV,
        uptimeSeconds: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      meta: null,
    });
  });

  app.get("/ready", async (_req, res) => {
    const [database, redis] = await Promise.all([checkDatabaseHealth(), checkRedisHealth()]);
    const redisRequiredAndDown = env.NODE_ENV === "production" && redis !== "connected";
    const ready = database === "connected" && !redisRequiredAndDown && redis !== "unreachable";

    return res.status(ready ? 200 : 503).json({
      success: ready,
      message: ready ? "PulseFit OS API is ready" : "PulseFit OS API dependencies not ready",
      data: {
        database,
        redis,
        timestamp: new Date().toISOString(),
      },
      meta: null,
    });
  });

  app.get("/api/docs.json", (_req, res) => {
    res.json(openApiSpec);
  });
  app.use("/api/docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

  app.use("/api/v1", v1Router);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
