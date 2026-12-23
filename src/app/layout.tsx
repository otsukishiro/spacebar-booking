import type { Metadata, Viewport } from "next";
import { Anuphan, Bai_Jamjuree } from "next/font/google";
import "./globals.css";
import { AppHeader } from "@/components/layout/app-header";
import { ToastProvider } from "@/components/ui/toast";
import { BookingProvider } from "@/store/booking-store";

const body = Anuphan({ subsets: ["thai", "latin"], variable: "--font-anuphan", display: "swap" });
const display = Bai_Jamjuree({ subsets: ["thai", "latin"], weight: ["600", "700"], variable: "--font-bai", display: "swap" });

export const metadata: Metadata = {
  title: "SPACEBAR · จองห้องประชุม",
  description: "ระบบจองห้องประชุม SPACEBAR (เดโม) — ดูห้องว่าง จอง และติดตามสถานะ",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b3b37" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="th" className={`${body.variable} ${display.variable}`}>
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
            <main id="main" className="relative mx-auto w-full max-w-6xl px-4 pb-32 pt-7 sm:px-6 sm:pt-9 lg:pb-12">
              {children}
            </main>
          </ToastProvider>
        </BookingProvider>
      </body>
    </html>
  );
}
