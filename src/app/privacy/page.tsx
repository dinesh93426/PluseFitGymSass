"use client";

import React from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-10 px-4">
      <Card className="border-[#E4EAE5]">
        <CardHeader>
          <CardTitle className="text-2xl text-[#202C2B]">
            FitBoat Privacy & Data Retention Policy (Pilot Draft)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[#202C2B]">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Legal Review Notice:</strong> This policy is a pilot-stage operational template. It must be reviewed and approved by qualified legal counsel for DPDP Act / GDPR / regional compliance prior to general public launch.
          </div>
          <p>
            FitBoat processes gym organization, staff, and member records solely on behalf of the subscribing gym organization (Data Fiduciary / Controller).
          </p>
          <h3 className="font-semibold">Data Isolation & Security</h3>
          <p className="text-xs text-[#84918D]">
            Each gym tenant is isolated at the authentication, API, and PostgreSQL Row-Level Security layers. Passwords are hashed using bcrypt, and external API credentials (such as WhatsApp access tokens) are encrypted at rest with AES-256-GCM.
          </p>
          <h3 className="font-semibold">Data Retention</h3>
          <p className="text-xs text-[#84918D]">
            Audit logs are retained for 365 days; WhatsApp delivery logs for 180 days; statutory billing/GST invoices for 7 years; deleted accounts enter a 30-day grace period before permanent purge.
          </p>
          <div className="pt-2">
            <Link href="/login" className="text-xs text-[#075B55] underline">
              Back to Sign In
            </Link>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
