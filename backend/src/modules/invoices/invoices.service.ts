import { InvoiceStatus, Prisma, TaxMode } from "@prisma/client";
import { prisma } from "../../config/database";
import { AuthenticatedContext } from "../../middleware/tenantContext";
import { recordAuditLog } from "../../services/audit.service";
import { AppError } from "../../utils/apiResponse";
import {
  calculateInvoiceGstPaise,
  paiseToRupeeNumber,
  paiseToRupeeString,
  resolveInterState,
  toPaise,
} from "../billing/gst.utils";
import { generateNextDocumentNumber } from "../billing/sequence.service";
import { resolveTrainerScopeId } from "../members/members.utils";
import { buildInvoicePdfBuffer } from "./invoicePdf.utils";
import {
  CreateInvoiceInput,
  ListInvoicesQuery,
  UpdateDraftInvoiceInput,
} from "./invoices.validation";

function serializeInvoice(
  inv: Prisma.InvoiceGetPayload<object> & {
    member?: { id: string; memberCode: string; fullName: string; phone: string; email: string | null; state: string | null };
    branch?: { id: string; code: string; name: string; address: string };
    items?: Array<Prisma.InvoiceItemGetPayload<object>>;
    allocations?: Array<unknown>;
  }
) {
  return {
    id: inv.id,
    organizationId: inv.organizationId,
    branchId: inv.branchId,
    branch: inv.branch,
    memberId: inv.memberId,
    member: inv.member,
    membershipId: inv.membershipId,
    invoiceNo: inv.invoiceNo,
    subtotalInr: Number(inv.subtotalInr),
    discountInr: Number(inv.discountInr),
    cgstInr: Number(inv.cgstInr),
    sgstInr: Number(inv.sgstInr),
    igstInr: Number(inv.igstInr),
    taxTotalInr: Number(inv.taxTotalInr),
    totalInr: Number(inv.totalInr),
    amountPaidInr: Number(inv.amountPaidInr),
    balanceDueInr: Number(inv.balanceDueInr),
    taxMode: inv.taxMode,
    isInterState: inv.isInterState,
    placeOfSupplyState: inv.placeOfSupplyState,
    gstin: inv.gstin,
    notes: inv.notes,
    voidReason: inv.voidReason,
    voidedAt: inv.voidedAt,
    issuedAt: inv.issuedAt,
    issueDate: inv.issueDate,
    dueDate: inv.dueDate,
    status: inv.status,
    snapshotJson: inv.snapshotJson,
    items: inv.items?.map((item) => ({
      id: item.id,
      description: item.description,
      hsnSacCode: item.hsnSacCode,
      membershipPlanId: item.membershipPlanId,
      quantity: Number(item.quantity),
      unitPriceInr: Number(item.unitPriceInr),
      discountInr: Number(item.discountInr),
      taxRatePct: Number(item.taxRatePct),
      taxMode: item.taxMode,
      taxableAmountInr: Number(item.taxableAmountInr),
      cgstInr: Number(item.cgstInr),
      sgstInr: Number(item.sgstInr),
      igstInr: Number(item.igstInr),
      taxAmountInr: Number(item.taxAmountInr),
      lineTotalInr: Number(item.lineTotalInr),
    })),
    ...(inv.allocations ? { allocations: inv.allocations } : {}),
    createdAt: inv.createdAt,
    updatedAt: inv.updatedAt,
  };
}

