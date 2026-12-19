"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Dumbbell,
  MapPin,
  Phone,
  QrCode,
  ShieldCheck,
  Smartphone,
} from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { BranchQrPublicInfo, memberPortalService } from "@/services/member-portal.service";

export function MemberQrLogin({
  qrToken,
  onAuthenticated,
}: {
  qrToken: string;
  onAuthenticated: () => void;
}) {
  const [branchInfo, setBranchInfo] = useState<BranchQrPublicInfo | null>(null);
  const [qrError, setQrError] = useState<string | null>(null);
  const [loadingQr, setLoadingQr] = useState(Boolean(qrToken));

  const [step, setStep] = useState<"phone" | "otp" | "select">("phone");
  const [phone, setPhone] = useState("");
  const [challengeId, setChallengeId] = useState("");
  const [maskedPhone, setMaskedPhone] = useState("");
  const [devOtpHint, setDevOtpHint] = useState<string | null>(null);
  const [otp, setOtp] = useState("");
  const [cooldown, setCooldown] = useState(0);

  const [selectionToken, setSelectionToken] = useState("");
  const [accounts, setAccounts] = useState<
    Array<{ memberCode: string; maskedName: string; status: string }>
  >([]);
  const [memberCode, setMemberCode] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!qrToken) {
      setLoadingQr(false);
      return;
    }
    let active = true;
    setLoadingQr(true);
    setQrError(null);
    memberPortalService
      .resolveQr(qrToken)
      .then((info) => {
        if (active) setBranchInfo(info);
      })
      .catch((err) => {
        if (active) setQrError(err instanceof Error ? err.message : "Invalid branch QR code.");
      })
      .finally(() => {
        if (active) setLoadingQr(false);
      });
    return () => {
      active = false;
    };
  }, [qrToken]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!qrToken) return;
    setBusy(true);
    try {
      const res = await memberPortalService.requestOtp({ qrToken, phone: phone.trim() });
      setChallengeId(res.challengeId);
      setMaskedPhone(res.maskedPhone);
      setCooldown(res.resendCooldownSeconds);
      setDevOtpHint(res.devOtp ?? null);
      setStep("otp");
      toast.success(res.message);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send OTP");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await memberPortalService.verifyOtp({ challengeId, otp: otp.trim() });
      if (res.requiresAccountSelection) {
        setSelectionToken(res.selectionToken);
        setAccounts(res.accounts);
        setStep("select");
        toast.info("Multiple member profiles match this number. Verify your Member ID.");
        return;
      }
      toast.success(`Welcome, ${res.member.fullName}!`);
      onAuthenticated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "OTP verification failed");
    } finally {
      setBusy(false);
    }
  }

  async function handleSelectAccount(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await memberPortalService.selectAccount({
        selectionToken,
        memberCode: memberCode.trim(),
      });
      toast.success(`Welcome, ${res.member.fullName}!`);
      onAuthenticated();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Member ID verification failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5E9] px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#075B55] text-white shadow-sm">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-[#202C2B] leading-tight">
                {branchInfo?.gymName || "FitBoat Member Portal"}
              </p>
              <p className="text-[11px] text-[#84918D]">
                {branchInfo ? branchInfo.branchName : "Branch QR Login & Membership Self-Service"}
              </p>
            </div>
          </div>
          <Link href="/">
            <Button variant="ghost" size="sm" className="text-xs">
              <ArrowLeft className="mr-1 h-3.5 w-3.5" />
              Owner App
            </Button>
          </Link>
        </div>

        <Card className="border-[#E4EAE5] bg-white shadow-sm">
          {loadingQr ? (
            <CardContent className="py-12 text-center text-sm text-[#84918D]">
              Verifying branch QR code...
            </CardContent>
          ) : !qrToken || qrError ? (
            <CardContent className="space-y-4 py-8 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
                <QrCode className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold text-[#202C2B]">
                  {qrError ? "Invalid or Expired Branch QR" : "Scan Your Gym Branch QR"}
                </p>
                <p className="text-xs text-[#84918D]">
                  {qrError ||
                    "To protect your membership data, please scan the unique QR code displayed at your gym branch reception to sign in with OTP."}
                </p>
              </div>
            </CardContent>
          ) : (
            <>
              <CardHeader className="space-y-3">
                <div className="rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-3 text-xs text-[#075B55]">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Building2 className="h-4 w-4 shrink-0" />
                    {branchInfo?.gymName}
                  </p>
                  <p className="mt-1 flex items-center gap-1.5 text-[#0B7168]">
                    <MapPin className="h-3.5 w-3.5 shrink-0" />
                    {branchInfo?.branchName} ({branchInfo?.branchCode}) · {branchInfo?.city}
                  </p>
                </div>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg text-[#202C2B]">
                    {step === "phone"
                      ? "Member Sign In"
                      : step === "otp"
                        ? "Verify OTP"
                        : "Confirm Member ID"}
                  </CardTitle>
                  <Badge variant="success">OTP Secured</Badge>
                </div>
                <CardDescription>
                  {step === "phone"
                    ? "Enter your registered mobile number for this branch."
                    : step === "otp"
                      ? `Enter the 6-digit OTP sent to ${maskedPhone}.`
                      : "Multiple accounts matched your mobile number. Enter your exact Member ID."}
                </CardDescription>
              </CardHeader>

              <CardContent>
                {step === "phone" && (
                  <form onSubmit={(e) => void handleRequestOtp(e)} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="memberPhone">Registered Mobile Number</Label>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#84918D]" />
                        <Input
                          id="memberPhone"
                          type="tel"
                          placeholder="e.g. 9876543210"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="pl-9"
                          required
                        />
                      </div>
                    </div>
                    <Button
                      type="submit"
                      className="w-full bg-[#075B55] text-white hover:bg-[#0B7168]"
                      disabled={busy}
                    >
                      <Smartphone className="mr-1.5 h-4 w-4" />
                      {busy ? "Sending OTP..." : "Send OTP"}
                    </Button>
                  </form>
                )}

                {step === "otp" && (
                  <form onSubmit={(e) => void handleVerifyOtp(e)} className="space-y-4">
                    {devOtpHint && (
                      <div className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-center text-xs text-amber-900">
                        Dev Mode OTP: <span className="font-mono font-bold">{devOtpHint}</span>
                      </div>
                    )}
                    <div className="space-y-1.5">
                      <Label htmlFor="memberOtp">6-Digit OTP</Label>
                      <Input
                        id="memberOtp"
                        inputMode="numeric"
                        maxLength={6}
                        placeholder="••••••"
                        value={otp}
                        onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
                        className="text-center font-mono text-lg tracking-[0.4em]"
                        required
                      />
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#84918D]">
                      <button
                        type="button"
                        onClick={() => setStep("phone")}
                        className="underline hover:text-[#202C2B]"
                      >
                        Change number
                      </button>
                      <button
                        type="button"
                        disabled={cooldown > 0 || busy}
                        onClick={(e) => void handleRequestOtp(e)}
                        className="font-medium text-[#075B55] disabled:text-[#84918D]"
                      >
                        {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
                      </button>
                    </div>
                    <Button
                      type="submit"
                      className="w-full bg-[#075B55] text-white hover:bg-[#0B7168]"
                      disabled={busy || otp.length !== 6}
                    >
                      <ShieldCheck className="mr-1.5 h-4 w-4" />
                      {busy ? "Verifying..." : "Verify & Enter Portal"}
                    </Button>
                  </form>
                )}

                {step === "select" && (
                  <form onSubmit={(e) => void handleSelectAccount(e)} className="space-y-4">
                    <div className="space-y-1.5 text-xs">
                      {accounts.map((acc) => (
                        <div
                          key={acc.memberCode}
                          className="flex items-center justify-between rounded-lg bg-[#EEF2EA] px-3 py-2"
                        >
                          <span className="font-mono font-semibold text-[#202C2B]">{acc.memberCode}</span>
                          <span className="text-[#84918D]">{acc.maskedName} · {acc.status}</span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="selectMemberCode">Enter Your Member ID</Label>
                      <Input
                        id="selectMemberCode"
                        placeholder="e.g. FB1025"
                        value={memberCode}
                        onChange={(e) => setMemberCode(e.target.value.toUpperCase())}
                        required
                      />
                    </div>
                    <Button
                      type="submit"
                      className="w-full bg-[#075B55] text-white hover:bg-[#0B7168]"
                      disabled={busy}
                    >
                      Confirm &amp; Sign In
                    </Button>
                  </form>
                )}
              </CardContent>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
