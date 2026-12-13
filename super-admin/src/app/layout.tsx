import type { Metadata } from "next";
import { AdminAuthProvider } from "@/auth/admin-auth-provider";
import { AdminFrame } from "@/components/admin-frame";
import "./globals.css";

export const metadata: Metadata = {
  title: "FitBoat Platform Admin",
  description: "Internal FitBoat platform administration portal",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <AdminAuthProvider>
          <AdminFrame>{children}</AdminFrame>
        </AdminAuthProvider>
      </body>
    </html>
  );
}
