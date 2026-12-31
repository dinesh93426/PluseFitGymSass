import {
  AutomationAudience,
  AutomationExecutionStatus,
  AutomationStatus,
  AutomationTriggerEvent,
  Prisma,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { env } from "../../config/env";
import {
  cancelBackgroundJob,
  enqueueBackgroundJob,
  markJobCompleted,
  markJobFailedOrRetry,
  markJobProcessing,
  QUEUE_NAMES,
} from "../../jobs/queue.manager";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { getZonedDateParts, zonedStartOfDayUtc } from "../memberships/membership.utils";
import { seedDefaultWhatsAppTemplatesForOrg } from "../whatsapp/whatsapp.defaults";
import {
  processWhatsAppDeliveryJob,
  queueWhatsAppMessage,
  syncWhatsAppTemplatesFromProvider,
} from "../whatsapp/whatsapp.service";
import {
  AutomationConditions,
  AutomationDashboardQuery,
  CreateAutomationInput,
  ListAutomationsQuery,
  RunSweepInput,
  UpdateAutomationInput,
} from "./automations.validation";

function systemAutomationCaller(organizationId: string, branchId?: string | null): AuthenticatedContext {
  return {
    userId: "00000000-0000-0000-0000-000000000000",
    organizationId,
    fullName: "PulseFit Automation",
    branchIds: branchId ? [branchId] : [],
    allBranchesAccess: true,
    roles: ["GYM_OWNER"],
    permissions: ["whatsapp.send", "automations.activate"],
    email: "automation@pulsefit.internal",
  };
}

function getDefaultOffsetDaysForTrigger(trigger: AutomationTriggerEvent): number | null {
  switch (trigger) {
    case "MEMBERSHIP_EXPIRING":
      return 7;
    case "PAYMENT_OVERDUE":
      return 2;
    case "MEMBER_INACTIVE":
      return 14;
    default:
      return null;
  }
}

async function getAuthorizedAutomationOrThrow(caller: AuthenticatedContext, automationId: string) {
  const automation = await prisma.automation.findFirst({
    where: {
      id: automationId,
      organizationId: caller.organizationId,
      deletedAt: null,
    },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      template: {
        select: {
          id: true,
          name: true,
          displayName: true,
          category: true,
          approvalStatus: true,
          language: true,
          bodyText: true,
        },
      },
    },
  });
  if (!automation) throw new AppError("Automation not found", 404);
  if (
    automation.branchId &&
    !caller.allBranchesAccess &&
    !caller.branchIds.includes(automation.branchId)
  ) {
    throw new AppError("Forbidden: automation belongs to an unassigned branch", 403);
  }
  return automation;
}

// -----------------------------------------------------------------------------
// AUTOMATION RULE CRUD
// -----------------------------------------------------------------------------

export async function createAutomation(
  caller: AuthenticatedContext,
  input: CreateAutomationInput,
  ipAddress?: string
) {
  if (input.branchId) {
    if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
      throw new AppError("Forbidden: you do not have access to this branch", 403);
    }
    const branch = await prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new AppError("Branch not found in your organization", 404);
  }

  if (input.templateId) {
    const template = await prisma.whatsAppTemplate.findFirst({
      where: { id: input.templateId, organizationId: caller.organizationId },
      select: { id: true, name: true, approvalStatus: true, category: true },
    });
    if (!template) throw new AppError("WhatsApp template not found in your organization", 404);
    if (input.activateImmediately && template.approvalStatus !== "APPROVED") {
      throw new AppError(
        `Cannot activate automation immediately with unapproved template (${template.approvalStatus})`,
        400
      );
    }
  } else if (input.activateImmediately) {
    throw new AppError("An approved WhatsApp template is required before activating an automation", 400);
  }

  const created = await prisma.automation.create({
    data: {
      organizationId: caller.organizationId,
      branchId: input.branchId ?? null,
      templateId: input.templateId ?? null,
      name: input.name,
      description: input.description ?? null,
      triggerEvent: input.triggerEvent,
      targetAudience: input.targetAudience,
      delayMinutes: input.delayMinutes,
      triggerOffsetDays:
        input.triggerOffsetDays !== undefined
          ? input.triggerOffsetDays
          : getDefaultOffsetDaysForTrigger(input.triggerEvent),
      conditionsJson: (input.conditionsJson ?? { requireApprovedTemplate: true }) as Prisma.InputJsonValue,
      status: input.activateImmediately ? AutomationStatus.ACTIVE : AutomationStatus.DRAFT,
      createdByUserId: caller.userId,
    },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      template: {
        select: { id: true, name: true, displayName: true, category: true, approvalStatus: true },
      },
    },
  });

  await prisma.automationLog.create({
    data: {
      organizationId: caller.organizationId,
      automationId: created.id,
      level: "INFO",
      event: "AUTOMATION_CREATED",
      message: `Automation "${created.name}" created (${created.triggerEvent}, ${created.status})`,
      metadataJson: { createdByUserId: caller.userId },
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "AUTOMATION_CREATED",
    targetType: "Automation",
    targetId: created.id,
    metadata: { name: created.name, triggerEvent: created.triggerEvent, status: created.status },
    ipAddress,
  });

  return created;
}

