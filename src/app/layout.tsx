import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Toaster } from "sonner";
import { AppShell } from "@/components/layout/app-shell";

const jakarta = Plus_Jakarta_Sans({
  variable: "--font-jakarta",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const jetbrains = JetBrains_Mono({
  variable: "--font-jetbrains",
  subsets: ["latin"],
  weight: ["400", "500", "600"],
});

export const metadata: Metadata = {
  title: "PulseFit OS — Gym Management & AI Business Automation",
  description:
    "All-in-one commercial gym operating system for multi-branch operations, memberships, CRM, WhatsApp automation, fitness programming, and AI business intelligence.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrains.variable} h-full light`}
    >
      <body className="min-h-full bg-[#F4F5E9] font-sans text-[#202C2B] antialiased">
        <AppShell>{children}</AppShell>
        <Toaster
          position="bottom-right"
          richColors
          closeButton
          toastOptions={{
            style: {
              borderRadius: "12px",
              border: "1px solid #D6E1DA",
              fontFamily: "var(--font-jakarta), sans-serif",
            },
          }}
        />
      </body>
    </html>
  );
}
