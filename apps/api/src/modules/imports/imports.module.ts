import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  PhoneE164Schema,
  PreviewImportSchema,
  type PreviewImportInput,
} from '@fitledger/shared';
import { ImportStatus, MemberStatus } from '@fitledger/db';
import {
  Auth,
  CurrentAuth,
  assertBranchAccess,
  type AuthPrincipal,
} from '../../common/guards/auth.guards';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService, extractRequestMeta, type RequestMeta } from '../audit/audit.module';
import { escapeCsvCell } from '../billing/tax-invoice.util';

export function parseCsvMatrix(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]!;
    const next = clean[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r' && next === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cell = '';
        i++;
      } else if (ch === '\n' || ch === '\r') {
        row.push(cell.trim());
        if (row.some((c) => c.length > 0)) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) rows.push(row);
  return rows;
}

@Injectable()
export class ImportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditService: AuditService,
  ) {}

  async previewMemberCsv(auth: AuthPrincipal, input: PreviewImportInput) {
    assertBranchAccess(auth, input.branchId);
    const accountId = auth.accountId!;
    const matrix = parseCsvMatrix(input.csvContent);
    if (matrix.length < 2) {
      throw new BadRequestException('CSV must contain a header row and at least one data row.');
    }

    const headers = matrix[0]!;
    const dataRows = matrix.slice(1);
    const colName = input.mapping.fullName ?? 'fullName';
    const colPhone = input.mapping.phone ?? 'phone';
    const colEmail = input.mapping.email ?? 'email';
    const colSource = input.mapping.source ?? 'source';

    const existingPhones = new Set(
      (
        await this.prisma.db.member.findMany({
          where: { deletedAt: null },
          select: { phone: true },
        })
      ).map((m) => m.phone),
    );

    const seenInFile = new Set<string>();
    const parsedRows: Array<{
      rowNumber: number;
      rawJson: Record<string, string>;
      errorMessage: string | null;
    }> = [];

    let validRows = 0;
    let errorRows = 0;

    dataRows.forEach((cells, idx) => {
      const record: Record<string, string> = {};
      headers.forEach((h, colIdx) => {
        record[h] = cells[colIdx] ?? '';
      });

      const fullName = (record[colName] ?? '').trim();
      const phone = (record[colPhone] ?? '').trim();
      const email = (record[colEmail] ?? '').trim();
      const source = (record[colSource] ?? 'csv_import').trim();

      let err: string | null = null;
      if (fullName.length < 2) {
        err = 'fullName must be at least 2 characters';
      } else if (!PhoneE164Schema.safeParse(phone).success) {
        err = 'phone must be in E.164 format (e.g. +919876543210)';
      } else if (existingPhones.has(phone)) {
        err = `Duplicate phone already exists in account: ${phone}`;
      } else if (seenInFile.has(phone)) {
        err = `Duplicate phone within CSV batch: ${phone}`;
      }

      if (!err) {
        seenInFile.add(phone);
        validRows++;
      } else {
        errorRows++;
      }

      parsedRows.push({
        rowNumber: idx + 2,
        rawJson: { fullName, phone, email, source },
        errorMessage: err,
      });
    });

    const batch = await this.prisma.db.importBatch.create({
      data: {
        accountId,
        branchId: input.branchId,
        entityType: 'MEMBERS',
        fileKey: `inline-csv-${Date.now()}`,
        mappingJson: input.mapping as object,
        status: ImportStatus.DRY_RUN_READY,
        totalRows: parsedRows.length,
        validRows,
        errorRows,
        createdBy: auth.userId,
        rows: {
          create: parsedRows.map((r) => ({
            accountId,
            rowNumber: r.rowNumber,
            rawJson: r.rawJson as object,
            errorMessage: r.errorMessage,
          })),
        },
      },
      include: {
        rows: { orderBy: { rowNumber: 'asc' }, take: 50 },
      },
    });

    return batch;
  }

  async commitBatch(auth: AuthPrincipal, batchId: string, meta: RequestMeta) {
    const accountId = auth.accountId!;
    const batch = await this.prisma.db.importBatch.findFirst({
      where: { id: batchId },
      include: { rows: { orderBy: { rowNumber: 'asc' } } },
    });
    if (!batch) throw new NotFoundException('Import batch not found');
    assertBranchAccess(auth, batch.branchId);

    if (batch.status !== ImportStatus.DRY_RUN_READY) {
      throw new BadRequestException(`Batch is in status ${batch.status} and cannot be committed.`);
    }

    const validRows = batch.rows.filter((r) => !r.errorMessage);
    const createdIds: string[] = [];

    await this.prisma.raw.$transaction(async (tx) => {
      for (const row of validRows) {
        const raw = row.rawJson as { fullName: string; phone: string; email?: string; source?: string };
        const updatedBranch = await tx.branch.update({
          where: { id: batch.branchId },
          data: { memberCodeNextSeq: { increment: 1 } },
        });
        const memberCode = `${updatedBranch.memberCodePrefix}-${updatedBranch.memberCodeNextSeq - 1}`;
        const member = await tx.member.create({
          data: {
            accountId,
            branchId: batch.branchId,
            memberCode,
            fullName: raw.fullName,
            phone: raw.phone,
            email: raw.email || undefined,
            source: raw.source || 'csv_import',
            status: MemberStatus.LEAD,
            qrSecret: randomBytes(16).toString('hex'),
            createdBy: auth.userId,
          },
        });
        createdIds.push(member.id);
        await tx.importRow.update({
          where: { id: row.id },
          data: { createdMemberId: member.id },
        });
      }

      await tx.importBatch.update({
        where: { id: batch.id },
        data: { status: ImportStatus.COMPLETED },
      });
    });

    await this.auditService.log({
      accountId,
      branchId: batch.branchId,
      actorUserId: auth.userId,
      action: 'import.batch.committed',
      entityType: 'ImportBatch',
      entityId: batch.id,
      afterJson: { importedCount: createdIds.length },
      ...meta,
    });

    return { batchId: batch.id, status: ImportStatus.COMPLETED, importedCount: createdIds.length };
  }

  async rollbackBatch(auth: AuthPrincipal, batchId: string, meta: RequestMeta) {
    const accountId = auth.accountId!;
    const batch = await this.prisma.db.importBatch.findFirst({
      where: { id: batchId },
      include: { rows: true },
    });
    if (!batch) throw new NotFoundException('Import batch not found');
    assertBranchAccess(auth, batch.branchId);

    const memberIds = batch.rows
      .map((r) => r.createdMemberId)
      .filter((id): id is string => Boolean(id));

    if (memberIds.length > 0) {
      await this.prisma.db.member.updateMany({
        where: { id: { in: memberIds } },
        data: { deletedAt: new Date(), status: MemberStatus.CANCELLED },
      });
    }

    await this.prisma.db.importBatch.update({
      where: { id: batch.id },
      data: { status: ImportStatus.ROLLED_BACK },
    });

    await this.auditService.log({
      accountId,
      branchId: batch.branchId,
      actorUserId: auth.userId,
      action: 'import.batch.rolled_back',
      entityType: 'ImportBatch',
      entityId: batch.id,
      afterJson: { rolledBackMembers: memberIds.length },
      ...meta,
    });

    return { batchId: batch.id, status: ImportStatus.ROLLED_BACK, rolledBackMembers: memberIds.length };
  }

  async getErrorCsv(auth: AuthPrincipal, batchId: string): Promise<string> {
    const batch = await this.prisma.db.importBatch.findFirst({
      where: { id: batchId },
      include: { rows: { where: { errorMessage: { not: null } }, orderBy: { rowNumber: 'asc' } } },
    });
    if (!batch) throw new NotFoundException('Import batch not found');
    assertBranchAccess(auth, batch.branchId);

    const lines = ['rowNumber,fullName,phone,email,error'];
    for (const row of batch.rows) {
      const r = row.rawJson as Record<string, string>;
      lines.push(
        [row.rowNumber, r.fullName, r.phone, r.email, row.errorMessage]
          .map(escapeCsvCell)
          .join(','),
      );
    }
    return lines.join('\n');
  }
}

