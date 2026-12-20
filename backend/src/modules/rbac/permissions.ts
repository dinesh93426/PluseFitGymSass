import { Prisma } from "@prisma/client";

export const SYSTEM_ROLE_SLUGS = {
  SUPER_ADMIN: "SUPER_ADMIN",
  GYM_OWNER: "GYM_OWNER",
  BRANCH_MANAGER: "BRANCH_MANAGER",
  GYM_ADMIN: "GYM_ADMIN",
  TRAINER: "TRAINER",
  RECEPTIONIST: "RECEPTIONIST",
  ACCOUNTANT: "ACCOUNTANT",
} as const;

export type SystemRoleSlug = (typeof SYSTEM_ROLE_SLUGS)[keyof typeof SYSTEM_ROLE_SLUGS];

export const ROLE_RANK: Record<string, number> = {
  SUPER_ADMIN: 100,
  GYM_OWNER: 90,
  GYM_ADMIN: 75,
  BRANCH_MANAGER: 60,
  ACCOUNTANT: 50,
  RECEPTIONIST: 40,
  TRAINER: 30,
};

export const ALL_PERMISSIONS: ReadonlyArray<{ module: string; action: string; code: string; description: string }> = [
  { module: "organizations", action: "view", code: "organizations.view", description: "View organization profile" },
  { module: "organizations", action: "manage", code: "organizations.manage", description: "Manage organization profile & settings" },
  { module: "branches", action: "view", code: "branches.view", description: "View gym branches" },
  { module: "branches", action: "manage", code: "branches.manage", description: "Create/edit branches and assign branch users" },
  { module: "users", action: "view", code: "users.view", description: "View staff user accounts" },
  { module: "users", action: "create", code: "users.create", description: "Create user accounts" },
  { module: "users", action: "edit", code: "users.edit", description: "Update user roles, status, and branch assignments" },
  { module: "users", action: "delete", code: "users.delete", description: "Deactivate/delete user accounts" },
  { module: "roles", action: "manage", code: "roles.manage", description: "Manage role permissions" },
  { module: "members", action: "view", code: "members.view", description: "View gym members" },
  { module: "members", action: "create", code: "members.create", description: "Register new members" },
  { module: "members", action: "edit", code: "members.edit", description: "Edit member profiles & status" },
  { module: "members", action: "delete", code: "members.delete", description: "Delete/archive member profiles" },
  { module: "members", action: "view_sensitive", code: "members.view_sensitive", description: "View medical notes and sensitive member records" },
  { module: "membership_plans", action: "manage", code: "membership_plans.manage", description: "Create, edit, deactivate, and delete membership plans" },
  { module: "memberships", action: "view", code: "memberships.view", description: "View plans & memberships" },
  { module: "memberships", action: "create", code: "memberships.create", description: "Assign memberships to members" },
  { module: "memberships", action: "edit", code: "memberships.edit", description: "Modify membership records" },
  { module: "memberships", action: "renew", code: "memberships.renew", description: "Renew member plans" },
  { module: "memberships", action: "freeze", code: "memberships.freeze", description: "Freeze and resume memberships" },
  { module: "memberships", action: "transfer", code: "memberships.transfer", description: "Transfer memberships between organization branches" },
  { module: "memberships", action: "manage", code: "memberships.manage", description: "Full membership lifecycle management" },
  { module: "payments", action: "view", code: "payments.view", description: "View payments & dues" },
  { module: "payments", action: "create", code: "payments.create", description: "Record payments & dues collection" },
  { module: "payments", action: "refund", code: "payments.refund", description: "Issue payment refund records" },
  { module: "payments", action: "manage", code: "payments.manage", description: "Manage payments and tax/billing settings" },
  { module: "invoices", action: "view", code: "invoices.view", description: "View GST invoices" },
  { module: "invoices", action: "create", code: "invoices.create", description: "Create and edit draft invoices" },
  { module: "invoices", action: "issue", code: "invoices.issue", description: "Issue GST invoices" },
  { module: "invoices", action: "void", code: "invoices.void", description: "Void eligible invoices" },
  { module: "invoices", action: "manage", code: "invoices.manage", description: "Full invoice lifecycle management" },
  { module: "billing", action: "reports", code: "billing.reports", description: "View financial dashboard and billing/GST reports" },
  { module: "attendance", action: "view", code: "attendance.view", description: "View attendance logs" },
  { module: "attendance", action: "checkin", code: "attendance.checkin", description: "Check in members" },
  { module: "attendance", action: "checkout", code: "attendance.checkout", description: "Check out members" },
  { module: "attendance", action: "manual", code: "attendance.manual", description: "Perform manual staff check-in" },
  { module: "attendance", action: "edit", code: "attendance.edit", description: "Correct/edit attendance timestamps & notes" },
  { module: "attendance", action: "cancel", code: "attendance.cancel", description: "Cancel an erroneous attendance session" },
  { module: "attendance", action: "analytics", code: "attendance.analytics", description: "View attendance dashboard & low-attendance intelligence" },
  { module: "attendance", action: "qr_manage", code: "attendance.qr.manage", description: "Generate, regenerate, and revoke member QR credentials" },
  { module: "leads", action: "view", code: "leads.view", description: "View CRM leads" },
  { module: "leads", action: "create", code: "leads.create", description: "Create new CRM leads" },
  { module: "leads", action: "update", code: "leads.update", description: "Update CRM leads & statuses" },
  { module: "leads", action: "archive", code: "leads.archive", description: "Archive or soft-delete CRM leads" },
  { module: "leads", action: "assign", code: "leads.assign", description: "Assign and reassign leads to staff" },
  { module: "leads", action: "convert", code: "leads.convert", description: "Convert qualified leads to gym members" },
  { module: "leads", action: "import", code: "leads.import", description: "Import leads via CSV" },
  { module: "leads", action: "export", code: "leads.export", description: "Export leads to CSV" },
  { module: "leads", action: "manage", code: "leads.manage", description: "Full lead pipeline management" },
  { module: "followups", action: "view", code: "followups.view", description: "View lead follow-ups" },
  { module: "followups", action: "create", code: "followups.create", description: "Schedule lead follow-ups" },
  { module: "followups", action: "manage", code: "followups.manage", description: "Update, complete, or cancel follow-ups" },
  { module: "trials", action: "manage", code: "trials.manage", description: "Schedule, complete, and cancel trial sessions" },
  { module: "crm", action: "analytics", code: "crm.analytics", description: "View CRM dashboard and conversion analytics" },
  { module: "classes", action: "view", code: "classes.view", description: "View class timetable and bookings" },
  { module: "classes", action: "create", code: "classes.create", description: "Create classes & sessions" },
  { module: "classes", action: "manage", code: "classes.manage", description: "Manage classes, sessions, bookings & waitlists" },
  { module: "classes", action: "book", code: "classes.book", description: "Book and cancel member class bookings" },
  { module: "classes", action: "attendance", code: "classes.attendance", description: "Mark group class check-in and absence attendance" },
  { module: "staff", action: "view", code: "staff.view", description: "View staff & trainers" },
  { module: "staff", action: "create", code: "staff.create", description: "Create staff profiles" },
  { module: "staff", action: "update", code: "staff.update", description: "Update staff profiles & activate" },
  { module: "staff", action: "deactivate", code: "staff.deactivate", description: "Deactivate staff profiles" },
  { module: "staff", action: "salary_view", code: "staff.salary.view", description: "View & manage restricted staff salary details" },
  { module: "staff", action: "manage", code: "staff.manage", description: "Manage staff, shifts & payroll" },
  { module: "trainers", action: "manage", code: "trainers.manage", description: "Create and update trainer profiles" },
  { module: "trainers", action: "assign", code: "trainers.assign", description: "Assign and remove members for trainers" },
  { module: "trainers", action: "schedule", code: "trainers.schedule", description: "Manage trainer availability & schedules" },
  { module: "workouts", action: "view", code: "workouts.view", description: "View workout plans & exercise library" },
  { module: "workouts", action: "create", code: "workouts.create", description: "Create & update workout plans and exercises" },
  { module: "workouts", action: "assign", code: "workouts.assign", description: "Assign workout plans to members" },
  { module: "workouts", action: "progress", code: "workouts.progress", description: "Record member workout progress" },
  { module: "dietplans", action: "view", code: "dietplans.view", description: "View diet plans" },
  { module: "dietplans", action: "manage", code: "dietplans.manage", description: "Create, update & assign diet plans" },
  { module: "assessments", action: "view", code: "assessments.view", description: "View member fitness assessments" },
  { module: "assessments", action: "create", code: "assessments.create", description: "Create & update fitness assessments" },
  { module: "fitness", action: "view", code: "fitness.view", description: "View workout & diet plans" },
  { module: "fitness", action: "manage", code: "fitness.manage", description: "Assign workouts, diets & assessments" },
  { module: "analytics", action: "view", code: "analytics.view", description: "View revenue, retention & AI analytics" },
  { module: "ai", action: "chat", code: "ai.chat", description: "Converse with the AI gym business assistant" },
  { module: "ai", action: "insights_view", code: "ai.insights.view", description: "View churn, renewal, lead, attendance & business health AI insights" },
  { module: "ai", action: "forecasts_view", code: "ai.forecasts.view", description: "View AI revenue forecasts and branch revenue projections" },
  { module: "ai", action: "recommendations_view", code: "ai.recommendations.view", description: "View prioritized AI business recommendations" },
  { module: "ai", action: "recommendations_manage", code: "ai.recommendations.manage", description: "Complete, dismiss, or refresh AI recommendations and scheduled insights" },
  { module: "expenses", action: "manage", code: "expenses.manage", description: "Manage gym expenses" },
  { module: "inventory", action: "manage", code: "inventory.manage", description: "Manage inventory & equipment" },
  { module: "whatsapp", action: "view", code: "whatsapp.view", description: "View WhatsApp connection status, templates, and messages" },
  { module: "whatsapp", action: "connect", code: "whatsapp.connect", description: "Connect and test organization WhatsApp Business account" },
  { module: "whatsapp", action: "disconnect", code: "whatsapp.disconnect", description: "Disconnect organization WhatsApp Business account" },
  { module: "whatsapp", action: "send", code: "whatsapp.send", description: "Send WhatsApp messages and manage opt-in/opt-out consent" },
  { module: "whatsapp", action: "templates_manage", code: "whatsapp.templates.manage", description: "Create, update, and sync WhatsApp templates" },
  { module: "whatsapp", action: "manage", code: "whatsapp.manage", description: "Manage campaigns & WhatsApp templates" },
  { module: "automations", action: "view", code: "automations.view", description: "View WhatsApp & workflow automations and dashboard" },
  { module: "automations", action: "create", code: "automations.create", description: "Create automation rules" },
  { module: "automations", action: "update", code: "automations.update", description: "Update automation rules" },
  { module: "automations", action: "delete", code: "automations.delete", description: "Delete automation rules" },
  { module: "automations", action: "activate", code: "automations.activate", description: "Activate or pause automation rules" },
  { module: "automations", action: "logs_view", code: "automations.logs.view", description: "View automation execution logs" },
  { module: "settings", action: "manage", code: "settings.manage", description: "Manage organization & integration settings" },
];

