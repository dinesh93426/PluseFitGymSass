"use client";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { adminRequest } from "@/lib/api";
import { PrimaryButton, TextInput } from "@/components/admin-ui";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      await adminRequest("/admin/auth/forgot-password", {
        method: "POST",
        public: true,
        retry: false,
        body: { email: email.trim() },
      });
      setSent(true);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not request a reset.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border bg-white p-8 shadow-[0_20px_70px_rgba(27,74,73,0.10)]">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#087c78]">FitBoat Admin</p>
        <h1 className="mt-2 text-2xl font-bold text-[#173f40]">Reset your password</h1>
        <p className="mt-2 text-sm text-[#718587]">
          We’ll send a reset link if this email belongs to an active platform admin.
        </p>
        {sent ? (
          <p className="mt-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-800">
            If the account exists, a password reset email has been sent.
          </p>
        ) : (
          <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
            <TextInput
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="Admin email"
            />
            {error && <p className="text-xs text-rose-700">{error}</p>}
            <PrimaryButton type="submit" disabled={submitting}>
              {submitting ? "Sending…" : "Send reset link"}
            </PrimaryButton>
          </form>
        )}
        <Link href="/login" className="mt-6 inline-block text-xs font-semibold text-[#087c78] hover:underline">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
