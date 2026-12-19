"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MemberPortalDashboard } from "@/components/portal/member-portal-dashboard";
import { MemberQrLogin } from "@/components/portal/member-qr-login";
import { MemberDashboardData, memberPortalService } from "@/services/member-portal.service";

function MemberPortalContent() {
  const searchParams = useSearchParams();
  const qrToken = searchParams?.get("qr") ?? "";

  const [checkingSession, setCheckingSession] = useState(true);
  const [dashboard, setDashboard] = useState<MemberDashboardData | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await memberPortalService.getDashboard();
      setDashboard(data);
    } catch {
      setDashboard(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const restored = await memberPortalService.restoreSession();
        if (restored && active) {
          await loadDashboard();
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadDashboard]);

  async function handleLogout() {
    await memberPortalService.logout();
    setDashboard(null);
  }

  if (checkingSession) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] text-sm text-[#84918D]">
        Loading FitBoat Member Portal...
      </div>
    );
  }

  if (!dashboard) {
    return (
      <MemberQrLogin
        qrToken={qrToken}
        onAuthenticated={() => {
          void loadDashboard();
        }}
      />
    );
  }

  return (
    <MemberPortalDashboard
      data={dashboard}
      onRefresh={loadDashboard}
      onLogout={handleLogout}
    />
  );
}

export default function MemberPortalPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[#F4F5E9] text-sm text-[#84918D]">
          Loading FitBoat Member Portal...
        </div>
      }
    >
      <MemberPortalContent />
    </Suspense>
  );
}
