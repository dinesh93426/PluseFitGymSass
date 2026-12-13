"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Dumbbell, KeyRound, Lock, Mail, Phone, ShieldCheck, Smartphone, User } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SelectField } from "@/components/ui/select";
import { useGymStore } from "@/store/useGymStore";
import { Member } from "@/types/gym";
import { toast } from "sonner";

type AuthMode = "login" | "register" | "forgot" | "otp";

export function MemberAuthScreen() {
  const members = useGymStore((s) => s.members);
  const loginPortalMember = useGymStore((s) => s.loginPortalMember);
  const registerPortalMember = useGymStore((s) => s.registerPortalMember);

  const [mode, setMode] = useState<AuthMode>("login");
  const [phoneOrEmail, setPhoneOrEmail] = useState("+91 98451 22310");
  const [password, setPassword] = useState("pulsefit@123");
  const [otpCode, setOtpCode] = useState("123456");
  const [pendingMemberId, setPendingMemberId] = useState<string>(members[0]?.id ?? "mem-1");

  // Registration state
  const [regName, setRegName] = useState("");
  const [regPhone, setRegPhone] = useState("+91 98450 ");
  const [regEmail, setRegEmail] = useState("");
  const [regGoal, setRegGoal] = useState<Member["goal"]>("Fat Loss");

  // Forgot state
  const [resetContact, setResetContact] = useState("");

  const demoAccounts = [
    members.find((m) => m.id === "mem-1"),
    members.find((m) => m.id === "mem-2"),
    members.find((m) => m.id === "mem-11"),
  ].filter(Boolean) as Member[];

  const handleLoginSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = phoneOrEmail.trim().toLowerCase();
    const found =
      members.find(
        (m) =>
          m.phone.replace(/\s+/g, "").includes(cleaned.replace(/\s+/g, "")) ||
          m.email.toLowerCase() === cleaned ||
          m.memberCode.toLowerCase() === cleaned
      ) ?? members[0];
    if (!found) return;
    setPendingMemberId(found.id);
    setMode("otp");
    toast.info(`Simulated OTP sent to ${found.phone} (Demo OTP: 123456)`);
  };

  const handleVerifyOtp = (e: React.FormEvent) => {
    e.preventDefault();
    if (otpCode.trim().length < 4) {
      toast.error("Enter the 6-digit demo OTP (123456)");
      return;
    }
    loginPortalMember(pendingMemberId);
    const mem = members.find((m) => m.id === pendingMemberId);
    toast.success(`Welcome back, ${mem?.fullName ?? "Member"}!`);
  };

  const handleRegister = (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || !regEmail.trim()) return;
    const created = registerPortalMember({
      fullName: regName.trim(),
      phone: regPhone.trim(),
      email: regEmail.trim(),
      goal: regGoal,
    });
    toast.success(`Demo member account created (${created.memberCode})`);
  };

  const handleForgot = (e: React.FormEvent) => {
    e.preventDefault();
    toast.success(`Simulated password reset link & OTP sent to ${resetContact || "your email/phone"}`);
    setMode("otp");
  };

  return (
    <div className="min-h-screen bg-[#F4F5E9] px-4 py-8 flex flex-col items-center justify-center">
      <div className="w-full max-w-md space-y-5">
        {/* Header Brand */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#075B55] text-white shadow-sm">
              <Dumbbell className="h-5 w-5" />
            </div>
            <div>
              <p className="text-base font-bold text-[#202C2B] leading-tight">PulseFit Member Portal</p>
              <p className="text-[11px] text-[#84918D]">Self-Service Fitness &amp; Membership App</p>
            </div>
          </div>
          <Link href="/">
            <Button variant="ghost" size="sm" className="text-xs">
              <ArrowLeft className="h-3.5 w-3.5" />
              Owner App
            </Button>
          </Link>
        </div>

        <Card className="shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle className="text-lg">
                {mode === "login"
                  ? "Member Sign In"
                  : mode === "register"
                    ? "Create Member Account"
                    : mode === "forgot"
                      ? "Reset Password"
                      : "OTP Verification"}
              </CardTitle>
              <Badge variant="warning">Simulated Auth</Badge>
            </div>
            <CardDescription>
              {mode === "login"
                ? "Sign in with your gym phone/email or pick a demo member below."
                : mode === "register"
                  ? "Register a demo member profile to explore the portal."
                  : mode === "forgot"
                    ? "Receive a simulated OTP reset code."
                    : "Enter simulated 6-digit OTP (123456) to continue."}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-4">
            {mode === "login" && (
              <form onSubmit={handleLoginSubmit} className="space-y-3">
                <div className="space-y-1">
                  <Label>Phone Number, Email, or Member ID</Label>
                  <div className="relative">
                    <Phone className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
                    <Input
                      value={phoneOrEmail}
                      onChange={(e) => setPhoneOrEmail(e.target.value)}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <Label>Password</Label>
                    <button
                      type="button"
                      onClick={() => setMode("forgot")}
                      className="text-[11px] font-medium text-[#075B55] hover:underline cursor-pointer"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
                    <Input
                      type="password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="pl-9"
                      required
                    />
                  </div>
                </div>
                <Button type="submit" className="w-full">
                  Continue with OTP
                </Button>
                <div className="text-center text-xs text-[#84918D]">
                  New to IronPeak?{" "}
                  <button
                    type="button"
                    onClick={() => setMode("register")}
                    className="font-semibold text-[#075B55] hover:underline cursor-pointer"
                  >
                    Register demo account
                  </button>
                </div>
              </form>
            )}

            {mode === "otp" && (
              <form onSubmit={handleVerifyOtp} className="space-y-4">
                <div className="rounded-lg border border-[#A8D5C8] bg-[#E8F3EF] p-3 text-xs text-[#075B55]">
                  <p className="flex items-center gap-1.5 font-semibold">
                    <Smartphone className="h-4 w-4" />
                    Simulated OTP Verification
                  </p>
                  <p className="mt-1">
                    Demo verification code: <code className="font-mono font-bold">123456</code>
                  </p>
                </div>
                <div className="space-y-1">
                  <Label>6-Digit OTP</Label>
                  <Input
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    maxLength={6}
                    className="text-center font-mono text-base tracking-[0.4em]"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setMode("login")}>
                    Back
                  </Button>
                  <Button type="submit" className="flex-1">
                    <ShieldCheck className="h-4 w-4" />
                    Verify &amp; Enter
                  </Button>
                </div>
              </form>
            )}

            {mode === "register" && (
              <form onSubmit={handleRegister} className="space-y-3">
                <div className="space-y-1">
                  <Label>Full Name</Label>
                  <div className="relative">
                    <User className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
                    <Input value={regName} onChange={(e) => setRegName(e.target.value)} className="pl-9" placeholder="e.g., Riya Sharma" required />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Phone</Label>
                  <Input value={regPhone} onChange={(e) => setRegPhone(e.target.value)} required />
                </div>
                <div className="space-y-1">
                  <Label>Email</Label>
                  <div className="relative">
                    <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#A3ADA8]" />
                    <Input type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} className="pl-9" placeholder="riya@example.in" required />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label>Fitness Goal</Label>
                  <SelectField
                    value={regGoal}
                    onChange={(e) => setRegGoal(e.target.value as Member["goal"])}
                    options={["Fat Loss", "Muscle Gain", "Strength & Conditioning", "General Fitness", "Mobility"].map((g) => ({
                      label: g,
                      value: g,
                    }))}
                  />
                </div>
                <div className="flex gap-2 pt-1">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setMode("login")}>
                    Back
                  </Button>
                  <Button type="submit" className="flex-1">
                    Register &amp; Sign In
                  </Button>
                </div>
              </form>
            )}

            {mode === "forgot" && (
              <form onSubmit={handleForgot} className="space-y-3">
                <div className="space-y-1">
                  <Label>Registered Phone or Email</Label>
                  <Input
                    value={resetContact}
                    onChange={(e) => setResetContact(e.target.value)}
                    placeholder="+91 98451 22310"
                    required
                  />
                </div>
                <div className="flex gap-2">
                  <Button type="button" variant="outline" className="flex-1" onClick={() => setMode("login")}>
                    Back
                  </Button>
                  <Button type="submit" className="flex-1">
                    <KeyRound className="h-4 w-4" />
                    Send Demo OTP
                  </Button>
                </div>
              </form>
            )}

            {/* Quick 1-Click Demo Member Selector */}
            <div className="border-t border-[#E4EAE5] pt-4 space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#84918D]">
                Quick Demo Member Login (1-Click)
              </p>
              <div className="space-y-1.5">
                {demoAccounts.map((mem) => (
                  <button
                    key={mem.id}
                    type="button"
                    onClick={() => {
                      loginPortalMember(mem.id);
                      toast.success(`Signed in as ${mem.fullName} (Demo)`);
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-[#E4EAE5] bg-[#EEF2EA] px-3 py-2 text-left text-xs hover:border-[#075B55] hover:bg-[#E8F3EF] cursor-pointer transition-colors"
                  >
                    <div>
                      <p className="font-semibold text-[#202C2B]">{mem.fullName}</p>
                      <p className="text-[11px] text-[#84918D]">
                        {mem.memberCode} · {mem.currentPlanName}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 font-medium text-[#075B55]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {mem.status}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
