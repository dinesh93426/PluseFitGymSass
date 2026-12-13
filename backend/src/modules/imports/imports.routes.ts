import { DataImportEntityType } from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../../config/database";
import { authenticate, requireOrganization, requirePermission } from "../../middleware/auth";
import { validateRequest } from "../../middleware/validateRequest";
import { sendSuccess } from "../../utils/apiResponse";
import { executeCsvImport, previewCsvImport } from "./imports.service";
import { generateCsvTemplate, IMPORT_ENTITY_SCHEMAS } from "./imports.templates";

const router = Router();

const entityParamSchema = z.object({
  entityType: z.nativeEnum(DataImportEntityType),
});

const importPayloadSchema = z.object({
  entityType: z.nativeEnum(DataImportEntityType),
  fileName: z.string().trim().min(1).max(200).default("import.csv"),
  csvContent: z.string().min(3).max(5_000_000),
  branchId: z.string().uuid().optional(),
  columnMapping: z.record(z.string()).optional(),
  atomic: z.boolean().optional().default(false),
});

router.use(authenticate, requireOrganization);

router.get("/schemas", requirePermission("members.view"), (_req, res) => {
  return sendSuccess(res, "CSV import schemas retrieved", IMPORT_ENTITY_SCHEMAS);
});

router.get(
  "/templates/:entityType",
  requirePermission("members.view"),
  validateRequest({ params: entityParamSchema }),
  (req, res) => {
    const entityType = req.params.entityType as DataImportEntityType;
    const csv = generateCsvTemplate(entityType);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="fitboat-${entityType.toLowerCase()}-template.csv"`
    );
    return res.status(200).send(csv);
  }
);

router.post(
  "/preview",
  requirePermission("members.manage"),
  validateRequest({ body: importPayloadSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof importPayloadSchema>;
      const result = await previewCsvImport(req.auth!, body);
      return sendSuccess(res, "CSV dry-run preview generated", result);
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/execute",
  requirePermission("members.manage"),
  validateRequest({ body: importPayloadSchema }),
  async (req, res, next) => {
    try {
      const body = req.body as z.infer<typeof importPayloadSchema>;
      const result = await executeCsvImport(req.auth!, body);
      return sendSuccess(res, "CSV import processed", result);
    } catch (err) {
      next(err);
    }
  }
);

router.get("/history", requirePermission("members.view"), async (req, res, next) => {
  try {
    const jobs = await prisma.dataImportJob.findMany({
      where: { organizationId: req.auth!.organizationId },
      orderBy: { createdAt: "desc" },
      take: 50,
    });
    return sendSuccess(res, "Import history retrieved", jobs);
  } catch (err) {
    next(err);
  }
});

export default router;
