import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./character-maker.css";
import "./forest-theme.css";
import "./social-learning.css";
import "./review-polish.css";
import "./records-view.css";
import "./navigation-priority.css";
import "./friends-view.css";
import "./study-lobby.css";
import "./room-makeover.css";
import "./room-navigation.css";
import "./reflection-dialogue.css";
import "./settings-view.css";
import "./feature-identity.css";
import "./learning-route.css";
import "./screen-design.css";

export const metadata: Metadata = {
  title: "まなびあいの森 — オンライン自習室",
  description: "仲間と集中し、学びをペットの成長に変えるオンライン自習室。",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f6faf2",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ja">
      <body>{children}</body>
    </html>
  );
}
