"use client";

import React, { useEffect, useState } from "react";
import { Building2, Dumbbell, MapPin, Phone, QrCode, ShieldAlert, ArrowRight } from "lucide-react";
import { BranchQrPublicInfo, memberApi } from "@/lib/api";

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
        {/* Brand Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#075B55] text-white shadow-sm">
            <Dumbbell className="h-5 w-5" />
          </div>
          <div>
            <p className="text-base font-bold text-[#202C2B] leading-tight">
              {branchInfo?.gymName || "FitBoat Member Portal"}
            </p>
            <p className="text-xs text-[#84918D]">
              {branchInfo ? branchInfo.branchName : "Branch QR Member Access"}
            </p>
          </div>
        </div>

        <div className="rounded-2xl border border-[#E4EAE5] bg-white p-6 shadow-sm">
          {loadingQr ? (
            <div className="py-10 text-center text-sm text-[#84918D]">
              Verifying branch QR code...
            </div>
          ) : !qrToken || qrError ? (
            <div className="space-y-4 py-6 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#E8F3EF] text-[#075B55]">
                <QrCode className="h-6 w-6" />
              </div>
              <div className="space-y-1">
                <h1 className="text-base font-semibold text-[#202C2B]">
                  {qrError ? "Invalid or Expired Branch QR" : "Scan Your Gym Branch QR"}
                </h1>
                <p className="text-xs text-[#84918D]">
                  {qrError ||
                    "Please scan the unique QR code displayed at your gym branch reception to view your membership, attendance, and pending payments."}
                </p>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Branch Info Banner */}
              <div className="rounded-xl border border-[#A8D5C8] bg-[#E8F3EF] p-3.5 text-xs text-[#075B55]">
                <p className="flex items-center gap-1.5 font-semibold">
                  <Building2 className="h-4 w-4 shrink-0" />
                  {branchInfo?.gymName}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-[#0B7168]">
                  <MapPin className="h-3.5 w-3.5 shrink-0" />
                  {branchInfo?.branchName} ({branchInfo?.branchCode}) · {branchInfo?.city}
                </p>
              </div>

              <div>
                <h1 className="text-lg font-bold text-[#202C2B]">Member Login</h1>
                <p className="mt-0.5 text-xs text-[#84918D]">
                  Enter your registered mobile number for {branchInfo?.branchName}.
                </p>
              </div>

              <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-900">
                <ShieldAlert className="h-4 w-4 shrink-0 text-amber-700 mt-0.5" />
                <span>
                  Quick mobile-number lookup (low-security read access). Only members registered at this branch can sign in.
                </span>
              </div>

              {errorMsg && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-xs font-medium text-red-700">
                  {errorMsg}
                </div>
              )}

              <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
                <div className="space-y-1.5">
                  <label htmlFor="memberPhone" className="block text-xs font-semibold text-[#202C2B]">
                    Registered Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#84918D]" />
                    <input
                      id="memberPhone"
                      type="tel"
                      placeholder="e.g. 9876543210"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        setRequiresSelection(false);
                        setErrorMsg(null);
                      }}
                      className="h-10 w-full rounded-lg border border-[#E4EAE5] bg-white pl-9 pr-3 text-sm text-[#202C2B] outline-none focus:border-[#075B55]"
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
                          className={`flex w-full items-center justify-between rounded-lg border px-3 py-2 text-xs ${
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
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-[#075B55] px-4 text-sm font-semibold text-white transition hover:bg-[#0B7168] disabled:opacity-50"
                >
                  {busy ? "Checking..." : "View My Membership"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
