import { Suspense } from "react";
import type { Metadata } from "next";
import { Radio } from "lucide-react";
import BroadcastExperience from "@/components/listener/BroadcastExperience";
import { getBroadcastMetadata } from "@/lib/listener-metadata";

export async function generateMetadata({
  params,
}: PageProps<"/[code]">): Promise<Metadata> {
  const { code } = await params;
  const info = await getBroadcastMetadata(code);

  if (!info) {
    return { title: "Broadcast not found" };
  }

  const description =
    info.description || `Listen live to ${info.title} on WebRadio — no sign-in required.`;
  const images = info.thumbnailUrl ? [{ url: info.thumbnailUrl }] : undefined;

  return {
    title: info.title,
    description,
    openGraph: {
      title: info.title,
      description,
      type: "music.song",
      siteName: "WebRadio",
      images,
    },
    twitter: {
      card: "summary_large_image",
      title: info.title,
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
  return <BroadcastExperience code={code} />;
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
