"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { Radio, Sparkles } from "lucide-react";
import ProductTour, { type TourStep } from "@/components/ProductTour";
import ThemeToggle from "@/components/ThemeToggle";
import AnnouncementBanner from "./AnnouncementBanner";
import SpotifyEmbed from "./SpotifyEmbed";
import { SiteTip, SiteTipsControl } from "@/components/SiteTips";
import { api } from "@/convex/_generated/api";
import { formatDateTime, type Quality } from "@/lib/admin-constants";
import { formatCountdown, getListenerId } from "@/lib/listener-utils";
import CommunityPanel from "./CommunityPanel";
import EngagementBar from "./EngagementBar";
import FallbackAudioPlayer from "./FallbackAudioPlayer";
import LiveAudioPlayer from "./LiveAudioPlayer";
import OffAirRadioPlayer from "./OffAirRadioPlayer";
import PremiereSyncPlayer from "./PremiereSyncPlayer";

const STATION_TOUR_STEPS: TourStep[] = [
  {
    target: "audio-player",
    title: "Live, Premiere & Off-Air Badge",
    body: "This permanent station link plays live events, Premieres, or the broadcaster's Off-Air playlist.",
  },
  { target: "listener-counters", title: "Compact Listener Counters", body: "Likes, downloads, shares, comments, and active listeners appear as compact icon and number counters." },
  { target: "playback-speed", title: "Playback Speed", body: "Speed controls work for Premieres and Off-Air music, and stay unavailable during live broadcasts." },
  { target: "announcement-banner", title: "Broadcaster Announcements", body: "Station-wide or event-specific messages appear here and can be dismissed." },
  { target: "auto-roll-tip", title: "Automatic Event Changes", body: "Live events and premieres roll over automatically without refreshing the station page." },
  { target: "spotify-embed", title: "Spotify Embed", body: "This collapsible Spotify player plays directly through Spotify, separate from the station's live audio stream." },
  {
    target: "live-chat",
    title: "Live Chat",
    body: "Chat with other listeners in real time whenever a live broadcast or premiere is active.",
  },
  {
    target: "share-link",
    title: "Permanent Station Link",
    body: "Bookmark or share this permanent link — no login required for listeners.",
  },
];

