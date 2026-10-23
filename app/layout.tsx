import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./character-maker.css";

export const metadata: Metadata = {
  title: "まなびの森 — オンライン自習室",
  description: "仲間と集中し、学びをペットの成長に変えるオンライン自習室。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f4f0e5",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
