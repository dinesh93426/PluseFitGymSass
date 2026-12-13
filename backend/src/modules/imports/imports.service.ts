import crypto from "node:crypto";
import {
  DataImportEntityType,
  Gender,
  LeadSource,
  LeadStage,
  MemberStatus,
  MembershipStatus,
  PaymentMethod,
  PlanDurationUnit,
  Prisma,
} from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import { parseCsvToRecords } from "../crm/crm.csv";
import { IMPORT_ENTITY_SCHEMAS } from "./imports.templates";

export interface ImportRowError {
  rowNumber: number;
  field: string;
  message: string;
  code: "VALIDATION_ERROR" | "DUPLICATE" | "REFERENCE_NOT_FOUND" | "WRITE_ERROR";
  raw: Record<string, string>;
}

export interface ImportPreviewResult {
  entityType: DataImportEntityType;
  fileName: string;
  totalRows: number;
  validRows: number;
  duplicateRows: number;
  invalidRows: number;
  detectedHeaders: string[];
  resolvedMapping: Record<string, string>;
  previewRows: Array<{ rowNumber: number; mapped: Record<string, string>; valid: boolean }>;
  errors: ImportRowError[];
}

function normalizePhone(raw: string): string {
  return raw.replace(/\s+/g, "").trim();
}

