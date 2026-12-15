import type { Metadata, Viewport } from "next";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/inter";
import "./globals.css";
import { ToastProvider } from "@/components/ui/ToastProvider";
import { NavigationProgress } from "@/components/ui/NavigationProgress";

export const metadata: Metadata = {
  title: "Portal Ujian Sekolah",
  description:
    "Portal resmi distribusi link ujian sekolah yang aman, ringan, dan real-time.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#EFECE6",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-[#EFECE6] text-[#24181C]">
        <NavigationProgress />
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
