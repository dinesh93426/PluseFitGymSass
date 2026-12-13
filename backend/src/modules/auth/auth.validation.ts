import { z } from "zod";

export const passwordPolicySchema = z
  .string()
  .min(8, "Password must be at least 8 characters")
  .max(72, "Password must not exceed 72 characters")
  .regex(/[A-Z]/, "Password must contain at least one uppercase letter")
  .regex(/[a-z]/, "Password must contain at least one lowercase letter")
  .regex(/[0-9]/, "Password must contain at least one digit");

export const registerOrganizationSchema = z
  .object({
    owner: z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email().toLowerCase(),
      phone: z.string().trim().min(8).max(24),
      password: passwordPolicySchema,
      confirmPassword: z.string(),
    }),
    gym: z.object({
      name: z.string().trim().min(2).max(120),
      businessEmail: z.string().trim().email().toLowerCase(),
      businessPhone: z.string().trim().min(8).max(24),
      address: z.string().trim().min(4).max(250),
      city: z.string().trim().min(2).max(80),
      state: z.string().trim().min(2).max(80),
      country: z.string().trim().min(2).max(80).default("India"),
      gstin: z.string().trim().max(20).optional().or(z.literal("")),
    }),
    branch: z.object({
      name: z.string().trim().min(2).max(120),
      address: z.string().trim().min(4).max(250),
      phone: z.string().trim().min(8).max(24),
    }),
  })
  .refine((data) => data.owner.password === data.owner.confirmPassword, {
    message: "Password and confirm password do not match",
    path: ["owner", "confirmPassword"],
  });

export const registerUserSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().toLowerCase(),
  phone: z.string().trim().min(8).max(24).optional(),
  password: passwordPolicySchema,
  roleSlug: z.string().trim().min(2).max(60),
  branchIds: z.array(z.string().uuid()).optional().default([]),
  allBranchesAccess: z.boolean().optional().default(false),
});

export const loginSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
  password: z.string().min(1, "Password is required"),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required"),
    newPassword: passwordPolicySchema,
    confirmPassword: z.string().optional(),
  })
  .refine((d) => !d.confirmPassword || d.newPassword === d.confirmPassword, {
    message: "New password and confirmation do not match",
    path: ["confirmPassword"],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});

export const resetPasswordSchema = z.object({
  token: z.string().trim().min(16),
  newPassword: passwordPolicySchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().trim().min(16),
});

export const resendVerificationSchema = z.object({
  email: z.string().trim().email().toLowerCase(),
});