function parseOptionalDate(raw: string | undefined): Date | null {
  if (!raw || !raw.trim()) return null;
  const d = new Date(raw.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

function isValidNumber(raw: string | undefined): boolean {
  if (!raw || !raw.trim()) return false;
  const n = Number(raw.trim());
  return Number.isFinite(n) && n >= 0;
}

function buildAutoMapping(
  headers: string[],
  entityType: DataImportEntityType,
  explicitMapping?: Record<string, string>
): Record<string, string> {
  const schemaFields = IMPORT_ENTITY_SCHEMAS[entityType].fields;
  const mapping: Record<string, string> = {};

  for (const h of headers) {
    if (explicitMapping?.[h]) {
      mapping[h] = explicitMapping[h]!;
      continue;
    }
    const normalizedHeader = h.toLowerCase().replace(/[^a-z0-9]/g, "");
    const match = schemaFields.find(
      (f) =>
        f.key.toLowerCase() === normalizedHeader ||
        f.label.toLowerCase().replace(/[^a-z0-9]/g, "") === normalizedHeader
    );
    if (match) {
      mapping[h] = match.key;
    }
  }
  return mapping;
}

function applyMapping(
  rawRow: Record<string, string>,
  mapping: Record<string, string>
): Record<string, string> {
  const mapped: Record<string, string> = {};
  for (const [csvCol, val] of Object.entries(rawRow)) {
    const targetKey = mapping[csvCol] ?? csvCol;
    mapped[targetKey] = (val ?? "").trim();
  }
  return mapped;
}

async function resolveTargetBranchId(orgId: string, requestedBranchId?: string): Promise<string> {
  if (requestedBranchId) {
    const branch = await prisma.branch.findFirst({
      where: { id: requestedBranchId, organizationId: orgId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new AppError("Selected branch not found in your organization", 404);
    return branch.id;
  }
  const firstBranch = await prisma.branch.findFirst({
    where: { organizationId: orgId, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!firstBranch) throw new AppError("Create at least one branch before importing data", 400);
  return firstBranch.id;
}

async function validateRows(params: {
  organizationId: string;
  entityType: DataImportEntityType;
  rawRows: Array<Record<string, string>>;
  mapping: Record<string, string>;
}) {
  const { organizationId, entityType, rawRows, mapping } = params;
  const errors: ImportRowError[] = [];
  const validItems: Array<{ rowNumber: number; mapped: Record<string, string> }> = [];
  const previewRows: Array<{ rowNumber: number; mapped: Record<string, string>; valid: boolean }> = [];

  const [existingMembers, existingPlans, existingLeads, existingStaff] = await Promise.all([
    prisma.member.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, phone: true, email: true },
    }),
    prisma.membershipPlan.findMany({
      where: { organizationId, deletedAt: null },
      select: { id: true, name: true, durationDays: true, priceInr: true },
    }),
    entityType === "LEADS"
      ? prisma.lead.findMany({
          where: { organizationId, deletedAt: null },
          select: { phone: true },
        })
      : Promise.resolve([]),
    entityType === "STAFF"
      ? prisma.staff.findMany({
          where: { organizationId, deletedAt: null },
          select: { phone: true, email: true },
        })
      : Promise.resolve([]),
  ]);

  const memberByPhone = new Map(existingMembers.map((m) => [normalizePhone(m.phone), m]));
  const planByName = new Map(existingPlans.map((p) => [p.name.toLowerCase().trim(), p]));
  const leadPhoneSet = new Set(existingLeads.map((l) => normalizePhone(l.phone)));
  const staffPhoneSet = new Set(existingStaff.map((s) => normalizePhone(s.phone)));

  const seenInCsv = new Set<string>();
  let duplicateRows = 0;

  for (let i = 0; i < rawRows.length; i++) {
    const rowNumber = i + 2; // 1-indexed header + row
    const raw = rawRows[i]!;
    const mapped = applyMapping(raw, mapping);
    let rowError: ImportRowError | null = null;

    if (entityType === "MEMBERS") {
      const phone = normalizePhone(mapped.phone ?? "");
      if (!mapped.fullName || mapped.fullName.length < 2) {
        rowError = { rowNumber, field: "fullName", message: "Full name is required (min 2 chars)", code: "VALIDATION_ERROR", raw };
      } else if (!phone || phone.length < 8) {
        rowError = { rowNumber, field: "phone", message: "Valid phone number is required", code: "VALIDATION_ERROR", raw };
      } else if (memberByPhone.has(phone) || seenInCsv.has(phone)) {
        duplicateRows += 1;
        rowError = { rowNumber, field: "phone", message: `Duplicate member phone: ${phone}`, code: "DUPLICATE", raw };
      } else {
        seenInCsv.add(phone);
      }
    } else if (entityType === "MEMBERSHIP_PLANS") {
      const name = (mapped.name ?? "").trim();
      if (!name) {
        rowError = { rowNumber, field: "name", message: "Plan name is required", code: "VALIDATION_ERROR", raw };
      } else if (!isValidNumber(mapped.durationValue) || Number(mapped.durationValue) <= 0) {
        rowError = { rowNumber, field: "durationValue", message: "Positive durationValue is required", code: "VALIDATION_ERROR", raw };
      } else if (!isValidNumber(mapped.priceInr)) {
        rowError = { rowNumber, field: "priceInr", message: "Valid numeric priceInr is required", code: "VALIDATION_ERROR", raw };
      } else if (planByName.has(name.toLowerCase()) || seenInCsv.has(name.toLowerCase())) {
        duplicateRows += 1;
        rowError = { rowNumber, field: "name", message: `Duplicate plan name: ${name}`, code: "DUPLICATE", raw };
      } else {
        seenInCsv.add(name.toLowerCase());
      }
    } else if (entityType === "ACTIVE_MEMBERSHIPS") {
      const phone = normalizePhone(mapped.memberPhone ?? "");
      const planName = (mapped.planName ?? "").trim().toLowerCase();
      if (!phone || !memberByPhone.has(phone)) {
        rowError = { rowNumber, field: "memberPhone", message: `Member with phone '${phone}' not found`, code: "REFERENCE_NOT_FOUND", raw };
      } else if (!planName || !planByName.has(planName)) {
        rowError = { rowNumber, field: "planName", message: `Membership plan '${mapped.planName}' not found`, code: "REFERENCE_NOT_FOUND", raw };
      } else if (!parseOptionalDate(mapped.startDate) || !parseOptionalDate(mapped.endDate)) {
        rowError = { rowNumber, field: "startDate", message: "Valid startDate and endDate (YYYY-MM-DD) are required", code: "VALIDATION_ERROR", raw };
      }
    } else if (entityType === "PAYMENT_HISTORY") {
      const phone = normalizePhone(mapped.memberPhone ?? "");
      if (!phone || !memberByPhone.has(phone)) {
        rowError = { rowNumber, field: "memberPhone", message: `Member with phone '${phone}' not found`, code: "REFERENCE_NOT_FOUND", raw };
      } else if (!isValidNumber(mapped.amountInr) || Number(mapped.amountInr) <= 0) {
        rowError = { rowNumber, field: "amountInr", message: "Positive amountInr is required", code: "VALIDATION_ERROR", raw };
      } else if (!parseOptionalDate(mapped.paidAt)) {
        rowError = { rowNumber, field: "paidAt", message: "Valid paidAt date is required", code: "VALIDATION_ERROR", raw };
      }
    } else if (entityType === "OUTSTANDING_BALANCES") {
      const phone = normalizePhone(mapped.memberPhone ?? "");
      if (!phone || !memberByPhone.has(phone)) {
        rowError = { rowNumber, field: "memberPhone", message: `Member with phone '${phone}' not found`, code: "REFERENCE_NOT_FOUND", raw };
      } else if (!isValidNumber(mapped.balanceDueInr) || Number(mapped.balanceDueInr) <= 0) {
        rowError = { rowNumber, field: "balanceDueInr", message: "Positive balanceDueInr is required", code: "VALIDATION_ERROR", raw };
      }
    } else if (entityType === "LEADS") {
      const phone = normalizePhone(mapped.phone ?? "");
      if (!mapped.fullName || mapped.fullName.length < 2) {
        rowError = { rowNumber, field: "fullName", message: "Lead fullName is required", code: "VALIDATION_ERROR", raw };
      } else if (!phone || phone.length < 8) {
        rowError = { rowNumber, field: "phone", message: "Valid phone is required", code: "VALIDATION_ERROR", raw };
      } else if (leadPhoneSet.has(phone) || seenInCsv.has(phone)) {
        duplicateRows += 1;
        rowError = { rowNumber, field: "phone", message: `Duplicate lead phone: ${phone}`, code: "DUPLICATE", raw };
      } else {
        seenInCsv.add(phone);
      }
    } else if (entityType === "STAFF") {
      const phone = normalizePhone(mapped.phone ?? "");
      if (!mapped.fullName || mapped.fullName.length < 2) {
        rowError = { rowNumber, field: "fullName", message: "Staff fullName is required", code: "VALIDATION_ERROR", raw };
      } else if (!phone || phone.length < 8) {
        rowError = { rowNumber, field: "phone", message: "Valid phone is required", code: "VALIDATION_ERROR", raw };
      } else if (staffPhoneSet.has(phone) || seenInCsv.has(phone)) {
        duplicateRows += 1;
        rowError = { rowNumber, field: "phone", message: `Duplicate staff phone: ${phone}`, code: "DUPLICATE", raw };
      } else {
        seenInCsv.add(phone);
      }
    }

    if (rowError) {
      errors.push(rowError);
    } else {
      validItems.push({ rowNumber, mapped });
    }

    if (previewRows.length < 25) {
      previewRows.push({ rowNumber, mapped, valid: !rowError });
    }
  }

  return {
    validItems,
    errors,
    duplicateRows,
    previewRows,
    memberByPhone,
    planByName,
  };
}

export async function previewCsvImport(
  auth: AuthenticatedContext,
  input: {
    entityType: DataImportEntityType;
    fileName: string;
    csvContent: string;
    columnMapping?: Record<string, string>;
  }
): Promise<ImportPreviewResult> {
  const rawRows = parseCsvToRecords(input.csvContent);
  if (rawRows.length === 0) {
    throw new AppError("CSV file contains no data rows", 400);
  }
  const headers = Object.keys(rawRows[0] ?? {});
  const resolvedMapping = buildAutoMapping(headers, input.entityType, input.columnMapping);

  const validated = await validateRows({
    organizationId: auth.organizationId,
    entityType: input.entityType,
    rawRows,
    mapping: resolvedMapping,
  });

  await prisma.dataImportJob.create({
    data: {
      organizationId: auth.organizationId,
      uploadedByUserId: auth.userId,
      entityType: input.entityType,
      fileName: input.fileName.slice(0, 200),
      status: "DRY_RUN",
      totalRows: rawRows.length,
      validRows: validated.validItems.length,
      skippedRows: validated.duplicateRows,
      failedRows: validated.errors.length - validated.duplicateRows,
      columnMappingJson: resolvedMapping as Prisma.InputJsonValue,
      errorsJson: validated.errors.slice(0, 200) as unknown as Prisma.InputJsonValue,
      summaryJson: { mode: "dry_run" },
    },
  });

  return {
    entityType: input.entityType,
    fileName: input.fileName,
    totalRows: rawRows.length,
    validRows: validated.validItems.length,
    duplicateRows: validated.duplicateRows,
    invalidRows: validated.errors.length,
    detectedHeaders: headers,
    resolvedMapping,
    previewRows: validated.previewRows,
    errors: validated.errors.slice(0, 200),
  };
}

export async function executeCsvImport(
  auth: AuthenticatedContext,
  input: {
    entityType: DataImportEntityType;
    fileName: string;
    csvContent: string;
    branchId?: string;
    columnMapping?: Record<string, string>;
    atomic?: boolean;
  }
) {
  const rawRows = parseCsvToRecords(input.csvContent);
  if (rawRows.length === 0) {
    throw new AppError("CSV file contains no data rows", 400);
  }
  if (rawRows.length > 2000) {
    throw new AppError("Maximum 2000 rows per CSV import batch", 400);
  }

  const branchId = await resolveTargetBranchId(auth.organizationId, input.branchId);
  const headers = Object.keys(rawRows[0] ?? {});
  const resolvedMapping = buildAutoMapping(headers, input.entityType, input.columnMapping);

  const validated = await validateRows({
    organizationId: auth.organizationId,
    entityType: input.entityType,
    rawRows,
    mapping: resolvedMapping,
  });

  if (input.atomic && validated.errors.length > 0) {
    throw new AppError(
      `Atomic import aborted: ${validated.errors.length} invalid or duplicate row(s) detected`,
      422,
      validated.errors.slice(0, 20),
      "IMPORT_VALIDATION_FAILED"
    );
  }

  const job = await prisma.dataImportJob.create({
    data: {
      organizationId: auth.organizationId,
      branchId,
      uploadedByUserId: auth.userId,
      entityType: input.entityType,
      fileName: input.fileName.slice(0, 200),
      status: "PROCESSING",
      totalRows: rawRows.length,
      validRows: validated.validItems.length,
      columnMappingJson: resolvedMapping as Prisma.InputJsonValue,
    },
  });

  const runtimeErrors: ImportRowError[] = [...validated.errors];
  let importedRows = 0;

  for (const item of validated.validItems) {
    const m = item.mapped;
    try {
      await prisma.$transaction(async (tx) => {
        if (input.entityType === "MEMBERS") {
          const code = `MEM-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
          const genderVal = (["MALE", "FEMALE", "OTHER"].includes((m.gender ?? "").toUpperCase())
            ? (m.gender ?? "").toUpperCase()
            : "MALE") as Gender;
          const statusVal = (["ACTIVE", "EXPIRED", "FROZEN", "INACTIVE"].includes((m.status ?? "").toUpperCase())
            ? (m.status ?? "").toUpperCase()
            : "ACTIVE") as MemberStatus;
          await tx.member.create({
            data: {
              organizationId: auth.organizationId,
              branchId,
              memberCode: code,
              fullName: m.fullName!,
              phone: normalizePhone(m.phone!),
              email: m.email || null,
              gender: genderVal,
              dateOfBirth: parseOptionalDate(m.dateOfBirth),
              address: m.address || null,
              emergencyContactName: m.emergencyContactName || null,
              emergencyContactPhone: m.emergencyContactPhone || null,
              joinDate: parseOptionalDate(m.joinDate) ?? new Date(),
              status: statusVal,
            },
          });
        } else if (input.entityType === "MEMBERSHIP_PLANS") {
          const unitRaw = (m.durationUnit ?? "MONTHS").toUpperCase();
          const durationUnit = (["DAYS", "MONTHS", "YEARS"].includes(unitRaw) ? unitRaw : "MONTHS") as PlanDurationUnit;
          const durationValue = Math.max(1, Number(m.durationValue ?? 1));
          const durationDays =
            durationUnit === "DAYS" ? durationValue : durationUnit === "YEARS" ? durationValue * 365 : durationValue * 30;
          const priceInr = Number(m.priceInr ?? 0);
          const gstPct = isValidNumber(m.taxRatePct) ? Number(m.taxRatePct) : 18;
          const code = `PLN-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
          await tx.membershipPlan.create({
            data: {
              organizationId: auth.organizationId,
              code,
              name: m.name!,
              category: m.category || "Standard",
              durationValue,
              durationUnit,
              durationDays,
              priceInr,
              gstPct,
              finalPriceInr: Number((priceInr * (1 + gstPct / 100)).toFixed(2)),
              description: m.description || null,
            },
          });
        } else if (input.entityType === "ACTIVE_MEMBERSHIPS") {
          const member = validated.memberByPhone.get(normalizePhone(m.memberPhone!))!;
          const plan = validated.planByName.get(m.planName!.toLowerCase().trim())!;
          const finalAmt = isValidNumber(m.finalAmountInr) ? Number(m.finalAmountInr) : Number(plan.priceInr);
          const statusVal = (["ACTIVE", "FROZEN", "EXPIRED"].includes((m.status ?? "").toUpperCase())
            ? (m.status ?? "").toUpperCase()
            : "ACTIVE") as MembershipStatus;
          await tx.membership.create({
            data: {
              organizationId: auth.organizationId,
              branchId,
              memberId: member.id,
              membershipPlanId: plan.id,
              startDate: parseOptionalDate(m.startDate)!,
              endDate: parseOptionalDate(m.endDate)!,
              basePriceInr: finalAmt,
              finalAmountInr: finalAmt,
              paymentStatus: "PAID",
              status: statusVal,
              createdByUserId: auth.userId,
            },
          });
        } else if (input.entityType === "PAYMENT_HISTORY") {
          const member = validated.memberByPhone.get(normalizePhone(m.memberPhone!))!;
          const receiptNo = await generateNextDocumentNumber(tx, {
            organizationId: auth.organizationId,
            prefix: "RCP",
          });
          const methodRaw = (m.method ?? "UPI").toUpperCase();
          const method = (["UPI", "CASH", "CARD", "BANK_TRANSFER", "ONLINE", "CHEQUE", "OTHER"].includes(methodRaw)
            ? methodRaw
            : "OTHER") as PaymentMethod;
          await tx.payment.create({
            data: {
              organizationId: auth.organizationId,
              branchId,
              memberId: member.id,
              receiptNo,
              amountInr: Number(m.amountInr!),
              method,
              status: "PAID",
              paidAt: parseOptionalDate(m.paidAt) ?? new Date(),
              referenceId: m.referenceId || null,
              notes: m.notes || "Imported via CSV",
              createdByUserId: auth.userId,
            },
          });
        } else if (input.entityType === "OUTSTANDING_BALANCES") {
          const member = validated.memberByPhone.get(normalizePhone(m.memberPhone!))!;
          const invoiceNo = await generateNextDocumentNumber(tx, {
            organizationId: auth.organizationId,
            prefix: "INV",
          });
          const balance = Number(m.balanceDueInr!);
          await tx.invoice.create({
            data: {
              organizationId: auth.organizationId,
              branchId,
              memberId: member.id,
              invoiceNo,
              subtotalInr: balance,
              totalInr: balance,
              balanceDueInr: balance,
              status: "PENDING",
              issuedAt: new Date(),
              dueDate: parseOptionalDate(m.dueDate) ?? new Date(),
              notes: m.description || "Opening balance imported via CSV",
            },
          });
        } else if (input.entityType === "LEADS") {
          const sourceRaw = (m.source ?? "WALK_IN").toUpperCase();
          const source = (["WALK_IN", "INSTAGRAM", "REFERRAL", "GOOGLE", "WEBSITE", "WHATSAPP", "OTHER"].includes(sourceRaw)
            ? sourceRaw
            : "OTHER") as LeadSource;
          const stageRaw = (m.stage ?? "NEW").toUpperCase();
          const stage = (["NEW", "CONTACTED", "TRIAL_BOOKED", "FOLLOW_UP"].includes(stageRaw)
            ? stageRaw
            : "NEW") as LeadStage;
          await tx.lead.create({
            data: {
              organizationId: auth.organizationId,
              branchId,
              fullName: m.fullName!,
              phone: normalizePhone(m.phone!),
              email: m.email || null,
              source,
              stage,
              notes: m.notes || null,
            },
          });
        } else if (input.entityType === "STAFF") {
          const empCode = `EMP-${crypto.randomBytes(3).toString("hex").toUpperCase()}`;
          const roleType = (m.roleType ?? "STAFF").toUpperCase();
          const staff = await tx.staff.create({
            data: {
              organizationId: auth.organizationId,
              branchId,
              employeeCode: empCode,
              fullName: m.fullName!,
              designation: roleType,
              phone: normalizePhone(m.phone!),
              email: m.email || `${empCode.toLowerCase()}@imported.local`,
              baseSalaryInr: isValidNumber(m.monthlySalaryInr) ? Number(m.monthlySalaryInr) : 0,
            },
          });
          if (roleType === "TRAINER") {
            await tx.trainer.create({
              data: {
                organizationId: auth.organizationId,
                branchId,
                staffId: staff.id,
                employeeCode: empCode,
                fullName: m.fullName!,
                phone: normalizePhone(m.phone!),
                email: m.email || `${empCode.toLowerCase()}@imported.local`,
                specialty: m.specialization || "General Fitness",
              },
            });
          }
        }
      });
      importedRows += 1;
    } catch (err) {
      runtimeErrors.push({
        rowNumber: item.rowNumber,
        field: "row",
        message: err instanceof Error ? err.message : "Database write failed",
        code: "WRITE_ERROR",
        raw: item.mapped,
      });
    }
  }

  const finalStatus =
    importedRows === rawRows.length
      ? "COMPLETED"
      : importedRows > 0
        ? "PARTIAL"
        : "FAILED";

  const updatedJob = await prisma.dataImportJob.update({
    where: { id: job.id },
    data: {
      status: finalStatus,
      importedRows,
      skippedRows: validated.duplicateRows,
      failedRows: runtimeErrors.length,
      errorsJson: runtimeErrors.slice(0, 200) as unknown as Prisma.InputJsonValue,
      completedAt: new Date(),
      summaryJson: {
        atomic: Boolean(input.atomic),
        importedRows,
        skippedDuplicates: validated.duplicateRows,
        failedRows: runtimeErrors.length,
      },
    },
  });

  await recordAuditLog({
    organizationId: auth.organizationId,
    actorUserId: auth.userId,
    action: "DATA_IMPORT_EXECUTED",
    targetType: "DataImportJob",
    targetId: updatedJob.id,
    metadata: {
      entityType: input.entityType,
      totalRows: rawRows.length,
      importedRows,
      failedRows: runtimeErrors.length,
    },
  });

  return {
    jobId: updatedJob.id,
    status: updatedJob.status,
    totalRows: rawRows.length,
    importedRows,
    skippedDuplicates: validated.duplicateRows,
    failedRows: runtimeErrors.length,
    errors: runtimeErrors.slice(0, 200),
  };
}
