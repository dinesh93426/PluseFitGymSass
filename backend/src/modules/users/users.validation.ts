import { z } from "zod";
import { passwordPolicySchema } from "../auth/auth.validation";

export const createUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(8).max(24).optional(),
  password: passwordPolicySchema,
  roleSlugs: z.array(z.string().trim().min(2)).min(1, "At least one role is required"),
  branchIds: z.array(z.string().uuid()).optional().default([]),
  allBranchesAccess: z.boolean().optional().default(false),
});

export const updateUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120).optional(),
  phone: z.string().trim().min(8).max(24).nullable().optional(),
  roleSlugs: z.array(z.string().trim().min(2)).min(1).optional(),
  branchIds: z.array(z.string().uuid()).optional(),
  allBranchesAccess: z.boolean().optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "INVITED"]).optional(),
});

export const setUserPasswordSchema = z.object({
  password: passwordPolicySchema,
});

export const updateRolePermissionsSchema = z.object({
  permissionCodes: z.array(z.string().trim().min(3)),
});
