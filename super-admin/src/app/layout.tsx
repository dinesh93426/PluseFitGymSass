import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { AdminAuthProvider } from "@/auth/admin-auth-provider";
import { AdminFrame } from "@/components/admin-frame";
import { InAppDialogProvider } from "@/components/in-app-dialog";
import { PwaRuntime } from "@/components/pwa/pwa-controls";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700"],
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "600", "700"],
});

export const metadata: Metadata = {
  title: "VYQORA Admin",
  applicationName: "VYQORA Admin",
  description: "Internal VYQORA platform administration portal",
  icons: {
    icon: [
      { url: "/icons/fitboat-admin-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/fitboat-admin-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/fitboat-admin-180.png",
  },
  appleWebApp: {
    capable: true,
    title: "VYQORA Admin",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#075B55",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${jakarta.variable} ${jetbrains.variable} h-full light`}>
      <body className="min-h-full bg-[#F4F5E9] font-sans text-[#202C2B] antialiased">
        <AdminAuthProvider>
          <InAppDialogProvider>
            <PwaRuntime appName="VYQORA Admin" />
            <AdminFrame>{children}</AdminFrame>
          </InAppDialogProvider>
        </AdminAuthProvider>
      </body>
    </html>
  );
}
