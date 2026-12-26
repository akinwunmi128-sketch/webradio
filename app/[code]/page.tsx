import { Suspense } from "react";
import type { Metadata } from "next";
import { Radio } from "lucide-react";
import BroadcastExperience from "@/components/listener/BroadcastExperience";
import StationExperience from "@/components/listener/StationExperience";
import { getBroadcastMetadata } from "@/lib/listener-metadata";

const STATUS_LABELS = {
  live: "Live now",
  queued: "Queued next",
  scheduled: "Scheduled",
  ended: "Replay ready for 21 days",
  expired: "Replay expired",
} as const;

export async function generateMetadata({
  params,
}: PageProps<"/[code]">): Promise<Metadata> {
  const { code } = await params;
  const info = await getBroadcastMetadata(code);

  if (!info) {
    return {
      title: "Broadcast not found",
      alternates: { canonical: `/${code}` },
    };
  }

  const title = info.title?.trim() || "Live Broadcast";
  const statusLabel = STATUS_LABELS[info.status];
  const rawDescription = info.description?.trim();
  const description = rawDescription
    ? `${statusLabel} · ${rawDescription}`
    : `${statusLabel} on WebRadio — zero-login, ad-free audio listening.`;
  const images = info.thumbnailUrl ? [{ url: info.thumbnailUrl }] : undefined;

  return {
    title,
    description,
    alternates: {
      canonical: `/${code}`,
    },
    openGraph: {
      title,
      description,
      type: "music.song",
      siteName: "WebRadio",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images,
    },
  };
}

export default function BroadcastPage({ params }: PageProps<"/[code]">) {
  return (
    <Suspense fallback={<BroadcastLoading />}>
      <BroadcastContent params={params} />
    </Suspense>
  );
}

async function BroadcastContent({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  if (/^\d{7}$/.test(code)) {
    return <BroadcastExperience code={code} />;
  }
  return <StationExperience slug={code.toLowerCase()} />;
}

function BroadcastLoading() {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-[#0D0F0E] text-[#9BA5A0]">
      <div className="flex flex-col items-center gap-3">
        <Radio className="h-7 w-7 animate-pulse text-[#5B5BFF]" />
        <p className="text-sm">Connecting to broadcast…</p>
      </div>
    </main>
  );
}