function buildImmutableSnapshot(params: {
  invoiceNo: string;
  issueDate: Date;
  dueDate: Date;
  organization: {
    id: string;
    name: string;
    legalName: string;
    gstin: string | null;
    email: string;
    phone: string;
    address: string | null;
    city: string | null;
    state: string | null;
  };
  taxSettings: {
    legalName: string | null;
    gstin: string | null;
    state: string | null;
    gstEnabled: boolean;
  } | null;
  branch: { id: string; code: string; name: string; address: string; city: string; phone: string };
  member: {
    id: string;
    memberCode: string;
    fullName: string;
    phone: string;
    email: string | null;
    address: string | null;
    city: string | null;
    state: string | null;
  };
  placeOfSupplyState: string | null;
  isInterState: boolean;
  taxMode: TaxMode;
  subtotalInr: string;
  discountInr: string;
  cgstInr: string;
  sgstInr: string;
  igstInr: string;
  taxTotalInr: string;
  totalInr: string;
  items: Array<{
    description: string;
    hsnSacCode: string | null;
    quantity: string;
    unitPriceInr: string;
    discountInr: string;
    taxRatePct: string;
    taxMode: string;
    taxableAmountInr: string;
    cgstInr: string;
    sgstInr: string;
    igstInr: string;
    taxAmountInr: string;
    lineTotalInr: string;
  }>;
}): Prisma.InputJsonObject {
  return {
    capturedAt: new Date().toISOString(),
    invoiceNo: params.invoiceNo,
    issueDate: params.issueDate.toISOString(),
    dueDate: params.dueDate.toISOString(),
    seller: {
      organizationId: params.organization.id,
      name: params.organization.name,
      legalName: params.taxSettings?.legalName || params.organization.legalName,
      gstin: params.taxSettings?.gstin || params.organization.gstin,
      email: params.organization.email,
      phone: params.organization.phone,
      address: params.organization.address,
      city: params.organization.city,
      state: params.taxSettings?.state || params.organization.state,
    },
    branch: params.branch,
    buyer: params.member,
    taxTreatment: {
      gstEnabled: params.taxSettings?.gstEnabled ?? true,
      taxMode: params.taxMode,
      isInterState: params.isInterState,
      placeOfSupplyState: params.placeOfSupplyState,
    },
    totals: {
      subtotalInr: params.subtotalInr,
      discountInr: params.discountInr,
      cgstInr: params.cgstInr,
      sgstInr: params.sgstInr,
      igstInr: params.igstInr,
      taxTotalInr: params.taxTotalInr,
      totalInr: params.totalInr,
    },
    items: params.items,
  };
}

