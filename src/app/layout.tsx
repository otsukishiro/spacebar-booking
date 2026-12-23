import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppHeader } from "@/components/layout/app-header";
import { ToastProvider } from "@/components/ui/toast";
import { BookingProvider } from "@/store/booking-store";

export const metadata: Metadata = {
  title: "SPACEBAR · จองห้องประชุม",
  description: "ระบบจองห้องประชุม SPACEBAR (เดโม) — ดูห้องว่าง จอง และติดตามสถานะ",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th">
      <body>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold focus:shadow-lg"
        >
          ข้ามไปยังเนื้อหาหลัก
        </a>
        <BookingProvider>
          <ToastProvider>
            <AppHeader />
            <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-32 pt-6 sm:px-6 lg:pb-12">
              {children}
            </main>
          </ToastProvider>
        </BookingProvider>
      </body>
    </html>
  );
}
