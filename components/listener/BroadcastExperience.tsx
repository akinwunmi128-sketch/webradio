"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ConvexProvider,
  ConvexReactClient,
  useMutation,
  useQuery,
} from "convex/react";
import {
  CalendarClock,
  Clock3,
  EyeOff,
  Image as ImageIcon,
  Lock,
  Radio,
  Sparkles,
} from "lucide-react";
import ProductTour, { type TourStep } from "@/components/ProductTour";
import ThemeToggle from "@/components/ThemeToggle";
import { SiteTip, SiteTipsControl } from "@/components/SiteTips";
import { api } from "@/convex/_generated/api";
import { formatDateTime } from "@/lib/admin-constants";
import { formatCountdown, getListenerId } from "@/lib/listener-utils";
import CommunityPanel from "./CommunityPanel";
import EngagementBar from "./EngagementBar";
import AnnouncementBanner from "./AnnouncementBanner";
import SpotifyEmbed from "./SpotifyEmbed";
import FallbackAudioPlayer from "./FallbackAudioPlayer";
import LiveAudioPlayer from "./LiveAudioPlayer";
import OffAirRadioPlayer from "./OffAirRadioPlayer";
import StationExperience from "./StationExperience";
import ReplayAudioPlayer from "./ReplayAudioPlayer";
import type { Quality } from "@/lib/admin-constants";

type Props = {
  code: string;
};

const LISTENER_TOUR_STEPS: TourStep[] = [
  {
    target: "audio-player",
    title: "Live, Premiere & Off-Air Badge",
    body: "Tune in with zero login. The player shows whether this is Live, a Premiere, or Off-Air music.",
  },
  { target: "listener-counters", title: "Compact Listener Counters", body: "Likes, downloads, shares, comments, and active listeners appear as compact icon and number counters." },
  { target: "playback-speed", title: "Playback Speed", body: "Speed controls are available for Premieres and Off-Air music. Live broadcasts stay at real-time speed." },
  { target: "announcement-banner", title: "Broadcaster Announcements", body: "Read the broadcaster's event or station message here. Temporary notices dismiss after their chosen time and can be closed sooner." },
  { target: "spotify-embed", title: "Spotify Embed", body: "This collapsible player plays directly through Spotify and is separate from the station live stream." },
  { target: "auto-roll-tip", title: "Automatic Event Changes", body: "No refresh needed—live events and premieres start automatically here." },
  {
    target: "live-chat",
    title: "Live Chat",
    body: "Chat with other listeners in real time during a live broadcast or premiere, and replay archived chat synced to the recording.",
  },
  {
    target: "comments",
    title: "Public Comments",
    body: "Leave a comment any time — before, during, or after the show. Optionally set a display name that is remembered on this device.",
  },
  {
    target: "share-link",
    title: "Share this link",
    body: "Copy or share this link to invite friends. Public broadcasts also appear on the broadcaster's permanent station link; private sessions use a 7-digit code.",
  },
];

export default function BroadcastExperience({ code }: Props) {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const [client, setClient] = useState<ConvexReactClient | null>(null);

  useEffect(() => {
    if (!convexUrl) return;
    const convex = new ConvexReactClient(convexUrl);
    queueMicrotask(() => setClient(convex));
    return () => {
      setClient(null);
      void convex.close();
    };
  }, [convexUrl]);

  if (!convexUrl) {
    return (
      <StatusScreen
        title="Convex is not configured yet"
        message="Run npx convex dev to generate NEXT_PUBLIC_CONVEX_URL in .env.local, then reload."
      />
    );
  }

  if (!client) {
    return <StatusScreen title="Loading broadcast…" message="" />;
  }

  return (
    <ConvexProvider client={client}>
      <BroadcastContent code={code} />
    </ConvexProvider>
  );
}

