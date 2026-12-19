import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "FitBoat Member Portal",
  description: "Standalone branch QR member portal for FitBoat gyms.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F4F5E9] font-sans text-[#202C2B] antialiased">
        {children}
      </body>
    </html>
  );
}
