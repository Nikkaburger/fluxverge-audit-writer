import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Audit Writer · Fluxverge", template: "%s · Fluxverge Audit Writer" },
  description: "Website audits that turn into personalized, evidence-based outreach.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="min-h-screen">{children}</body>
    </html>
  );
}
