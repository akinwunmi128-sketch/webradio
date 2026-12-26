"use client";

import Link from "next/link";
import { useQuery } from "convex/react";
import { ArrowRight, Radio, Sparkles } from "lucide-react";
import { api } from "@/convex/_generated/api";
import CodeEntryForm from "./CodeEntryForm";

export default function HomeExperience() {
  const home = useQuery(api.broadcasts.getHomeExperience);
  const featured = home?.featured ?? null;
  const stations = home?.stations ?? [];

  return (
    <div className="space-y-6">
      {featured && (
        <div className="rounded-xl border border-[#2C3252] bg-[#141722] p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {featured.broadcastMode === "premiere" ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#3B3BF5] bg-[#0A08AB] px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">
                <Sparkles className="h-3 w-3" /> PREMIERE NOW
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-300">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" /> LIVE NOW
              </span>
            )}
            <Link
              href={`/${featured.code}`}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#B8B8FF] hover:text-white"
            >
              Tune in <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="mt-2 text-sm font-semibold text-white">{featured.title}</p>
          {featured.description && (
            <p className="mt-0.5 line-clamp-2 text-xs text-[#9BA5A0]">
              {featured.description}
            </p>
          )}
        </div>
      )}

      <CodeEntryForm />

      {stations.length > 0 && (
        <div className="border-t border-[#242A27] pt-5">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[#7F8B86]">
            Broadcaster Stations
          </p>
          <div className="mt-3 grid gap-2">
            {stations.slice(0, 6).map((station) => (
              <Link
                key={station.slug}
                href={`/${station.slug}`}
                className="flex items-center justify-between rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5 transition hover:border-[#3B3BF5]"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-white">
                    {station.displayName}
                  </p>
                  <p className="truncate font-mono text-[11px] text-[#7F8B86]">
                    /{station.slug}
                  </p>
                </div>
                {station.isLive ? (
                  <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-300">
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
                    LIVE
                  </span>
                ) : (
                  <Radio className="h-4 w-4 shrink-0 text-[#5B5BFF]" />
                )}
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
