"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import {
  Check,
  Copy,
  Download,
  Eye,
  EyeOff,
  Globe,
  Heart,
  Image as ImageIcon,
  Link2,
  Loader2,
  Lock,
  LogOut,
  MessageSquare,
  Mic,
  Plus,
  Power,
  Radio,
  Settings2,
  Share2,
  Sparkles,
  Upload,
  Users,
} from "lucide-react";
import AudioStudio, { type AudioStudioHandle } from "@/components/admin/AudioStudio";
import AnnouncementEditor from "@/components/admin/AnnouncementEditor";
import ModerationPanel from "@/components/admin/ModerationPanel";
import OffAirPlaylist from "@/components/admin/OffAirPlaylist";
import ProductTour, { type TourStep } from "@/components/ProductTour";
import ThemeToggle from "@/components/ThemeToggle";
import { SiteTip, SiteTipsControl } from "@/components/SiteTips";
import { api } from "@/convex/_generated/api";
import type { Doc } from "@/convex/_generated/dataModel";
import {
  INPUT_CLASS,
  LABEL_CLASS,
  PRIMARY_BUTTON,
  QUALITY_PRESETS,
  SECONDARY_BUTTON,
  formatDateTime,
  toDatetimeLocalValue,
  type Quality,
  type Visibility,
} from "@/lib/admin-constants";

type NoticeKind = "error" | "success" | "info";

type AnalyticsData = {
  activeListeners: number;
  peakListeners: number;
  totalUniqueListeners: number;
  messageCount: number;
  commentCount?: number;
  likeCount: number;
  shareCount: number;
  replayCount: number;
  downloadCount: number;
};

const STUDIO_TOUR_STEPS: TourStep[] = [
  {
    target: "station-link",
    title: "Permanent Broadcaster Link",
    body: "Claim your custom /your-name link once and share it anywhere. Public Live streams and Premieres appear there automatically; private sessions use 7-digit codes.",
  },
  {
    target: "go-live-now",
    title: "Live vs. Premiere — Go Live Now",
    body: "Switch between LIVE (real-time mic/deck) and PREMIERE (pre-recorded debut), toggle listener downloads, and tap Go Live Now.",
  },
  {
    target: "sequential-queue",
    title: "Sequential Schedule Queue",
    body: "Clashing schedules queue automatically. The next Premiere starts after the active event ends.",
  },
  {
    target: "schedule-broadcast",
    title: "Schedule a Live or Premiere",
    body: "Plan ahead, upload Premiere audio before airtime, and choose public station access or a private 7-digit code.",
  },
  {
    target: "live-override-tip",
    title: "Live Override",
    body: "Need to break in? Starting a Live broadcast lets you end a running Premiere immediately.",
  },
  {
    target: "announcement-editor",
    title: "Info & Announcement Messages",
    body: "Post a message for this event or your whole station. Choose whether it stays visible or dismisses after listeners tune in.",
  },
  {
    target: "share-link",
    title: "Permanent Link vs. Private Code",
    body: "Share your permanent station link for public shows; use a 7-digit code only for private sessions.",
  },
  {
    target: "audio-processing",
    title: "Studio Audio Meter & Processing",
    body: "Watch the live OBS-style meter and use high-pass noise reduction, compression, and limiting to keep audio clear and controlled.",
  },
  {
    target: "playback-speed",
    title: "Premiere Playback Speed",
    body: "Set speed when previewing Premiere audio. Listener speed controls are available for Premieres and Off-Air music only.",
  },
  {
    target: "schedule-broadcast",
    title: "Schedule Details",
    body: "Choose Live or Premiere, upload a Premiere file before airtime, set privacy, and control downloads.",
  },
  {
    target: "off-air-playlist",
    title: "Off-Air Radio Playlist",
    body: "Upload and order tracks that loop automatically on your station link whenever you are off-air.",
  },
  {
    target: "overnight-playlists",
    title: "Overnight folders and playlists",
    body: "Upload a batch of files or a whole folder, then start it now or schedule unattended playback. Track durations and start time let listeners sync in automatically.",
  },
  {
    target: "overnight-playlists",
    title: "Choose your Off-Air Fallback",
    body: "Mark one uploaded track or the entire playlist as the Off-Air Fallback. The station uses it whenever no live event or Premiere is active.",
  },
  {
    target: "spotify-link",
    title: "Spotify links and embeds",
    body: "Paste a Spotify track, album, or playlist URL to show an embed. It plays directly through Spotify; tab audio capture is the option mixed into your LiveKit broadcast.",
  },
  {
    target: "system-audio",
    title: "Mix Spotify tab audio live",
    body: "Share a tab or desktop with audio enabled to mix it through the Studio processing chain and LiveKit while you are connected.",
  },
  {
    target: "eq-controls",
    title: "3-Band Equalizer",
    body: "Shape Low (250 Hz), Mid (1 kHz), and High (4 kHz) from -12 to +12 dB in real time on both the live stream and replay.",
  },
  {
    target: "moderation",
    title: "Live Chat & Moderation",
    body: "Review live chat and public comments, and remove anything inappropriate while protecting your community.",
  },
];

type SaveSettingsArgs = {
  code: string;
  title: string;
  description: string;
  thumbnailUrl?: string;
  liveVisibility: Visibility;
  postStreamVisibility: Visibility;
  allowDownload?: boolean;
  spotifyUrl?: string;
};

export default function AdminPage() {
  const convexUrl = process.env.NEXT_PUBLIC_CONVEX_URL;
  const { isLoading, isAuthenticated } = useConvexAuth();

  if (!convexUrl) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0D0F0E] p-6 text-white">
        <div className="max-w-md rounded-2xl border border-[#242A27] bg-[#121514] p-6">
          <h1 className="text-lg font-semibold">Convex is not configured yet</h1>
          <p className="mt-2 text-sm text-[#A6AFAB]">
            Run <code className="rounded bg-[#1B201E] px-1.5 py-0.5">npx convex dev</code>{" "}
            to set <code className="rounded bg-[#1B201E] px-1.5 py-0.5">NEXT_PUBLIC_CONVEX_URL</code>{" "}
            in <code className="rounded bg-[#1B201E] px-1.5 py-0.5">.env.local</code>, then reload.
          </p>
        </div>
      </main>
    );
  }

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0D0F0E] text-[#9BA5A0]">
        Loading studio…
      </main>
    );
  }

  if (!isAuthenticated) {
    return <GoogleSignInCard />;
  }

  return <AdminStudio />;
}

