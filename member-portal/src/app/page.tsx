"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { MemberPortalDashboard } from "@/components/member-portal-dashboard";
import { MemberQrLogin } from "@/components/member-qr-login";
import { MemberDashboardData, memberApi } from "@/lib/api";

function MemberPortalContent() {
  const searchParams = useSearchParams();
  const qrToken = searchParams?.get("qr") ?? "";

  const [checkingSession, setCheckingSession] = useState(true);
  const [dashboard, setDashboard] = useState<MemberDashboardData | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const data = await memberApi.getDashboard();
      setDashboard(data);
    } catch {
      setDashboard(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const restored = await memberApi.restoreSession();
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
    await memberApi.logout();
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

export default function MemberPortalRootPage() {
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
