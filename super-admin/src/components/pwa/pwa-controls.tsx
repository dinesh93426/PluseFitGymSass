"use client";

import { useEffect, useState } from "react";
import { WifiOff } from "lucide-react";
import { usePathname } from "next/navigation";

export function PwaRuntime({ appName = "FitBoat Admin" }: { appName?: string }) {
  const [online, setOnline] = useState(true);
  const pathname = usePathname();

  useEffect(() => {
    const updateConnection = () => setOnline(navigator.onLine);
    updateConnection();
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);

    if (process.env.NODE_ENV === "production" && window.isSecureContext && "serviceWorker" in navigator) {
      void navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((registration) => registration.update())
        .catch((error: unknown) => console.error(`${appName} service worker registration failed:`, error));
    }

    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, [appName]);

  if (pathname === "/offline" || online) return null;

  return (
    <div className="w-full px-4 pt-2 md:px-8">
      <div className="mx-auto flex max-w-[1500px] items-center justify-between gap-2 rounded-xl border border-[#E9C9A6] bg-[#FFF6E9] px-3 py-2 text-xs text-[#80531E]">
        <div role="status" aria-live="polite" className="flex min-w-0 items-center gap-2">
          <WifiOff aria-hidden="true" className="h-4 w-4 shrink-0" />
          <span>Offline — live platform data is unavailable. Changes are not queued; reconnect before saving.</span>
        </div>
      </div>
    </div>
  );
}
