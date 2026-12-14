import type { Metadata, Viewport } from "next";
import { AdminAuthProvider } from "@/auth/admin-auth-provider";
import { AdminFrame } from "@/components/admin-frame";
import { PwaRuntime } from "@/components/pwa/pwa-controls";
import "./globals.css";

export const metadata: Metadata = {
  title: "FitBoat Admin",
  applicationName: "FitBoat Admin",
  description: "Internal FitBoat platform administration portal",
  icons: {
    icon: [
      { url: "/icons/fitboat-admin-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/fitboat-admin-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/fitboat-admin-180.png",
  },
  appleWebApp: {
    capable: true,
    title: "FitBoat Admin",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#123C43",
  colorScheme: "light",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AdminAuthProvider>
          <PwaRuntime appName="FitBoat Admin" />
          <AdminFrame>{children}</AdminFrame>
        </AdminAuthProvider>
      </body>
    </html>
  );
}
