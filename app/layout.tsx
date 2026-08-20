import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "汽車駕照線上刷題｜1,100 題完整題庫",
  description: "汽車駕照筆試與危險感知線上練習，完整保留交通標誌與圖片題。",
  icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-Hant">
      <body>{children}</body>
    </html>
  );
}
