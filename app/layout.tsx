import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Link from "next/link";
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
  title: "imaorol 식단 기록",
  description: "한국인의 밥상을 이해하는 AI, imaorol의 식단 기록 및 칼로리·영양 체크",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="ko"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {children}
        <footer className="mx-auto mt-auto w-full max-w-2xl p-4 text-center text-xs text-gray-500">
          <Link href="/sources" className="underline">
            데이터 출처와 이용 조건
          </Link>
        </footer>
      </body>
    </html>
  );
}
