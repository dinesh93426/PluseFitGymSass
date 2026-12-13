import { Router } from "express";
import { sendError } from "../../utils/apiResponse";

export function createStubModuleRouter(moduleName: string, phaseNote: string): Router {
  const router = Router();

  router.all("/", (_req, res) => {
    return sendError(
      res,
      `${moduleName} API endpoints are scheduled for the next implementation phase (${phaseNote}).`,
      501,
      [],
      "NOT_IMPLEMENTED"
    );
  });

  router.all("/*path", (_req, res) => {
    return sendError(
      res,
      `${moduleName} API sub-routes are scheduled for the next implementation phase (${phaseNote}).`,
      501,
      [],
      "NOT_IMPLEMENTED"
    );
  });

  return router;
}
