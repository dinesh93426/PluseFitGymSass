import assert from "node:assert/strict";
import test from "node:test";
import http from "node:http";
import { createApp } from "../src/app";

function requestJson(
  server: http.Server,
  path: string
): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Record<string, unknown>; text?: string }> {
  return new Promise((resolve, reject) => {
    const addr = server.address();
    if (!addr || typeof addr === "string") {
      return reject(new Error("Invalid server address"));
    }
    const req = http.get(
      {
        hostname: "127.0.0.1",
        port: addr.port,
        path,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => {
          raw += chunk;
        });
        res.on("end", () => {
          try {
            resolve({ status: res.statusCode ?? 0, headers: res.headers, body: JSON.parse(raw) });
          } catch {
            resolve({ status: res.statusCode ?? 0, headers: res.headers, body: {}, text: raw });
          }
        });
      }
    );
    req.on("error", reject);
  });
}

test("GET /health, /ready, /api/v1/health, /api/docs.json and standardized responses work cleanly", async () => {
  const app = createApp();
  const server = app.listen(0);

  try {
    const live = await requestJson(server, "/health");
    assert.equal(live.status, 200);
    assert.equal(live.body.success, true);
    assert.equal(live.body.meta, null);
    assert.ok(live.headers["x-request-id"]);

    const ready = await requestJson(server, "/ready");
    assert.ok(ready.status === 200 || ready.status === 503);
    assert.equal(ready.body.meta, null);
    assert.ok(ready.headers["x-request-id"]);

    const health = await requestJson(server, "/api/v1/health");
    assert.ok(health.status === 200 || health.status === 503);
    assert.equal(typeof health.body.success, "boolean");
    assert.equal(typeof health.body.message, "string");
    assert.ok(["connected", "not_configured", "unreachable"].includes(String(health.body.database)));

    const docs = await requestJson(server, "/api/docs.json");
    assert.equal(docs.status, 200);
    assert.equal(docs.body.openapi, "3.0.3");

    const swaggerUi = await requestJson(server, "/api/docs/");
    assert.equal(swaggerUi.status, 200);
    assert.ok(swaggerUi.text?.includes("Swagger UI"));

    const stub = await requestJson(server, "/api/v1/expenses");
    assert.equal(stub.status, 501);
    assert.equal(stub.body.success, false);
    assert.equal((stub.body.error as { code: string }).code, "NOT_IMPLEMENTED");

    const unauthNotifications = await requestJson(server, "/api/v1/notifications");
    assert.equal(unauthNotifications.status, 401);
    assert.equal(unauthNotifications.body.success, false);
    assert.equal((unauthNotifications.body.error as { code: string }).code, "UNAUTHORIZED");

    const unauthAnalytics = await requestJson(server, "/api/v1/analytics/overview");
    assert.equal(unauthAnalytics.status, 401);
    assert.equal(unauthAnalytics.body.success, false);

    const unauthAi = await requestJson(server, "/api/v1/ai/business-health");
    assert.equal(unauthAi.status, 401);
    assert.equal(unauthAi.body.success, false);

    const unauthClasses = await requestJson(server, "/api/v1/classes");
    assert.equal(unauthClasses.status, 401);
    assert.equal(unauthClasses.body.success, false);

    const unauthMembers = await requestJson(server, "/api/v1/members");
    assert.equal(unauthMembers.status, 401);
    assert.equal(unauthMembers.body.success, false);

    const missing = await requestJson(server, "/api/v1/nonexistent-route");
    assert.equal(missing.status, 404);
    assert.equal(missing.body.success, false);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
