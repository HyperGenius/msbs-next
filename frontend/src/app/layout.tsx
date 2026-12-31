import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import Header from "@/components/Header";
import BottomNav from "@/components/BottomNav";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "MSBS-Next Simulator",
  description: "MSBS-Next Simulator: Mobile Suit Battle Simulator",
};

/** アカウントのボタンは絵だけで文字が無いため、読み上げ用の名前を日本語にする */
const CLERK_LOCALIZATION = {
  userButton: {
    action__openUserMenu: "アカウント",
    action__closeUserMenu: "アカウントを閉じる",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider localization={CLERK_LOCALIZATION}>
      <html lang="ja">
        <body
          className={`${geistSans.variable} ${geistMono.variable} antialiased bg-[#050505] text-[#00ff41] flex flex-col h-[100dvh] overflow-hidden md:h-auto md:min-h-screen md:overflow-visible`}
        >
          <Header />
          <main className="flex-1 overflow-y-auto md:overflow-visible">
            {children}
          </main>
          {/* BottomNavはfixed配置のためflowから外れる。mainの高さをその分だけ事前に縮めておくためのスペーサー */}
          <div className="h-[58px] shrink-0 md:hidden" aria-hidden="true" />
          <BottomNav />
        </body>
      </html>
    </ClerkProvider>
  );
}
