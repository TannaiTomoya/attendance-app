import type { Metadata, Viewport } from "next";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#f8f5ec",
};

export const metadata: Metadata = {
  title: "丹内建機サービス｜勤怠・日報管理",
  description: "有限会社丹内建機サービスの出勤・日報・退勤・休暇申請を一元管理し、会社公式LINEへ必要な通知を届ける社内システム。",
  metadataBase: new URL("https://hibi-note-attendance.tomobou5912.workers.dev"),
  openGraph: {
    title: "丹内建機サービス｜勤怠・日報管理",
    description: "出勤・日報・退勤・休暇申請を一つに。必要な確認は会社公式LINEへ。",
    type: "website",
    locale: "ja_JP",
    images: [{ url: "/og-company.png", width: 1734, height: 907, alt: "丹内建機サービス 勤怠・日報管理" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "丹内建機サービス｜勤怠・日報管理",
    description: "出勤・日報・退勤・休暇申請を一つに。必要な確認は会社公式LINEへ。",
    images: ["/og-company.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
