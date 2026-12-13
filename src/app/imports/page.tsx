"use client";

import React, { useEffect, useState } from "react";
import { Download, FileSpreadsheet, Play, CheckCircle2, AlertCircle } from "lucide-react";
import { toast } from "sonner";
import { getAccessToken } from "@/api/client";
import { API_ENDPOINTS } from "@/api/endpoints";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  ImportEntityType,
  ImportExecuteResponse,
  ImportJobRecord,
  ImportPreviewResponse,
  platformService,
} from "@/services/platform.service";

const ENTITY_OPTIONS: Array<{ value: ImportEntityType; label: string }> = [
  { value: "MEMBERS", label: "Members" },
  { value: "MEMBERSHIP_PLANS", label: "Membership Plans" },
  { value: "ACTIVE_MEMBERSHIPS", label: "Active Memberships" },
  { value: "PAYMENT_HISTORY", label: "Payment History" },
  { value: "OUTSTANDING_BALANCES", label: "Outstanding Balances" },
  { value: "LEADS", label: "Leads" },
  { value: "STAFF", label: "Staff & Trainers" },
];

export default function CsvImportsPage() {
  const [entityType, setEntityType] = useState<ImportEntityType>("MEMBERS");
  const [fileName, setFileName] = useState("members.csv");
  const [csvContent, setCsvContent] = useState("");
  const [atomic, setAtomic] = useState(false);
  const [columnMapping, setColumnMapping] = useState<Record<string, string>>({});
  const [schemas, setSchemas] = useState<
    Record<string, { title: string; description: string; fields: Array<{ key: string; label: string; required: boolean }> }>
  >({});
  const [preview, setPreview] = useState<ImportPreviewResponse | null>(null);
  const [executeResult, setExecuteResult] = useState<ImportExecuteResponse | null>(null);
  const [history, setHistory] = useState<ImportJobRecord[]>([]);
  const [busy, setBusy] = useState(false);

  async function loadInitial() {
    try {
      const [s, h] = await Promise.all([
        platformService.getImportSchemas(),
        platformService.getImportHistory(),
      ]);
      setSchemas(s);
      setHistory(h);
    } catch {
      // ignore initial errors if permissions differ
    }
  }

  useEffect(() => {
    void Promise.resolve().then(loadInitial);
  }, []);

  async function handleDownloadTemplate() {
    try {
      const base = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:5000/api/v1";
      const token = getAccessToken();
      const res = await fetch(`${base}${API_ENDPOINTS.IMPORTS.TEMPLATE(entityType)}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: "include",
      });
      if (!res.ok) throw new Error("Failed to download template");
      const text = await res.text();
      const blob = new Blob([text], { type: "text/csv;charset=utf-8;" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `fitboat-${entityType.toLowerCase()}-template.csv`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success("CSV template downloaded");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Template download failed");
    }
  }

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      setCsvContent(typeof reader.result === "string" ? reader.result : "");
      setPreview(null);
      setExecuteResult(null);
      setColumnMapping({});
    };
    reader.readAsText(file);
  }

  async function handleDryRun() {
    if (!csvContent.trim()) {
      toast.error("Upload or paste CSV content first");
      return;
    }
    setBusy(true);
    try {
      const res = await platformService.previewCsvImport({
        entityType,
        fileName,
        csvContent,
        columnMapping: Object.keys(columnMapping).length > 0 ? columnMapping : undefined,
      });
      setPreview(res);
      setColumnMapping(res.resolvedMapping);
      setExecuteResult(null);
      toast.success(`Dry-run complete: ${res.validRows} valid, ${res.invalidRows} invalid/duplicate`);
      const h = await platformService.getImportHistory();
      setHistory(h);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Dry-run preview failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleExecuteImport() {
    if (!csvContent.trim()) return;
    setBusy(true);
    try {
      const res = await platformService.executeCsvImport({
        entityType,
        fileName,
        csvContent,
        columnMapping: Object.keys(columnMapping).length > 0 ? columnMapping : undefined,
        atomic,
      });
      setExecuteResult(res);
      toast.success(`Import finished (${res.status}): ${res.importedRows}/${res.totalRows} imported`);
      const h = await platformService.getImportHistory();
      setHistory(h);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "CSV import failed");
    } finally {
      setBusy(false);
    }
  }

  const activeSchema = schemas[entityType];

  return (
    <div className="space-y-6">
      <PageHeader
        title="CSV Data Import"
        description="Safely migrate members, plans, memberships, payments, balances, leads, and staff with dry-run validation."
        actions={
          <Button variant="outline" size="sm" onClick={() => void handleDownloadTemplate()}>
            <Download className="mr-1.5 h-4 w-4" />
            Download {entityType.replace(/_/g, " ")} Template
          </Button>
        }
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="border-[#E4EAE5] lg:col-span-7">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-4 w-4 text-[#075B55]" />
              1. Select Dataset & Upload CSV
            </CardTitle>
            <CardDescription>{activeSchema?.description}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Entity Type</Label>
                <select
                  className="h-9 w-full rounded-md border border-[#E4EAE5] bg-white px-3 text-sm"
                  value={entityType}
                  onChange={(e) => {
                    setEntityType(e.target.value as ImportEntityType);
                    setPreview(null);
                    setExecuteResult(null);
                    setColumnMapping({});
                  }}
                >
                  {ENTITY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label>Upload CSV File</Label>
                <Input type="file" accept=".csv,text/csv" onChange={handleFileChange} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Or Paste CSV Content</Label>
              <Textarea
                rows={6}
                value={csvContent}
                onChange={(e) => setCsvContent(e.target.value)}
                placeholder="Paste CSV headers and rows here..."
                className="font-mono text-xs"
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                id="atomicMode"
                type="checkbox"
                checked={atomic}
                onChange={(e) => setAtomic(e.target.checked)}
              />
              <Label htmlFor="atomicMode" className="text-xs text-[#84918D]">
                Strict All-or-Nothing mode (abort entire import if any row is invalid)
              </Label>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button variant="outline" disabled={busy} onClick={() => void handleDryRun()}>
                Run Dry-Run & Preview
              </Button>
              <Button
                className="bg-[#075B55] text-white hover:bg-[#064A45]"
                disabled={busy || !preview || preview.validRows === 0}
                onClick={() => void handleExecuteImport()}
              >
                <Play className="mr-1.5 h-4 w-4" />
                Execute Import ({preview?.validRows ?? 0} Valid Rows)
              </Button>
            </div>
          </CardContent>
        </Card>

        <Card className="border-[#E4EAE5] lg:col-span-5">
          <CardHeader>
            <CardTitle className="text-base">Expected Fields & Column Mapping</CardTitle>
            <CardDescription>Required fields are marked with *</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {activeSchema?.fields.map((f) => (
              <div key={f.key} className="flex items-center justify-between rounded-lg bg-[#EEF2EA] px-3 py-2 text-xs">
                <span className="font-medium text-[#202C2B]">
                  {f.label} {f.required ? <span className="text-red-600">*</span> : null}
                </span>
                <span className="font-mono text-[#84918D]">{f.key}</span>
              </div>
            ))}

            {preview && preview.detectedHeaders.length > 0 && (
              <div className="mt-4 space-y-2 border-t border-[#EEF2EA] pt-3">
                <p className="text-xs font-semibold text-[#202C2B]">Detected CSV Column Mapping</p>
                {preview.detectedHeaders.map((header) => (
                  <div key={header} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-mono text-[#84918D]">{header}</span>
                    <select
                      className="h-7 rounded border border-[#E4EAE5] bg-white px-2 text-xs"
                      value={columnMapping[header] ?? ""}
                      onChange={(e) =>
                        setColumnMapping({ ...columnMapping, [header]: e.target.value })
                      }
                    >
                      <option value="">-- Ignore --</option>
                      {activeSchema?.fields.map((f) => (
                        <option key={f.key} value={f.key}>
                          {f.key}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {preview && (
        <Card className="border-[#E4EAE5]">
          <CardHeader>
            <CardTitle className="text-base">Dry-Run Validation & Preview</CardTitle>
            <CardDescription>
              Total: {preview.totalRows} · Valid: {preview.validRows} · Duplicates: {preview.duplicateRows} · Invalid: {preview.invalidRows}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {preview.errors.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-amber-900">
                  <AlertCircle className="h-4 w-4" />
                  Row Validation & Duplicate Errors (Not Silently Discarded)
                </p>
                <div className="max-h-48 space-y-1 overflow-y-auto text-xs text-amber-900">
                  {preview.errors.map((err, idx) => (
                    <div key={idx} className="font-mono">
                      Row {err.rowNumber} [{err.code}] ({err.field}): {err.message}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {executeResult && (
        <Card className="border-emerald-200 bg-emerald-50/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-emerald-900">
              <CheckCircle2 className="h-4 w-4" />
              Import Report ({executeResult.status})
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-emerald-900">
            Imported: <strong>{executeResult.importedRows}</strong> · Skipped Duplicates:{" "}
            <strong>{executeResult.skippedDuplicates}</strong> · Failed:{" "}
            <strong>{executeResult.failedRows}</strong>
          </CardContent>
        </Card>
      )}

      <Card className="border-[#E4EAE5]">
        <CardHeader>
          <CardTitle className="text-base">Import History & Audit Trail</CardTitle>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="text-sm text-[#84918D]">No CSV import jobs recorded yet.</p>
          ) : (
            <div className="space-y-2">
              {history.map((job) => (
                <div
                  key={job.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4EAE5] p-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[#202C2B]">
                      {job.entityType} · {job.fileName}
                    </p>
                    <p className="text-[#84918D]">
                      Total: {job.totalRows} · Imported: {job.importedRows} · Skipped: {job.skippedRows} · Failed: {job.failedRows}
                    </p>
                  </div>
                  <Badge variant={job.status === "COMPLETED" ? "success" : job.status === "FAILED" ? "danger" : "neutral"}>
                    {job.status}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
