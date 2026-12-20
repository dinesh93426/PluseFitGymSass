import { Router } from "express";
import { z } from "zod";
import { authenticate, authorize, requireOrganization, requirePermission } from "../../middleware/auth";
import { SYSTEM_ROLE_SLUGS } from "../rbac/permissions";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import * as usersService from "./users.service";
import {
  createUserSchema,
  setUserPasswordSchema,
  updateRolePermissionsSchema,
  updateUserSchema,
} from "./users.validation";

const router = Router();
const idParamSchema = z.object({ id: z.string().uuid() });

router.use(authenticate, requireOrganization);
router.use(authorize(SYSTEM_ROLE_SLUGS.GYM_OWNER, SYSTEM_ROLE_SLUGS.SUPER_ADMIN));

router.get("/roles/catalog", requirePermission("users.view"), async (req, res, next) => {
  try {
    const roles = await usersService.getRolesCatalog(req.auth!.organizationId);
    return sendSuccess(res, "Roles catalog retrieved", { roles });
  } catch (err) {
    next(err);
  }
});

router.patch(
  "/roles/:roleId/permissions",
  requirePermission("roles.manage"),
  validateRequest({
    params: z.object({ roleId: z.string().uuid() }),
    body: updateRolePermissionsSchema,
  }),
  async (req, res, next) => {
    try {
      const updated = await usersService.updateRolePermissions(
        req.auth!,
        String(req.params.roleId),
        req.body.permissionCodes,
        req.ip
      );
      return sendSuccess(res, "Role permissions updated", updated);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/",
  requirePermission("users.create"),
  validateRequest({ body: createUserSchema }),
  async (req, res, next) => {
    try {
      const user = await usersService.createUser(req.auth!, req.body, req.ip);
      return sendSuccess(res, "User created", user, 201);
    } catch (err) {
      next(err);
    }
  }
);

router.get("/", requirePermission("users.view"), async (req, res, next) => {
  try {
    const users = await usersService.listUsers(req.auth!);
    return sendSuccess(res, "Users retrieved", { users });
  } catch (err) {
    next(err);
  }
});

router.get(
  "/:id",
  requirePermission("users.view"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const user = await usersService.getUserById(req.auth!, String(req.params.id));
      return sendSuccess(res, "User retrieved", user);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id",
  requirePermission("users.edit"),
  validateRequest({ params: idParamSchema, body: updateUserSchema }),
  async (req, res, next) => {
    try {
      const user = await usersService.updateUser(req.auth!, String(req.params.id), req.body, req.ip);
      return sendSuccess(res, "User updated", user);
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/:id/password",
  requirePermission("users.edit"),
  validateRequest({ params: idParamSchema, body: setUserPasswordSchema }),
  async (req, res, next) => {
    try {
      const result = await usersService.setUserPassword(
        req.auth!,
        String(req.params.id),
        req.body.password,
        req.ip
      );
      return sendSuccess(res, "User password updated", result);
    } catch (err) {
      next(err);
    }
  }
);

router.delete(
  "/:id",
  requirePermission("users.delete"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      await usersService.deleteUser(req.auth!, String(req.params.id), req.ip);
      return sendSuccess(res, "User deactivated and deleted", {});
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/:id/revoke-sessions",
  requirePermission("users.edit"),
  validateRequest({ params: idParamSchema }),
  async (req, res, next) => {
    try {
      const result = await usersService.revokeUserSessions(req.auth!, String(req.params.id), req.ip);
      return sendSuccess(res, "User sessions revoked", result);
    } catch (err) {
      next(err);
    }
  }
);

export default router;
