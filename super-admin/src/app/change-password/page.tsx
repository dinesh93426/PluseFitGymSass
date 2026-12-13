"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useAdminAuth } from "@/auth/admin-auth-provider";
import { PrimaryButton, TextInput } from "@/components/admin-ui";

export default function ChangePasswordPage() {
  const router = useRouter();
  const { request, logout, user } = useAdminAuth();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match.");
      return;
    }
    setSubmitting(true);
    try {
      await request("/admin/auth/change-password", {
        method: "POST",
        body: { currentPassword, newPassword },
      });
      await logout();
      router.replace("/login");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Could not update the password.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-5">
      <div className="w-full max-w-md rounded-3xl border bg-white p-8 shadow-[0_20px_70px_rgba(27,74,73,0.10)]">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#087c78]">Account security</p>
        <h1 className="mt-2 text-2xl font-bold text-[#173f40]">Set a private password</h1>
        <p className="mt-2 text-sm text-[#718587]">
          {user?.mustChangePassword
            ? "This administrator account requires a password change before you can continue."
            : "Change the password for your FitBoat admin account."}
        </p>
        <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-4">
          <TextInput
            type="password"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
            placeholder="Current password"
          />
          <TextInput
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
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
          <PrimaryButton type="submit" disabled={submitting}>
            {submitting ? "Updating…" : "Update password"}
          </PrimaryButton>
        </form>
      </div>
    </main>
  );
}
