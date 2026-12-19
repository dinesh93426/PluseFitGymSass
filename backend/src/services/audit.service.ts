import { Prisma } from "@prisma/client";
import { prisma } from "../config/database";

export async function recordAuditLog(params: {
  organizationId?: string | null;
  actorUserId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Prisma.InputJsonValue;
  ipAddress?: string | null;
}) {
  try {
    if (!params.organizationId) {
      await prisma.platformAuditLog.create({
        data: {
          actorUserId: params.actorUserId ?? null,
          action: params.action,  
          targetType: params.targetType,
          targetId: params.targetId ?? null,
          metadata: params.metadata,
          ipAddress: params.ipAddress ?? null,
        },
      });
      return;
    }

    await prisma.auditLog.create({
      data: {
        organizationId: params.organizationId,
        actorUserId: params.actorUserId ?? null,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId ?? null,
        metadata: params.metadata,
        ipAddress: params.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.warn("[AUDIT_LOG_WARN]", err instanceof Error ? err.message : "Failed to record audit log");
  }
}
