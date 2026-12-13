"use client";

import React from "react";
import Link from "next/link";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 py-10 px-4">
      <Card className="border-[#E4EAE5]">
        <CardHeader>
          <CardTitle className="text-2xl text-[#202C2B]">
            FitBoat Terms of Service (Pilot Draft)
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4 text-sm text-[#202C2B]">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <strong>Legal Review Notice:</strong> These Terms of Service are a pilot-stage draft and require review by legal counsel before commercial general availability.
          </div>
          <p>
            By creating a FitBoat organization account, you confirm you are authorized to represent your fitness business and will obtain member consent before sending automated WhatsApp or email communications.
          </p>
          <h3 className="font-semibold">Acceptable Use & Messaging Compliance</h3>
          <p className="text-xs text-[#84918D]">
            Gym organizations must honor member opt-out requests and use approved Meta WhatsApp Business templates for outbound notifications.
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
