"use client";

import React, { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import {
  Camera,
  CheckCircle2,
  Fingerprint,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  Trash2,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Member } from "@/types/gym";
import {
  biometricsService,
  type MemberBiometricStatusDetail,
} from "@/services/biometrics.service";
import { membersService } from "@/services/members.service";
import { compressImageFileToDataUrl } from "@/lib/face-biometrics";
import { BiometricRegistrationPanel } from "@/components/members/biometric-registration-panel";
import { formatDate } from "@/lib/format";
import { toast } from "sonner";

export function MemberBiometricCard({
  member,
  onRefresh,
}: {
  member: Member;
  onRefresh: () => void;
}) {
  const [status, setStatus] = useState<MemberBiometricStatusDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [manageOpen, setManageOpen] = useState(false);
  const [updatingPhoto, setUpdatingPhoto] = useState(false);
  const [removingType, setRemovingType] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await biometricsService.getMemberStatus(member.id);
      setStatus(data);
    } catch {
      setStatus(null);
    } finally {
      setLoading(false);
    }
  }, [member.id]);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const photoRegistered = status ? status.photoRegistered : Boolean(member.avatarUrl);
  const fpRegistered = status
    ? status.fingerprintRegistered
    : Boolean(member.biometricStatus?.fingerprintRegistered);
  const faceRegistered = status
    ? status.faceRegistered
    : Boolean(member.biometricStatus?.faceRegistered);
  const consentGiven = status
    ? status.consentGiven
    : Boolean(member.biometricStatus?.consentGiven);

  const handlePhotoReplace = async (url: string | undefined) => {
    setUpdatingPhoto(true);
    try {
      await membersService.update(member.id, { avatarUrl: url ?? null });
      toast.success(url ? "Member photo updated in PostgreSQL." : "Member photo removed.");
      await loadStatus();
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update member photo.");
    } finally {
      setUpdatingPhoto(false);
    }
  };

  const handleQuickFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      await handlePhotoReplace(dataUrl);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Image upload failed.");
    }
  };

  const handleRemoveBiometrics = async (type?: "FINGERPRINT" | "FACE_RECOGNITION") => {
    const key = type ?? "ALL";
    setRemovingType(key);
    try {
      const res = await biometricsService.deleteMemberBiometric(member.id, {
        enrollmentType: type,
        reason: type
          ? `Admin removed ${type.toLowerCase()} template from profile`
          : "Admin removed all biometric templates from profile",
      });
      toast.success(`Removed ${res.removedCount} biometric registration(s).`);
      await loadStatus();
      onRefresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove biometric registration.");
    } finally {
      setRemovingType(null);
    }
  };

  return (
    <Card className="lg:col-span-12 border-[#CFE2DA]">
      <CardHeader className="border-b border-[#E4EAE5] pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-[#075B55]" />
            <div>
              <CardTitle>Biometric Status &amp; Access Credentials</CardTitle>
              <CardDescription>
                Branch-isolated member photo, hardware fingerprint references &amp; encrypted face recognition status
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={consentGiven ? "success" : "neutral"}>
              {consentGiven
                ? `Consent Given${status?.consentAt ? ` · ${formatDate(status.consentAt)}` : ""}`
                : "No Biometric Consent (QR/ID Alternative Active)"}
            </Badge>
            <Button type="button" size="sm" variant="outline" onClick={() => void loadStatus()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
            <Button type="button" size="sm" onClick={() => setManageOpen(true)}>
              Enroll / Manage Biometrics
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-4 space-y-4">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Status 1: Member Photo */}
          <div className="rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                {status?.avatarUrl || member.avatarUrl ? (
                  <Image
                    src={status?.avatarUrl || member.avatarUrl || ""}
                    alt={member.fullName}
                    width={48}
                    height={48}
                    unoptimized
                    className="h-12 w-12 rounded-xl border border-[#CFE2DA] object-cover"
                  />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl border border-dashed border-[#C7D4CD] bg-white text-[#84918D]">
                    <Camera className="h-5 w-5" />
                  </div>
                )}
                <div>
                  <p className="text-xs font-bold text-[#202C2B]">Member Photo</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold">
                    {photoRegistered ? (
                      <span className="inline-flex items-center gap-1 text-[#27845C]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Registered
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#84918D]">
                        <XCircle className="h-3.5 w-3.5" /> Not Registered
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E4EAE5] bg-white px-2.5 py-1.5 text-[11px] font-medium text-[#202C2B] hover:bg-[#EEF2EA]">
                <Camera className="h-3 w-3 text-[#075B55]" />
                <span>{updatingPhoto ? "Saving..." : photoRegistered ? "Update Member Photo" : "Upload Photo"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleQuickFileUpload}
                  className="hidden"
                />
              </label>
              <Button type="button" size="sm" variant="ghost" onClick={() => setManageOpen(true)}>
                Use Camera
              </Button>
            </div>
          </div>

          {/* Status 2: Fingerprint */}
          <div className="rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
                  <Fingerprint className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#202C2B]">Fingerprint</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold">
                    {fpRegistered ? (
                      <span className="inline-flex items-center gap-1 text-[#27845C]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Registered (
                        {status?.fingerprintCount ?? member.biometricStatus?.fingerprintCount ?? 1})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#84918D]">
                        <XCircle className="h-3.5 w-3.5" /> Not Registered
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            {status?.enrollments.filter((e) => e.enrollmentType === "FINGERPRINT").length ? (
              <div className="flex flex-wrap gap-1">
                {status.enrollments
                  .filter((e) => e.enrollmentType === "FINGERPRINT")
                  .map((e) => (
                    <Badge key={e.id} variant="neutral">
                      {e.fingerLabel || `Finger #${e.fingerIndex}`} · {e.sdkProvider}
                    </Badge>
                  ))}
              </div>
            ) : null}

            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setManageOpen(true)}>
                {fpRegistered ? "Re-enroll Fingerprint" : "Register Fingerprint"}
              </Button>
              {fpRegistered && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-[#D96C6C]"
                  disabled={removingType === "FINGERPRINT"}
                  onClick={() => void handleRemoveBiometrics("FINGERPRINT")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              )}
            </div>
          </div>

          {/* Status 3: Face Recognition */}
          <div className="rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55]">
                  <ScanFace className="h-6 w-6" />
                </div>
                <div>
                  <p className="text-xs font-bold text-[#202C2B]">Face Recognition</p>
                  <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold">
                    {faceRegistered ? (
                      <span className="inline-flex items-center gap-1 text-[#27845C]">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Registered
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[#84918D]">
                        <XCircle className="h-3.5 w-3.5" /> Not Registered
                      </span>
                    )}
                  </p>
                </div>
              </div>
            </div>

            {status?.retentionUntil && (
              <p className="text-[11px] text-[#6B7A74]">
                Encrypted template retention until {formatDate(status.retentionUntil)}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" variant="outline" onClick={() => setManageOpen(true)}>
                {faceRegistered ? "Re-enroll Face" : "Register Face"}
              </Button>
              {faceRegistered && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="text-[#D96C6C]"
                  disabled={removingType === "FACE_RECOGNITION"}
                  onClick={() => void handleRemoveBiometrics("FACE_RECOGNITION")}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Remove
                </Button>
              )}
            </div>
          </div>
        </div>

        {(fpRegistered || faceRegistered) && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#EEF2EA] pt-3 text-[11px] text-[#6B7A74]">
            <span>
              Biometric templates are AES-256 encrypted per branch and excluded from public/member exports.
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-[#D96C6C]"
              disabled={removingType === "ALL"}
              onClick={() => void handleRemoveBiometrics(undefined)}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Remove Biometric Registration
            </Button>
          </div>
        )}
      </CardContent>

      <Dialog open={manageOpen} onOpenChange={setManageOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Biometric Registration · {member.fullName}</DialogTitle>
            <DialogDescription>
              Complete or update member photo, fingerprint slots, and liveness-verified face template
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[72vh] overflow-y-auto pr-1">
            <BiometricRegistrationPanel
              branchId={member.branchId}
              memberName={member.fullName}
              avatarPreview={status?.avatarUrl ?? member.avatarUrl}
              onAvatarChange={(url) => void handlePhotoReplace(url)}
              existingMemberId={member.id}
              onLiveEnrolled={() => {
                void loadStatus();
                onRefresh();
              }}
            />
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
