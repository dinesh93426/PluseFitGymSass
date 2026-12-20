"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { LockKeyhole, ShieldCheck } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { PrimaryButton, TextInput } from "@/components/admin-ui";

export default function AdminLoginPage() {
  const router = useRouter();
  const { login } = useAdminAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("reset") === "success") {
        setNotice("Password reset successfully. Sign in with your new password.");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const signedInUser = await login(email.trim(), password);
      router.replace(signedInUser.mustChangePassword ? "/change-password" : "/");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not sign in.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#F4F5E9] p-4 sm:p-6">
      <div className="grid w-full max-w-[980px] overflow-hidden rounded-3xl border border-[#E4EAE5] bg-white shadow-[0_24px_80px_rgba(7,91,85,0.12)] md:grid-cols-[0.95fr_1.05fr]">
        <div className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#075B55] via-[#064943] to-[#043D38] p-10 text-white md:flex">
          <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full border-[42px] border-white/5" />
          <div className="absolute -bottom-28 -left-20 h-80 w-80 rounded-full bg-[#A8D5C8]/20 blur-2xl" />
          <div className="relative flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-lg font-bold text-[#075B55] shadow-sm">F</div>
            <div>
              <p className="font-bold tracking-tight">FitBoat</p>
              <p className="text-xs text-[#A8D5C8]">Platform administration</p>
            </div>
          </div>
          <div className="relative max-w-sm">
            <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
              <ShieldCheck size={24} className="text-[#A8D5C8]" />
            </div>
            <h1 className="text-3xl font-semibold leading-tight tracking-tight">A separate control plane for the FitBoat platform.</h1>
            <p className="mt-4 text-sm leading-6 text-[#D8EDE6]">
              Manage gym organizations, plans, subscriptions, credits, and internal administrator access.
            </p>
          </div>
          <p className="relative text-[11px] text-[#A8D5C8]/80">Authorized FitBoat personnel only</p>
        </div>

        <div className="p-6 sm:p-10 md:p-12">
          <div className="mb-8">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-[#E8F3EF] text-[#075B55] md:hidden">
              <LockKeyhole size={21} />
            </div>
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#075B55]">Secure admin sign-in</p>
            <h2 className="mt-2 text-2xl font-bold tracking-tight text-[#202C2B]">Welcome back</h2>
            <p className="mt-1 text-sm text-[#84918D]">Use your provisioned FitBoat admin account.</p>
          </div>

          <form onSubmit={(event) => void submit(event)} className="space-y-5">
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#607779]">Admin email</span>
              <TextInput
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="name@fitboat.com"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-[#607779]">Password</span>
              <TextInput
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
              />
            </label>
            {notice && <p className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">{notice}</p>}
            {error && <p className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-800">{error}</p>}
            <PrimaryButton type="submit" disabled={submitting}>
              {submitting ? "Signing in…" : "Sign in to FitBoat Admin"}
            </PrimaryButton>
          </form>

          <div className="mt-6 flex items-center justify-between border-t pt-5 text-xs">
            <span className="text-[#93a1a1]">Separate from the Gym Owner Portal</span>
            <Link href="/forgot-password" className="font-semibold text-[#087c78] hover:underline">
              Forgot password?
            </Link>
          </div>
        </div>
      </div>
    </main>
  );
}