const ALL_CODES = ALL_PERMISSIONS.map((p) => p.code);

export const ROLE_DEFINITIONS: Array<{
  slug: SystemRoleSlug;
  name: string;
  description: string;
  permissions: string[];
}> = [
  {
    slug: "SUPER_ADMIN",
    name: "Super Admin",
    description: "Platform-level full control across organization resources",
    permissions: ALL_CODES,
  },
  {
    slug: "GYM_OWNER",
    name: "Gym Owner",
    description: "Full owner control across all branches, finance, users, and settings",
    permissions: ALL_CODES,
  },
  {
    slug: "GYM_ADMIN",
    name: "Gym Admin",
    description: "Administrative operations across assigned/all branches except owner billing overrides",
    permissions: ALL_CODES.filter(
      (c) =>
        c !== "roles.manage" &&
        c !== "organizations.manage" &&
        !c.startsWith("users.")
    ),
  },
  {
    slug: "BRANCH_MANAGER",
    name: "Branch Manager",
    description: "Full operational control for assigned branch(es)",
    permissions: [
      "organizations.view",
      "branches.view",
      "members.view",
      "members.create",
      "members.edit",
      "members.delete",
      "members.view_sensitive",
      "memberships.view",
      "memberships.create",
      "memberships.edit",
      "memberships.renew",
      "memberships.freeze",
      "memberships.transfer",
      "memberships.manage",
      "payments.view",
      "payments.create",
      "payments.manage",
      "invoices.view",
      "invoices.create",
      "invoices.issue",
      "invoices.manage",
      "billing.reports",
      "attendance.view",
      "attendance.checkin",
      "attendance.checkout",
      "attendance.manual",
      "attendance.edit",
      "attendance.cancel",
      "attendance.analytics",
      "attendance.qr.manage",
      "leads.view",
      "leads.create",
      "leads.update",
      "leads.archive",
      "leads.assign",
      "leads.convert",
      "leads.import",
      "leads.export",
      "leads.manage",
      "followups.view",
      "followups.create",
      "followups.manage",
      "trials.manage",
      "crm.analytics",
      "classes.view",
      "classes.create",
      "classes.manage",
      "classes.book",
      "classes.attendance",
      "staff.view",
      "staff.create",
      "staff.update",
      "staff.deactivate",
      "staff.salary.view",
      "trainers.manage",
      "trainers.assign",
      "trainers.schedule",
      "workouts.view",
      "workouts.create",
      "workouts.assign",
      "workouts.progress",
      "dietplans.view",
      "dietplans.manage",
      "assessments.view",
      "assessments.create",
      "fitness.view",
      "fitness.manage",
      "analytics.view",
      "ai.chat",
      "ai.insights.view",
      "ai.forecasts.view",
      "ai.recommendations.view",
      "ai.recommendations.manage",
      "expenses.manage",
      "inventory.manage",
      "whatsapp.view",
      "whatsapp.connect",
      "whatsapp.disconnect",
      "whatsapp.send",
      "whatsapp.templates.manage",
      "whatsapp.manage",
      "automations.view",
      "automations.create",
      "automations.update",
      "automations.delete",
      "automations.activate",
      "automations.logs.view",
    ],
  },
  {
    slug: "TRAINER",
    name: "Trainer",
    description: "Member fitness programming, classes, and assigned client attendance",
    permissions: [
      "branches.view",
      "members.view",
      "attendance.view",
      "followups.view",
      "trials.manage",
      "classes.view",
      "classes.manage",
      "classes.attendance",
      "trainers.schedule",
      "workouts.view",
      "workouts.create",
      "workouts.assign",
      "workouts.progress",
      "dietplans.view",
      "dietplans.manage",
      "assessments.view",
      "assessments.create",
      "fitness.view",
      "fitness.manage",
    ],
  },
  {
    slug: "RECEPTIONIST",
    name: "Receptionist",
    description: "Front-desk member check-in, lead capture, class bookings, and fee collection",
    permissions: [
      "branches.view",
      "members.view",
      "members.create",
      "members.edit",
      "memberships.view",
      "memberships.create",
      "memberships.renew",
      "payments.view",
      "payments.create",
      "invoices.view",
      "invoices.create",
      "invoices.issue",
      "attendance.view",
      "attendance.checkin",
      "attendance.checkout",
      "attendance.manual",
      "attendance.qr.manage",
      "leads.view",
      "leads.create",
      "leads.update",
      "leads.convert",
      "leads.manage",
      "followups.view",
      "followups.create",
      "followups.manage",
      "trials.manage",
      "classes.view",
      "classes.manage",
      "classes.book",
      "classes.attendance",
      "staff.view",
      "trainers.assign",
      "workouts.view",
      "dietplans.view",
      "whatsapp.view",
      "whatsapp.send",
      "automations.view",
    ],
  },
  {
    slug: "ACCOUNTANT",
    name: "Accountant",
    description: "Financial ledgers, invoices, refunds, expenses, payroll & revenue analytics",
    permissions: [
      "organizations.view",
      "branches.view",
      "payments.view",
      "payments.create",
      "payments.refund",
      "payments.manage",
      "invoices.view",
      "invoices.create",
      "invoices.issue",
      "invoices.void",
      "invoices.manage",
      "billing.reports",
      "expenses.manage",
      "inventory.manage",
      "analytics.view",
      "ai.forecasts.view",
      "staff.view",
      "staff.salary.view",
    ],
  },
];

