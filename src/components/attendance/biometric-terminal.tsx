"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Fingerprint,
  FlaskConical,
  RefreshCw,
  ScanFace,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { Branch, Member } from "@/types/gym";
import {
  biometricsService,
  type BiometricAttendanceResponse,
  type BiometricDeviceRecord,
} from "@/services/biometrics.service";
import { analyzeFaceFramesFromVideo } from "@/lib/face-biometrics";
import { formatDateTime, getInitials } from "@/lib/format";
import { toast } from "sonner";

export function BiometricTerminal({
  mode,
  branches,
  members,
  onRecorded,
}: {
  mode: "fingerprint" | "face";
  branches: Branch[];
  members: Member[];
  onRecorded: () => Promise<void> | void;
}) {
  const [branchId, setBranchId] = useState(branches[0]?.id ?? "");
  const [devices, setDevices] = useState<BiometricDeviceRecord[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState("");
  const [simulationMode, setSimulationMode] = useState(false);
  const [allowOverride, setAllowOverride] = useState(false);

  // Fingerprint scan input / member test token lookup
  const [biometricReference, setBiometricReference] = useState("");
  const [scanningFp, setScanningFp] = useState(false);

  // Face camera stream & capture states
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanningFace, setScanningFace] = useState(false);
  const [faceStatusMsg, setFaceStatusMsg] = useState<string | null>(null);

  // Result Confirmation / Rejection Screen state (Module 4)
  const [result, setResult] = useState<BiometricAttendanceResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!branchId && branches[0]?.id) {
      setBranchId(branches[0].id);
    }
  }, [branchId, branches]);

  useEffect(() => {
    if (!branchId) return;
    let active = true;
    biometricsService
      .listDevices({ branchId })
      .then((list) => {
        if (!active) return;
        const filtered = list.filter((d) =>
          mode === "fingerprint"
            ? d.deviceType === "FINGERPRINT_SCANNER" || d.deviceType === "DUAL_BIOMETRIC_TERMINAL"
            : d.deviceType === "FACE_CAMERA" || d.deviceType === "DUAL_BIOMETRIC_TERMINAL"
        );
        setDevices(filtered);
        setSelectedDeviceId(filtered[0]?.id ?? "");
      })
      .catch(() => {
        if (active) setDevices([]);
      });
    return () => {
      active = false;
    };
  }, [branchId, mode]);

  useEffect(() => {
    if (mode !== "face") {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      setCameraReady(false);
      return;
    }

    let cancelled = false;
    setCameraError(null);
    setCameraReady(false);

    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera API unavailable. Ensure HTTPS / browser camera permissions.");
      return;
    }

    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } } })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.onloadedmetadata = () => {
            if (!cancelled) setCameraReady(true);
          };
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setCameraError(
            err instanceof Error
              ? `Camera unavailable: ${err.message}`
              : "Camera permission denied or unavailable."
          );
        }
      });

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [mode]);

  const branchMembers = useMemo(
    () => members.filter((m) => m.branchId === branchId),
    [members, branchId]
  );

  const selectedDevice = devices.find((d) => d.id === selectedDeviceId) ?? null;
  const effectiveSimulated = simulationMode || Boolean(selectedDevice?.isSimulationMode);

  const handleFingerprintScan = async (refToScan?: string) => {
    const token = (refToScan ?? biometricReference).trim();
    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }
    if (token.length < 6) {
      toast.error("Enter or scan a valid fingerprint hardware reference (min 6 characters).");
      return;
    }
    setScanningFp(true);
    setErrorMsg(null);
    try {
      const response = await biometricsService.scanFingerprintAttendance({
        branchId,
        deviceId: selectedDevice?.id ?? null,
        biometricReference: token,
        confidenceScore: 98,
        isSimulated: effectiveSimulated,
        overrideUsed: allowOverride,
      });
      setResult(response);
      if (response.recognized && response.attendanceRecorded) {
        toast.success(`Fingerprint checked in: ${response.confirmation?.memberName}`);
        await onRecorded();
      } else if (response.recognized && response.isSimulated) {
        toast.info("Simulation check-in verified (not written to live attendance).");
      } else {
        toast.error(response.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Fingerprint verification failed.";
      setErrorMsg(msg);
      setResult(null);
      toast.error(msg);
    } finally {
      setScanningFp(false);
    }
  };

  const handleFaceIdentify = async () => {
    const video = videoRef.current;
    if (!video || !cameraReady) {
      toast.error("Camera preview is not active.");
      return;
    }
    if (!branchId) {
      toast.error("Select a branch first.");
      return;
    }
    setScanningFace(true);
    setErrorMsg(null);
    setFaceStatusMsg("Checking lighting, alignment & live motion liveness...");
    try {
      const analysis = await analyzeFaceFramesFromVideo(video);
      setFaceStatusMsg(analysis.feedback);

      const response = await biometricsService.identifyFaceAttendance({
        branchId,
        deviceId: selectedDevice?.id ?? null,
        descriptor: analysis.descriptor,
        qualityScore: analysis.qualityScore,
        livenessScore: analysis.livenessScore,
        livenessVerified: analysis.livenessVerified,
        lightingOk: analysis.lightingOk,
        faceCentered: analysis.faceCentered,
        confidenceThreshold: 0.8,
        isSimulated: effectiveSimulated,
        overrideUsed: allowOverride,
      });
      setResult(response);
      if (response.recognized && response.attendanceRecorded) {
        toast.success(`Face recognized: ${response.confirmation?.memberName}`);
        await onRecorded();
      } else if (response.recognized && response.isSimulated) {
        toast.info("Simulation face match verified (no real attendance logged).");
      } else {
        toast.error(response.message);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Face recognition scan failed.";
      setErrorMsg(msg);
      setResult(null);
      toast.error(msg);
    } finally {
      setScanningFace(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left: Hardware / Camera Scanner Terminal */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {mode === "fingerprint" ? (
                <Fingerprint className="h-5 w-5 text-[#075B55]" />
              ) : (
                <ScanFace className="h-5 w-5 text-[#075B55]" />
              )}
              <div>
                <CardTitle>
                  {mode === "fingerprint"
                    ? "Fingerprint Biometric Gate"
                    : "Face Recognition Camera Gate"}
                </CardTitle>
                <CardDescription>
                  Branch-isolated identification with membership &amp; duplicate check-in enforcement
                </CardDescription>
              </div>
            </div>
            <label className="inline-flex items-center gap-1.5 rounded-full border border-[#E4EAE5] bg-[#FAFBF9] px-3 py-1 text-[11px] font-semibold cursor-pointer">
              <FlaskConical className="h-3.5 w-3.5 text-[#B45309]" />
              <input
                type="checkbox"
                checked={simulationMode}
                onChange={(e) => setSimulationMode(e.target.checked)}
                className="accent-[#075B55]"
              />
              <span>Simulation Mode</span>
            </label>
          </div>
        </CardHeader>

        <CardContent className="space-y-4 text-xs">
          {effectiveSimulated && (
            <div className="flex items-center gap-2 rounded-xl border border-[#F2D77A] bg-[#FAF3D4] px-3 py-2.5 text-[#92400E]">
              <FlaskConical className="h-4 w-4 shrink-0" />
              <span>
                <strong>SIMULATION MODE ACTIVE:</strong> Events are audited separately and{" "}
                <strong>never</strong> recorded as real gym attendance.
              </span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Target Branch *</Label>
              <SelectField
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setResult(null);
                  setErrorMsg(null);
                }}
                options={branches.map((b) => ({ label: `${b.name} (${b.city})`, value: b.id }))}
              />
            </div>

            <div className="space-y-1.5">
              <Label>Connected Device</Label>
              <SelectField
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
                options={[
                  ...devices.map((d) => ({
                    label: `${d.deviceName} · ${d.connectionStatus}${d.isSimulationMode ? " (Sim)" : ""}`,
                    value: d.id,
                  })),
                  {
                    label:
                      mode === "fingerprint"
                        ? "Default Branch USB / Desk Reader"
                        : "Browser / Desk Webcam Edge Sensor",
                    value: "",
                  },
                ]}
              />
            </div>
          </div>

          {mode === "fingerprint" ? (
            <div className="space-y-4 rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] p-4">
              <div className="space-y-1.5">
                <Label>Hardware Biometric Reference / SDK Output Token</Label>
                <div className="flex gap-2">
                  <Input
                    value={biometricReference}
                    onChange={(e) => setBiometricReference(e.target.value)}
                    placeholder="Scan finger on reader (e.g. FP-XXXXXXXXXXXX)..."
                    className="font-mono"
                  />
                  <Button
                    type="button"
                    disabled={scanningFp}
                    onClick={() => void handleFingerprintScan()}
                  >
                    <Fingerprint className="h-4 w-4" />
                    {scanningFp ? "Verifying..." : "Scan & Check In"}
                  </Button>
                </div>
                <p className="text-[11px] text-[#6B7A74]">
                  Connected readers (ZKTeco/eSSL, Mantra MFS100, Suprema BioStar) automatically emit a matched reference ID. Enrolled branch members: {branchMembers.filter((m) => m.biometricStatus?.fingerprintRegistered).length}.
                </p>
              </div>

              {effectiveSimulated && (
                <div className="border-t border-[#E4EAE5] pt-3 space-y-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#6B7A74]">
                    Simulation Test Scenarios
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => void handleFingerprintScan("FP-UNKNOWN-000000")}
                    >
                      Test Unknown Fingerprint
                    </Button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3 rounded-xl border border-[#E4EAE5] bg-[#FAFBF9] p-4">
              {cameraError ? (
                <div className="rounded-xl border border-[#D96C6C] bg-[#F9EBEB] p-4 text-[#D96C6C]">
                  <div className="flex items-center gap-2 font-semibold">
                    <Camera className="h-4 w-4" />
                    <span>Camera Unavailable</span>
                  </div>
                  <p className="mt-1">{cameraError}</p>
                </div>
              ) : (
                <div className="relative mx-auto max-w-sm overflow-hidden rounded-2xl border border-[#CFE2DA] bg-black">
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    className="h-60 w-full object-cover"
                  />
                  <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                    <div className="h-40 w-32 rounded-full border-2 border-dashed border-[#A8D5C8]/80" />
                  </div>
                </div>
              )}

              {faceStatusMsg && (
                <p className="text-center text-[11px] text-[#6B7A74]">{faceStatusMsg}</p>
              )}

              <Button
                type="button"
                className="w-full"
                disabled={!cameraReady || scanningFace}
                onClick={() => void handleFaceIdentify()}
              >
                {scanningFace ? (
                  <RefreshCw className="h-4 w-4 animate-spin" />
                ) : (
                  <ScanFace className="h-4 w-4" />
                )}
                {scanningFace
                  ? "Verifying Liveness & Matching Template..."
                  : "Capture Face & Mark Attendance"}
              </Button>
            </div>
          )}

          <label className="flex items-center gap-2 rounded-lg border border-[#E4EAE5] px-3 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={allowOverride}
              onChange={(e) => setAllowOverride(e.target.checked)}
              className="h-4 w-4 accent-[#075B55]"
            />
            <span className="font-medium text-[#202C2B]">
              Allow Authorized Staff Override (grace-period / frozen bypass)
            </span>
          </label>
        </CardContent>
      </Card>

      {/* Right: Attendance Confirmation Screen (Module 4) */}
      <Card className="lg:col-span-6">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Biometric Attendance Confirmation</CardTitle>
              <CardDescription>Live verification output from VYQORA biometric engine</CardDescription>
            </div>
            <Badge variant="neutral">VYQORA Gate</Badge>
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {result?.recognized && result.confirmation ? (
            <div className="rounded-2xl border-2 border-[#27845C] bg-[#F2FBF7] p-5 space-y-4 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#CFEAD9] pb-3">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-5 w-5 text-[#075B55]" />
                  <span className="text-sm font-extrabold tracking-wide text-[#075B55]">
                    VYQORA
                  </span>
                </div>
                {result.isSimulated ? (
                  <Badge variant="warning">SIMULATED MATCH (NOT RECORDED)</Badge>
                ) : (
                  <Badge variant="success">LIVE VERIFIED</Badge>
                )}
              </div>

              <div className="flex items-center gap-2.5 rounded-xl bg-[#27845C] px-4 py-3 text-white">
                <CheckCircle2 className="h-6 w-6 shrink-0" />
                <div>
                  <p className="text-xs font-extrabold uppercase tracking-wider">
                    ATTENDANCE MARKED SUCCESSFULLY!
                  </p>
                  <p className="text-[11px] opacity-90">{result.message}</p>
                </div>
              </div>

              <div className="flex items-center gap-4 rounded-xl border border-[#CFEAD9] bg-white p-4">
                {result.confirmation.memberPhoto ? (
                  <Image
                    src={result.confirmation.memberPhoto}
                    alt={result.confirmation.memberName}
                    width={64}
                    height={64}
                    unoptimized
                    className="h-16 w-16 rounded-2xl border border-[#CFEAD9] object-cover"
                  />
                ) : (
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-[#075B55] text-lg font-bold text-white">
                    {getInitials(result.confirmation.memberName)}
                  </div>
                )}

                <div className="space-y-0.5 text-xs">
                  <p className="text-[11px] text-[#6B7A74]">Member Name</p>
                  <p className="text-base font-bold text-[#202C2B]">
                    {result.confirmation.memberName}
                  </p>
                  <p className="font-mono text-[#6B7A74]">{result.confirmation.memberCode}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 rounded-xl border border-[#CFEAD9] bg-white p-4 text-xs">
                <div>
                  <p className="text-[#84918D]">Branch</p>
                  <p className="font-semibold text-[#202C2B]">{result.confirmation.branchName}</p>
                </div>
                <div>
                  <p className="text-[#84918D]">Attendance Method</p>
                  <p className="font-semibold text-[#075B55]">
                    {result.confirmation.attendanceMethod}
                  </p>
                </div>
                <div>
                  <p className="text-[#84918D]">Check-in Time</p>
                  <p className="font-mono font-semibold text-[#202C2B]">
                    {formatDateTime(result.confirmation.checkInTime)}
                  </p>
                </div>
                <div>
                  <p className="text-[#84918D]">Membership Status</p>
                  <p className="font-bold text-[#27845C]">
                    {result.confirmation.membershipStatus}
                  </p>
                </div>
              </div>
            </div>
          ) : result && !result.recognized ? (
            <div className="rounded-2xl border-2 border-[#D96C6C] bg-[#FDF2F2] p-5 space-y-3 text-center">
              <XCircle className="mx-auto h-12 w-12 text-[#D96C6C]" />
              <p className="text-base font-bold text-[#991B1B]">Member Not Recognized.</p>
              <p className="text-xs text-[#7F1D1D]">
                {result.message || "Please try again or contact the gym administrator."}
              </p>
              <p className="text-[11px] text-[#84918D]">
                Status: {result.processingStatus}
                {result.isSimulated ? " · Simulation Mode" : ""}
              </p>
            </div>
          ) : errorMsg ? (
            <div className="rounded-2xl border border-[#D96C6C] bg-[#FDF2F2] p-5 space-y-2 text-center">
              <AlertTriangle className="mx-auto h-10 w-10 text-[#D96C6C]" />
              <p className="text-sm font-bold text-[#991B1B]">Verification Blocked</p>
              <p className="text-xs text-[#7F1D1D]">{errorMsg}</p>
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[#CFE2DA] bg-[#FAFBF9] p-10 text-center space-y-2">
              {mode === "fingerprint" ? (
                <Fingerprint className="mx-auto h-10 w-10 text-[#84918D]" />
              ) : (
                <ScanFace className="mx-auto h-10 w-10 text-[#84918D]" />
              )}
              <p className="text-sm font-semibold text-[#202C2B]">
                Ready for {mode === "fingerprint" ? "Fingerprint" : "Face"} Scan
              </p>
              <p className="text-xs text-[#84918D]">
                Confirmation screen will appear here with Member Photo, Branch, Check-in Time &amp; Membership Status.
              </p>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