function BroadcastContent({ code }: Props) {
  const broadcast = useQuery(api.broadcasts.getByCode, { code });
  const analytics = useQuery(
    api.analytics.getByBroadcast,
    broadcast ? { broadcastId: broadcast._id } : "skip",
  );
  const thumbnailUrl = useQuery(
    api.storage.getThumbnailUrl,
    broadcast?.thumbnailUrl ? { code } : "skip",
  );
  const fallbackPlaylist = useQuery(
    api.storage.getFallbackPlaylist,
    broadcast && broadcast.status !== "live" && broadcast.status !== "expired"
      ? { code }
      : "skip",
  );
  const heartbeat = useMutation(api.analytics.heartbeat);

  const [now, setNow] = useState(() => Date.now());
  const [replayTimeMs, setReplayTimeMs] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (broadcast?.status !== "live") return;
    const listenerId = getListenerId();
    const ping = () => {
      void heartbeat({ broadcastId: broadcast._id, listenerId }).catch(
        () => undefined,
      );
    };
    ping();
    const timer = setInterval(ping, 15_000);
    return () => clearInterval(timer);
  }, [broadcast?._id, broadcast?.status, heartbeat]);

  if (broadcast === undefined) {
    return <StatusScreen title="Loading broadcast…" message="" />;
  }

  if (broadcast === null) {
    return <StationExperience slug={code.toLowerCase()} />;
  }

  const stationSlug = (broadcast as typeof broadcast & { stationSlug?: string }).stationSlug;
  const stationName = (broadcast as typeof broadcast & { stationName?: string }).stationName ?? "WebRadio";

  const isPrivateLive =
    broadcast.status === "live" && broadcast.liveVisibility === "private";

  if (isPrivateLive) {
    return (
      <StatusScreen
        title="This live broadcast is private"
        message="The broadcaster has made this live stream private."
        action={{ href: "/", label: "Back to WebRadio" }}
      />
    );
  }

  const countdownMs = Math.max(0, broadcast.scheduledFor - now);
  const offAirActive =
    fallbackPlaylist?.enabled === true && (fallbackPlaylist?.tracks.length ?? 0) > 0;
  const offAirPlayer = offAirActive ? (
    <OffAirRadioPlayer
      tracks={fallbackPlaylist!.tracks}
      shuffle={fallbackPlaylist!.shuffle}
      loop={fallbackPlaylist!.loop}
      startedAt={fallbackPlaylist!.startedAt}
      totalDurationMs={fallbackPlaylist!.totalDurationMs}
      serverTimestamp={fallbackPlaylist!.serverNow}
      artist={stationName}
    />
  ) : null;
  const hasReplayAudio =
    broadcast.status === "ended" &&
    broadcast.postStreamVisibility === "public" &&
    Boolean(broadcast.recordingUrl);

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
              /{stationSlug ? `${stationSlug}/` : ""}{broadcast.code}
            </span>
            <ProductTour
              steps={LISTENER_TOUR_STEPS}
              storageKey="webradio-listener-tour"
              buttonLabel="?"
              buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] transition hover:border-[#3B3BF5]"
            />
            <SiteTipsControl />
            <ThemeToggle />
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        {/* Event header */}
        <section className="overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
          <div className="h-1 w-full bg-gradient-to-r from-[#0A08AB] via-[#0000C4] to-[#5B5BFF]" />
          <div className="grid gap-5 p-5 sm:grid-cols-[210px_minmax(0,1fr)] sm:p-6">
            <div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-[#242A27] bg-[#0D0F0E]">
              {thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={thumbnailUrl}
                  alt={broadcast.title}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon className="h-8 w-8 text-[#4C5551]" />
              )}
            </div>
            <div className="flex flex-col justify-center">
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={broadcast.status} broadcastMode={broadcast.broadcastMode} />
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2A302D] bg-[#161A18] px-2.5 py-0.5 text-[11px] text-[#9BA5A0]">
                  {broadcast.liveVisibility === "private" ? (
                    <EyeOff className="h-3 w-3" />
                  ) : null}
                  {broadcast.status === "ended"
                    ? `Replay: ${broadcast.postStreamVisibility}`
                    : `Live: ${broadcast.liveVisibility}`}
                </span>
              </div>
              <h1 className="mt-3 text-2xl font-semibold tracking-tight sm:text-3xl">
                {broadcast.title}
              </h1>
              {broadcast.description && (
                <p className="mt-2 text-sm leading-relaxed text-[#A6AFAB]">
                  {broadcast.description}
                </p>
              )}
              <p className="mt-3 flex items-center gap-1.5 text-xs text-[#7F8B86]">
                <CalendarClock className="h-3.5 w-3.5" />
                {formatDateTime(broadcast.scheduledFor)}
              </p>
            </div>
          </div>
        </section>

        {/* Engagement + shared live analytics */}
        <EngagementBar
          broadcastId={broadcast._id}
          title={broadcast.title}
          analytics={analytics}
          sharePath={stationSlug ? `/${stationSlug}/${broadcast.code}` : `/${broadcast.code}`}
        />

        <AnnouncementBanner message={broadcast.announcement} durationMode={broadcast.announcementDurationMode} durationMs={broadcast.announcementDurationMs} scope={broadcast.announcementScope} />
        <div data-tour="spotify-embed"><SpotifyEmbed url={broadcast.spotifyUrl} defaultOpen={broadcast.status === "live" && Boolean(broadcast.spotifyUrl)} primary={broadcast.status === "live" && Boolean(broadcast.spotifyUrl)} /></div>
        <SiteTip id="listener-player" tourTarget="auto-roll-tip">No refresh needed—live events and premieres start automatically here.</SiteTip>

        {/* Lifecycle state */}
        <div data-tour="audio-player" className="space-y-5">
        {broadcast.status === "scheduled" && (
          <div className="space-y-5">
            <section className="rounded-2xl border border-[#2A302D] bg-gradient-to-b from-[#141722] to-[#0E1014] p-6 text-center">
              <div className="mb-3 flex justify-center">
                {broadcast.broadcastMode === "premiere" ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-600">
                    <Sparkles className="h-3.5 w-3.5" /> PREMIERE
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2A302D] bg-[#161A18] px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#9BA5A0]">
                    OFF-AIR
                  </span>
                )}
              </div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#9BA5A0]">
                {broadcast.broadcastMode === "premiere" ? "Premiere starts in" : "Starts in"}
              </p>
              <div className="mt-3 font-mono text-4xl font-semibold tracking-widest text-white sm:text-5xl">
                {formatCountdown(countdownMs)}
              </div>
              <p className="mt-2 text-xs text-[#7F8B86]">DD:HH:MM:SS</p>
            </section>
            {offAirPlayer ?? <FallbackAudioPlayer />}
          </div>
        )}

        {broadcast.status === "live" && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
            {!broadcast.spotifyUrl && <LiveAudioPlayer
              code={broadcast.code}
              roomName={broadcast.liveRoomName}
              broadcastQuality={broadcast.quality as Quality}
              broadcastMode={broadcast.broadcastMode ?? "live"}
              thumbnailUrl={thumbnailUrl}
              title={broadcast.title}
              artist={stationName}
            />}
            <CommunityPanel broadcastId={broadcast._id} status={broadcast.status} />
          </div>
        )}

        {broadcast.status === "ended" &&
          (broadcast.postStreamVisibility === "private" ? (
            <StatusScreen
              title="This broadcast replay is private"
              message="The broadcaster has restricted the recording for this event."
            />
          ) : broadcast.recordingUrl ? (
            <ReplayAudioPlayer
              broadcastId={broadcast._id}
              recordingUrl={broadcast.recordingUrl}
              expiresAt={broadcast.expiresAt}
              allowDownload={broadcast.allowDownload === true}
              loop={broadcast.loop}
              onCurrentTimeChange={(seconds) => setReplayTimeMs(seconds * 1000)}
            />
          ) : (
            offAirPlayer ?? (
              <ReplayAudioPlayer
                broadcastId={broadcast._id}
                expiresAt={broadcast.expiresAt}
                allowDownload={broadcast.allowDownload === true}
                loop={broadcast.loop}
              />
            )
          ))}

        {broadcast.status === "expired" && (
          <StatusScreen
            title="This 3-week replay window has ended"
            message="The recording is no longer available. Thanks for listening!"
            action={{ href: "/", label: "Back to WebRadio" }}
          />
        )}
        </div>

        {broadcast.status !== "live" && (
          <CommunityPanel
            broadcastId={broadcast._id}
            status={broadcast.status}
            hasReplayAudio={hasReplayAudio}
            replayTimeMs={replayTimeMs}
          />
        )}

        <footer className="pb-6 pt-2 text-center text-xs text-[#69726E]">
          Broadcaster?{" "}
          <Link
            href="/broadcast"
            className="text-[#9BA5A0] underline-offset-4 hover:text-white hover:underline"
          >
            Open Studio
          </Link>
        </footer>
      </div>
    </main>
  );
}