function GoogleSignInCard() {
  const { signIn } = useAuthActions();
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState("");

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setError("");
    try {
      await signIn("google", { redirectTo: "/broadcast" });
    } catch (err) {
      setError((err as Error).message || "Could not start Google sign-in");
      setSigningIn(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#0D0F0E] p-5">
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
        <div className="h-1 w-full bg-gradient-to-r from-[#0A08AB] via-[#0000C4] to-[#5B5BFF]" />
        <div className="p-7">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#0A08AB] text-white">
              <Radio className="h-5 w-5" />
            </span>
            <div>
              <h1 className="text-xl font-semibold tracking-tight text-white">WebRadio Studio</h1>
              <p className="text-xs uppercase tracking-[0.18em] text-[#7F8B86]">
                Broadcaster Access
              </p>
            </div>
          </div>
          <p className="mt-6 text-sm leading-relaxed text-[#A6AFAB]">
            Sign in with Google to create your own broadcasts, stream live audio, and manage
            21-day replays. Listeners never need an account.
          </p>
          {error && <p className="mt-4 text-sm text-red-400">{error}</p>}
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void handleGoogleSignIn()}
            className={PRIMARY_BUTTON + " mt-6 w-full py-3"}
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            {signingIn ? "Redirecting to Google…" : "Sign in with Google"}
          </button>
        </div>
      </div>
    </main>
  );
}

