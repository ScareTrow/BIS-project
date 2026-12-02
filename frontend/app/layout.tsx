import AdDialog from "@/components/ad/AdDialog";
import CreateWizard from "@/components/create/CreateWizard";
import AuthProvider from "@/components/layout/AuthProvider";
import BlockedBanner from "@/components/layout/BlockedBanner";
import BottomNav from "@/components/layout/BottomNav";
import Footer from "@/components/layout/Footer";
import GeoTracker from "@/components/layout/GeoTracker";
import Header from "@/components/layout/Header";
import NearbyTracker from "@/components/layout/NearbyTracker";
import NotificationsPoller from "@/components/layout/NotificationsPoller";
import { ToastProvider } from "@/components/ui/Toast";
import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "ASAR — взаимопомощь рядом",
  description: "Попросите о помощи или помогите тем, кто рядом",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ru">
      <body className={inter.className}>
        <AuthProvider>
          <ToastProvider>
            <GeoTracker />
            <NearbyTracker />
            <NotificationsPoller />
            <Header />
            <BlockedBanner />
            <main className="min-h-[calc(100dvh-3.5rem)] pb-[calc(5rem+env(safe-area-inset-bottom))] md:pb-0">
              {children}
            </main>
            <Footer />
            <BottomNav />
            <AdDialog />
            <CreateWizard />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
