import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Panelist — own your panel",
    template: "%s · Panelist",
  },
  description:
    "A working sandbox for the first 180 days of a therapy practice's insurance life: get credentialed under your own NPI and tax ID, find out why money is stuck, and decide whether holding your own contract beats joining a platform.",
  applicationName: "Panelist",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "oklch(0.984 0.002 255)" },
    { media: "(prefers-color-scheme: dark)", color: "oklch(0.191 0.008 262)" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="antialiased">{children}</body>
    </html>
  );
}
