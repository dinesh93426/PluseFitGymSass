"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Building2, CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/store/useAuthStore";
import { ApiClientError } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function RegisterOrganizationPage() {
  const router = useRouter();
  const registerOrganization = useAuthStore((s) => s.registerOrganization);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [form, setForm] = useState({
    fullName: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
    gymName: "",
    businessEmail: "",
    businessPhone: "",
    address: "",
    city: "",
    state: "",
    gstin: "",
    branchName: "Main Studio",
    branchAddress: "",
    branchPhone: "",
  });

  const update = (key: keyof typeof form, value: string) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (form.password !== form.confirmPassword) {
      setErrorMsg("Passwords do not match.");
      return;
    }

    setSubmitting(true);
    try {
      await registerOrganization({
        owner: {
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          phone: form.phone.trim(),
          password: form.password,
          confirmPassword: form.confirmPassword,
        },
        gym: {
          name: form.gymName.trim(),
          businessEmail: (form.businessEmail || form.email).trim(),
          businessPhone: (form.businessPhone || form.phone).trim(),
          address: form.address.trim(),
          city: form.city.trim(),
          state: form.state.trim(),
          country: "India",
          gstin: form.gstin.trim() || undefined,
        },
        branch: {
          name: form.branchName.trim(),
          address: (form.branchAddress || form.address).trim(),
          phone: (form.branchPhone || form.businessPhone || form.phone).trim(),
        },
      });
      toast.success("Gym organization registered! Please sign in.");
      router.push("/login");
    } catch (err) {
      const msg =
        err instanceof ApiClientError
          ? err.fieldErrors[0]?.message || err.message
          : "Registration failed. Please check your details.";
      setErrorMsg(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] px-4 py-10">
      <div className="w-full max-w-2xl space-y-6">
        <div className="flex flex-col items-center text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#075B55] text-white shadow-sm">
            <Building2 className="h-6 w-6" />
          </div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-[#202C2B]">
            Launch Your Gym on PulseFit OS
          </h1>
          <p className="mt-1 text-sm text-[#84918D]">
            Create your multi-tenant gym organization, initial branch, and owner account
          </p>
        </div>

        <Card className="border-[#E4EAE5] bg-white shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Organization Onboarding</CardTitle>
            <CardDescription>All records are securely isolated per gym organization.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-6">
              {errorMsg && (
                <div className="rounded-xl border border-[#D96C6C]/30 bg-[#D96C6C]/10 px-3 py-2 text-xs font-medium text-[#D96C6C]">
                  {errorMsg}
                </div>
              )}

              <div className="space-y-3">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#075B55]">
                  1. Owner Account
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Full Name</Label>
                    <Input value={form.fullName} onChange={(e) => update("fullName", e.target.value)} required />
                  </div>
                  <div>
                    <Label>Owner Email</Label>
                    <Input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} required />
                  </div>
                  <div>
                    <Label>Phone Number</Label>
                    <Input value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="+91 98765 43210" required />
                  </div>
                  <div>
                    <Label>Password (min 8 chars)</Label>
                    <Input type="password" value={form.password} onChange={(e) => update("password", e.target.value)} required minLength={8} />
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Confirm Password</Label>
                    <Input type="password" value={form.confirmPassword} onChange={(e) => update("confirmPassword", e.target.value)} required />
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-[#E4EAE5] pt-4">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#075B55]">
                  2. Gym Business Details
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Gym Name</Label>
                    <Input value={form.gymName} onChange={(e) => update("gymName", e.target.value)} required />
                  </div>
                  <div>
                    <Label>GSTIN (Optional)</Label>
                    <Input value={form.gstin} onChange={(e) => update("gstin", e.target.value)} placeholder="29ABCDE1234F1Z5" />
                  </div>
                  <div>
                    <Label>Business Email</Label>
                    <Input type="email" value={form.businessEmail} onChange={(e) => update("businessEmail", e.target.value)} placeholder="Same as owner if empty" />
                  </div>
                  <div>
                    <Label>Business Phone</Label>
                    <Input value={form.businessPhone} onChange={(e) => update("businessPhone", e.target.value)} placeholder="Same as owner if empty" />
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Business Address</Label>
                    <Input value={form.address} onChange={(e) => update("address", e.target.value)} required />
                  </div>
                  <div>
                    <Label>City</Label>
                    <Input value={form.city} onChange={(e) => update("city", e.target.value)} required />
                  </div>
                  <div>
                    <Label>State</Label>
                    <Input value={form.state} onChange={(e) => update("state", e.target.value)} required />
                  </div>
                </div>
              </div>

              <div className="space-y-3 border-t border-[#E4EAE5] pt-4">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#075B55]">
                  3. Initial Branch
                </h2>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label>Branch Name</Label>
                    <Input value={form.branchName} onChange={(e) => update("branchName", e.target.value)} required />
                  </div>
                  <div>
                    <Label>Branch Phone</Label>
                    <Input value={form.branchPhone} onChange={(e) => update("branchPhone", e.target.value)} placeholder="Same as business if empty" />
                  </div>
                  <div className="sm:col-span-2">
                    <Label>Branch Address</Label>
                    <Input value={form.branchAddress} onChange={(e) => update("branchAddress", e.target.value)} placeholder="Same as business if empty" />
                  </div>
                </div>
              </div>

              <Button
                type="submit"
                disabled={submitting}
                className="w-full bg-[#075B55] text-white hover:bg-[#0B7168]"
              >
                <CheckCircle2 className="mr-2 h-4 w-4" />
                {submitting ? "Creating Workspace..." : "Create Gym Workspace"}
              </Button>
            </form>

            <div className="mt-4 text-center text-xs text-[#84918D]">
              Already registered?{" "}
              <Link href="/login" className="font-semibold text-[#075B55] hover:underline">
                Sign in here
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
