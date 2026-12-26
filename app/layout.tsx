import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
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
  title: {
    default: "WebRadio — Live Audio & Replay",
    template: "%s | WebRadio",
  },
  description:
    "Ad-free live audio radio with a shareable 7-digit code and a 3-week replay window. No sign-in, no app install.",
  openGraph: {
    title: "WebRadio — Live Audio & Replay",
    description:
      "Ad-free live audio radio with a shareable 7-digit code and a 3-week replay window.",
    type: "website",
    siteName: "WebRadio",
  },
  twitter: {
    card: "summary_large_image",
    title: "WebRadio — Live Audio & Replay",
    description:
      "Ad-free live audio radio with a shareable 7-digit code and a 3-week replay window.",
  },
};

export const viewport: Viewport = {
  themeColor: "#0D0F0E",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col bg-[#0D0F0E] text-white">
        {children}
      </body>
    </html>
  );
}
