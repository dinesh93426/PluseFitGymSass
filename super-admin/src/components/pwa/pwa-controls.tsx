"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Wifi, WifiOff, X } from "lucide-react";
import { usePathname } from "next/navigation";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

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
        .catch((error: unknown) => console.error("FitBoat Admin service worker registration failed:", error));
    }

    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);

  if (pathname === "/offline") return null;

  return (
    <div className="w-full px-4 pt-2 md:px-8">
      <div
        className={`mx-auto flex max-w-[1500px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs ${
          online
            ? "border-[#D5E4E0] bg-white/80 text-[#647779]"
            : "border-[#E9C9A6] bg-[#FFF6E9] text-[#80531E]"
        }`}
      >
        <div role="status" aria-live="polite" className="flex min-w-0 items-center gap-2">
          {online ? <Wifi aria-hidden="true" className="h-4 w-4 shrink-0" /> : <WifiOff aria-hidden="true" className="h-4 w-4 shrink-0" />}
          <span>
            {online
              ? "Online"
              : "Offline — live platform data is unavailable. Changes are not queued; reconnect before saving."}
          </span>
        </div>
        <PwaInstallButton appName={appName} />
      </div>
    </div>
  );
}

export function PwaInstallButton({
  appName,
  variant = "light",
}: {
  appName: string;
  variant?: "dark" | "light";
}) {
  const promptRef = useRef<InstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [promptAvailable, setPromptAvailable] = useState(false);
  const [instructionsOpen, setInstructionsOpen] = useState(false);

  useEffect(() => {
    const standaloneQuery = window.matchMedia("(display-mode: standalone)");
    const updateInstalled = () => {
      const standaloneNavigator = navigator as Navigator & { standalone?: boolean };
      setInstalled(standaloneQuery.matches || standaloneNavigator.standalone === true);
    };
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      promptRef.current = event as InstallPromptEvent;
      setPromptAvailable(true);
    };
    const onInstalled = () => {
      promptRef.current = null;
      setPromptAvailable(false);
      setInstalled(true);
      setInstructionsOpen(false);
    };

    updateInstalled();
    standaloneQuery.addEventListener("change", updateInstalled);
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      standaloneQuery.removeEventListener("change", updateInstalled);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const handleInstall = async () => {
    const prompt = promptRef.current;
    if (!prompt) {
      setInstructionsOpen((open) => !open);
      return;
    }

    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      promptRef.current = null;
      setPromptAvailable(false);
      if (choice.outcome === "accepted") {
        setInstalled(true);
      } else {
        setInstructionsOpen(true);
      }
    } catch (error) {
      console.error(`Could not start the ${appName} installation prompt:`, error);
      setInstructionsOpen(true);
    }
  };

  if (installed) return null;
  const buttonStyle =
    variant === "light"
      ? "border-[#D5E4E0] bg-[#087C78] text-white hover:bg-[#075C59] focus-visible:outline-[#087C78]"
      : "border-white/20 bg-white/10 text-white hover:bg-white/20 focus-visible:outline-white";

  return (
    <div className="relative shrink-0">
      <button
        type="button"
        onClick={() => void handleInstall()}
        aria-label={`Install ${appName}`}
        aria-expanded={instructionsOpen}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border px-2.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 sm:px-3 ${buttonStyle}`}
      >
        <Download aria-hidden="true" className="h-4 w-4" />
        <span className="hidden sm:inline">{promptAvailable ? "Install app" : "Install"}</span>
      </button>
      {instructionsOpen && (
        <div
          role="region"
          aria-label={`${appName} installation instructions`}
          className="absolute right-0 top-full z-[70] mt-2 w-[min(21rem,calc(100vw-2rem))] rounded-2xl border border-[#D5E4E0] bg-white p-4 text-[#173F40] shadow-xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold">Install {appName}</h2>
              <p className="mt-1 text-xs leading-5 text-[#647779]">
                Use your browser&apos;s app install option for a separate window and home-screen icon.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setInstructionsOpen(false)}
              className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-[#647779] hover:bg-[#F1F8F6]"
              aria-label="Close installation instructions"
            >
              <X aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
          <ul className="mt-3 list-disc space-y-1 pl-5 text-xs leading-5 text-[#647779]">
            <li>Android Chrome: open the menu and choose Install app or Add to Home screen.</li>
            <li>Windows Chrome or Edge: use the install icon in the address bar or browser menu.</li>
            <li>macOS Chrome: use the browser menu&apos;s Install page as app option.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
