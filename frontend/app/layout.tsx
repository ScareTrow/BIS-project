import Footer from "@/components/layout/Footer";
import Header from "@/components/layout/Header";
import AuthProvider from "@/components/layout/AuthProvider";
import GeoTracker from "@/components/layout/GeoTracker";
import { ToastProvider } from "@/components/ui/Toast";
import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "cyrillic"] });

export const metadata: Metadata = {
  title: "ASAR — взаимопомощь рядом",
  description: "Попросите о помощи или помогите тем, кто рядом",
};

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
          <Header />
          <main className="min-h-screen">
            {children}
          </main>
          <Footer />
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}

