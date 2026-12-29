import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Contribution Agents", template: "%s · Contribution Agents" },
  description: "Find, follow and contribute to open-source projects.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
