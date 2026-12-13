"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authService } from "@/services/auth.service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function VerifyEmailPage() {
  const params = useSearchParams();
  const token = params.get("token");
  const [status, setStatus] = useState<"verifying" | "success" | "error">("verifying");
  const [message, setMessage] = useState("Verifying your email address...");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }
    authService
      .verifyEmail(token)
      .then(() => {
        setStatus("success");
        setMessage("Email verified successfully! You can now sign in.");
      })
      .catch((err) => {
        setStatus("error");
        setMessage(err instanceof Error ? err.message : "Email verification failed.");
      });
  }, [token]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] px-4">
      <Card className="w-full max-w-md border-[#E4EAE5] bg-white shadow-sm">
        <CardHeader>
          <CardTitle>Email Verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p
            className={`rounded-xl p-3 text-sm ${
              status === "success"
                ? "bg-[#E8F3EF] text-[#075B55]"
                : status === "error"
                  ? "bg-[#D96C6C]/10 text-[#D96C6C]"
                  : "bg-[#EEF2EA] text-[#202C2B]"
            }`}
          >
            {message}
          </p>
          <Link href="/login" className="block text-center text-xs font-semibold text-[#075B55] hover:underline">
            Go to Sign In
          </Link>
        </CardContent>
      </Card>
    </div>
  );
}
