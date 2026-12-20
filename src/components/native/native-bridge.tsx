"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapApp } from "@capacitor/app";
import { StatusBar, Style } from "@capacitor/status-bar";
import { SplashScreen } from "@capacitor/splash-screen";

export function NativeRuntimeBridge() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) {
      return;
    }

    let cancelled = false;
    let backHandle: { remove: () => Promise<void> } | null = null;

    (async () => {
      try {
        await StatusBar.setOverlaysWebView({ overlay: false });
        await StatusBar.setBackgroundColor({ color: "#075B55" });
        await StatusBar.setStyle({ style: Style.Dark });
      } catch {
        // Ignore if status bar plugin is unavailable
      }

      try {
        await SplashScreen.hide();
      } catch {
        // Ignore if splash screen is already hidden
      }

      try {
        const handle = await CapApp.addListener("backButton", ({ canGoBack }) => {
          if (canGoBack && window.history.length > 1) {
            window.history.back();
          } else {
            void CapApp.exitApp();
          }
        });
        if (cancelled) {
          await handle.remove();
        } else {
          backHandle = handle;
        }
      } catch {
        // Ignore if App plugin is unavailable
      }
    })();

    return () => {
      cancelled = true;
      if (backHandle) {
        void backHandle.remove();
      }
    };
  }, []);

  return null;
}