function AdminStudio() {
  const { signOut } = useAuthActions();
  const viewer = useQuery(api.users.viewer);
  const myStation = useQuery(api.stations.getMyStation);
  const broadcasts = useQuery(api.broadcasts.list);
  const updateSettings = useMutation(api.broadcasts.updateSettings);
  const updateCode = useMutation(api.broadcasts.updateCode);
  const updateVisibility = useMutation(api.broadcasts.updateVisibility);
  const updateStatus = useMutation(api.broadcasts.updateStatus);
  const goLiveNow = useMutation(api.broadcasts.goLiveNow);
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl);

  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [customLinkCode, setCustomLinkCode] = useState("");
  const [savingLinkCode, setSavingLinkCode] = useState(false);
  const [liveCode, setLiveCode] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; kind: NoticeKind } | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [instantTitle, setInstantTitle] = useState("");
  const [instantSpotifyUrl, setInstantSpotifyUrl] = useState("");
  const [instantMode, setInstantMode] = useState<"live" | "premiere">("live");
  const [instantAllowDownload, setInstantAllowDownload] = useState(false);
  const [goingLive, setGoingLive] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const studioRef = useRef<AudioStudioHandle | null>(null);
  const pendingLiveCodeRef = useRef<string | null>(null);

  const showNotice = useCallback((text: string, kind: NoticeKind = "info") => {
    setNotice({ text, kind });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), notice.kind === "error" ? 7000 : 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  const selected = useMemo(
    () => broadcasts?.find((b) => b.code === selectedCode) ?? broadcasts?.[0] ?? null,
    [broadcasts, selectedCode],
  );

  const selectedStatus = selected?.status;
  useEffect(() => setCustomLinkCode(selected?.code ?? ""), [selected?._id, selected?.code]);
  useEffect(() => {
    if (selectedStatus !== "live") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [selectedStatus]);

  // Start the audio pipeline once the studio mounts/re-renders for the chosen code.
  useEffect(() => {
    const pending = pendingLiveCodeRef.current;
    if (!pending || selected?.code !== pending || !studioRef.current) return;
    pendingLiveCodeRef.current = null;
    void studioRef.current.startLive();
  }, [selected?.code, selected?.status, selected?._id]);

  const handleGoLiveNow = async () => {
    if (goingLive) return;
    const activePremiere = broadcasts?.find(
      (b) => b.status === "live" && b.broadcastMode === "premiere",
    );
    let overrideActive = false;
    if (activePremiere && instantMode === "live") {
      const confirmed = window.confirm(
        "A premiere is currently playing. End it and go Live now?",
      );
      if (!confirmed) return;
      overrideActive = true;
    }
    setGoingLive(true);
    try {
      const result = await goLiveNow({
        title: instantTitle.trim() || undefined,
        spotifyUrl: instantSpotifyUrl.trim() || undefined,
        broadcastMode: instantMode,
        allowDownload: instantAllowDownload,
        overrideActive,
        stationId: myStation?._id,
      });
      setSelectedCode(result.code);
      pendingLiveCodeRef.current = result.code;
      setInstantTitle("");
      setInstantSpotifyUrl("");
      showNotice(
        myStation
          ? `${instantMode === "premiere" ? "Premiere" : "Live"} started on /${myStation.slug} (code /${result.code})`
          : result.created
            ? `Live now — your station code is /${result.code}`
            : `Live now on /${result.code}`,
        "success",
      );
    } catch (error) {
      showNotice((error as Error).message, "error");
    } finally {
      setGoingLive(false);
    }
  };

  const handleEndLive = async () => {
    if (studioRef.current) {
      await studioRef.current.stopLive();
      return;
    }
    if (selected?.status === "live") {
      await updateStatus({ code: selected.code, status: "ended" });
      setLiveCode(null);
      showNotice("Live broadcast ended", "success");
    }
  };

  const liveElapsed =
    selected?.status === "live" && selected.startedAt
      ? Math.max(0, now - selected.startedAt)
      : 0;

  const analytics = useQuery(
    api.analytics.getByBroadcast,
    selected ? { broadcastId: selected._id } : "skip",
  );
  const resolvedThumbnail = useQuery(
    api.storage.getThumbnailUrl,
    selected?.thumbnailUrl ? { code: selected.code } : "skip",
  );

  const copyLink = async (code: string) => {
    try {
      const path = myStation?.slug ? `/${myStation.slug}/${code}` : `/${code}`;
      await navigator.clipboard.writeText(`${window.location.origin}${path}`);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
      showNotice(`Link ${path} copied`, "success");
    } catch {
      showNotice("Clipboard permission denied", "error");
    }
  };

  const uploadThumbnail = async (file: File): Promise<string> => {
    const uploadUrl = await generateUploadUrl();
    const res = await fetch(uploadUrl, {
      method: "POST",
      headers: { "Content-Type": file.type },
      body: file,
    });
    if (!res.ok) throw new Error("Thumbnail upload failed");
    const data = (await res.json()) as { storageId: string };
    return data.storageId;
  };

  return (
    <main className="min-h-screen bg-[#0D0F0E] text-white">
      <header className="sticky top-0 z-20 border-b border-[#222825] bg-[#0D0F0E]/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0A08AB]">
              <Radio className="h-4 w-4" />
            </span>
            <div>
              <h1 className="text-base font-semibold leading-tight">WebRadio Admin</h1>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#7F8B86]">
                Broadcast Studio
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
            <ProductTour
              steps={STUDIO_TOUR_STEPS}
              storageKey="webradio-studio-tour"
              autoOffer
              buttonLabel="?"
              buttonClassName="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] text-xs font-semibold text-[var(--text)] transition hover:border-[#3B3BF5]"
            />
            <ThemeToggle />
            <SiteTipsControl />
            {viewer && (
              <div className="flex items-center gap-2.5 rounded-lg border border-[#242A27] bg-[#141816] px-2.5 py-1.5">
                {viewer.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={viewer.image}
                    alt={viewer.name || "Broadcaster"}
                    className="h-6 w-6 rounded-full object-cover"
                  />
                ) : (
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#0A08AB] text-xs font-semibold text-white">
                    {(viewer.name || viewer.email || "B").charAt(0).toUpperCase()}
                  </span>
                )}
                <span className="hidden max-w-[160px] truncate text-xs font-medium text-[#D6DEDA] sm:inline">
                  {myStation?.displayName || viewer.name || viewer.email || "Broadcaster"}
                </span>
              </div>
            )}
            <button
              type="button"
              onClick={() => void signOut()}
              className={SECONDARY_BUTTON}
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {notice && (
          <div
            className={`flex items-center justify-between rounded-xl border px-4 py-3 text-sm ${
              notice.kind === "error"
                ? "border-red-500/40 bg-red-500/10 text-red-300"
                : notice.kind === "success"
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-300"
                  : "border-[#2A302D] bg-[#151918] text-[#D6DEDA]"
            }`}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={() => setNotice(null)}
              className="ml-4 text-xs opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        <StationLinkCard
          key={`${myStation?._id ?? "unclaimed"}-${myStation?.updatedAt ?? 0}`}
          station={myStation}
          defaultDisplayName={viewer?.name || viewer?.email?.split("@")[0] || "My Station"}
          onNotice={showNotice}
        />

        <section
          data-tour="go-live-now"
          className="overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]"
        >
          <div className="h-1 w-full bg-gradient-to-r from-[#0A08AB] via-[#0000C4] to-[#5B5BFF]" />
          <div className="flex flex-col gap-5 p-5 sm:p-6 lg:flex-row lg:items-center lg:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                {selected?.status === "live" ? (
                  selected.broadcastMode === "premiere" ? (
                    <span className="inline-flex items-center gap-2 rounded-full border border-[#3B3BF5] bg-[#0A08AB] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
                      <Sparkles className="h-3.5 w-3.5" />
                      PREMIERE
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-300">
                      <span className="h-2 w-2 animate-pulse rounded-full bg-red-400" />
                      LIVE
                    </span>
                  )
                ) : (
                  <span className="inline-flex items-center gap-2 rounded-full border border-[#0A08AB] bg-[#0A08AB]/25 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-[#B8B8FF]">
                    <Radio className="h-3.5 w-3.5" /> Instant Broadcast
                  </span>
                )}
                {selected?.status === "live" && (
                  <span className="rounded-full border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-1 font-mono text-xs font-semibold text-[var(--text)]">
                    {formatElapsed(liveElapsed)}
                  </span>
                )}
              </div>
              <h2 className="text-xl font-semibold tracking-tight sm:text-2xl">
                {selected?.status === "live"
                  ? selected.title
                  : "Go Live Now — no scheduling required"}
              </h2>
              <p className="text-sm text-[var(--text-muted)]">
                {selected?.status === "live"
                  ? myStation && selected.isPrivate !== true && selected.liveVisibility === "public"
                    ? `Listeners on /${myStation.slug} and /${selected.code} are tuned in right now.`
                    : `Listeners on /${selected.code} are tuned into your live stream right now.`
                  : "Choose Live or Premiere and start immediately. Public streams appear on your permanent link automatically."}
              </p>
            </div>

            <div className="flex w-full flex-col gap-3 lg:w-auto">
              {selected?.status === "live" ? (
                <button
                  type="button"
                  onClick={() => void handleEndLive()}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-500 sm:w-auto"
                >
                  <Power className="h-4 w-4" /> End Live Broadcast
                </button>
              ) : (
                <>
                  <div className="flex flex-wrap items-end gap-3">
                    <div>
                      <span className={LABEL_CLASS}>Broadcast Mode</span>
                      <div className="inline-flex rounded-lg border border-[#2A302D] bg-[#0D0F0E] p-1">
                        <button
                          type="button"
                          onClick={() => setInstantMode("live")}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                            instantMode === "live"
                              ? "bg-red-600/20 text-red-300 ring-1 ring-red-500/50"
                              : "text-[#9BA5A0] hover:text-white"
                          }`}
                        >
                          <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" />
                          <Mic className="h-3.5 w-3.5" />
                          LIVE
                        </button>
                        <button
                          type="button"
                          onClick={() => setInstantMode("premiere")}
                          className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition ${
                            instantMode === "premiere"
                              ? "bg-[#0A08AB] text-white ring-1 ring-[#5B5BFF]/60"
                              : "text-[#9BA5A0] hover:text-white"
                          }`}
                        >
                          <Sparkles className="h-3.5 w-3.5" />
                          PREMIERE
                        </button>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 sm:w-52 sm:flex-none">
                      <label className={LABEL_CLASS} htmlFor="instant-title">
                        Title (optional)
                      </label>
                      <input
                        id="instant-title"
                        className={INPUT_CLASS}
                        value={instantTitle}
                        onChange={(e) => setInstantTitle(e.target.value)}
                        placeholder={instantMode === "premiere" ? "Premiere Debut" : "Live Broadcast"}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") void handleGoLiveNow();
                        }}
                      />
                    </div>
                    <div className="min-w-0 flex-1 sm:w-60 sm:flex-none">
                      <label className={LABEL_CLASS} htmlFor="instant-spotify-url">Spotify Link (optional)</label>
                      <input id="instant-spotify-url" type="url" className={INPUT_CLASS} value={instantSpotifyUrl} onChange={(event) => setInstantSpotifyUrl(event.target.value)} placeholder="https://open.spotify.com/…" />
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleGoLiveNow()}
                      disabled={goingLive}
                      className={PRIMARY_BUTTON + " shrink-0 px-5 py-3 text-base"}
                    >
                      {goingLive ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : instantMode === "premiere" ? (
                        <Sparkles className="h-4 w-4" />
                      ) : (
                        <Radio className="h-4 w-4" />
                      )}
                      {goingLive
                        ? "Starting…"
                        : instantMode === "premiere"
                          ? "Start Premiere"
                          : "Go Live Now"}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8D9893]">
                    <span>
                      {instantMode === "live"
                        ? "Streaming in real time from your mic/deck."
                        : "Playing a pre-recorded track or scheduled debut for listeners together."}
                    </span>
                    <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#B6C0BC]">
                      <input
                        type="checkbox"
                        checked={instantAllowDownload}
                        onChange={(e) => setInstantAllowDownload(e.target.checked)}
                        className="accent-[#3B3BF5]"
                      />
                      Allow listener downloads
                    </label>
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
        <SiteTip id="admin-live-override" tourTarget="live-override-tip">Need to break in? Starting a Live broadcast lets you end a running Premiere immediately.</SiteTip>

        <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          {/* Left column: create form + broadcasts list */}
          <div className="space-y-6">
            <CreateBroadcastForm
              stationId={myStation?._id}
              onCreate={async (result) => {
                setSelectedCode(result.code);
                showNotice(`Broadcast ${result.code} created`, "success");
              }}
              onNotice={showNotice}
              uploadThumbnail={uploadThumbnail}
              uploadAudio={uploadThumbnail}
            />
            <SiteTip id="admin-scheduler">Clashing schedules never cut each other off—the next event queues automatically.</SiteTip>

            <section data-tour="sequential-queue" className="rounded-2xl border border-[#242A27] bg-[#121514] p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-lg font-semibold">Broadcasts</h2>
                <span className="rounded-full bg-[#1B201E] px-2.5 py-1 text-xs text-[#9BA5A0]">
                  {broadcasts?.length ?? 0}
                </span>
              </div>
              {broadcasts === undefined ? (
                <p className="text-sm text-[#7F8B86]">Loading broadcasts…</p>
              ) : broadcasts.length === 0 ? (
                <p className="text-sm text-[#7F8B86]">
                  No broadcasts yet. Create one above to generate your first shareable code.
                </p>
              ) : (
                <div className="max-h-[540px] space-y-2.5 overflow-y-auto pr-1">
                  {broadcasts.map((b) => {
                    const active = selected?.code === b.code;
                    const lockedByLive = liveCode !== null && liveCode !== b.code;
                    return (
                      <div
                        key={b._id}
                        className={`rounded-xl border p-3.5 transition ${
                          active
                            ? "border-[#3B3BF5] bg-[#0A08AB]/15"
                            : "border-[#242A27] bg-[#161A18] hover:border-[#333B37]"
                        }`}
                      >
                        <button
                          type="button"
                          disabled={lockedByLive}
                          onClick={() => setSelectedCode(b.code)}
                          className="w-full text-left disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="line-clamp-1 text-sm font-semibold text-white">
                              {b.title}
                            </span>
                            <StatusBadge status={b.status} />
                          </div>
                          <p className="mt-1 font-mono text-xs text-[#7F8B86]">/{b.code}</p>
                          <p className="mt-1 text-xs text-[#9BA5A0]">
                            {formatDateTime(b.scheduledFor)}
                          </p>
                        </button>
                        <div className="mt-3 flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() =>
                              updateVisibility({
                                code: b.code,
                                liveVisibility:
                                  b.liveVisibility === "public" ? "private" : "public",
                              }).catch((e: Error) => showNotice(e.message, "error"))
                            }
                            title="Toggle live visibility"
                            className="inline-flex items-center gap-1 rounded-md border border-[#2A302D] bg-[#121514] px-2 py-1 text-[11px] text-[#C2CBC7] hover:border-[#3B3BF5]"
                          >
                            {b.liveVisibility === "public" ? (
                              <Eye className="h-3 w-3" />
                            ) : (
                              <EyeOff className="h-3 w-3" />
                            )}
                            Live: {b.liveVisibility}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              updateVisibility({
                                code: b.code,
                                postStreamVisibility:
                                  b.postStreamVisibility === "public" ? "private" : "public",
                              }).catch((e: Error) => showNotice(e.message, "error"))
                            }
                            title="Toggle post-stream visibility"
                            className="inline-flex items-center gap-1 rounded-md border border-[#2A302D] bg-[#121514] px-2 py-1 text-[11px] text-[#C2CBC7] hover:border-[#3B3BF5]"
                          >
                            {b.postStreamVisibility === "public" ? (
                              <Eye className="h-3 w-3" />
                            ) : (
                              <EyeOff className="h-3 w-3" />
                            )}
                            Replay: {b.postStreamVisibility}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* Right column: selected broadcast */}
          <div className="space-y-6">
            {!selected ? (
              <section className="flex min-h-[320px] flex-col items-center justify-center rounded-2xl border border-[#242A27] bg-[#121514] p-8 text-center">
                <Radio className="h-8 w-8 text-[#5B5BFF]" />
                <h2 className="mt-4 text-lg font-semibold">No broadcast selected</h2>
                <p className="mt-1 max-w-sm text-sm text-[#9BA5A0]">
                  Create or select a broadcast to manage settings, mix audio, and monitor live analytics.
                </p>
              </section>
            ) : (
              <>
                <section className="overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
                  <div className="grid gap-5 p-5 sm:grid-cols-[200px_minmax(0,1fr)] sm:p-6">
                    <div className="flex aspect-video items-center justify-center overflow-hidden rounded-xl border border-[#242A27] bg-[#0D0F0E]">
                      {resolvedThumbnail ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={resolvedThumbnail}
                          alt={selected.title}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <ImageIcon className="h-8 w-8 text-[#4C5551]" />
                      )}
                    </div>
                    <div className="flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <StatusBadge status={selected.status} />
                          <span className="rounded-full border border-[#2A302D] bg-[#161A18] px-2.5 py-0.5 text-[11px] text-[#A6AFAB]">
                            {QUALITY_PRESETS[selected.quality].label} ·{" "}
                            {QUALITY_PRESETS[selected.quality].kbps} kbps
                          </span>
                        </div>
                        <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                          {selected.title}
                        </h2>
                        {selected.description && (
                          <p className="mt-1 text-sm text-[#A6AFAB]">{selected.description}</p>
                        )}
                        <p className="mt-2 text-xs text-[#7F8B86]">
                          Scheduled {formatDateTime(selected.scheduledFor)}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <div
                          data-tour="share-link"
                          className="flex flex-wrap items-center gap-2"
                        >
                          <div className="rounded-lg border border-[#2A302D] bg-[#0D0F0E] px-3 py-2 font-mono text-sm text-white">
                            /{myStation?.slug ? `${myStation.slug}/` : ""}{selected.code}
                          </div>
                          <button
                            type="button"
                            onClick={() => void copyLink(selected.code)}
                            className={PRIMARY_BUTTON}
                          >
                            {copiedCode === selected.code ? (
                              <Check className="h-4 w-4" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                            {copiedCode === selected.code ? "Copied" : "Copy Link"}
                          </button>
                          <label className="sr-only" htmlFor="edit-broadcast-code">Custom Link Code</label>
                          <input
                            id="edit-broadcast-code"
                            value={customLinkCode}
                            onChange={(event) => setCustomLinkCode(event.target.value)}
                            aria-label="Custom Link Code"
                            className={`${INPUT_CLASS} py-2 font-mono text-xs`}
                            style={{ width: "10rem" }}
                            placeholder="custom-code"
                          />
                          <button
                            type="button"
                            disabled={savingLinkCode || !customLinkCode.trim() || customLinkCode.trim().toLowerCase().replace(/\s+/g, "-") === selected.code}
                            onClick={async () => {
                              setSavingLinkCode(true);
                              try {
                                const result = await updateCode({ code: selected.code, newCode: customLinkCode });
                                setSelectedCode(result.code);
                                setCustomLinkCode(result.code);
                                showNotice(`Broadcast link updated to /${result.code}`, "success");
                              } catch (error) {
                                showNotice((error as Error).message, "error");
                              } finally {
                                setSavingLinkCode(false);
                              }
                            }}
                            className={SECONDARY_BUTTON}
                          >
                            {savingLinkCode ? "Saving…" : "Save code"}
                          </button>
                        </div>
                        <p className="mt-1 text-[11px] text-[#7F8B86]">Preview: /{customLinkCode.trim().toLowerCase().replace(/\s+/g, "-") || "…"} · 3–40 letters, numbers, or hyphens.</p>
                      </div>
                    </div>
                  </div>
                </section>

                <AnalyticsStrip analytics={analytics} />
                <SiteTip id="admin-share-link">Share your permanent link for public shows; use a 7-digit code only for private sessions.</SiteTip>

                <AnnouncementEditor
                  key={`${selected._id}-${myStation?.updatedAt ?? 0}`}
                  broadcast={selected}
                  station={myStation}
                  onNotice={showNotice}
                />

                <AudioStudio
                  ref={studioRef}
                  key={selected._id}
                  broadcast={selected}
                  onNotice={showNotice}
                  onLiveChanged={setLiveCode}
                />

                <OffAirPlaylist
                  key={`playlist-${selected.code}`}
                  broadcast={selected}
                  onNotice={showNotice}
                />
                <SiteTip id="overnight-playlist">Upload one long audio file, multiple tracks, or a folder; start it now or schedule unattended playback.</SiteTip>
                <SiteTip id="offair-fallback">Set one uploaded track or the whole playlist as your Off-Air Fallback for automatic station playback.</SiteTip>
                <SiteTip id="spotify-tab-audio">Tab audio mixes into the live broadcast while you are connected. A Spotify embed plays directly through Spotify for listeners.</SiteTip>

                <ModerationPanel
                  key={`moderation-${selected.code}`}
                  broadcast={selected}
                  onNotice={showNotice}
                />

                <SettingsEditor
                  key={selected._id}
                  broadcast={selected}
                  onSave={updateSettings}
                  onVisibilityChange={updateVisibility}
                  onNotice={showNotice}
                  uploadThumbnail={uploadThumbnail}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

function formatElapsed(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}

function StatusBadge({ status }: { status: Doc<"broadcasts">["status"] }) {
  const styles: Record<Doc<"broadcasts">["status"], string> = {
    scheduled: "border-[#2A302D] bg-[#1B201E] text-[#C2CBC7]",
    queued: "border-[#3B3BF5]/50 bg-[#0A08AB]/20 text-[#C6C6FF]",
    live: "border-red-500/40 bg-red-500/15 text-red-300",
    ended: "border-[#0A08AB] bg-[#0A08AB]/25 text-[#B8B8FF]",
    expired: "border-[#2A302D] bg-[#121514] text-[#7F8B86]",
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider ${styles[status]}`}
    >
      {status === "live" && <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-400" />}
      {status}
    </span>
  );
}

function AnalyticsStrip({
  analytics,
}: {
  analytics: AnalyticsData | undefined;
}) {
  const items = [
    { label: "Active Listeners", value: analytics?.activeListeners ?? 0, icon: Users },
    { label: "Likes", value: analytics?.likeCount ?? 0, icon: Heart },
    { label: "Comments", value: analytics?.commentCount ?? 0, icon: MessageSquare },
    { label: "Shares", value: analytics?.shareCount ?? 0, icon: Share2 },
    { label: "Downloads", value: analytics?.downloadCount ?? 0, icon: Download },
  ];
  return (
    <section aria-label="Live analytics" className="flex flex-wrap items-center gap-x-4 gap-y-2 py-1 text-xs text-[var(--text-muted)]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {items.map(({ label, value, icon: Icon }) => (
          <span
            key={label}
            title={label}
            aria-label={`${label}: ${value}`}
            className="inline-flex items-center gap-1.5"
          >
            <Icon className="h-3.5 w-3.5 text-[#5B5BFF]" />
            <span className="font-mono font-semibold text-[var(--text)]">{value}</span>
          </span>
        ))}
      </div>
      <span className="text-[11px]">Peak {analytics?.peakListeners ?? 0} · Unique {analytics?.totalUniqueListeners ?? 0} · Replays {analytics?.replayCount ?? 0}</span>
    </section>
  );
}

function CreateBroadcastForm({
  stationId,
  onCreate,
  onNotice,
  uploadThumbnail,
  uploadAudio,
}: {
  stationId?: Doc<"stations">["_id"];
  onCreate: (result: { broadcastId: string; code: string }) => void;
  onNotice: (message: string, kind?: NoticeKind) => void;
  uploadThumbnail: (file: File) => Promise<string>;
  uploadAudio: (file: File) => Promise<string>;
}) {
  const createBroadcast = useMutation(api.broadcasts.create);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [spotifyUrl, setSpotifyUrl] = useState("");
  const [autoStart, setAutoStart] = useState<boolean | undefined>(undefined);
  const [customCode, setCustomCode] = useState("");
  const [scheduledLocal, setScheduledLocal] = useState(() =>
    toDatetimeLocalValue(Date.now() + 60 * 60 * 1000),
  );
  const [broadcastMode, setBroadcastMode] = useState<"live" | "premiere">("live");
  const [premiereFile, setPremiereFile] = useState<File | null>(null);
  const [isPrivate, setIsPrivate] = useState(false);
  const [allowDownload, setAllowDownload] = useState(false);
  const [thumbnailUrl, setThumbnailUrl] = useState("");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const filePreview = useMemo(
    () => (thumbnailFile ? URL.createObjectURL(thumbnailFile) : null),
    [thumbnailFile],
  );
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);
  const [liveVisibility, setLiveVisibility] = useState<Visibility>("public");
  const [postStreamVisibility, setPostStreamVisibility] = useState<Visibility>("public");
  const [quality, setQuality] = useState<Quality>("standard");
  const [creating, setCreating] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onNotice("Title is required", "error");
      return;
    }
    const scheduledFor = new Date(scheduledLocal).getTime();
    if (Number.isNaN(scheduledFor)) {
      onNotice("Enter a valid date and time", "error");
      return;
    }
    setCreating(true);
    try {
      const storedUrl = thumbnailFile ? await uploadThumbnail(thumbnailFile) : undefined;
      const premiereStorageId =
        broadcastMode === "premiere" && premiereFile
          ? ((await uploadAudio(premiereFile)) as Doc<"broadcasts">["premiereStorageId"])
          : undefined;
      const result = await createBroadcast({
        title: title.trim(),
        description: description.trim(),
        spotifyUrl: spotifyUrl.trim() || undefined,
        autoStart: autoStart ?? (broadcastMode === "premiere" || Boolean(spotifyUrl.trim())),
        customCode,
        scheduledFor,
        quality,
        fallbackUrl: "",
        thumbnailUrl: storedUrl || thumbnailUrl.trim() || undefined,
        liveVisibility: isPrivate ? "private" : liveVisibility,
        postStreamVisibility: isPrivate ? "private" : postStreamVisibility,
        broadcastMode,
        premiereStorageId,
        isPrivate,
        allowDownload,
        stationId,
      });
      setTitle("");
      setDescription("");
      setSpotifyUrl("");
      setAutoStart(undefined);
      setCustomCode("");
      setThumbnailUrl("");
      setThumbnailFile(null);
      setPremiereFile(null);
      onCreate(result);
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setCreating(false);
    }
  };

  return (
    <section
      data-tour="schedule-broadcast"
      className="rounded-2xl border border-[#242A27] bg-[#121514] p-5"
    >
      <div className="mb-4 flex items-center gap-2">
        <Plus className="h-4 w-4 text-[#5B5BFF]" />
        <h2 className="text-lg font-semibold">Create / Schedule</h2>
      </div>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className={LABEL_CLASS} htmlFor="custom-broadcast-code">Custom Link Code (optional)</label>
          <div className="flex items-center gap-2">
            <span className="text-sm text-[#A6AFAB]">/</span>
            <input id="custom-broadcast-code" value={customCode} onChange={(event) => setCustomCode(event.target.value)} className={INPUT_CLASS} placeholder="sunday-service" />
          </div>
          <p className="mt-1 text-[11px] text-[#7F8B86]">Preview: /{customCode.trim().toLowerCase().replace(/\s+/g, "-") || "random 7-digit code"}. Leave blank for a random 7-digit code.</p>
        </div>
        <div>
          <span className={LABEL_CLASS}>Mode</span>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#2A302D] bg-[#0D0F0E] p-1">
            <button
              type="button"
              onClick={() => setBroadcastMode("live")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition ${
                broadcastMode === "live"
                  ? "bg-red-600/25 text-red-300"
                  : "text-[#9BA5A0] hover:text-white"
              }`}
            >
              <Radio className="h-3.5 w-3.5" /> Live
            </button>
            <button
              type="button"
              onClick={() => setBroadcastMode("premiere")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-semibold transition ${
                broadcastMode === "premiere"
                  ? "bg-[#0A08AB] text-white"
                  : "text-[#9BA5A0] hover:text-white"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" /> Premiere
            </button>
          </div>
          <p className="mt-1 text-[11px] text-[#7F8B86]">
            {broadcastMode === "live"
              ? "Streaming in real time from your mic/deck."
              : "Playing a pre-recorded track or scheduled debut for listeners together."}
          </p>
        </div>

        {broadcastMode === "premiere" && (
          <div>
            <span className={LABEL_CLASS}>Pre-Upload Premiere Audio (auto-plays at start time)</span>
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#333B37] bg-[#0D0F0E] px-3 py-2.5 text-xs text-[#B6C0BC] transition hover:border-[#3B3BF5] hover:text-white">
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                {premiereFile ? premiereFile.name : "Upload .mp3, .wav, .m4a, .ogg, .aac"}
              </span>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
                className="hidden"
                onChange={(e) => {
                  setPremiereFile(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
              />
            </label>
          </div>
        )}
        <div>
          <label className={LABEL_CLASS} htmlFor="create-title">
            Title
          </label>
          <input
            id="create-title"
            className={INPUT_CLASS}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Sunday Evening Service"
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor="create-description">
            Description
          </label>
          <textarea
            id="create-description"
            rows={2}
            className={INPUT_CLASS}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Event details for listeners"
          />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor="create-spotify-url">Spotify Link (optional source)</label>
          <input id="create-spotify-url" type="url" className={INPUT_CLASS} value={spotifyUrl} onChange={(event) => setSpotifyUrl(event.target.value)} placeholder="https://open.spotify.com/track/…" />
        </div>
        <div>
          <label className={LABEL_CLASS} htmlFor="create-schedule">
            Scheduled Date &amp; Time
          </label>
          <input
            id="create-schedule"
            type="datetime-local"
            className={INPUT_CLASS}
            value={scheduledLocal}
            onChange={(e) => setScheduledLocal(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-xs text-[#C2CBC7]"><input type="checkbox" checked={autoStart ?? (broadcastMode === "premiere" || Boolean(spotifyUrl.trim()))} onChange={(event) => setAutoStart(event.target.checked)} className="accent-[#3B3BF5]" /> Auto-start at scheduled time (default on for Premieres and Spotify events)</label>

        <ThumbnailPicker
          previewUrl={filePreview || thumbnailUrl.trim() || null}
          url={thumbnailUrl}
          onUrlChange={(value) => {
            setThumbnailUrl(value);
            if (value) setThumbnailFile(null);
          }}
          file={thumbnailFile}
          onFileChange={setThumbnailFile}
        />

        <div className="grid grid-cols-2 gap-3">
          <VisibilityPicker
            label="Live Visibility"
            value={liveVisibility}
            onChange={setLiveVisibility}
            publicLabel="Public"
            privateLabel="Private"
          />
          <VisibilityPicker
            label="After Stream Ends"
            value={postStreamVisibility}
            onChange={setPostStreamVisibility}
            publicLabel="Public Replay"
            privateLabel="Private"
          />
        </div>

        <div>
          <label className={LABEL_CLASS} htmlFor="create-quality">
            Stream Quality
          </label>
          <select
            id="create-quality"
            className={INPUT_CLASS}
            value={quality}
            onChange={(e) => setQuality(e.target.value as Quality)}
          >
            {(Object.keys(QUALITY_PRESETS) as Quality[]).map((q) => (
              <option key={q} value={q}>
                {QUALITY_PRESETS[q].label} — {QUALITY_PRESETS[q].description}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2 rounded-lg border border-[#242A27] bg-[#0D0F0E] p-3 text-xs text-[#B6C0BC]">
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="accent-[#3B3BF5]"
            />
            <Lock className="h-3.5 w-3.5 text-[#7F8B86]" />
            Private session (require 7-digit access code)
          </label>
          <label className="flex cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              checked={allowDownload}
              onChange={(e) => setAllowDownload(e.target.checked)}
              className="accent-[#3B3BF5]"
            />
            <Download className="h-3.5 w-3.5 text-[#7F8B86]" />
            Allow listener audio downloads
          </label>
        </div>

        <button type="submit" disabled={creating} className={PRIMARY_BUTTON + " w-full"}>
          {creating ? "Creating…" : "Generate Code & Schedule"}
        </button>
        <p className="text-center text-xs text-[#7F8B86]">
          A unique 7-digit shareable link is generated automatically.
        </p>
      </form>
    </section>
  );
}

function ThumbnailPicker({
  previewUrl,
  url,
  onUrlChange,
  file,
  onFileChange,
}: {
  previewUrl: string | null;
  url: string;
  onUrlChange: (value: string) => void;
  file: File | null;
  onFileChange: (file: File | null) => void;
}) {
  return (
    <div>
      <span className={LABEL_CLASS}>Event Thumbnail</span>
      <div className="flex items-center gap-3">
        <div className="flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#2A302D] bg-[#0D0F0E]">
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Thumbnail preview" className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-5 w-5 text-[#4C5551]" />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <input
            className={INPUT_CLASS}
            value={url}
            onChange={(e) => onUrlChange(e.target.value)}
            placeholder="Paste image URL…"
          />
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#B8B8FF] hover:text-white">
            <Upload className="h-3.5 w-3.5" />
            {file ? file.name : "Upload image to Convex storage"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const next = e.target.files?.[0] ?? null;
                onFileChange(next);
                if (next) onUrlChange("");
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}

function VisibilityPicker({
  label,
  value,
  onChange,
  publicLabel,
  privateLabel,
}: {
  label: string;
  value: Visibility;
  onChange: (value: Visibility) => void;
  publicLabel: string;
  privateLabel: string;
}) {
  return (
    <div>
      <span className={LABEL_CLASS}>{label}</span>
      <div className="grid grid-cols-2 gap-1 rounded-lg border border-[#2A302D] bg-[#0D0F0E] p-1">
        {(["public", "private"] as const).map((option) => (
          <button
            key={option}
            type="button"
            onClick={() => onChange(option)}
            className={`rounded-md px-2 py-1.5 text-xs font-medium transition ${
              value === option
                ? "bg-[#0A08AB] text-white"
                : "text-[#9BA5A0] hover:text-white"
            }`}
          >
            {option === "public" ? publicLabel : privateLabel}
          </button>
        ))}
      </div>
    </div>
  );
}

function SettingsEditor({
  broadcast,
  onSave,
  onVisibilityChange,
  onNotice,
  uploadThumbnail,
}: {
  broadcast: Doc<"broadcasts">;
  onSave: (args: SaveSettingsArgs) => Promise<unknown>;
  onVisibilityChange: (args: {
    code: string;
    liveVisibility?: Visibility;
    postStreamVisibility?: Visibility;
  }) => Promise<unknown>;
  onNotice: (message: string, kind?: NoticeKind) => void;
  uploadThumbnail: (file: File) => Promise<string>;
}) {
  const [expanded, setExpanded] = useState(false);
  const [title, setTitle] = useState(broadcast.title);
  const [description, setDescription] = useState(broadcast.description);
  const [thumbnailUrl, setThumbnailUrl] = useState(broadcast.thumbnailUrl ?? "");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const filePreview = useMemo(
    () => (thumbnailFile ? URL.createObjectURL(thumbnailFile) : null),
    [thumbnailFile],
  );
  useEffect(() => {
    return () => {
      if (filePreview) URL.revokeObjectURL(filePreview);
    };
  }, [filePreview]);
  const [allowDownload, setAllowDownload] = useState(broadcast.allowDownload === true);
  const [spotifyUrl, setSpotifyUrl] = useState(broadcast.spotifyUrl ?? "");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const storedUrl = thumbnailFile ? await uploadThumbnail(thumbnailFile) : undefined;
      await onSave({
        code: broadcast.code,
        title: title.trim(),
        description: description.trim(),
        thumbnailUrl: storedUrl || thumbnailUrl.trim() || undefined,
        liveVisibility: broadcast.liveVisibility,
        postStreamVisibility: broadcast.postStreamVisibility,
        allowDownload,
        spotifyUrl,
      });
      onNotice("Broadcast settings saved", "success");
      setExpanded(false);
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#242A27] bg-[#121514]">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center justify-between px-5 py-4 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold">
          <Settings2 className="h-4 w-4 text-[#5B5BFF]" /> Event Settings &amp; Privacy
        </span>
        <span className="text-xs text-[#7F8B86]">{expanded ? "Hide" : "Edit"}</span>
      </button>
      {expanded && (
        <form onSubmit={handleSave} className="space-y-4 border-t border-[#242A27] p-5">
          <div>
            <label className={LABEL_CLASS} htmlFor="edit-title">
              Title
            </label>
            <input
              id="edit-title"
              className={INPUT_CLASS}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div>
            <label className={LABEL_CLASS} htmlFor="edit-description">
              Description
            </label>
            <textarea
              id="edit-description"
              rows={2}
              className={INPUT_CLASS}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div data-tour="spotify-link">
            <label className={LABEL_CLASS} htmlFor="edit-spotify-url">Spotify track / album / playlist URL</label>
            <input id="edit-spotify-url" type="url" className={INPUT_CLASS} value={spotifyUrl} onChange={e => setSpotifyUrl(e.target.value)} placeholder="https://open.spotify.com/track/…" />
            <p className="mt-1 text-[11px] text-[#7F8B86]">Listener embeds open and play directly through Spotify.</p>
          </div>
          <ThumbnailPicker
            previewUrl={filePreview || thumbnailUrl.trim() || null}
            url={thumbnailUrl}
            onUrlChange={(value) => {
              setThumbnailUrl(value);
              if (value) setThumbnailFile(null);
            }}
            file={thumbnailFile}
            onFileChange={setThumbnailFile}
          />
          <div className="grid grid-cols-2 gap-3">
            <VisibilityPicker
              label="Live Visibility"
              value={broadcast.liveVisibility}
              onChange={(value) =>
                onVisibilityChange({ code: broadcast.code, liveVisibility: value }).catch(
                  (error: Error) => onNotice(error.message, "error"),
                )
              }
              publicLabel="Public"
              privateLabel="Private"
            />
            <VisibilityPicker
              label="After Stream Ends"
              value={broadcast.postStreamVisibility}
              onChange={(value) =>
                onVisibilityChange({ code: broadcast.code, postStreamVisibility: value }).catch(
                  (error: Error) => onNotice(error.message, "error"),
                )
              }
              publicLabel="Public Replay"
              privateLabel="Private"
            />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-[#B6C0BC]">
            <input
              type="checkbox"
              checked={allowDownload}
              onChange={(e) => setAllowDownload(e.target.checked)}
              className="accent-[#3B3BF5]"
            />
            <Download className="h-3.5 w-3.5 text-[#7F8B86]" />
            Allow listener audio downloads (off by default)
          </label>
          <button type="submit" disabled={saving} className={PRIMARY_BUTTON}>
            {saving ? "Saving…" : "Save Settings"}
          </button>
        </form>
      )}
    </section>
  );
}

function StationLinkCard({
  station,
  defaultDisplayName,
  onNotice,
}: {
  station: Doc<"stations"> | null | undefined;
  defaultDisplayName: string;
  onNotice: (message: string, kind?: NoticeKind) => void;
}) {
  const claimStation = useMutation(api.stations.claimStation);
  const createServiceEvent = useMutation(api.broadcasts.create);
  const [slugInput, setSlugInput] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [about, setAbout] = useState(station?.about ?? "");
  const [recurringServices, setRecurringServices] = useState<NonNullable<Doc<"stations">["recurringServices"]>>(station?.recurringServices ?? []);
  const [serviceTitle, setServiceTitle] = useState("");
  const [serviceDay, setServiceDay] = useState(0);
  const [serviceTime, setServiceTime] = useState("10:00");
  const [serviceDescription, setServiceDescription] = useState("");
  const [serviceMode, setServiceMode] = useState<"live" | "premiere">("live");
  const [spotifyUrl, setSpotifyUrl] = useState(station?.spotifyUrl ?? "");
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!station) return;
    setAbout(station.about ?? "");
    setRecurringServices(station.recurringServices ?? []);
  }, [station?._id]);

  const effectiveSlug = (slugInput || station?.slug || "").trim().toLowerCase();
  const effectiveName = displayName || station?.displayName || defaultDisplayName;

  const availability = useQuery(
    api.stations.checkSlugAvailability,
    effectiveSlug.length >= 3 ? { slug: effectiveSlug } : "skip",
  );

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!effectiveSlug) {
      onNotice("Enter a custom station slug (3–32 characters)", "error");
      return;
    }
    setSaving(true);
    try {
      await claimStation({
        slug: effectiveSlug,
        displayName: effectiveName.trim() || undefined,
        about,
        recurringServices,
        spotifyUrl: spotifyUrl.trim(),
      });
      setSlugInput("");
      setDisplayName("");
      onNotice(`Permanent station link saved: /${effectiveSlug}`, "success");
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setSaving(false);
    }
  };

  const copyStationUrl = async () => {
    if (!station?.slug) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/${station.slug}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      onNotice(`Station link /${station.slug} copied`, "success");
    } catch {
      onNotice("Clipboard permission denied", "error");
    }
  };

  return (
    <section
      data-tour="station-link"
      className="rounded-2xl border border-[#242A27] bg-[#121514] p-5"
    >
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-[#7F8B86]">
            <Globe className="h-3.5 w-3.5 text-[#5B5BFF]" />
            Permanent Broadcaster Link
          </div>
          {station ? (
            <p className="text-sm text-[#C2CBC7]">
              Public Live streams, Premieres, and your Off-Air Playlist automatically appear at{" "}
              <span className="font-mono font-semibold text-white">/{station.slug}</span>.
              Private sessions still require a 7-digit code.
            </p>
          ) : (
            <p className="text-sm text-[#C2CBC7]">
              Claim your permanent station link (e.g. <span className="font-mono text-white">/daniels-radio</span>) so listeners can bookmark one URL forever.
            </p>
          )}
        </div>

        <form onSubmit={handleSave} className="flex flex-wrap items-end gap-2.5">
          <div className="min-w-[160px]">
            <label className={LABEL_CLASS} htmlFor="station-display-name">
              Station Name
            </label>
            <input
              id="station-display-name"
              className={INPUT_CLASS}
              value={effectiveName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="My Radio Station"
            />
            <label className={`${LABEL_CLASS} mt-2`} htmlFor="station-about">About</label>
            <textarea id="station-about" rows={2} maxLength={500} className={INPUT_CLASS} value={about} onChange={(event) => setAbout(event.target.value)} placeholder="A short note about your station" />
          </div>
          <div className="min-w-[180px]">
            <label className={LABEL_CLASS} htmlFor="station-slug">
              Custom Link Slug
            </label>
            <div className="flex items-center rounded-lg border border-[#2A302D] bg-[#0D0F0E] px-3 focus-within:border-[#3B3BF5]">
              <span className="font-mono text-xs text-[#7F8B86]">/</span>
              <input
                id="station-slug"
                className="w-full bg-transparent py-2.5 pl-1 font-mono text-sm text-white placeholder-[#69726E] outline-none"
                value={slugInput || station?.slug || ""}
                onChange={(e) => setSlugInput(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                placeholder="your-station"
              />
            </div>
            {effectiveSlug.length >= 3 && availability && (
              <p
                className={`mt-1 text-[11px] ${
                  availability.available ? "text-emerald-400" : "text-red-400"
                }`}
              >
                {availability.available
                  ? "Link available"
                  : availability.reason || "Unavailable"}
              </p>
            )}
          </div>
          <div data-tour="spotify-link" className="min-w-[220px] flex-1">
            <label className={LABEL_CLASS} htmlFor="station-spotify-url">Station Spotify Embed</label>
            <input id="station-spotify-url" type="url" className={INPUT_CLASS} value={spotifyUrl} onChange={e => setSpotifyUrl(e.target.value)} placeholder="https://open.spotify.com/playlist/…" />
          </div>
          <div className="w-full rounded-lg border border-[#2A302D] bg-[#0D0F0E]/60 p-3">
            <h3 className="text-xs font-semibold text-white">Default / Recurring Services</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
              <input aria-label="Recurring service title" value={serviceTitle} onChange={(event) => setServiceTitle(event.target.value)} placeholder="Service title" className="rounded-lg border border-[#2A302D] bg-[#121514] px-2.5 py-2 text-xs text-white" />
              <select aria-label="Recurring service day" value={serviceDay} onChange={(event) => setServiceDay(Number(event.target.value))} className="rounded-lg border border-[#2A302D] bg-[#121514] px-2.5 py-2 text-xs text-white">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, index) => <option key={day} value={index}>{day}</option>)}</select>
              <input aria-label="Recurring service time" type="time" value={serviceTime} onChange={(event) => setServiceTime(event.target.value)} className="rounded-lg border border-[#2A302D] bg-[#121514] px-2.5 py-2 text-xs text-white" />
              <input aria-label="Recurring service description" value={serviceDescription} onChange={(event) => setServiceDescription(event.target.value)} placeholder="Description" className="rounded-lg border border-[#2A302D] bg-[#121514] px-2.5 py-2 text-xs text-white" />
              <select aria-label="Recurring service mode" value={serviceMode} onChange={(event) => setServiceMode(event.target.value as "live" | "premiere")} className="rounded-lg border border-[#2A302D] bg-[#121514] px-2.5 py-2 text-xs text-white"><option value="live">Live</option><option value="premiere">Premiere</option></select>
            </div>
            <button type="button" onClick={() => { if (!serviceTitle.trim()) return; setRecurringServices((current) => [...current, { title: serviceTitle.trim(), dayOfWeek: serviceDay, time: serviceTime, description: serviceDescription.trim(), defaultMode: serviceMode }]); setServiceTitle(""); setServiceDescription(""); }} className={SECONDARY_BUTTON + " mt-2"}>Add service</button>
            {recurringServices.map((service, index) => <div key={`${service.title}-${index}`} className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#C2CBC7]"><span className="min-w-0 flex-1">{service.title} · {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][service.dayOfWeek]} {service.time} · {service.defaultMode}</span><button type="button" onClick={async () => { const [hours, minutes] = service.time.split(":").map(Number); const scheduledFor = new Date(); scheduledFor.setHours(hours, minutes, 0, 0); let daysAhead = (service.dayOfWeek - scheduledFor.getDay() + 7) % 7; if (daysAhead === 0 && scheduledFor.getTime() <= Date.now()) daysAhead = 7; scheduledFor.setDate(scheduledFor.getDate() + daysAhead); try { const event = await createServiceEvent({ title: service.title, description: service.description, scheduledFor: scheduledFor.getTime(), quality: "standard", broadcastMode: service.defaultMode, stationId: station?._id }); onNotice(`Created next event /${event.code}`, "success"); } catch (error) { onNotice((error as Error).message, "error"); } }} className="rounded-md border border-[#2A302D] px-2 py-1">Create Next Event</button><button type="button" onClick={() => setRecurringServices((current) => current.filter((_, i) => i !== index))} className="rounded-md border border-[#2A302D] px-2 py-1 text-red-300">Remove</button></div>)}
          </div>
          <button
            type="submit"
            disabled={saving || (availability !== undefined && !availability.available)}
            className={PRIMARY_BUTTON}
          >
            <Link2 className="h-4 w-4" />
            {saving ? "Saving…" : station ? "Update Link" : "Claim Link"}
          </button>
          {station && (
            <button
              type="button"
              onClick={() => void copyStationUrl()}
              className={SECONDARY_BUTTON}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Share Link"}
            </button>
          )}
        </form>
      </div>
    </section>
  );
}