export async function createInvoice(
  caller: AuthenticatedContext,
  input: CreateInvoiceInput,
  ipAddress?: string
) {
  const [org, member] = await Promise.all([
    prisma.organization.findFirst({
      where: { id: caller.organizationId, deletedAt: null },
      include: { taxSettings: true },
    }),
    prisma.member.findFirst({
      where: {
        id: input.memberId,
        organizationId: caller.organizationId,
        deletedAt: null,
        status: { not: "ARCHIVED" },
      },
    }),
  ]);

  if (!org) throw new AppError("Organization not found", 404);
  if (!member) throw new AppError("Member not found in your organization", 404);

  const branchId = input.branchId ?? member.branchId;
  if (!caller.allBranchesAccess && !caller.branchIds.includes(branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const branch = await prisma.branch.findFirst({
    where: { id: branchId, organizationId: caller.organizationId, deletedAt: null },
    select: { id: true, code: true, name: true, address: true, city: true, phone: true },
  });
  if (!branch) throw new AppError("Branch not found in your organization", 404);

  if (input.membershipId) {
    const ms = await prisma.membership.findFirst({
      where: {
        id: input.membershipId,
        organizationId: caller.organizationId,
        memberId: member.id,
      },
      select: { id: true },
    });
    if (!ms) {
      throw new AppError("Membership not found for this member in your organization", 404);
    }
  }

  const gstEnabled = org.taxSettings?.gstEnabled ?? true;
  const defaultTaxRatePct = Number(org.taxSettings?.defaultTaxRatePct ?? 18);
  const taxMode = input.taxMode ?? org.taxSettings?.defaultTaxMode ?? TaxMode.EXCLUSIVE;
  const businessState = org.taxSettings?.state ?? org.state;
  const placeOfSupplyState = input.placeOfSupplyState ?? member.state ?? org.state ?? null;
  const isInterState = resolveInterState(businessState, placeOfSupplyState);

  const calc = calculateInvoiceGstPaise({
    items: input.items,
    invoiceDiscountInr: input.discountInr,
    defaultTaxRatePct,
    defaultTaxMode: taxMode,
    gstEnabled,
    isInterState,
  });

  const issueDate = input.issueDate ? new Date(input.issueDate) : new Date();
  const dueDate = input.dueDate
    ? new Date(input.dueDate)
    : new Date(issueDate.getTime() + 7 * 24 * 60 * 60 * 1000);
  if (dueDate < issueDate) {
    throw new AppError("Invoice dueDate cannot be earlier than issueDate", 400);
  }

  const gstin = org.taxSettings?.gstin ?? org.gstin ?? null;
  const invoicePrefix = org.taxSettings?.invoicePrefix ?? "INV";

  const created = await prisma.$transaction(
    async (tx) => {
      const invoiceNo = await generateNextDocumentNumber(tx, {
        organizationId: caller.organizationId,
        prefix: invoicePrefix,
        date: issueDate,
      });

      const snapshotJson = input.issueImmediately
        ? buildImmutableSnapshot({
            invoiceNo,
            issueDate,
            dueDate,
            organization: org,
            taxSettings: org.taxSettings,
            branch,
            member,
            placeOfSupplyState,
            isInterState,
            taxMode,
            subtotalInr: paiseToRupeeString(calc.subtotalPaise),
            discountInr: paiseToRupeeString(calc.discountPaise),
            cgstInr: paiseToRupeeString(calc.cgstPaise),
            sgstInr: paiseToRupeeString(calc.sgstPaise),
            igstInr: paiseToRupeeString(calc.igstPaise),
            taxTotalInr: paiseToRupeeString(calc.taxTotalPaise),
            totalInr: paiseToRupeeString(calc.totalPaise),
            items: calc.items.map((item) => ({
              description: item.description,
              hsnSacCode: item.hsnSacCode,
              quantity: item.quantity,
              unitPriceInr: paiseToRupeeString(item.unitPricePaise),
              discountInr: paiseToRupeeString(item.discountPaise),
              taxRatePct: item.taxRatePct,
              taxMode: item.taxMode,
              taxableAmountInr: paiseToRupeeString(item.taxablePaise),
              cgstInr: paiseToRupeeString(item.cgstPaise),
              sgstInr: paiseToRupeeString(item.sgstPaise),
              igstInr: paiseToRupeeString(item.igstPaise),
              taxAmountInr: paiseToRupeeString(item.taxPaise),
              lineTotalInr: paiseToRupeeString(item.lineTotalPaise),
            })),
          })
        : undefined;

      const invoice = await tx.invoice.create({
        data: {
          organizationId: caller.organizationId,
          branchId,
          memberId: member.id,
          membershipId: input.membershipId ?? null,
          invoiceNo,
          subtotalInr: paiseToRupeeString(calc.subtotalPaise),
          discountInr: paiseToRupeeString(calc.discountPaise),
          cgstInr: paiseToRupeeString(calc.cgstPaise),
          sgstInr: paiseToRupeeString(calc.sgstPaise),
          igstInr: paiseToRupeeString(calc.igstPaise),
          taxTotalInr: paiseToRupeeString(calc.taxTotalPaise),
          totalInr: paiseToRupeeString(calc.totalPaise),
          amountPaidInr: "0.00",
          balanceDueInr: paiseToRupeeString(calc.totalPaise),
          taxMode,
          isInterState,
          placeOfSupplyState,
          gstin,
          notes: input.notes ?? null,
          issueDate,
          dueDate,
          status: input.issueImmediately ? InvoiceStatus.ISSUED : InvoiceStatus.DRAFT,
          issuedAt: input.issueImmediately ? new Date() : null,
          issuedByUserId: input.issueImmediately ? caller.userId : null,
          createdByUserId: caller.userId,
          ...(snapshotJson ? { snapshotJson } : {}),
          items: {
            create: calc.items.map((item) => ({
              organizationId: caller.organizationId,
              membershipPlanId: item.membershipPlanId,
              description: item.description,
              hsnSacCode: item.hsnSacCode,
              quantity: item.quantity,
              unitPriceInr: paiseToRupeeString(item.unitPricePaise),
              discountInr: paiseToRupeeString(item.discountPaise),
              taxRatePct: item.taxRatePct,
              taxMode: item.taxMode,
              taxableAmountInr: paiseToRupeeString(item.taxablePaise),
              cgstInr: paiseToRupeeString(item.cgstPaise),
              sgstInr: paiseToRupeeString(item.sgstPaise),
              igstInr: paiseToRupeeString(item.igstPaise),
              taxAmountInr: paiseToRupeeString(item.taxPaise),
              lineTotalInr: paiseToRupeeString(item.lineTotalPaise),
            })),
          },
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, state: true } },
          branch: { select: { id: true, code: true, name: true, address: true } },
          items: true,
        },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId,
          memberId: member.id,
          actorUserId: caller.userId,
          type: input.issueImmediately ? "INVOICE_ISSUED" : "INVOICE_CREATED",
          title: `Invoice ${invoice.invoiceNo} (${invoice.status})`,
          description: `Amount INR ${paiseToRupeeString(calc.totalPaise)} due ${dueDate.toISOString().slice(0, 10)}`,
          metadata: { invoiceId: invoice.id, invoiceNo: invoice.invoiceNo },
        },
      });

      return invoice;
    },
    { timeout: 45000, maxWait: 20000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: input.issueImmediately ? "INVOICE_ISSUED" : "INVOICE_CREATED",
    targetType: "Invoice",
    targetId: created.id,
    metadata: { invoiceNo: created.invoiceNo, totalInr: paiseToRupeeNumber(calc.totalPaise) },
    ipAddress,
  });

  return serializeInvoice(created);
}

