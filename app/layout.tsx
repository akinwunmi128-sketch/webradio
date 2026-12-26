import type { Metadata, Viewport } from "next";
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
        <div className="flex-1">{children}</div>
        <footer className="border-t border-[#242A27] bg-[#0D0F0E] px-4 py-6 sm:px-6">
          <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 text-center sm:flex-row sm:text-left">
            <div className="space-y-1">
              <p className="text-xs font-medium text-[#D1D7D4]">
                <span className="font-semibold text-white">WebRadio</span>
                <span className="text-[#7F8B86]">
                  {" "}
                  — Ad-free live audio radio &amp; 21-day replays.
                </span>
              </p>
              <p className="inline-flex items-center justify-center gap-2 text-[11px] text-[#7F8B86] sm:justify-start">
                <span
                  className="h-1.5 w-1.5 rounded-full bg-emerald-400/80"
                  aria-hidden="true"
                />
                Zero-login, ad-free listening
              </p>
            </div>

            <div className="flex flex-col items-center gap-2 sm:items-end">
              <nav
                aria-label="Footer navigation"
                className="flex items-center gap-5 text-xs font-medium text-[#9BA5A0]"
              >
                <Link href="/" className="transition hover:text-white">
                  Home
                </Link>
                <Link href="/admin" className="transition hover:text-white">
                  Studio
                </Link>
              </nav>
              <p className="text-[11px] text-[#6B7570]">
                Webradio by Daniel Akinwunmi &copy; 2026
              </p>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
