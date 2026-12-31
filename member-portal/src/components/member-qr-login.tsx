"use client";

import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Dumbbell,
  MapPin,
  Phone,
  QrCode,
  Sparkles,
  Utensils,
} from "lucide-react";
import { BranchQrPublicInfo, memberApi } from "@/lib/api";
import { VyqoraLogoMark, VyqoraWordmark } from "@/components/vyqora-logo";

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

  const [phone, setPhone] = useState("");
  const [memberCode, setMemberCode] = useState("");
  const [accounts, setAccounts] = useState<
    Array<{ memberCode: string; maskedName: string; status: string }>
  >([]);
  const [requiresSelection, setRequiresSelection] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!qrToken) {
      setLoadingQr(false);
      return;
    }
    let active = true;
    setLoadingQr(true);
    setQrError(null);
    memberApi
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!qrToken) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      const res = await memberApi.mobileLogin({
        qrToken,
        phone: phone.trim(),
        ...(requiresSelection && memberCode.trim() ? { memberCode: memberCode.trim() } : {}),
      });
      if (res.requiresAccountSelection) {
        setRequiresSelection(true);
        setAccounts(res.accounts);
        return;
      }
      onAuthenticated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Member not found. Please contact your gym."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F4F5E9] px-4 py-8">
      <div className="w-full max-w-md space-y-5">
        {/* SaaS Brand Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <VyqoraLogoMark className="h-11 w-11 shadow-sm" />
            <div>
              <p className="text-base font-bold tracking-tight text-[#202C2B] leading-tight">
                {branchInfo?.gymName || "VYQORA Member Portal"}
              </p>
              <p className="text-xs text-[#84918D]">
                {branchInfo ? `${branchInfo.branchName} · Self-Service` : "Branch QR Member Access"}
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 rounded-full border border-[#A8D5C8] bg-[#E8F3EF] px-2.5 py-1 text-[11px] font-semibold">
            <Sparkles className="h-3 w-3 text-[#075B55]" />
            <VyqoraWordmark variant="dark" />
          </span>
        </div>

        <div className="overflow-hidden rounded-3xl border border-[#DCE5DF] bg-white shadow-[0_20px_50px_rgba(7,91,85,0.10)]">
          {loadingQr ? (
            <div className="space-y-3 px-6 py-12 text-center">
              <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[#E4EAE5] border-t-[#075B55]" />
              <p className="text-sm font-medium text-[#84918D]">Verifying branch QR code...</p>
            </div>
          ) : !qrToken || qrError ? (
            <div className="space-y-4 px-6 py-10 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#E8F3EF] text-[#075B55] shadow-inner">
                <QrCode className="h-8 w-8" />
              </div>
              <div className="space-y-1.5">
                <h1 className="text-lg font-bold text-[#202C2B]">
                  {qrError ? "Invalid or Expired Branch QR" : "Scan Your Gym Branch QR"}
                </h1>
                <p className="text-xs leading-relaxed text-[#84918D]">
                  {qrError ||
                    "Please scan the unique QR code displayed at your gym branch reception to view your membership, workouts, diet plan, and payments."}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Hero Branch Header */}
              <div className="bg-gradient-to-br from-[#075B55] via-[#0B7168] to-[#0E8378] px-6 py-5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-1 text-[11px] font-semibold backdrop-blur-xs">
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#A8D5C8]" />
                    Verified Branch Access
                  </span>
                  <span className="text-[11px] font-medium text-[#A8D5C8]">
                    {branchInfo?.branchCode}
                  </span>
                </div>
                <div className="mt-3 flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
                    <Building2 className="h-4.5 w-4.5 text-white" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="truncate text-base font-extrabold tracking-tight">
                      {branchInfo?.gymName}
                    </h2>
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-white/85">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-[#A8D5C8]" />
                      <span className="truncate">
                        {branchInfo?.branchName} · {branchInfo?.city}
                      </span>
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-5 p-6">
                <div>
                  <h1 className="text-xl font-extrabold tracking-tight text-[#202C2B]">
                    Member Sign In
                  </h1>
                  <p className="mt-1 text-xs text-[#6B7A74]">
                    Enter your registered mobile number to access your personalized dashboard.
                  </p>
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-semibold text-red-700">
                    {errorMsg}
                  </div>
                )}

                <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="memberPhone" className="block text-xs font-semibold text-[#202C2B]">
                      Registered Mobile Number
                    </label>
                    <div className="flex items-center overflow-hidden rounded-xl border border-[#D9E3DD] bg-[#FAFBF8] transition focus-within:border-[#075B55] focus-within:bg-white focus-within:ring-2 focus-within:ring-[#075B55]/15">
                      <div className="flex h-12 items-center gap-1.5 border-r border-[#E4EAE5] bg-[#F1F5F0] px-3 text-xs font-bold text-[#075B55]">
                        <Phone className="h-3.5 w-3.5" />
                        <span>+91</span>
                      </div>
                      <input
                        id="memberPhone"
                        type="tel"
                        inputMode="tel"
                        placeholder="Enter 10-digit mobile number"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          setRequiresSelection(false);
                          setErrorMsg(null);
                        }}
                        className="h-12 w-full bg-transparent px-3.5 text-base sm:text-sm font-medium text-[#202C2B] outline-none placeholder:text-[#98A6A0]"
                        required
                      />
                    </div>
                  </div>

                  {requiresSelection && (
                    <div className="space-y-2 rounded-xl border border-[#E4EAE5] bg-[#F4F5E9] p-3">
                      <p className="text-xs font-semibold text-[#202C2B]">
                        Multiple members share this mobile number. Select your Member ID:
                      </p>
                      <div className="space-y-1.5">
                        {accounts.map((acc) => (
                          <button
                            key={acc.memberCode}
                            type="button"
                            onClick={() => setMemberCode(acc.memberCode)}
                            className={`flex min-h-10 w-full items-center justify-between rounded-lg border px-3 py-2 text-xs transition ${
                              memberCode === acc.memberCode
                                ? "border-[#075B55] bg-[#E8F3EF] font-semibold text-[#075B55]"
                                : "border-[#E4EAE5] bg-white text-[#202C2B]"
                            }`}
                          >
                            <span className="font-mono">{acc.memberCode}</span>
                            <span className="text-[#84918D]">
                              {acc.maskedName} · {acc.status}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy || (requiresSelection && !memberCode)}
                    className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075B55] to-[#0B7168] px-4 text-sm font-bold text-white shadow-[0_8px_20px_rgba(7,91,85,0.22)] transition hover:brightness-105 disabled:opacity-50"
                  >
                    {busy ? "Signing in..." : "Continue to My Portal"}
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </form>

                {/* Feature Preview Strip */}
                <div className="grid grid-cols-3 gap-2 border-t border-[#EEF2EA] pt-4 text-center">
                  <div className="rounded-xl bg-[#F8FAF7] px-2 py-2.5">
                    <Dumbbell className="mx-auto h-4 w-4 text-[#075B55]" />
                    <p className="mt-1 text-[10px] font-semibold text-[#51605A]">Workouts</p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAF7] px-2 py-2.5">
                    <Utensils className="mx-auto h-4 w-4 text-[#075B55]" />
                    <p className="mt-1 text-[10px] font-semibold text-[#51605A]">Diet Plan</p>
                  </div>
                  <div className="rounded-xl bg-[#F8FAF7] px-2 py-2.5">
                    <CalendarCheck className="mx-auto h-4 w-4 text-[#075B55]" />
                    <p className="mt-1 text-[10px] font-semibold text-[#51605A]">Visits &amp; Pay</p>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
