import type { Metadata } from "next";
import { KeepScroll } from "@/components/keep-scroll";
import "./globals.css";

export const metadata: Metadata = {
  title: "PED Scheduler",
  description: "부문 업무 부하와 미팅 일정",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ko">
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css"
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        <KeepScroll />
        {children}
      </body>
    </html>
  );
}
