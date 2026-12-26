import type { Metadata } from "next";
import Link from "next/link";
import { Radio } from "lucide-react";
import HomeExperience from "@/components/listener/HomeExperience";

export const metadata: Metadata = {
  title: "WebRadio — Live Audio & Replay",
  description:
    "Ad-free live audio radio & replay. Enter a 7-digit broadcast code to listen — no sign-in required.",
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: "WebRadio",
  description:
    "Create your own live internet radio station in seconds. Zero-login, ad-free audio listening with live chat and automatic 21-day replays.",
  applicationCategory: "MultimediaApplication",
  operatingSystem: "Web",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
  author: {
    "@type": "Person",
    name: "Daniel Akinwunmi",
  },
};

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-1 flex-col items-center justify-center bg-[#0D0F0E] px-5 py-12 text-white">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
        <div className="h-1 w-full bg-gradient-to-r from-[#0A08AB] via-[#0000C4] to-[#5B5BFF]" />
        <div className="p-7 sm:p-9">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#0A08AB] shadow-[0_0_28px_rgba(10,8,171,0.45)]">
              <Radio className="h-6 w-6 text-white" />
            </span>
            <div>
              <h1 className="text-2xl font-semibold tracking-tight">WebRadio</h1>
              <p className="text-xs uppercase tracking-[0.2em] text-[#7F8B86]">
                Broadcast Studio
              </p>
            </div>
          </div>

          <p className="mt-6 text-sm leading-relaxed text-[#A6AFAB]">
            Ad-free live audio radio &amp; 3-week replay — no sign-in, no app install.
          </p>

          <HomeExperience />
        </div>
      </div>

      <footer className="mt-8 text-center text-xs text-[#69726E]">
        Are you the broadcaster?{" "}
        <Link href="/broadcast" className="text-[#9BA5A0] underline-offset-4 hover:text-white hover:underline">
          Open Studio
        </Link>
      </footer>
    </main>
  );
}