export default function StationExperience({ slug }: { slug: string }) {
  const data = useQuery(api.stations.getStationPage, { slug });
  const selectedFallback = useQuery(api.storage.getFallbackPlaylist, { slug });
  const broadcast = data?.broadcast ?? null;

  const analytics = useQuery(
    api.analytics.getByBroadcast,
    broadcast ? { broadcastId: broadcast._id } : "skip",
  );
  const heartbeat = useMutation(api.analytics.heartbeat);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!data?.upcomingPremiere) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [data?.upcomingPremiere]);

  useEffect(() => {
    if (!broadcast?._id) return;
    const listenerId = getListenerId();
    const ping = () => {
      void heartbeat({ broadcastId: broadcast._id, listenerId }).catch(
        () => undefined,
      );
    };
    ping();
    const timer = setInterval(ping, 15_000);
    return () => clearInterval(timer);
  }, [broadcast?._id, heartbeat]);

  if (data === undefined) {
    return (
      <main className="flex min-h-screen flex-1 items-center justify-center bg-[#0D0F0E] text-[#9BA5A0]">
        <div className="flex flex-col items-center gap-3">
          <Radio className="h-7 w-7 animate-pulse text-[#5B5BFF]" />
          <p className="text-sm">Tuning into /{slug}…</p>
        </div>
      </main>
    );
  }

  if (data === null) {
    return (
      <main className="flex min-h-screen flex-1 items-center justify-center bg-[#0D0F0E] px-5 py-12 text-white">
        <div className="w-full max-w-md rounded-2xl border border-[#242A27] bg-[#121514] p-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0A08AB] text-white">
            <Radio className="h-5 w-5" />
          </span>
          <h1 className="mt-5 text-xl font-semibold">Station not found</h1>
          <p className="mt-2 text-sm text-[#9BA5A0]">
            No broadcaster station exists at <span className="font-mono text-white">/{slug}</span>.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#0A08AB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0000C4]"
          >
            Back to WebRadio
          </Link>
        </div>
      </main>
    );
  }

  const { station, upcomingPremiere, upcoming, playlist: legacyPlaylist } = data;
  const playlist = selectedFallback ?? legacyPlaylist;
  const offAirActive = playlist.enabled && playlist.tracks.length > 0;
  const mode = broadcast?.broadcastMode ?? "live";
  const spotifySource = broadcast?.spotifyUrl || station.spotifyUrl;

  return (
    <main className="min-h-screen flex-1 bg-[#0D0F0E] text-white">
      <header className="border-b border-[#222825] bg-[#0D0F0E]/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0A08AB]">
              <Radio className="h-4 w-4" />
            </span>
            <span className="text-sm font-semibold tracking-tight">WebRadio</span>
          </Link>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <span className="rounded-full border border-[#2A302D] bg-[#151918] px-3 py-1 font-mono text-xs text-[#9BA5A0]">
              /{station.slug}
            </span>
            <ProductTour
              steps={STATION_TOUR_STEPS}
              storageKey="webradio-station-tour"
              buttonLabel="?"
              buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] transition hover:border-[#3B3BF5]"
            />
            <SiteTipsControl />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        {/* Station Hero */}
        <section className="overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
          <div className="h-1 w-full bg-gradient-to-r from-[#0A08AB] via-[#0000C4] to-[#5B5BFF]" />
          <div className="p-5 sm:p-6">
            <div className="flex flex-wrap items-center gap-2">
              {broadcast ? (
                mode === "premiere" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-600">
                    <Sparkles className="h-3.5 w-3.5" /> PREMIERE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-600 bg-red-600 px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-white" /> LIVE
                  </span>
                )
              ) : upcomingPremiere ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-600">
                  <Sparkles className="h-3.5 w-3.5" /> PREMIERE ·{" "}
                  {formatCountdown(Math.max(0, upcomingPremiere.scheduledFor - now))}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2A302D] bg-[#161A18] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#9BA5A0]">
                  OFF-AIR
                </span>
              )}
            </div>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
              {broadcast ? broadcast.title : station.displayName}
            </h1>
            {broadcast && <p className="mt-1 text-xs font-medium text-[#A6AFAB]">{station.displayName}</p>}
            {station.about && <p className="mt-2 text-sm leading-relaxed text-[#A6AFAB]">{station.about}</p>}
            {(broadcast?.description || station.bio) && (
              <p className="mt-2 text-sm leading-relaxed text-[#A6AFAB]">
                {broadcast?.description || station.bio}
              </p>
            )}
          </div>
        </section>

        {(upcoming.length > 0 || station.recurringServices.length > 0) && <section className="rounded-xl border border-[#242A27] bg-[#121514] p-4"><h2 className="text-sm font-semibold text-white">Upcoming / Scheduled</h2>{upcoming.length > 0 && <ul className="mt-2 divide-y divide-[#242A27]">{upcoming.map((event) => <li key={event.code}><Link href={`/${station.slug}/${event.code}`} className="flex flex-wrap items-center justify-between gap-2 py-2.5 hover:text-white"><span className="min-w-0"><span className="block truncate text-sm font-medium text-[#E7ECE9]">{event.title}</span>{event.description && <span className="block truncate text-xs text-[#7F8B86]">{event.description}</span>}</span><span className="shrink-0 text-right text-[11px] text-[#A6AFAB]">{event.isPremiere ? "Premiere" : "Live"} · {formatDateTime(event.scheduledFor)}</span></Link></li>)}</ul>}{station.recurringServices.length > 0 && <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-[#242A27] pt-2 text-[11px] text-[#7F8B86]">{station.recurringServices.map((service, index) => <span key={`${service.title}-${index}`}>{["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][service.dayOfWeek]} {service.time} · {service.title}</span>)}</div>}</section>}

        {broadcast ? (
          <>
            <EngagementBar
              broadcastId={broadcast._id}
              title={broadcast.title}
              analytics={analytics}
              sharePath={`/${station.slug}/${broadcast.code}`}
            />
            <AnnouncementBanner message={broadcast.announcement} durationMode={broadcast.announcementDurationMode} durationMs={broadcast.announcementDurationMs} scope={broadcast.announcementScope} />
            <div data-tour="spotify-embed"><SpotifyEmbed url={broadcast.spotifyUrl || station.spotifyUrl} defaultOpen={Boolean(broadcast.spotifyUrl || station.spotifyUrl)} primary={Boolean(broadcast.spotifyUrl || station.spotifyUrl)} /></div>
            <SiteTip id="listener-player" tourTarget="auto-roll-tip">No refresh needed—live events and premieres start automatically here.</SiteTip>
            <div data-tour="audio-player" className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
              {!spotifySource && mode === "premiere" && broadcast.premiereStreamUrl ? (
                <PremiereSyncPlayer
                  streamUrl={broadcast.premiereStreamUrl}
                  title={broadcast.title}
                  startedAt={broadcast.startedAt}
                  loop={broadcast.loop}
                  allowDownload={broadcast.allowDownload === true}
                  downloadUrl={broadcast.premiereDownloadUrl}
                  artist={station.displayName}
                  thumbnailUrl={broadcast.thumbnailResolvedUrl}
                  serverTimestamp={data.serverNow}
                />
              ) : !spotifySource ? (
                <LiveAudioPlayer
                  code={broadcast.code}
                  roomName={broadcast.liveRoomName}
                  broadcastQuality={broadcast.quality as Quality}
                  broadcastMode={mode}
                  thumbnailUrl={broadcast.thumbnailResolvedUrl}
                  title={broadcast.title}
                  artist={station.displayName}
                />
              ) : null}
              <CommunityPanel broadcastId={broadcast._id} status="live" />
            </div>
          </>
        ) : (
          <div data-tour="audio-player">
            <AnnouncementBanner message={station.announcement} durationMode={station.announcementDurationMode} durationMs={station.announcementDurationMs} scope="station" />
            <div data-tour="spotify-embed"><SpotifyEmbed url={station.spotifyUrl} /></div>
            <SiteTip id="listener-player" tourTarget="auto-roll-tip">No refresh needed—live events and premieres start automatically here.</SiteTip>
            {offAirActive ? (
              <OffAirRadioPlayer
                tracks={playlist.tracks}
                shuffle={playlist.shuffle}
                loop={selectedFallback?.loop ?? true}
                startedAt={selectedFallback?.startedAt}
                totalDurationMs={selectedFallback?.totalDurationMs}
                serverTimestamp={selectedFallback?.serverNow}
                artist={station.displayName}
              />
            ) : (
              <FallbackAudioPlayer />
            )}
          </div>
        )}
      </div>
    </main>
  );
}