export async function listInvoices(caller: AuthenticatedContext, query: ListInvoicesQuery) {
  if (query.branchId && !caller.allBranchesAccess && !caller.branchIds.includes(query.branchId)) {
    throw new AppError("Forbidden: you do not have access to this branch", 403);
  }

  const trainerScopeId = await resolveTrainerScopeId(caller);
  const now = new Date();

  const where: Prisma.InvoiceWhereInput = {
    organizationId: caller.organizationId,
    ...(query.memberId ? { memberId: query.memberId } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.branchId
      ? { branchId: query.branchId }
      : caller.allBranchesAccess
        ? {}
        : { branchId: { in: caller.branchIds } }),
    ...(trainerScopeId ? { member: { assignedTrainerId: trainerScopeId } } : {}),
  };

  if (query.overdueOnly) {
    where.status = { in: ["ISSUED", "PARTIALLY_PAID", "PENDING", "OVERDUE"] };
    where.dueDate = { lt: now };
    where.balanceDueInr = { gt: 0 };
  }

  if (query.dateFrom || query.dateTo) {
    where.issueDate = {
      ...(query.dateFrom ? { gte: new Date(query.dateFrom) } : {}),
      ...(query.dateTo ? { lte: new Date(query.dateTo) } : {}),
    };
  }

  if (query.q) {
    where.OR = [
      { invoiceNo: { contains: query.q, mode: "insensitive" } },
      { member: { fullName: { contains: query.q, mode: "insensitive" } } },
      { member: { memberCode: { contains: query.q, mode: "insensitive" } } },
    ];
  }

  const skip = (query.page - 1) * query.limit;
  const [total, items] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      include: {
        member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, state: true } },
        branch: { select: { id: true, code: true, name: true, address: true } },
        items: true,
      },
      orderBy: { [query.sortBy]: query.sortOrder },
      skip,
      take: query.limit,
    }),
  ]);

  return {
    items: items.map(serializeInvoice),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / query.limit)),
    },
  };
}

async function getAuthorizedInvoiceOrThrow(caller: AuthenticatedContext, invoiceId: string) {
  const trainerScopeId = await resolveTrainerScopeId(caller);
  const inv = await prisma.invoice.findFirst({
    where: { id: invoiceId, organizationId: caller.organizationId },
    include: {
      member: {
        select: {
          id: true,
          memberCode: true,
          fullName: true,
          phone: true,
          email: true,
          address: true,
          city: true,
          state: true,
          assignedTrainerId: true,
        },
      },
      branch: { select: { id: true, code: true, name: true, address: true, city: true, phone: true } },
      items: true,
      allocations: {
        include: {
          payment: {
            select: {
              id: true,
              receiptNo: true,
              method: true,
              status: true,
              paidAt: true,
              amountInr: true,
              refundedAmountInr: true,
            },
          },
        },
      },
    },
  });

  if (!inv) throw new AppError("Invoice not found", 404);
  if (!caller.allBranchesAccess && !caller.branchIds.includes(inv.branchId)) {
    throw new AppError("Forbidden: invoice belongs to an unassigned branch", 403);
  }
  if (trainerScopeId && inv.member.assignedTrainerId !== trainerScopeId) {
    throw new AppError("Forbidden: trainer cannot access unassigned member invoice", 403);
  }
  return inv;
}

