"use client";

import React, { useEffect, useState } from "react";
import { useInAppDialog } from "@/components/shared/in-app-dialog";
import { Download, Printer, QrCode, RefreshCw, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { memberPortalService } from "@/services/member-portal.service";

export function BranchPortalQrCard({
  branchId,
  branchName,
}: {
  branchId: string;
  branchName: string;
}) {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    branch: { name: string; gymName?: string; totalMembers: number; portalActiveMembers: number };
    qr: {
      tokenHint: string;
      qrVersion: number;
      isActive: boolean;
      scanCount: number;
      lastScannedAt: string | null;
      updatedAt: string;
      portalUrl?: string | null;
      qrDataUrl?: string | null;
    } | null;
  } | null>(null);
  const [generatedQr, setGeneratedQr] = useState<{
    qrDataUrl: string;
    portalUrl: string;
    qrVersion: number;
    tokenHint: string;
    gymName: string;
    branchName: string;
  } | null>(null);

  const dialog = useInAppDialog();

  async function loadStatus() {
    setLoading(true);
    try {
      const data = await memberPortalService.getBranchQrStatus(branchId);
      setStatus(data);
      if (data.qr?.isActive && data.qr.qrDataUrl && data.qr.portalUrl) {
        setGeneratedQr({
          qrDataUrl: data.qr.qrDataUrl,
          portalUrl: data.qr.portalUrl,
          qrVersion: data.qr.qrVersion,
          tokenHint: data.qr.tokenHint,
          gymName: data.branch.gymName ?? "VYQORA Gym",
          branchName: data.branch.name,
        });
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load Member Portal QR status");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadStatus();
  }, [branchId]);

  async function handleGenerate() {
    setBusy(true);
    try {
      const res = await memberPortalService.generateBranchQr(branchId);
      setGeneratedQr({
        qrDataUrl: res.qrDataUrl,
        portalUrl: res.portalUrl,
        qrVersion: res.qrVersion,
        tokenHint: res.tokenHint,
        gymName: res.gymName,
        branchName: res.branchName,
      });
      toast.success("Unique Member Portal QR generated for this branch");
      await loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate QR");
    } finally {
      setBusy(false);
    }
  }

  async function handleRegenerate() {
    const confirmed = await dialog.confirm({
      title: "Regenerate Member Portal QR",
      message: "Regenerating this QR code will immediately invalidate the previous QR code printed at reception. Continue?",
      confirmText: "Regenerate QR",
      variant: "danger",
    });
    if (!confirmed) {
      return;
    }
    setBusy(true);
    try {
      const res = await memberPortalService.regenerateBranchQr(branchId);
      setGeneratedQr({
        qrDataUrl: res.qrDataUrl,
        portalUrl: res.portalUrl,
        qrVersion: res.qrVersion,
        tokenHint: res.tokenHint,
        gymName: res.gymName,
        branchName: res.branchName,
      });
      toast.success("QR regenerated. Previous QR code has been invalidated.");
      await loadStatus();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to regenerate QR");
    } finally {
      setBusy(false);
    }
  }

  function handleDownload() {
    if (!generatedQr) return;
    const a = document.createElement("a");
    a.href = generatedQr.qrDataUrl;
    a.download = `fitboat-portal-qr-${branchName.toLowerCase().replace(/\s+/g, "-")}-v${generatedQr.qrVersion}.png`;
    a.click();
  }

  function handlePrint() {
    if (!generatedQr) return;
    const win = window.open("", "_blank", "width=520,height=680");
    if (!win) {
      toast.error("Allow popups to print the QR poster.");
      return;
    }
    win.document.write(`
      <html>
        <head>
          <title>Member Portal QR — ${generatedQr.branchName}</title>
          <style>
            body { font-family: system-ui, sans-serif; text-align: center; padding: 36px; color: #202C2B; }
            .card { border: 2px solid #075B55; border-radius: 16px; padding: 28px; display: inline-block; }
            h1 { color: #075B55; margin: 0 0 4px; font-size: 24px; }
            h2 { margin: 0 0 18px; font-size: 16px; color: #202C2B; }
            img { width: 280px; height: 280px; }
            p { font-size: 12px; color: #667570; margin-top: 14px; }
          </style>
        </head>
        <body>
          <div class="card">
            <h1>${generatedQr.gymName}</h1>
            <h2>${generatedQr.branchName} — Member Portal</h2>
            <img src="${generatedQr.qrDataUrl}" alt="Branch QR" />
            <p>Scan with your phone camera to log in with OTP,<br/>view membership, attendance &amp; pay securely.</p>
          </div>
          <script>window.onload = () => { window.print(); }</script>
        </body>
      </html>
    `);
    win.document.close();
  }

  return (
    <Card className="p-6 border-[#E4EAE5] space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold text-[#202C2B]">
            <QrCode className="h-5 w-5 text-[#075B55]" />
            Member Portal QR
          </h3>
          <p className="mt-1 text-xs text-[#84918D]">
            Unique signed QR code exclusively for <strong>{branchName}</strong>. Members scanning this code can only access their own profile at this branch.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {status?.qr?.isActive ? (
            <Badge variant="success">Active (v{status.qr.qrVersion})</Badge>
          ) : (
            <Badge variant="warning">Not Generated</Badge>
          )}
        </div>
      </div>

      {/* Metrics */}
      {status && (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D] flex items-center gap-1">
              <Users className="h-3.5 w-3.5" /> Branch Members
            </p>
            <p className="mt-1 text-base font-bold text-[#202C2B]">
              {status.branch.totalMembers}
            </p>
          </div>
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D] flex items-center gap-1">
              <ShieldCheck className="h-3.5 w-3.5" /> Portal Activated
            </p>
            <p className="mt-1 text-base font-bold text-[#202C2B]">
              {status.branch.portalActiveMembers}
            </p>
          </div>
          <div className="rounded-lg bg-[#EEF2EA] p-3">
            <p className="text-[#84918D]">Total QR Scans</p>
            <p className="mt-1 text-base font-bold text-[#202C2B]">
              {status.qr?.scanCount ?? 0}
            </p>
          </div>
        </div>
      )}

      {/* QR Display & Actions */}
      {loading ? (
        <div className="h-48 animate-pulse rounded-xl bg-[#EEF2EA]" />
      ) : generatedQr ? (
        <div className="flex flex-col items-center gap-4 rounded-xl border border-[#A8D5C8] bg-[#F4F5E9]/60 p-6 sm:flex-row sm:items-start">
          <img
            src={generatedQr.qrDataUrl}
            alt={`Member Portal QR for ${branchName}`}
            className="h-48 w-48 rounded-xl border border-[#E4EAE5] bg-white p-2 shadow-sm"
          />
          <div className="flex-1 space-y-3 text-xs">
            <div>
              <p className="font-semibold text-[#202C2B]">QR Ready for Reception Display</p>
              <p className="text-[#84918D]">
                Token Hint: <span className="font-mono">••••{generatedQr.tokenHint}</span> · Version {generatedQr.qrVersion}
              </p>
              <p className="mt-1 break-all rounded bg-white p-2 font-mono text-[11px] text-[#075B55] border border-[#E4EAE5]">
                {generatedQr.portalUrl}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" className="bg-[#075B55] text-white hover:bg-[#064A45]" onClick={handleDownload}>
                <Download className="mr-1.5 h-4 w-4" />
                Download QR
              </Button>
              <Button size="sm" variant="outline" onClick={handlePrint}>
                <Printer className="mr-1.5 h-4 w-4" />
                Print QR
              </Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleRegenerate()}>
                <RefreshCw className="mr-1.5 h-4 w-4" />
                Regenerate QR
              </Button>
            </div>
          </div>
        </div>
      ) : status?.qr?.isActive ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4EAE5] bg-[#EEF2EA]/60 p-4 text-xs">
          <div>
            <p className="font-semibold text-[#202C2B]">
              An active QR code (v{status.qr.qrVersion}, hint ••••{status.qr.tokenHint}) is already configured.
            </p>
            <p className="text-[#84918D] mt-0.5">
              For security, the raw QR secret is hashed in the database. Click Regenerate QR to issue and download a new poster (invalidating the previous QR).
            </p>
          </div>
          <Button size="sm" variant="outline" disabled={busy} onClick={() => void handleRegenerate()}>
            <RefreshCw className="mr-1.5 h-4 w-4" />
            Regenerate &amp; Download New QR
          </Button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed border-[#075B55]/40 bg-[#E8F3EF]/50 p-5 text-xs">
          <div>
            <p className="font-semibold text-[#202C2B]">No Member Portal QR generated yet</p>
            <p className="text-[#84918D]">
              Generate a unique, secure QR code for {branchName} so members can sign in with mobile OTP.
            </p>
          </div>
          <Button
            size="sm"
            className="bg-[#075B55] text-white hover:bg-[#064A45]"
            disabled={busy}
            onClick={() => void handleGenerate()}
          >
            <QrCode className="mr-1.5 h-4 w-4" />
            Generate Branch QR
          </Button>
        </div>
      )}
    </Card>
  );
}
