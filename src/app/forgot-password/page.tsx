"use client";

import React, { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { authService } from "@/services/auth.service";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await authService.forgotPassword(email.trim());
      setSent(true);
      toast.success("If an account exists, a password reset link has been sent.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Request failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] px-4">
      <Card className="w-full max-w-md border-[#E4EAE5] bg-white shadow-sm">
        <CardHeader>
          <CardTitle>Forgot Password</CardTitle>
          <CardDescription>Enter your email to receive a password reset token.</CardDescription>
        </CardHeader>
        <CardContent>
          {sent ? (
            <div className="space-y-4 text-sm text-[#202C2B]">
              <p className="rounded-xl bg-[#E8F3EF] p-3 text-[#075B55]">
                Check your email for password reset instructions.
              </p>
              <Link href="/login" className="block text-center text-xs font-semibold text-[#075B55] hover:underline">
                Back to Sign In
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <Label htmlFor="email">Email Address</Label>
                <Input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <Button type="submit" disabled={submitting} className="w-full bg-[#075B55] text-white hover:bg-[#0B7168]">
                {submitting ? "Sending..." : "Send Reset Link"}
              </Button>
              <Link href="/login" className="block text-center text-xs text-[#84918D] hover:underline">
                Back to Sign In
              </Link>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