@ApiTags('Imports')
@ApiBearerAuth()
@Controller('imports')
export class ImportsController {
  constructor(private readonly importsService: ImportsService) {}

  @Post('members/preview')
  @Auth('member.import')
  @ApiOperation({ summary: 'Dry-run CSV/Excel member import with validation & duplicate report' })
  preview(
    @CurrentAuth() auth: AuthPrincipal,
    @Body(new ZodValidationPipe(PreviewImportSchema)) body: PreviewImportInput,
  ) {
    return this.importsService.previewMemberCsv(auth, body);
  }

  @Post(':batchId/commit')
  @Auth('member.import')
  @ApiOperation({ summary: 'Commit valid rows from an import batch' })
  commit(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('batchId') batchId: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.importsService.commitBatch(auth, batchId, extractRequestMeta(req));
  }

  @Post(':batchId/rollback')
  @Auth('member.import')
  @ApiOperation({ summary: 'Rollback a committed member import batch' })
  rollback(
    @CurrentAuth() auth: AuthPrincipal,
    @Param('batchId') batchId: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.importsService.rollbackBatch(auth, batchId, extractRequestMeta(req));
  }

  @Get(':batchId/errors.csv')
  @Auth('member.import')
  @Header('Content-Type', 'text/csv; charset=utf-8')
  @ApiOperation({ summary: 'Download CSV of invalid rows from an import batch' })
  errorCsv(@CurrentAuth() auth: AuthPrincipal, @Param('batchId') batchId: string) {
    return this.importsService.getErrorCsv(auth, batchId);
  }
}

@Module({
  controllers: [ImportsController],
  providers: [ImportsService],
  exports: [ImportsService],
})
export class ImportsModule {}

