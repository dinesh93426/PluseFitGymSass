import { Prisma } from "@prisma/client";
import { randomUUID } from "node:crypto";
import { env } from "../../config/env";

/**
 * Computes Indian Financial Year label (April–March), e.g., "2627" for 2026-04 to 2027-03.
 */
export function getIndianFiscalYearCode(date = new Date()): string {
  const month = date.getUTCMonth() + 1;
  const year = date.getUTCFullYear();
  const startYear = month >= 4 ? year : year - 1;
  const endYear = (startYear + 1) % 100;
  return `${String(startYear).slice(-2)}${String(endYear).padStart(2, "0")}`;
}

function getSafeSchemaName(): string {
  try {
    const schema = new URL(env.DATABASE_URL).searchParams.get("schema") || "public";
    return /^[a-zA-Z0-9_]+$/.test(schema) ? schema : "public";
  } catch {
    return "public";
  }
}

/**
 * Concurrency-safe sequential document number generator scoped per organization,
 * fiscal year, and prefix (`INV`, `RCP`, `RFN`) using a single atomic PostgreSQL UPSERT.
 */
export async function generateNextDocumentNumber(
  tx: Prisma.TransactionClient,
  params: {
    organizationId: string;
    prefix: string;
    date?: Date;
  }
): Promise<string> {
  const cleanPrefix = params.prefix.trim().toUpperCase() || "INV";
  const fiscalYear = getIndianFiscalYearCode(params.date ?? new Date());
  const schema = getSafeSchemaName();
  const rowId = randomUUID();

  const rows = await tx.$queryRawUnsafe<Array<{ seq: number }>>(
    `
      INSERT INTO "${schema}"."invoice_sequences" ("id", "organizationId", "fiscalYear", "prefix", "nextNumber", "updatedAt")
      VALUES ($1::uuid, $2::uuid, $3::text, $4::text, 2, NOW())
      ON CONFLICT ("organizationId", "fiscalYear", "prefix")
      DO UPDATE SET
        "nextNumber" = "${schema}"."invoice_sequences"."nextNumber" + 1,
        "updatedAt" = NOW()
      RETURNING ("nextNumber" - 1)::int AS seq
    `,
    rowId,
    params.organizationId,
    fiscalYear,
    cleanPrefix
  );

  const assignedSeq = rows[0]?.seq ?? 1;
  return `${cleanPrefix}-${fiscalYear}-${String(assignedSeq).padStart(4, "0")}`;
}