export async function provisionOrganizationRbac(
  tx: Prisma.TransactionClient,
  organizationId: string
) {
  const existingPerms = await tx.permission.findMany({
    where: { code: { in: ALL_PERMISSIONS.map((p) => p.code) } },
    select: { id: true, code: true },
  });

  let permissionRecords = existingPerms;
  if (existingPerms.length < ALL_PERMISSIONS.length) {
    const existingCodes = new Set(existingPerms.map((p) => p.code));
    const missing = ALL_PERMISSIONS.filter((p) => !existingCodes.has(p.code));
    if (missing.length > 0) {
      await tx.permission.createMany({
        data: missing.map((perm) => ({
          module: perm.module,
          action: perm.action,
          code: perm.code,
          description: perm.description,
        })),
        skipDuplicates: true,
      });
      permissionRecords = await tx.permission.findMany({
        where: { code: { in: ALL_PERMISSIONS.map((p) => p.code) } },
        select: { id: true, code: true },
      });
    }
  }

  const permByCode = new Map(permissionRecords.map((p) => [p.code, p.id]));

  await tx.role.createMany({
    data: ROLE_DEFINITIONS.map((def) => ({
      organizationId,
      slug: def.slug,
      name: def.name,
      description: def.description,
      isSystem: true,
    })),
    skipDuplicates: true,
  });

  const orgRoles = await tx.role.findMany({
    where: { organizationId },
    select: { id: true, slug: true },
  });
  const createdRoles = new Map<SystemRoleSlug, string>();
  const roleIdBySlug = new Map<string, string>();
  for (const r of orgRoles) {
    roleIdBySlug.set(r.slug, r.id);
    if (r.slug in SYSTEM_ROLE_SLUGS) {
      createdRoles.set(r.slug as SystemRoleSlug, r.id);
    }
  }

  const allRolePermRows: Array<{ roleId: string; permissionId: string }> = [];
  for (const def of ROLE_DEFINITIONS) {
    const roleId = roleIdBySlug.get(def.slug);
    if (!roleId) continue;
    for (const code of def.permissions) {
      const permissionId = permByCode.get(code);
      if (permissionId) {
        allRolePermRows.push({ roleId, permissionId });
      }
    }
  }

  if (allRolePermRows.length > 0) {
    await tx.rolePermission.createMany({
      data: allRolePermRows,
      skipDuplicates: true,
    });
  }

  return createdRoles;
}

export function getHighestRoleRank(roleSlugs: string[]): number {
  return roleSlugs.reduce((max, slug) => Math.max(max, ROLE_RANK[slug] ?? 0), 0);
}
