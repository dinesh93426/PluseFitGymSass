"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, Lock, Mail, ArrowRight } from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store/useAuthStore";
import { useGymStore } from "@/store/useGymStore";
import { ApiClientError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function LoginPage() {
  const router = useRouter();
  const login = useAuthStore((s) => s.login);
  const hydrateFromBackend = useGymStore((s) => s.hydrateFromBackend);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Please enter your email and password.");
      return;
    }

    setSubmitting(true);
    try {
      await login({ email: email.trim(), password });
      await hydrateFromBackend();
      toast.success("Signed in successfully");
      const currentUser = useAuthStore.getState().user;
      router.replace(currentUser?.mustChangePassword ? "/change-password" : "/");
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.message
          : "Unable to sign in. Please verify your credentials.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#075B55] text-white shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#202C2B]">
            FitBoat · PulseFit OS
          </h1>
          <p className="mt-1 text-sm text-[#84918D]">
            Sign in to your gym management workspace
          </p>
        </div>

        <Card className="border-[#E4EAE5] bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg text-[#202C2B]">Welcome back</CardTitle>
            <CardDescription className="text-[#84918D]">
              Enter your organization account credentials
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {errorMsg && (
                <div className="rounded-xl border border-[#D96C6C]/30 bg-[#D96C6C]/10 px-3 py-2 text-xs font-medium text-[#D96C6C]">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-1.5">
                <Label htmlFor="email">Email Address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#84918D]" />
                  <Input
                    id="email"
                    type="email"
                    autoComplete="email"
                    placeholder="owner@yourgym.com"
                    className="pl-9"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link
                    href="/forgot-password"
                    className="text-xs font-medium text-[#075B55] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <div className="relative">
                  <Lock className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-[#84918D]" />
                  <Input
                    id="password"
                    type="password"
                    autoComplete="current-password"
                    placeholder="••••••••"
                    className="pl-9"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    disabled={submitting}
                    required
                  />
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#075B55] text-white hover:bg-[#0B7168]"
              >
                {submitting ? "Signing in..." : "Sign In"}
                {!submitting && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>
            </form>

            <div className="mt-5 border-t border-[#E4EAE5] pt-4 text-center text-xs text-[#84918D]">
              New gym business?{" "}
              <Link href="/register" className="font-semibold text-[#075B55] hover:underline">
                Register your gym organization
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