export async function getInvoiceById(caller: AuthenticatedContext, invoiceId: string) {
  const inv = await getAuthorizedInvoiceOrThrow(caller, invoiceId);
  return serializeInvoice(inv);
}

export async function updateDraftInvoice(
  caller: AuthenticatedContext,
  invoiceId: string,
  input: UpdateDraftInvoiceInput,
  ipAddress?: string
) {
  const existing = await getAuthorizedInvoiceOrThrow(caller, invoiceId);
  if (existing.status !== "DRAFT") {
    throw new AppError("Only DRAFT invoices can be edited; issued invoices are immutable", 409);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    include: { taxSettings: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  const gstEnabled = org.taxSettings?.gstEnabled ?? true;
  const defaultTaxRatePct = Number(org.taxSettings?.defaultTaxRatePct ?? 18);
  const taxMode = input.taxMode ?? existing.taxMode;
  const businessState = org.taxSettings?.state ?? org.state;
  const placeOfSupplyState =
    input.placeOfSupplyState !== undefined ? input.placeOfSupplyState : existing.placeOfSupplyState;
  const isInterState = resolveInterState(businessState, placeOfSupplyState);

  const sourceItems =
    input.items ??
    existing.items.map((item) => ({
      description: item.description,
      hsnSacCode: item.hsnSacCode,
      membershipPlanId: item.membershipPlanId,
      quantity: Number(item.quantity),
      unitPriceInr: Number(item.unitPriceInr),
      discountInr: Number(item.discountInr),
      taxRatePct: Number(item.taxRatePct),
      taxMode: item.taxMode,
    }));

  const extraDiscount = input.items
    ? input.discountInr ?? 0
    : input.discountInr !== undefined
      ? input.discountInr
      : 0;

  const calc = calculateInvoiceGstPaise({
    items: sourceItems,
    invoiceDiscountInr: extraDiscount,
    defaultTaxRatePct,
    defaultTaxMode: taxMode,
    gstEnabled,
    isInterState,
  });

  const dueDate = input.dueDate ? new Date(input.dueDate) : existing.dueDate;
  if (dueDate < existing.issueDate) {
    throw new AppError("Invoice dueDate cannot be earlier than issueDate", 400);
  }

  const updated = await prisma.$transaction(
    async (tx) => {
      await tx.invoiceItem.deleteMany({ where: { invoiceId: existing.id } });

      return tx.invoice.update({
        where: { id: existing.id },
        data: {
          dueDate,
          taxMode,
          isInterState,
          placeOfSupplyState,
          notes: input.notes !== undefined ? input.notes : existing.notes,
          subtotalInr: paiseToRupeeString(calc.subtotalPaise),
          discountInr: paiseToRupeeString(calc.discountPaise),
          cgstInr: paiseToRupeeString(calc.cgstPaise),
          sgstInr: paiseToRupeeString(calc.sgstPaise),
          igstInr: paiseToRupeeString(calc.igstPaise),
          taxTotalInr: paiseToRupeeString(calc.taxTotalPaise),
          totalInr: paiseToRupeeString(calc.totalPaise),
          balanceDueInr: paiseToRupeeString(calc.totalPaise),
          items: {
            create: calc.items.map((item) => ({
              organizationId: caller.organizationId,
              membershipPlanId: item.membershipPlanId,
              description: item.description,
              hsnSacCode: item.hsnSacCode,
              quantity: item.quantity,
              unitPriceInr: paiseToRupeeString(item.unitPricePaise),
              discountInr: paiseToRupeeString(item.discountPaise),
              taxRatePct: item.taxRatePct,
              taxMode: item.taxMode,
              taxableAmountInr: paiseToRupeeString(item.taxablePaise),
              cgstInr: paiseToRupeeString(item.cgstPaise),
              sgstInr: paiseToRupeeString(item.sgstPaise),
              igstInr: paiseToRupeeString(item.igstPaise),
              taxAmountInr: paiseToRupeeString(item.taxPaise),
              lineTotalInr: paiseToRupeeString(item.lineTotalPaise),
            })),
          },
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, state: true } },
          branch: { select: { id: true, code: true, name: true, address: true } },
          items: true,
        },
      });
    },
    { timeout: 45000, maxWait: 20000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "INVOICE_DRAFT_UPDATED",
    targetType: "Invoice",
    targetId: updated.id,
    ipAddress,
  });

  return serializeInvoice(updated);
}