function StatusPill({
  status,
  broadcastMode,
}: {
  status: "scheduled" | "queued" | "live" | "ended" | "expired";
  broadcastMode?: "live" | "premiere";
}) {
  const isPremiere = broadcastMode === "premiere" && (status === "live" || status === "scheduled");
  const styles = {
    scheduled: "border-[#2A302D] bg-[#1B201E] text-[#C2CBC7]",
    queued: "border-[#3B3BF5]/50 bg-[#0A08AB]/20 text-[#C6C6FF]",
    live: isPremiere ? "border-red-200 bg-white text-red-600" : "border-red-600 bg-red-600 text-white",
    ended: "border-[#0A08AB] bg-[#0A08AB]/25 text-[#B8B8FF]",
    expired: "border-[#2A302D] bg-[#121514] text-[#7F8B86]",
  } as const;
  const style = isPremiere ? "border-red-200 bg-white text-red-600" : styles[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${style}`}
    >
      {status === "live" && !isPremiere && (
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />
      )}
      {isPremiere ? "premiere" : status}
    </span>
  );
}

function StatusScreen({
  title,
  message,
  action,
}: {
  title: string;
  message: string;
  action?: { href: string; label: string };
}) {
  return (
    <main className="flex min-h-screen flex-1 items-center justify-center bg-[#0D0F0E] px-5 py-12 text-white">
      <div className="w-full max-w-md rounded-2xl border border-[#242A27] bg-[#121514] p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0A08AB] text-white">
          {title.includes("private") ? (
            <Lock className="h-5 w-5" />
          ) : title.includes("replay window") ? (
            <Clock3 className="h-5 w-5" />
          ) : (
            <Radio className="h-5 w-5" />
          )}
        </span>
        <h1 className="mt-5 text-xl font-semibold">{title}</h1>
        {message && <p className="mt-2 text-sm text-[#9BA5A0]">{message}</p>}
        {action && (
          <Link
            href={action.href}
            className="mt-6 inline-flex items-center justify-center rounded-lg bg-[#0A08AB] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0000C4]"
          >
            {action.label}
          </Link>
        )}
      </div>
    </main>
  );
}
