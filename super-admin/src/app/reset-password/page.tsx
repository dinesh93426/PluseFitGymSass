"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { adminRequest } from "@/lib/api";
import { PrimaryButton, TextInput } from "@/components/admin-ui";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setToken(new URLSearchParams(window.location.search).get("token") ?? "");
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await adminRequest("/admin/auth/reset-password", {
        method: "POST",
        public: true,
        retry: false,
        body: { token, newPassword: password },
      });
      router.replace("/login?reset=success");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not reset the password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border bg-white p-8 shadow-[0_20px_70px_rgba(27,74,73,0.10)]">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#087c78]">FitBoat Admin</p>
        <h1 className="mt-2 text-2xl font-bold text-[#173f40]">Choose a new password</h1>
        <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
          <TextInput
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="New password (12+ characters)"
          />
          <TextInput
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            placeholder="Confirm new password"
          />
          {error && <p className="text-xs text-rose-700">{error}</p>}
          <PrimaryButton type="submit" disabled={submitting || !token}>
            {submitting ? "Saving…" : "Reset password"}
          </PrimaryButton>
        </form>
        <Link href="/login" className="mt-6 inline-block text-xs font-semibold text-[#087c78] hover:underline">
          Back to sign in
        </Link>
      </div>
    </main>
  );
}