export async function issueInvoice(
  caller: AuthenticatedContext,
  invoiceId: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedInvoiceOrThrow(caller, invoiceId);
  if (existing.status !== "DRAFT") {
    throw new AppError(`Invoice is already ${existing.status} and cannot be re-issued`, 409);
  }

  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    include: { taxSettings: true },
  });
  if (!org) throw new AppError("Organization not found", 404);

  const snapshotJson = buildImmutableSnapshot({
    invoiceNo: existing.invoiceNo,
    issueDate: existing.issueDate,
    dueDate: existing.dueDate,
    organization: org,
    taxSettings: org.taxSettings,
    branch: existing.branch,
    member: existing.member,
    placeOfSupplyState: existing.placeOfSupplyState,
    isInterState: existing.isInterState,
    taxMode: existing.taxMode,
    subtotalInr: existing.subtotalInr.toString(),
    discountInr: existing.discountInr.toString(),
    cgstInr: existing.cgstInr.toString(),
    sgstInr: existing.sgstInr.toString(),
    igstInr: existing.igstInr.toString(),
    taxTotalInr: existing.taxTotalInr.toString(),
    totalInr: existing.totalInr.toString(),
    items: existing.items.map((item) => ({
      description: item.description,
      hsnSacCode: item.hsnSacCode,
      quantity: item.quantity.toString(),
      unitPriceInr: item.unitPriceInr.toString(),
      discountInr: item.discountInr.toString(),
      taxRatePct: item.taxRatePct.toString(),
      taxMode: item.taxMode,
      taxableAmountInr: item.taxableAmountInr.toString(),
      cgstInr: item.cgstInr.toString(),
      sgstInr: item.sgstInr.toString(),
      igstInr: item.igstInr.toString(),
      taxAmountInr: item.taxAmountInr.toString(),
      lineTotalInr: item.lineTotalInr.toString(),
    })),
  });

  const updated = await prisma.$transaction(
    async (tx) => {
      const issued = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          status: InvoiceStatus.ISSUED,
          issuedAt: new Date(),
          issuedByUserId: caller.userId,
          gstin: org.taxSettings?.gstin ?? org.gstin ?? existing.gstin,
          balanceDueInr: existing.totalInr,
          snapshotJson,
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, state: true } },
          branch: { select: { id: true, code: true, name: true, address: true } },
          items: true,
        },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: existing.branchId,
          memberId: existing.memberId,
          actorUserId: caller.userId,
          type: "INVOICE_ISSUED",
          title: `Issued invoice ${existing.invoiceNo}`,
          description: `Immutable GST snapshot captured. Total INR ${existing.totalInr.toString()}`,
          metadata: { invoiceId: existing.id },
        },
      });

      return issued;
    },
    { timeout: 45000, maxWait: 20000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "INVOICE_ISSUED",
    targetType: "Invoice",
    targetId: updated.id,
    metadata: { invoiceNo: updated.invoiceNo },
    ipAddress,
  });

  return serializeInvoice(updated);
}

export async function voidInvoice(
  caller: AuthenticatedContext,
  invoiceId: string,
  reason: string,
  ipAddress?: string
) {
  const existing = await getAuthorizedInvoiceOrThrow(caller, invoiceId);
  if (existing.status === "VOID") {
    throw new AppError("Invoice is already voided", 409);
  }
  if (toPaise(existing.amountPaidInr) > 0) {
    throw new AppError(
      "Cannot void an invoice with settled payments; refund the linked payment(s) first",
      409
    );
  }

  const voided = await prisma.$transaction(
    async (tx) => {
      const updated = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          status: InvoiceStatus.VOID,
          voidReason: reason,
          voidedAt: new Date(),
          voidedByUserId: caller.userId,
          balanceDueInr: "0.00",
        },
        include: {
          member: { select: { id: true, memberCode: true, fullName: true, phone: true, email: true, state: true } },
          branch: { select: { id: true, code: true, name: true, address: true } },
          items: true,
        },
      });

      await tx.memberActivity.create({
        data: {
          organizationId: caller.organizationId,
          branchId: existing.branchId,
          memberId: existing.memberId,
          actorUserId: caller.userId,
          type: "INVOICE_VOIDED",
          title: `Voided invoice ${existing.invoiceNo}`,
          description: `Reason: ${reason}`,
          metadata: { invoiceId: existing.id },
        },
      });

      return updated;
    },
    { timeout: 45000, maxWait: 20000 }
  );

  await recordAuditLog({
    organizationId: caller.organizationId,
    actorUserId: caller.userId,
    action: "INVOICE_VOIDED",
    targetType: "Invoice",
    targetId: voided.id,
    metadata: { reason },
    ipAddress,
  });

  return serializeInvoice(voided);
}

