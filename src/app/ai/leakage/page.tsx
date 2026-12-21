"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RevenueLeakageRedirectPage() {
  const router = useRouter();

  useEffect(() => {
    router.replace("/ai/forecasting");
  }, [router]);

  return null;
}