export async function listAutomations(caller: AuthenticatedContext, query: ListAutomationsQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const where: Prisma.AutomationWhereInput = {
    organizationId: caller.organizationId,
    deletedAt: null,
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { OR: [{ branchId: { in: caller.branchIds } }, { branchId: null }] }),
    ...(query.triggerEvent ? { triggerEvent: query.triggerEvent } : {}),
    ...(query.status ? { status: query.status } : {}),
  };

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.automation.count({ where }),
    prisma.automation.findMany({
      where,
      include: {
        branch: { select: { id: true, code: true, name: true } },
        template: {
          select: { id: true, name: true, displayName: true, category: true, approvalStatus: true },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

export async function getAutomationById(caller: AuthenticatedContext, automationId: string) {
  return getAuthorizedAutomationOrThrow(caller, automationId);
}

export async function updateAutomation(
  caller: AuthenticatedContext,
  automationId: string,
  input: UpdateAutomationInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedAutomationOrThrow(caller, automationId);

  if (input.branchId) {
    if (!caller.allBranchesAccess && !caller.branchIds.includes(input.branchId)) {
      throw new AppError("Forbidden: you do not have access to target branch", 403);
    }
    const branch = await prisma.branch.findFirst({
      where: { id: input.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new AppError("Target branch not found in your organization", 404);
  }

  if (input.templateId) {
    const tpl = await prisma.whatsAppTemplate.findFirst({
      where: { id: input.templateId, organizationId: caller.organizationId },
      select: { id: true, approvalStatus: true },
    });
    if (!tpl) throw new AppError("WhatsApp template not found in your organization", 404);
    if (existing.status === "ACTIVE" && tpl.approvalStatus !== "APPROVED") {
      throw new AppError("Active automations require an APPROVED Meta WhatsApp template", 400);
    }
  }

  const updated = await prisma.automation.update({
    where: { id: existing.id },
    data: {
      ...(input.branchId !== undefined ? { branchId: input.branchId } : {}),
      ...(input.templateId !== undefined ? { templateId: input.templateId } : {}),
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.description !== undefined ? { description: input.description } : {}),
      ...(input.triggerEvent !== undefined ? { triggerEvent: input.triggerEvent } : {}),
      ...(input.targetAudience !== undefined ? { targetAudience: input.targetAudience } : {}),
      ...(input.delayMinutes !== undefined ? { delayMinutes: input.delayMinutes } : {}),
      ...(input.triggerOffsetDays !== undefined ? { triggerOffsetDays: input.triggerOffsetDays } : {}),
      ...(input.conditionsJson !== undefined
        ? { conditionsJson: input.conditionsJson as Prisma.InputJsonValue }
        : {}),
    },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      template: {
        select: { id: true, name: true, displayName: true, category: true, approvalStatus: true },
      },
    },
  });

  await prisma.automationLog.create({
    data: {
      organizationId: caller.organizationId,
      automationId: updated.id,
      level: "INFO",
      event: "AUTOMATION_UPDATED",
      message: `Automation "${updated.name}" updated`,
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "AUTOMATION_UPDATED",
    targetType: "Automation",
    targetId: updated.id,
    ipAddress,
  });

  return updated;
}

export async function activateAutomation(
  caller: AuthenticatedContext,
  automationId: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedAutomationOrThrow(caller, automationId);
  if (!existing.template) {
    throw new AppError("Assign a WhatsApp template before activating this automation", 400);
  }
  const conditions = (existing.conditionsJson as AutomationConditions | null) ?? {
    requireApprovedTemplate: true,
  };
  if (conditions.requireApprovedTemplate !== false && existing.template.approvalStatus !== "APPROVED") {
    throw new AppError(
      `Cannot activate automation: assigned template "${existing.template.name}" is ${existing.template.approvalStatus}`,
      400
    );
  }

  const updated = await prisma.automation.update({
    where: { id: existing.id },
    data: { status: AutomationStatus.ACTIVE },
    include: {
      branch: { select: { id: true, code: true, name: true } },
      template: {
        select: { id: true, name: true, displayName: true, category: true, approvalStatus: true },
      },
    },
  });

  await prisma.automationLog.create({
    data: {
      organizationId: caller.organizationId,
      automationId: updated.id,
      level: "INFO",
      event: "AUTOMATION_ACTIVATED",
      message: `Automation "${updated.name}" activated`,
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "AUTOMATION_ACTIVATED",
    targetType: "Automation",
    targetId: updated.id,
    ipAddress,
  });

  return updated;
}

export async function pauseAutomation(
  caller: AuthenticatedContext,
  automationId: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedAutomationOrThrow(caller, automationId);
  const updated = await prisma.automation.update({
    where: { id: existing.id },
    data: { status: AutomationStatus.PAUSED },
  });

  await prisma.automationLog.create({
    data: {
      organizationId: caller.organizationId,
      automationId: updated.id,
      level: "INFO",
      event: "AUTOMATION_PAUSED",
      message: `Automation "${updated.name}" paused`,
    },
  });

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "AUTOMATION_PAUSED",
    targetType: "Automation",
    targetId: updated.id,
    ipAddress,
  });

  return updated;
}

export async function deleteAutomation(
  caller: AuthenticatedContext,
  automationId: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedAutomationOrThrow(caller, automationId);
  const now = new Date();

  const deleted = await prisma.automation.update({
    where: { id: existing.id },
    data: {
      status: AutomationStatus.ARCHIVED,
      deletedAt: now,
    },
  });

  // Cancel any pending future executions & queued background jobs
  const pendingExecs = await prisma.automationExecution.findMany({
    where: {
      organizationId: caller.organizationId,
      automationId: existing.id,
      status: { in: ["PENDING", "SCHEDULED"] },
    },
    select: { id: true },
  });

  if (pendingExecs.length > 0) {
    const execIds = pendingExecs.map((e) => e.id);
    const linkedNotifications = await prisma.scheduledNotification.findMany({
      where: {
        organizationId: caller.organizationId,
        automationExecutionId: { in: execIds },
        status: "PENDING",
      },
      select: { id: true, jobRecordId: true },
    });

    for (const notif of linkedNotifications) {
      if (notif.jobRecordId) {
        await cancelBackgroundJob(notif.jobRecordId);
      }
    }

    await prisma.scheduledNotification.updateMany({
      where: { id: { in: linkedNotifications.map((n) => n.id) } },
      data: { status: "CANCELLED", cancelledAt: now },
    });

    await prisma.automationExecution.updateMany({
      where: { id: { in: execIds } },
      data: { status: AutomationExecutionStatus.CANCELLED, skipReason: "AUTOMATION_DELETED" },
    });
  }

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "AUTOMATION_DELETED",
    targetType: "Automation",
    targetId: deleted.id,
    ipAddress,
  });

  return deleted;
}

export async function getAutomationLogs(
  caller: AuthenticatedContext,
  automationId: string,
  page = 1,
  limit = 30
) {
  await getAuthorizedAutomationOrThrow(caller, automationId);
  const skip = (page - 1) * limit;
  const where = { organizationId: caller.organizationId, automationId };

  const [total, items] = await Promise.all([
    prisma.automationLog.count({ where }),
    prisma.automationLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
  ]);

  return {
    items,
    pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
  };
}

// -----------------------------------------------------------------------------
// EVENT DISPATCHER & EXECUTION PROCESSOR
// -----------------------------------------------------------------------------

export interface TriggerAutomationEventInput {
  organizationId: string;
  branchId?: string | null;
  ruleId?: string;
  triggerEvent: AutomationTriggerEvent;
  memberId?: string | null;
  leadId?: string | null;
  membershipId?: string | null;
  paymentId?: string | null;
  followUpId?: string | null;
  trialId?: string | null;
  dedupKeySuffix?: string;
  metadata?: Record<string, unknown>;
}

export async function triggerAutomationEvent(input: TriggerAutomationEventInput) {
  const rules = await prisma.automation.findMany({
    where: {
      organizationId: input.organizationId,
      ...(input.ruleId ? { id: input.ruleId } : {}),
      triggerEvent: input.triggerEvent,
      status: AutomationStatus.ACTIVE,
      deletedAt: null,
      OR: [
        { branchId: null },
        ...(input.branchId ? [{ branchId: input.branchId }] : []),
      ],
    },
    include: {
      template: true,
    },
  });

  if (rules.length === 0) return { queuedExecutions: 0, executions: [] };

  const executions = [];
  for (const rule of rules) {
    // Validate audience & lead conditions up front
    if (rule.targetAudience === AutomationAudience.MEMBERS && !input.memberId) continue;
    if (rule.targetAudience === AutomationAudience.LEADS && !input.leadId) continue;

    const suffix =
      input.dedupKeySuffix ??
      input.membershipId ??
      input.paymentId ??
      input.trialId ??
      input.followUpId ??
      input.leadId ??
      input.memberId ??
      new Date().toISOString().slice(0, 10);
    const dedupKey = `${rule.id}:${input.triggerEvent}:${suffix}`;

    const existing = await prisma.automationExecution.findUnique({
      where: {
        organizationId_dedupKey: {
          organizationId: input.organizationId,
          dedupKey,
        },
      },
    });
    if (existing) continue;

    const delayMs = Math.max(0, rule.delayMinutes * 60 * 1000);
    const scheduledFor = new Date(Date.now() + delayMs);

    let execution;
    try {
      execution = await prisma.automationExecution.create({
        data: {
          organizationId: input.organizationId,
          branchId: input.branchId ?? rule.branchId ?? null,
          automationId: rule.id,
          memberId: input.memberId ?? null,
          leadId: input.leadId ?? null,
          membershipId: input.membershipId ?? null,
          paymentId: input.paymentId ?? null,
          followUpId: input.followUpId ?? null,
          trialId: input.trialId ?? null,
          dedupKey,
          status: delayMs > 0 ? AutomationExecutionStatus.SCHEDULED : AutomationExecutionStatus.PENDING,
          scheduledFor,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        continue;
      }
      throw err;
    }

    const job = await enqueueBackgroundJob({
      queueName: QUEUE_NAMES.AUTOMATION_EXECUTION,
      jobName: `automation-${input.triggerEvent.toLowerCase()}`,
      organizationId: input.organizationId,
      dedupKey: `exec:${execution.id}`,
      payload: {
        organizationId: input.organizationId,
        executionId: execution.id,
        metadata: input.metadata ?? {},
      },
      delayMs,
      maxAttempts: 4,
      backoffDelayMs: 60000,
    });

    await prisma.scheduledNotification.create({
      data: {
        organizationId: input.organizationId,
        branchId: execution.branchId,
        memberId: execution.memberId,
        leadId: execution.leadId,
        automationExecutionId: execution.id,
        channel: "WHATSAPP",
        title: rule.name,
        payloadJson: (input.metadata ?? {}) as Prisma.InputJsonValue,
        scheduledFor,
        status: "PENDING",
        jobRecordId: job.jobRecordId,
      },
    });

    await prisma.automationLog.create({
      data: {
        organizationId: input.organizationId,
        automationId: rule.id,
        executionId: execution.id,
        level: "INFO",
        event: "EXECUTION_QUEUED",
        message: `Queued "${rule.name}" (${delayMs > 0 ? `delayed ${rule.delayMinutes}m` : "immediate"})`,
        metadataJson: { jobRecordId: job.jobRecordId, dedupKey },
      },
    });

    if (
      delayMs === 0 &&
      process.env.DEDICATED_WORKER_ACTIVE !== "true" &&
      env.NODE_ENV !== "test"
    ) {
      void processAutomationExecutionJob(execution.id, job.jobRecordId, {
        deliverImmediately: true,
      }).catch(() => undefined);
    }

    executions.push({ execution, job });
  }

  return { queuedExecutions: executions.length, executions };
}

/**
 * Safe non-blocking hook called by Members, Payments, Attendance & CRM mutations.
 * Never throws back to the core transaction path if Redis is offline.
 */
export async function safeEmitAutomationEvent(input: TriggerAutomationEventInput): Promise<void> {
  try {
    await triggerAutomationEvent(input);
  } catch (err) {
    console.warn(
      "[AUTOMATION_HOOK_WARN]",
      input.triggerEvent,
      err instanceof Error ? err.message : "Failed to enqueue automation event"
    );
  }
}

function formatZonedYmd(date: Date, timeZone = "Asia/Kolkata"): string {
  const parts = getZonedDateParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}

async function resolveTemplateParametersForExecution(params: {
  orgName: string;
  timeZone?: string | null;
  templateKey?: string | null;
  execution: {
    memberId: string | null;
    leadId: string | null;
    membershipId: string | null;
    paymentId: string | null;
    trialId: string | null;
  };
  member?: { fullName: string } | null;
  lead?: { fullName: string } | null;
  membership?: { endDate: Date; membershipPlan?: { name: string } | null } | null;
  payment?: { amountInr: Prisma.Decimal; paidAt: Date; receiptNo: string | null } | null;
  trial?: { startTime: Date } | null;
}): Promise<string[]> {
  const tz = params.timeZone || "Asia/Kolkata";
  const expiryStr = params.membership?.endDate ? formatZonedYmd(params.membership.endDate, tz) : "";
  const todayStr = formatZonedYmd(new Date(), tz);
  const planName = params.membership?.membershipPlan?.name ?? "Gym Membership";

  switch (params.templateKey) {
    case "WELCOME_MEMBER":
      return [params.orgName, params.member?.fullName ?? "Member", planName, expiryStr || "Active"];
    case "RENEWAL_REMINDER":
    case "RENEWAL_REMINDER_7D":
    case "RENEWAL_REMINDER_3D":
    case "MEMBERSHIP_EXPIRING_NOTICE":
    case "MEMBERSHIP_EXPIRED_NOTICE":
    case "POST_EXPIRY_FOLLOWUP_3D":
      return [params.member?.fullName ?? "Member", planName, params.orgName, expiryStr];
    case "PAYMENT_REMINDER":
      return [
        params.member?.fullName ?? "Member",
        String(params.payment?.amountInr ?? "Pending"),
        planName,
        params.orgName,
        todayStr,
      ];
    case "PAYMENT_CONFIRMATION":
      return [
        params.member?.fullName ?? "Member",
        String(params.payment?.amountInr ?? "0"),
        params.payment?.paidAt ? formatZonedYmd(params.payment.paidAt, tz) : todayStr,
        params.orgName,
        params.payment?.receiptNo ?? "CONFIRMED",
      ];
    case "BIRTHDAY_GREETING":
      return [params.member?.fullName ?? "Member", params.orgName];
    case "TRIAL_BOOKING_CONFIRMATION":
      return [
        params.lead?.fullName ?? "Guest",
        params.orgName,
        params.trial?.startTime ? formatZonedYmd(params.trial.startTime, tz) : "",
        params.trial?.startTime.toISOString().slice(11, 16) ?? "",
      ];
    case "TRIAL_REMINDER":
      return [
        params.lead?.fullName ?? "Guest",
        params.orgName,
        params.trial?.startTime.toISOString().slice(11, 16) ?? "",
      ];
    case "LEAD_FOLLOW_UP":
      return [params.lead?.fullName ?? "Guest", params.orgName];
    default:
      return [params.member?.fullName ?? params.lead?.fullName ?? "Valued Guest", params.orgName];
  }
}

export async function processAutomationExecutionJob(
  executionId: string,
  jobRecordId?: string,
  options?: { deliverImmediately?: boolean }
) {
  if (jobRecordId) {
    await markJobProcessing(jobRecordId).catch(() => undefined);
  }

  const execution = await prisma.automationExecution.findUnique({
    where: { id: executionId },
    include: {
      automation: { include: { template: true } },
      organization: { select: { id: true, name: true, timezone: true } },
      member: { select: { id: true, fullName: true, phone: true, branchId: true, status: true, deletedAt: true } },
      lead: { select: { id: true, fullName: true, phone: true, branchId: true, stage: true, isArchived: true, deletedAt: true } },
    },
  });

  if (!execution) {
    if (jobRecordId) await markJobCompleted(jobRecordId, { skipped: "EXECUTION_NOT_FOUND" });
    return { status: "SKIPPED", reason: "EXECUTION_NOT_FOUND" };
  }

  if (execution.status === "COMPLETED" || execution.status === "CANCELLED" || execution.status === "SKIPPED") {
    if (jobRecordId) await markJobCompleted(jobRecordId, { alreadyFinal: execution.status });
    return { status: execution.status };
  }

  const markSkipped = async (reason: string) => {
    await prisma.automationExecution.update({
      where: { id: execution.id },
      data: { status: AutomationExecutionStatus.SKIPPED, skipReason: reason, executedAt: new Date() },
    });
    await prisma.scheduledNotification.updateMany({
      where: { automationExecutionId: execution.id, status: "PENDING" },
      data: { status: "CANCELLED", cancelledAt: new Date() },
    });
    await prisma.automationLog.create({
      data: {
        organizationId: execution.organizationId,
        automationId: execution.automationId,
        executionId: execution.id,
        level: "WARN",
        event: "EXECUTION_SKIPPED",
        message: `Execution skipped: ${reason}`,
      },
    });
    if (jobRecordId) await markJobCompleted(jobRecordId, { status: "SKIPPED", reason });
    return { status: "SKIPPED", reason };
  };

  if (execution.automation.status !== "ACTIVE" || execution.automation.deletedAt) {
    return markSkipped("AUTOMATION_INACTIVE_OR_DELETED");
  }

  if (!execution.automation.template) {
    return markSkipped("NO_TEMPLATE_ASSIGNED");
  }

  // Lead eligibility check: never message converted/lost/archived leads
  if (execution.lead) {
    if (
      execution.lead.deletedAt ||
      execution.lead.isArchived ||
      execution.lead.stage === "CONVERTED" ||
      execution.lead.stage === "LOST"
    ) {
      return markSkipped("LEAD_CONVERTED_LOST_OR_ARCHIVED");
    }
  }

  if (execution.member && (execution.member.deletedAt || execution.member.status === "ARCHIVED")) {
    return markSkipped("MEMBER_ARCHIVED");
  }

  const [membership, payment, trial] = await Promise.all([
    execution.membershipId
      ? prisma.membership.findUnique({
          where: { id: execution.membershipId },
          include: {
            membershipPlan: { select: { name: true } },
            renewedTo: { select: { id: true } },
          },
        })
      : null,
    execution.paymentId
      ? prisma.payment.findUnique({
          where: { id: execution.paymentId },
          select: { amountInr: true, paidAt: true, receiptNo: true },
        })
      : null,
    execution.trialId
      ? prisma.leadTrial.findUnique({
          where: { id: execution.trialId },
          select: { startTime: true, status: true },
        })
      : null,
  ]);

  if (execution.trialId && trial && (trial.status === "CANCELLED" || trial.status === "COMPLETED")) {
    return markSkipped("TRIAL_NO_LONGER_ACTIVE");
  }

  if (
    membership &&
    (execution.automation.triggerEvent === "MEMBERSHIP_EXPIRING" ||
      execution.automation.triggerEvent === "MEMBERSHIP_EXPIRED") &&
    membership.renewedTo.length > 0
  ) {
    return markSkipped("MEMBERSHIP_ALREADY_RENEWED");
  }

  await prisma.automationExecution.update({
    where: { id: execution.id },
    data: { status: AutomationExecutionStatus.PROCESSING },
  });

  try {
    const caller = systemAutomationCaller(execution.organizationId, execution.branchId);
    const paramsArr = await resolveTemplateParametersForExecution({
      orgName: execution.organization.name,
      timeZone: execution.organization.timezone,
      templateKey: execution.automation.template.templateKey,
      execution,
      member: execution.member,
      lead: execution.lead,
      membership,
      payment,
      trial,
    });

    const queued = await queueWhatsAppMessage(
      caller,
      {
        branchId: execution.branchId ?? undefined,
        memberId: execution.memberId ?? undefined,
        leadId: execution.leadId ?? undefined,
        messageType: "TEMPLATE",
        templateId: execution.automation.template.id,
        language: execution.automation.template.language,
        templateParameters: paramsArr,
      },
      undefined,
      {
        automationExecutionId: execution.id,
        dedupKey: `auto-exec:${execution.id}`,
      }
    );

    if (options?.deliverImmediately) {
      await processWhatsAppDeliveryJob(queued.message.id, queued.job?.jobRecordId);
    }

    const now = new Date();
    await prisma.$transaction([
      prisma.automationExecution.update({
        where: { id: execution.id },
        data: { status: AutomationExecutionStatus.COMPLETED, executedAt: now },
      }),
      prisma.automation.update({
        where: { id: execution.automationId },
        data: { lastTriggeredAt: now, executionCount: { increment: 1 } },
      }),
      prisma.scheduledNotification.updateMany({
        where: { automationExecutionId: execution.id, status: "PENDING" },
        data: { status: "DISPATCHED", dispatchedAt: now },
      }),
      prisma.automationLog.create({
        data: {
          organizationId: execution.organizationId,
          automationId: execution.automationId,
          executionId: execution.id,
          whatsappMessageId: queued.message.id,
          level: "INFO",
          event: "EXECUTION_DISPATCHED",
          message: `Dispatched WhatsApp message via template "${execution.automation.template.name}"`,
        },
      }),
    ]);

    if (jobRecordId) {
      await markJobCompleted(jobRecordId, { whatsappMessageId: queued.message.id });
    }
    return { status: "COMPLETED", whatsappMessageId: queued.message.id };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : "Automation execution error";
    const isPolicySkip = err instanceof AppError && (err.statusCode === 400 || err.statusCode === 403);
    if (isPolicySkip) {
      return markSkipped(errMsg);
    }

    if (jobRecordId) {
      await markJobFailedOrRetry(jobRecordId, errMsg);
    }
    await prisma.automationExecution.update({
      where: { id: execution.id },
      data: { status: AutomationExecutionStatus.FAILED, errorMessage: errMsg.slice(0, 500) },
    });
    await prisma.automationLog.create({
      data: {
        organizationId: execution.organizationId,
        automationId: execution.automationId,
        executionId: execution.id,
        level: "ERROR",
        event: "EXECUTION_FAILED",
        message: errMsg.slice(0, 500),
      },
    });
    throw err;
  }
}

// -----------------------------------------------------------------------------
// SCHEDULED SWEEPS (RENEWALS, OVERDUE PAYMENTS, BIRTHDAYS, FOLLOW-UPS, INACTIVE)
// -----------------------------------------------------------------------------

export async function runAutomationSweeps(
  input: RunSweepInput,
  organizationIdFilter?: string
) {
  const now = new Date();
  const baseRuleWhere: Prisma.AutomationWhereInput = {
    status: AutomationStatus.ACTIVE,
    deletedAt: null,
    ...(organizationIdFilter ? { organizationId: organizationIdFilter } : {}),
    ...(input.branchId ? { OR: [{ branchId: null }, { branchId: input.branchId }] } : {}),
  };

  let queuedCount = 0;

  // 1. Membership Expiry Status Sync & Renewal Sweeps
  if (input.sweepType === "ALL" || input.sweepType === "MEMBERSHIP_EXPIRY") {
    const expiryRules = await prisma.automation.findMany({
      where: {
        ...baseRuleWhere,
        triggerEvent: { in: ["MEMBERSHIP_EXPIRING", "MEMBERSHIP_EXPIRED"] },
      },
      include: { organization: { select: { timezone: true } } },
    });

    // Automatically transition overdue ACTIVE memberships to EXPIRED in each gym's timezone
    const checkedOrgZones = new Map<string, string>();
    for (const r of expiryRules) {
      checkedOrgZones.set(r.organizationId, r.organization.timezone || "Asia/Kolkata");
    }
    for (const [orgId, tz] of checkedOrgZones.entries()) {
      const todayParts = getZonedDateParts(now, tz);
      const todayStart = zonedStartOfDayUtc(todayParts.year, todayParts.month, todayParts.day, tz);
      const overdue = await prisma.membership.findMany({
        where: {
          organizationId: orgId,
          status: "ACTIVE",
          endDate: { lt: todayStart },
          ...(input.branchId ? { branchId: input.branchId } : {}),
        },
        select: { id: true, memberId: true },
      });
      if (overdue.length > 0) {
        await prisma.membership.updateMany({
          where: { id: { in: overdue.map((m) => m.id) }, status: "ACTIVE" },
          data: { status: "EXPIRED" },
        });
        const memberIdsToCheck = Array.from(new Set(overdue.map((m) => m.memberId)));
        await prisma.member.updateMany({
          where: {
            organizationId: orgId,
            id: { in: memberIdsToCheck },
            status: { in: ["ACTIVE", "EXPIRING_SOON"] },
            memberships: { none: { status: "ACTIVE", endDate: { gte: todayStart } } },
          },
          data: { status: "EXPIRED" },
        });
      }
    }

    for (const rule of expiryRules) {
      const tz = rule.organization.timezone || "Asia/Kolkata";
      const offsetDays = rule.triggerOffsetDays ?? (rule.triggerEvent === "MEMBERSHIP_EXPIRING" ? 7 : 0);
      const targetAnchor = new Date(
        now.getTime() +
          (rule.triggerEvent === "MEMBERSHIP_EXPIRING" ? offsetDays : -offsetDays) *
            24 *
            60 *
            60 *
            1000
      );
      const parts = getZonedDateParts(targetAnchor, tz);
      const dayStart = zonedStartOfDayUtc(parts.year, parts.month, parts.day, tz);
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000 - 1);
      // For MEMBERSHIP_EXPIRED (offset 0), catch memberships expired up to 3 days ago if a sweep was missed
      const windowStart =
        rule.triggerEvent === "MEMBERSHIP_EXPIRED" && offsetDays === 0
          ? new Date(dayStart.getTime() - 3 * 24 * 60 * 60 * 1000)
          : dayStart;

      const memberships = await prisma.membership.findMany({
        where: {
          organizationId: rule.organizationId,
          ...(rule.branchId ? { branchId: rule.branchId } : {}),
          ...(input.branchId ? { branchId: input.branchId } : {}),
          status:
            rule.triggerEvent === "MEMBERSHIP_EXPIRING"
              ? "ACTIVE"
              : { in: ["EXPIRED", "ACTIVE"] },
          endDate: { gte: windowStart, lte: dayEnd },
          renewedTo: { none: {} }, // Skip if member already has a renewal record
        },
        select: { id: true, branchId: true, memberId: true, endDate: true },
      });

      for (const m of memberships) {
        const expiryTag = formatZonedYmd(m.endDate, tz);
        const res = await triggerAutomationEvent({
          organizationId: rule.organizationId,
          branchId: m.branchId,
          ruleId: rule.id,
          triggerEvent: rule.triggerEvent,
          memberId: m.memberId,
          membershipId: m.id,
          dedupKeySuffix: `${m.id}:d${offsetDays}:${expiryTag}`,
        });
        queuedCount += res.queuedExecutions;
      }
    }
  }

  // 2. Payment Overdue Reminders
  if (input.sweepType === "ALL" || input.sweepType === "PAYMENT_REMINDER") {
    const payRules = await prisma.automation.findMany({
      where: { ...baseRuleWhere, triggerEvent: "PAYMENT_OVERDUE" },
    });

    for (const rule of payRules) {
      const conditions =
        (rule.conditionsJson as Partial<AutomationConditions> | null) ??
        ({} as Partial<AutomationConditions>);
      const offsetDays = rule.triggerOffsetDays ?? 2;
      const cutoff = new Date(now.getTime() - offsetDays * 24 * 60 * 60 * 1000);

      const invoices = await prisma.invoice.findMany({
        where: {
          organizationId: rule.organizationId,
          ...(rule.branchId ? { branchId: rule.branchId } : {}),
          ...(input.branchId ? { branchId: input.branchId } : {}),
          status: { in: ["ISSUED", "PARTIALLY_PAID", "OVERDUE"] },
          dueDate: { lte: cutoff },
          balanceDueInr: { gte: conditions.minOverdueAmountInr ?? 1 },
        },
        select: { id: true, branchId: true, memberId: true, membershipId: true },
      });

      const dateTag = now.toISOString().slice(0, 10);
      for (const inv of invoices) {
        const res = await triggerAutomationEvent({
          organizationId: rule.organizationId,
          branchId: inv.branchId,
          triggerEvent: "PAYMENT_OVERDUE",
          memberId: inv.memberId,
          membershipId: inv.membershipId,
          dedupKeySuffix: `inv:${inv.id}:${dateTag}`,
        });
        queuedCount += res.queuedExecutions;
      }
    }
  }

  // 3. Birthday Greetings
  if (input.sweepType === "ALL" || input.sweepType === "BIRTHDAY") {
    const bdayRules = await prisma.automation.findMany({
      where: { ...baseRuleWhere, triggerEvent: "BIRTHDAY" },
      include: { organization: { select: { timezone: true } } },
    });

    for (const rule of bdayRules) {
      const tz = rule.organization.timezone || "Asia/Kolkata";
      const todayParts = getZonedDateParts(now, tz);
      const members = await prisma.member.findMany({
        where: {
          organizationId: rule.organizationId,
          deletedAt: null,
          status: { in: ["ACTIVE", "EXPIRING_SOON"] },
          dateOfBirth: { not: null },
          ...(rule.branchId ? { branchId: rule.branchId } : {}),
          ...(input.branchId ? { branchId: input.branchId } : {}),
        },
        select: { id: true, branchId: true, dateOfBirth: true },
      });

      for (const mem of members) {
        if (!mem.dateOfBirth) continue;
        const dobParts = getZonedDateParts(mem.dateOfBirth, tz);
        if (dobParts.month === todayParts.month && dobParts.day === todayParts.day) {
          const res = await triggerAutomationEvent({
            organizationId: rule.organizationId,
            branchId: mem.branchId,
            triggerEvent: "BIRTHDAY",
            memberId: mem.id,
            dedupKeySuffix: `bday:${mem.id}:${todayParts.year}`,
          });
          queuedCount += res.queuedExecutions;
        }
      }
    }
  }

  // 4. CRM Follow-Up Due Sweep
  if (input.sweepType === "ALL" || input.sweepType === "LEAD_FOLLOWUP") {
    const fuRules = await prisma.automation.findMany({
      where: { ...baseRuleWhere, triggerEvent: "FOLLOWUP_DUE" },
    });
    for (const rule of fuRules) {
      const dueFollowUps = await prisma.followUp.findMany({
        where: {
          organizationId: rule.organizationId,
          status: "PENDING",
          scheduledAt: { lte: new Date(now.getTime() + 60 * 60 * 1000) },
          lead: {
            deletedAt: null,
            isArchived: false,
            stage: { notIn: ["CONVERTED", "LOST"] },
            ...(rule.branchId ? { branchId: rule.branchId } : {}),
            ...(input.branchId ? { branchId: input.branchId } : {}),
          },
        },
        select: { id: true, branchId: true, leadId: true },
      });
      for (const fu of dueFollowUps) {
        const res = await triggerAutomationEvent({
          organizationId: rule.organizationId,
          branchId: fu.branchId,
          triggerEvent: "FOLLOWUP_DUE",
          leadId: fu.leadId,
          followUpId: fu.id,
          dedupKeySuffix: `fu:${fu.id}`,
        });
        queuedCount += res.queuedExecutions;
      }
    }
  }

  // 5. Inactive Member Sweep
  if (input.sweepType === "ALL" || input.sweepType === "MEMBER_INACTIVE") {
    const inactiveRules = await prisma.automation.findMany({
      where: { ...baseRuleWhere, triggerEvent: "MEMBER_INACTIVE" },
    });
    for (const rule of inactiveRules) {
      const conditions =
        (rule.conditionsJson as Partial<AutomationConditions> | null) ??
        ({} as Partial<AutomationConditions>);
      const inactiveDays = conditions.inactiveDaysMin ?? rule.triggerOffsetDays ?? 14;
      const cutoff = new Date(now.getTime() - inactiveDays * 24 * 60 * 60 * 1000);

      const inactiveMembers = await prisma.member.findMany({
        where: {
          organizationId: rule.organizationId,
          deletedAt: null,
          status: "ACTIVE",
          joinDate: { lte: cutoff },
          ...(rule.branchId ? { branchId: rule.branchId } : {}),
          ...(input.branchId ? { branchId: input.branchId } : {}),
          attendanceRecords: {
            none: {
              checkInTime: { gte: cutoff },
              status: { in: ["CHECKED_IN", "CHECKED_OUT", "GRANTED"] },
            },
          },
        },
        select: { id: true, branchId: true },
      });

      const weekTag = now.toISOString().slice(0, 10);
      for (const mem of inactiveMembers) {
        const res = await triggerAutomationEvent({
          organizationId: rule.organizationId,
          branchId: mem.branchId,
          triggerEvent: "MEMBER_INACTIVE",
          memberId: mem.id,
          dedupKeySuffix: `inact:${mem.id}:d${inactiveDays}:${weekTag}`,
        });
        queuedCount += res.queuedExecutions;
      }
    }
  }

  return { sweepType: input.sweepType, queuedExecutions: queuedCount };
}

// -----------------------------------------------------------------------------
// AUTOMATION DASHBOARD ANALYTICS
// -----------------------------------------------------------------------------

export async function getAutomationDashboard(
  caller: AuthenticatedContext,
  query: AutomationDashboardQuery
) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { timezone: true },
  });
  const tz = org?.timezone ?? "Asia/Kolkata";
  const now = new Date();
  const parts = getZonedDateParts(now, tz);
  const todayStart = zonedStartOfDayUtc(parts.year, parts.month, parts.day, tz);
  const monthStart = zonedStartOfDayUtc(parts.year, parts.month, 1, tz);

  const branchScope = query.branchId
    ? { branchId: query.branchId }
    : caller.allBranchesAccess
      ? {}
      : { OR: [{ branchId: { in: caller.branchIds } }, { branchId: null }] };

  const msgWhere: Prisma.WhatsAppMessageWhereInput = {
    organizationId: caller.organizationId,
    direction: "OUTBOUND",
    ...branchScope,
  };

  const [
    activeAutomations,
    totalAutomations,
    sentToday,
    sentThisMonth,
    statusBreakdown,
    automationsList,
    renewalExecutions,
    leadExecutions,
  ] = await Promise.all([
    prisma.automation.count({
      where: {
        organizationId: caller.organizationId,
        deletedAt: null,
        status: "ACTIVE",
        ...branchScope,
      },
    }),
    prisma.automation.count({
      where: { organizationId: caller.organizationId, deletedAt: null, ...branchScope },
    }),
    prisma.whatsAppMessage.count({
      where: { ...msgWhere, status: { in: ["SENT", "DELIVERED", "READ"] }, createdAt: { gte: todayStart } },
    }),
    prisma.whatsAppMessage.count({
      where: { ...msgWhere, status: { in: ["SENT", "DELIVERED", "READ"] }, createdAt: { gte: monthStart } },
    }),
    prisma.whatsAppMessage.groupBy({
      by: ["status"],
      where: msgWhere,
      _count: { _all: true },
    }),
    prisma.automation.findMany({
      where: { organizationId: caller.organizationId, deletedAt: null, ...branchScope },
      select: {
        id: true,
        name: true,
        triggerEvent: true,
        status: true,
        executionCount: true,
        lastTriggeredAt: true,
      },
      orderBy: { executionCount: "desc" },
      take: 15,
    }),
    prisma.automationExecution.groupBy({
      by: ["status"],
      where: {
        organizationId: caller.organizationId,
        automation: { triggerEvent: { in: ["MEMBERSHIP_EXPIRING", "MEMBERSHIP_EXPIRED"] } },
        ...(query.branchId ? { branchId: query.branchId } : {}),
      },
      _count: { _all: true },
    }),
    prisma.automationExecution.groupBy({
      by: ["status"],
      where: {
        organizationId: caller.organizationId,
        automation: {
          triggerEvent: { in: ["LEAD_CREATED", "LEAD_ASSIGNED", "FOLLOWUP_DUE", "TRIAL_BOOKED"] },
        },
        ...(query.branchId ? { branchId: query.branchId } : {}),
      },
      _count: { _all: true },
    }),
  ]);

  const counts: Record<string, number> = {};
  for (const row of statusBreakdown) {
    counts[row.status] = row._count._all;
  }

  return {
    timezone: tz,
    totalActiveAutomations: activeAutomations,
    totalAutomations,
    messagesSentToday: sentToday,
    messagesSentThisMonth: sentThisMonth,
    deliveredMessages: (counts.DELIVERED ?? 0) + (counts.READ ?? 0),
    readMessages: counts.READ ?? 0,
    failedMessages: counts.FAILED ?? 0,
    pendingMessages: (counts.QUEUED ?? 0) + (counts.SCHEDULED ?? 0) + (counts.SENDING ?? 0),
    automationPerformance: automationsList,
    renewalReminderStats: renewalExecutions.map((r) => ({ status: r.status, count: r._count._all })),
    leadFollowUpStats: leadExecutions.map((r) => ({ status: r.status, count: r._count._all })),
  };
}

/**
 * Seeds idempotent default membership renewal/expiry automation rules (7d, 3d, 1d before expiry + 0d expired).
 * Rules remain DRAFT until their linked WhatsApp template is APPROVED by Meta.
 */
export async function seedDefaultRenewalAutomations(
  caller: AuthenticatedContext,
  options?: { branchId?: string | null; activateIfApproved?: boolean; includeBirthday?: boolean },
  ipAddress?: string
) {
  if (options?.branchId) {
    if (!caller.allBranchesAccess && !caller.branchIds.includes(options.branchId)) {
      throw new AppError("Forbidden: you do not have access to this branch", 403);
    }
    const branch = await prisma.branch.findFirst({
      where: { id: options.branchId, organizationId: caller.organizationId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new AppError("Branch not found in your organization", 404);
  }

  await seedDefaultWhatsAppTemplatesForOrg(caller.organizationId);

  const templates = await prisma.whatsAppTemplate.findMany({
    where: { organizationId: caller.organizationId },
    select: { id: true, name: true, templateKey: true, approvalStatus: true },
  });

  const findTemplate = (keys: string[]) => {
    for (const key of keys) {
      const approved = templates.find(
        (t) => (t.templateKey === key || t.name === key) && t.approvalStatus === "APPROVED"
      );
      if (approved) return approved;
      const anyMatch = templates.find((t) => t.templateKey === key || t.name === key);
      if (anyMatch) return anyMatch;
    }
    return null;
  };

  const defaultSpecs: Array<{
    name: string;
    description: string;
    triggerEvent: AutomationTriggerEvent;
    triggerOffsetDays: number;
    templateKeys: string[];
  }> = [
    {
      name: "7-Day Membership Expiry Reminder",
      description: "Automated WhatsApp reminder sent 7 days before membership expiration",
      triggerEvent: "MEMBERSHIP_EXPIRING",
      triggerOffsetDays: 7,
      templateKeys: ["RENEWAL_REMINDER_7D", "RENEWAL_REMINDER"],
    },
    {
      name: "3-Day Membership Expiry Reminder",
      description: "Automated WhatsApp reminder sent 3 days before membership expiration",
      triggerEvent: "MEMBERSHIP_EXPIRING",
      triggerOffsetDays: 3,
      templateKeys: ["RENEWAL_REMINDER_3D", "RENEWAL_REMINDER"],
    },
    {
      name: "1-Day Membership Expiry Reminder",
      description: "Urgent WhatsApp reminder sent 1 day before membership expiration",
      triggerEvent: "MEMBERSHIP_EXPIRING",
      triggerOffsetDays: 1,
      templateKeys: ["MEMBERSHIP_EXPIRING_NOTICE", "RENEWAL_REMINDER"],
    },
    {
      name: "Membership Expired Notification",
      description: "Notification sent on membership expiration date",
      triggerEvent: "MEMBERSHIP_EXPIRED",
      triggerOffsetDays: 0,
      templateKeys: ["MEMBERSHIP_EXPIRED_NOTICE"],
    },
    ...(options?.includeBirthday
      ? [
          {
            name: "Birthday WhatsApp Wishes",
            description: "Automated birthday greeting sent to opted-in members",
            triggerEvent: "BIRTHDAY" as AutomationTriggerEvent,
            triggerOffsetDays: 0,
            templateKeys: ["BIRTHDAY_GREETING"],
          },
        ]
      : []),
  ];

  const branchId = options?.branchId ?? null;
  const activateIfApproved = options?.activateIfApproved ?? true;
  const created: Array<{ id: string; name: string; status: AutomationStatus }> = [];
  const skippedExisting: string[] = [];

  for (const spec of defaultSpecs) {
    const existing = await prisma.automation.findFirst({
      where: {
        organizationId: caller.organizationId,
        branchId,
        triggerEvent: spec.triggerEvent,
        triggerOffsetDays: spec.triggerOffsetDays,
        deletedAt: null,
      },
      select: { id: true, name: true },
    });

    if (existing) {
      skippedExisting.push(existing.name);
      continue;
    }

    const template = findTemplate(spec.templateKeys);
    const shouldActivate = Boolean(
      activateIfApproved && template && template.approvalStatus === "APPROVED"
    );

    const rule = await prisma.automation.create({
      data: {
        organizationId: caller.organizationId,
        branchId,
        templateId: template?.id ?? null,
        name: spec.name,
        description: spec.description,
        triggerEvent: spec.triggerEvent,
        targetAudience: AutomationAudience.MEMBERS,
        delayMinutes: 0,
        triggerOffsetDays: spec.triggerOffsetDays,
        conditionsJson: { requireApprovedTemplate: true } as Prisma.InputJsonValue,
        status: shouldActivate ? AutomationStatus.ACTIVE : AutomationStatus.DRAFT,
        isSystemDefault: true,
        createdByUserId: caller.userId,
      },
      select: { id: true, name: true, status: true },
    });

    created.push(rule);
  }

  if (created.length > 0) {
    await recordAuditLog({
      organizationId: caller.organizationId,
      actorUserId: caller.userId,
      action: "DEFAULT_RENEWAL_AUTOMATIONS_SEEDED",
      targetType: "Automation",
      targetId: created[0]!.id,
      metadata: { createdCount: created.length, rules: created },
      ipAddress,
    });
  }

  return {
    createdCount: created.length,
    skippedCount: skippedExisting.length,
    created,
    skippedExisting,
  };
}

export type CentralizedScheduleKey =
  | "ALL"
  | "RENEWAL_7D"
  | "RENEWAL_3D"
  | "RENEWAL_1D"
  | "EXPIRY_0D"
  | "BIRTHDAY";

const SCHEDULE_SPEC_MAP: Array<{
  scheduleKey: Exclude<CentralizedScheduleKey, "ALL">;
  triggerEvent: AutomationTriggerEvent;
  triggerOffsetDays: number | null;
  label: string;
}> = [
  { scheduleKey: "RENEWAL_7D", triggerEvent: "MEMBERSHIP_EXPIRING", triggerOffsetDays: 7, label: "7-Day Renewal Reminder" },
  { scheduleKey: "RENEWAL_3D", triggerEvent: "MEMBERSHIP_EXPIRING", triggerOffsetDays: 3, label: "3-Day Renewal Reminder" },
  { scheduleKey: "RENEWAL_1D", triggerEvent: "MEMBERSHIP_EXPIRING", triggerOffsetDays: 1, label: "1-Day Renewal Reminder" },
  { scheduleKey: "EXPIRY_0D", triggerEvent: "MEMBERSHIP_EXPIRED", triggerOffsetDays: 0, label: "Membership Expired Notice" },
  { scheduleKey: "BIRTHDAY", triggerEvent: "BIRTHDAY", triggerOffsetDays: 0, label: "Birthday WhatsApp Wishes" },
];

export async function getCentralizedScheduleStates(caller: AuthenticatedContext) {
  await seedDefaultRenewalAutomations(caller, { includeBirthday: true, activateIfApproved: false });

  const rules = await prisma.automation.findMany({
    where: {
      organizationId: caller.organizationId,
      branchId: null,
      deletedAt: null,
      triggerEvent: { in: ["MEMBERSHIP_EXPIRING", "MEMBERSHIP_EXPIRED", "BIRTHDAY"] },
    },
    include: {
      template: {
        select: {
          id: true,
          name: true,
          displayName: true,
          approvalStatus: true,
          category: true,
        },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  return SCHEDULE_SPEC_MAP.map((spec) => {
    const rule = rules.find(
      (r) =>
        r.triggerEvent === spec.triggerEvent &&
        (spec.triggerEvent === "BIRTHDAY" || r.triggerOffsetDays === spec.triggerOffsetDays)
    );
    return {
      scheduleKey: spec.scheduleKey,
      label: spec.label,
      automationId: rule?.id ?? null,
      status: rule?.status ?? "DRAFT",
      enabled: rule?.status === "ACTIVE",
      triggerEvent: spec.triggerEvent,
      triggerOffsetDays: spec.triggerOffsetDays,
      executionCount: rule?.executionCount ?? 0,
      lastTriggeredAt: rule?.lastTriggeredAt ?? null,
      templateName: rule?.template?.name ?? null,
      templateApprovalStatus: rule?.template?.approvalStatus ?? "DRAFT",
    };
  });
}

export async function toggleCentralizedSchedule(
  caller: AuthenticatedContext,
  input: { scheduleKey: CentralizedScheduleKey; enabled: boolean },
  ipAddress?: string
) {
  await seedDefaultRenewalAutomations(caller, { includeBirthday: true, activateIfApproved: false }, ipAddress);

  const targets =
    input.scheduleKey === "ALL"
      ? SCHEDULE_SPEC_MAP
      : SCHEDULE_SPEC_MAP.filter((s) => s.scheduleKey === input.scheduleKey);

  // If enabling schedules and any linked template is still DRAFT/PENDING locally,
  // sync latest approvals from Meta before checking template readiness.
  if (input.enabled) {
    const unapprovedCount = await prisma.automation.count({
      where: {
        organizationId: caller.organizationId,
        branchId: null,
        deletedAt: null,
        triggerEvent: { in: targets.map((t) => t.triggerEvent) },
        OR: [
          { templateId: null },
          { template: { approvalStatus: { not: "APPROVED" } } },
        ],
      },
    });
    if (unapprovedCount > 0) {
      await syncWhatsAppTemplatesFromProvider(caller, ipAddress).catch(() => undefined);
    }
  }

  const updated: Array<{ scheduleKey: string; status: AutomationStatus }> = [];
  const blocked: Array<{ scheduleKey: string; reason: string }> = [];

  for (const spec of targets) {
    let rule = await prisma.automation.findFirst({
      where: {
        organizationId: caller.organizationId,
        branchId: null,
        triggerEvent: spec.triggerEvent,
        ...(spec.triggerEvent === "BIRTHDAY" ? {} : { triggerOffsetDays: spec.triggerOffsetDays }),
        deletedAt: null,
      },
      include: { template: { select: { id: true, approvalStatus: true, name: true, templateKey: true } } },
    });
    if (!rule) continue;

    if (input.enabled) {
      if (!rule.template || rule.template.approvalStatus !== "APPROVED") {
        // Re-check if an APPROVED template with matching name/templateKey exists in another dialect
        if (rule.template) {
          const approvedSibling = await prisma.whatsAppTemplate.findFirst({
            where: {
              organizationId: caller.organizationId,
              approvalStatus: "APPROVED",
              OR: [
                { name: rule.template.name },
                ...(rule.template.templateKey ? [{ templateKey: rule.template.templateKey }] : []),
              ],
            },
            select: { id: true, approvalStatus: true, name: true, templateKey: true },
          });
          if (approvedSibling) {
            await prisma.automation.update({
              where: { id: rule.id },
              data: { templateId: approvedSibling.id },
            });
            rule = { ...rule, templateId: approvedSibling.id, template: approvedSibling };
          }
        }
      }

      if (!rule.template || rule.template.approvalStatus !== "APPROVED") {
        blocked.push({
          scheduleKey: spec.scheduleKey,
          reason: `Template ${rule.template?.name ?? ""} is awaiting Meta approval (${rule.template?.approvalStatus ?? "MISSING"})`,
        });
        continue;
      }
      const res = await activateAutomation(caller, rule.id, ipAddress);
      updated.push({ scheduleKey: spec.scheduleKey, status: res.status });
    } else {
      const res = await pauseAutomation(caller, rule.id, ipAddress);
      updated.push({ scheduleKey: spec.scheduleKey, status: res.status });
    }
  }

  return {
    updated,
    blocked,
    schedules: await getCentralizedScheduleStates(caller),
  };
}

/**
 * Cancels pending/queued/scheduled expiry and renewal WhatsApp reminders when a membership is renewed.
 */
export async function cancelPendingMembershipReminders(params: {
  organizationId: string;
  memberId: string;
  previousMembershipId: string;
}) {
  const now = new Date();
  const matchingExecutions = await prisma.automationExecution.findMany({
    where: {
      organizationId: params.organizationId,
      memberId: params.memberId,
      membershipId: params.previousMembershipId,
      status: { in: ["PENDING", "SCHEDULED", "PROCESSING", "COMPLETED"] },
      automation: {
        triggerEvent: { in: ["MEMBERSHIP_EXPIRING", "MEMBERSHIP_EXPIRED"] },
      },
    },
    select: { id: true, status: true },
  });

  const allExecIds = matchingExecutions.map((e) => e.id);
  const pendingExecIds = matchingExecutions
    .filter((e) => e.status === "PENDING" || e.status === "SCHEDULED")
    .map((e) => e.id);
  const jobIdsToCancel: string[] = [];

  if (allExecIds.length > 0) {
    const [notifications, queuedMessages] = await Promise.all([
      pendingExecIds.length > 0
        ? prisma.scheduledNotification.findMany({
            where: {
              organizationId: params.organizationId,
              automationExecutionId: { in: pendingExecIds },
              status: "PENDING",
            },
            select: { jobRecordId: true },
          })
        : Promise.resolve([]),
      prisma.whatsAppMessage.findMany({
        where: {
          organizationId: params.organizationId,
          automationExecutionId: { in: allExecIds },
          status: { in: ["QUEUED", "SCHEDULED"] },
        },
        select: { id: true, dedupKey: true },
      }),
    ]);

    for (const n of notifications) {
      if (n.jobRecordId) jobIdsToCancel.push(n.jobRecordId);
    }

    if (queuedMessages.length > 0) {
      const msgDedupKeys = queuedMessages
        .flatMap((m) => [m.dedupKey, `wa-msg:${m.id}`])
        .filter((k): k is string => Boolean(k));
      if (msgDedupKeys.length > 0) {
        const msgJobs = await prisma.backgroundJobRecord.findMany({
          where: {
            organizationId: params.organizationId,
            queueName: { in: [QUEUE_NAMES.WHATSAPP_DELIVERY, QUEUE_NAMES.FAILED_MESSAGE_RETRIES] },
            dedupKey: { in: msgDedupKeys },
            status: { in: ["QUEUED", "DELAYED", "RETRYING"] },
          },
          select: { id: true },
        });
        for (const j of msgJobs) {
          jobIdsToCancel.push(j.id);
        }
      }
    }

    await prisma.$transaction([
      ...(pendingExecIds.length > 0
        ? [
            prisma.automationExecution.updateMany({
              where: { id: { in: pendingExecIds }, status: { in: ["PENDING", "SCHEDULED"] } },
              data: {
                status: AutomationExecutionStatus.CANCELLED,
                skipReason: "MEMBERSHIP_RENEWED",
                executedAt: now,
              },
            }),
            prisma.scheduledNotification.updateMany({
              where: {
                organizationId: params.organizationId,
                automationExecutionId: { in: pendingExecIds },
                status: "PENDING",
              },
              data: { status: "CANCELLED", cancelledAt: now },
            }),
          ]
        : []),
      prisma.whatsAppMessage.updateMany({
        where: {
          organizationId: params.organizationId,
          automationExecutionId: { in: allExecIds },
          status: { in: ["QUEUED", "SCHEDULED"] },
        },
        data: {
          status: "CANCELLED",
          errorCode: "MEMBERSHIP_RENEWED",
          errorMessage: "Cancelled because member renewed their membership",
        },
      }),
    ]);
  }

  for (const jobId of new Set(jobIdsToCancel)) {
    await cancelBackgroundJob(jobId).catch(() => undefined);
  }

  return {
    cancelledExecutions: pendingExecIds.length,
    cancelledJobs: new Set(jobIdsToCancel).size,
  };
}