export async function getInvoicePdf(caller: AuthenticatedContext, invoiceId: string) {
  const inv = await getAuthorizedInvoiceOrThrow(caller, invoiceId);
  const org = await prisma.organization.findFirst({
    where: { id: caller.organizationId },
    select: { name: true, legalName: true, gstin: true },
  });

  const snap = inv.snapshotJson as Record<string, unknown> | null;
  const seller = (snap?.seller as Record<string, string | null> | undefined) ?? undefined;
  const buyer = (snap?.buyer as Record<string, string | null> | undefined) ?? undefined;
  const snapBranch = (snap?.branch as Record<string, string> | undefined) ?? undefined;
  const snapTotals = (snap?.totals as Record<string, string> | undefined) ?? undefined;
  const snapItems = (snap?.items as Array<Record<string, string>> | undefined) ?? undefined;

  const pdfBuffer = buildInvoicePdfBuffer({
    invoiceNo: inv.invoiceNo,
    status: inv.status,
    issueDate: inv.issueDate.toISOString().slice(0, 10),
    dueDate: inv.dueDate.toISOString().slice(0, 10),
    organizationName: seller?.name || org?.name || "Gym Business",
    organizationLegalName: seller?.legalName || org?.legalName || org?.name || "Gym Business",
    gstin: seller?.gstin ?? inv.gstin ?? org?.gstin ?? null,
    branchName: snapBranch?.name || inv.branch.name,
    branchAddress: snapBranch?.address || inv.branch.address,
    placeOfSupply: inv.placeOfSupplyState,
    isInterState: inv.isInterState,
    memberName: buyer?.fullName || inv.member.fullName,
    memberCode: buyer?.memberCode || inv.member.memberCode,
    memberPhone: buyer?.phone || inv.member.phone,
    memberEmail: buyer?.email ?? inv.member.email,
    items: (snapItems ?? inv.items.map((item) => ({
      description: item.description,
      quantity: item.quantity.toString(),
      unitPriceInr: item.unitPriceInr.toString(),
      discountInr: item.discountInr.toString(),
      taxRatePct: item.taxRatePct.toString(),
      taxAmountInr: item.taxAmountInr.toString(),
      lineTotalInr: item.lineTotalInr.toString(),
    }))).map((i) => ({
      description: String(i.description),
      quantity: String(i.quantity),
      unitPriceInr: String(i.unitPriceInr),
      discountInr: String(i.discountInr),
      taxRatePct: String(i.taxRatePct),
      taxAmountInr: String(i.taxAmountInr),
      lineTotalInr: String(i.lineTotalInr),
    })),
    subtotalInr: snapTotals?.subtotalInr || inv.subtotalInr.toString(),
    discountInr: snapTotals?.discountInr || inv.discountInr.toString(),
    cgstInr: snapTotals?.cgstInr || inv.cgstInr.toString(),
    sgstInr: snapTotals?.sgstInr || inv.sgstInr.toString(),
    igstInr: snapTotals?.igstInr || inv.igstInr.toString(),
    taxTotalInr: snapTotals?.taxTotalInr || inv.taxTotalInr.toString(),
    totalInr: snapTotals?.totalInr || inv.totalInr.toString(),
    amountPaidInr: inv.amountPaidInr.toString(),
    balanceDueInr: inv.balanceDueInr.toString(),
  });

  return { filename: `${inv.invoiceNo}.pdf`, buffer: pdfBuffer };
}
