"use client";

import { useEffect, useRef, useState } from "react";
import {
  Disc3,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { PLAYBACK_SPEEDS } from "@/lib/admin-constants";
import { SiteTip } from "@/components/SiteTips";

export type OffAirTrack = {
  id: string;
  name: string;
  artist?: string;
  streamUrl: string;
  durationMs?: number;
};

type Props = {
  tracks: OffAirTrack[];
  shuffle: boolean;
  loop?: boolean;
  startedAt?: number | null;
  totalDurationMs?: number;
  serverTimestamp?: number;
  artist?: string;
};

function nextShuffleIndex(current: number, count: number): number {
  if (count <= 1) return 0;
  const next = Math.floor(Math.random() * count);
  return next === current ? (next + 1) % count : next;
}

export default function OffAirRadioPlayer({ tracks, shuffle, loop = true, startedAt, totalDurationMs = 0, serverTimestamp, artist = "WebRadio" }: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.85);
  const [speed, setSpeed] = useState<number>(1);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [serverNow, setServerNow] = useState(() => Date.now());
  const pendingSeekRef = useRef<number | null>(null);
  const syncedTrackRef = useRef<string | null>(null);
  const clockOffsetRef = useRef((serverTimestamp ?? Date.now()) - Date.now());

  const safeIndex = tracks.length === 0 ? 0 : Math.min(index, tracks.length - 1);
  const currentTrack = tracks[safeIndex];
  const filteredTracks = tracks
    .map((track, trackIndex) => ({ track, trackIndex }))
    .filter(({ track }) => `${track.name} ${track.artist ?? ""}`.toLowerCase().includes(search.trim().toLowerCase()));
  const streamUrl = currentTrack?.streamUrl ?? "";
  const synchronized = startedAt !== undefined && startedAt !== null && totalDurationMs > 0 && tracks.every(track => (track.durationMs ?? 0) > 0);

  useEffect(() => {
    clockOffsetRef.current = (serverTimestamp ?? Date.now()) - Date.now();
    setServerNow(Date.now() + clockOffsetRef.current);
  }, [serverTimestamp]);

  useEffect(() => {
    if (startedAt == null) return;
    const timer = window.setInterval(() => setServerNow(Date.now() + clockOffsetRef.current), 1000);
    return () => window.clearInterval(timer);
  }, [startedAt]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title: currentTrack?.name ?? "Off-Air Radio", artist, artwork: [{ src: "/favicon.ico" }] });
    for (const action of ["seekbackward", "seekforward"] as const) {
      try { navigator.mediaSession.setActionHandler(action, null); } catch {}
    }
  }, [artist, currentTrack?.name]);

  useEffect(() => {
    if (!synchronized || startedAt == null) return;
    let elapsed = Math.max(0, serverNow - startedAt);
    if (loop) elapsed %= totalDurationMs;
    else if (elapsed >= totalDurationMs) elapsed = totalDurationMs;
    let position = 0;
    let targetIndex = Math.max(0, tracks.length - 1);
    let targetOffset = 0;
    for (let i = 0; i < tracks.length; i++) {
      const duration = tracks[i].durationMs ?? 0;
      if (elapsed < position + duration || i === tracks.length - 1) {
        targetIndex = i;
        targetOffset = Math.min(duration, Math.max(0, elapsed - position));
        break;
      }
      position += duration;
    }
    const target = tracks[targetIndex];
    if (syncedTrackRef.current !== target?.id) {
      syncedTrackRef.current = target?.id ?? null;
      pendingSeekRef.current = targetOffset / 1000;
      if (targetIndex !== safeIndex) setIndex(targetIndex);
      else if (audioRef.current?.readyState && audioRef.current.readyState >= 1) audioRef.current.currentTime = targetOffset / 1000;
    } else if (targetIndex === safeIndex && audioRef.current?.readyState && audioRef.current.readyState >= 1 && Math.abs(audioRef.current.currentTime - targetOffset / 1000) > 2) {
      audioRef.current.currentTime = targetOffset / 1000;
    }
    if (audioRef.current) audioRef.current.playbackRate = 1;
    if (!loop && elapsed >= totalDurationMs) audioRef.current?.pause();
  }, [serverNow, startedAt, synchronized, totalDurationMs, tracks, safeIndex, loop]);

  // Guarantee the off-air stream stops immediately when switching to live or unmounting.
  useEffect(() => {
    const audio = audioRef.current;
    return () => {
      if (!audio) return;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.playbackRate = synchronized ? 1 : speed;
  }, [speed, streamUrl, synchronized]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    audio.src = streamUrl;
    audio.load();
    setError("");
    void audio
      .play()
      .then(() => {
        setAutoplayBlocked(false);
      })
      .catch(() => setAutoplayBlocked(true));
  }, [streamUrl]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    if (audio.paused) {
      try {
        if (synchronized) setServerNow(Date.now() + clockOffsetRef.current);
        await audio.play();
        setAutoplayBlocked(false);
        setError("");
      } catch {
        setAutoplayBlocked(true);
      }
    } else {
      audio.pause();
    }
  };

  const step = (delta: -1 | 1) => {
    if (tracks.length <= 1) return;
    setIndex((safeIndex + delta + tracks.length) % tracks.length);
  };

  if (tracks.length === 0) return null;

  return (
    <section
      onContextMenu={(e) => e.preventDefault()}
      className="select-none rounded-2xl border border-[#2A302D] bg-gradient-to-b from-[#141722] to-[#0E1014] p-5 sm:p-6"
    >
      <audio
        ref={audioRef}
        preload="none"
        loop={loop && tracks.length === 1}
        onLoadedMetadata={event => {
          const offset = pendingSeekRef.current;
          if (offset !== null) {
            event.currentTarget.currentTime = Math.min(offset, Math.max(0, event.currentTarget.duration - 0.1));
            pendingSeekRef.current = null;
          }
        }}
        controlsList="nodownload noplaybackrate"
        onContextMenu={(e) => e.preventDefault()}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onError={() => {
          setError("This track could not be streamed right now. Skipping…");
          if (tracks.length > 1) {
            setIndex((prev) => nextShuffleIndex(prev, tracks.length));
          }
        }}
        onEnded={() => {
          if (synchronized) {
            setServerNow(Date.now() + clockOffsetRef.current);
            return;
          }
          if (!loop && safeIndex >= tracks.length - 1) return;
          if (loop && tracks.length === 1) {
            const audio = audioRef.current;
            if (audio) { audio.currentTime = 0; void audio.play().catch(() => setAutoplayBlocked(true)); }
            return;
          }
          setIndex((prev) =>
            shuffle ? nextShuffleIndex(prev, tracks.length) : (prev + 1) % tracks.length,
          );
        }}
      />

      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#3B3BF5]/50 bg-[#0A08AB]/30 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#C6C6FF]">
          <Disc3 className={`h-3.5 w-3.5 ${playing ? "animate-spin" : ""}`} />
          Off-Air Radio
        </span>
        <span className="font-mono text-xs text-[#7F8B86]">
          Track {safeIndex + 1} / {tracks.length}
          {shuffle ? " · Shuffle" : ""}
        </span>
      </div>

      <div className="mt-5">
        <p className="text-xs uppercase tracking-[0.18em] text-[#7F8B86]">Now Playing</p>
        <p className="mt-1 truncate text-lg font-semibold text-white" title={currentTrack?.name}>
          {currentTrack?.name}
        </p>
      </div>

      {tracks.length > 1 && (
        <div className="mt-4">
          <label htmlFor="offair-track-search" className="sr-only">Search playlist</label>
          <input
            id="offair-track-search"
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search tracks or artists"
            className="w-full rounded-lg border border-[#2A302D] bg-[#0D0F0E] px-3 py-2 text-sm text-white placeholder-[#7F8B86] outline-none focus:border-[#3B3BF5]"
          />
          {search.trim() && (
            <ul className="mt-2 max-h-36 space-y-1 overflow-y-auto" aria-label="Matching tracks">
              {filteredTracks.map(({ track, trackIndex }) => (
                <li key={track.id}>
                  <button
                    type="button"
                    onClick={() => setIndex(trackIndex)}
                    className={`w-full truncate rounded-md px-2.5 py-2 text-left text-xs transition hover:bg-[#0A08AB]/25 ${trackIndex === safeIndex ? "text-white" : "text-[#B6C0BC]"}`}
                  >
                    {track.artist ? `${track.artist} — ` : ""}{track.name}
                  </button>
                </li>
              ))}
              {filteredTracks.length === 0 && <li className="px-2.5 py-2 text-xs text-[#7F8B86]">No matching tracks</li>}
            </ul>
          )}
        </div>
      )}

      {autoplayBlocked && !synchronized && (
        <button
          type="button"
          onClick={() => void togglePlay()}
          className="mt-4 w-full rounded-xl bg-[#0A08AB] px-5 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(10,8,171,0.4)] transition hover:bg-[#0000C4]"
        >
          Tap to Listen to Off-Air Radio
        </button>
      )}

      <div className="mt-5 flex flex-wrap items-center gap-3">
        {!synchronized && <button
          type="button"
          onClick={() => step(-1)}
          disabled={tracks.length <= 1}
          aria-label="Previous track"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#2A302D] bg-[#161A18] text-white transition hover:border-[#3B3BF5] disabled:opacity-40"
        >
          <SkipBack className="h-4 w-4" />
        </button>}
        <button
          type="button"
          onClick={() => void togglePlay()}
          aria-label={playing ? "Pause off-air radio" : "Play off-air radio"}
          className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#0A08AB] text-white shadow-[0_0_24px_rgba(10,8,171,0.45)] transition hover:bg-[#0000C4]"
        >
          {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
        </button>
        {!synchronized && <button
          type="button"
          onClick={() => step(1)}
          disabled={tracks.length <= 1}
          aria-label="Next track"
          className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-[#2A302D] bg-[#161A18] text-white transition hover:border-[#3B3BF5] disabled:opacity-40"
        >
          <SkipForward className="h-4 w-4" />
        </button>}

        <div className="flex min-w-[150px] flex-1 items-center gap-2">
          {volume === 0 ? (
            <VolumeX className="h-4 w-4 shrink-0 text-[#8D9893]" />
          ) : (
            <Volume2 className="h-4 w-4 shrink-0 text-[#8D9893]" />
          )}
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label="Off-air radio volume"
            className="w-full accent-[#3B3BF5]"
          />
        </div>
      </div>

      {!synchronized && <div data-tour="playback-speed" className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[#242A27] pt-3">
        <span className="text-[11px] uppercase tracking-wider text-[#7F8B86]">Speed</span>
        <div className="flex items-center gap-1 rounded-lg border border-[#2A302D] bg-[#0D0F0E] p-1">
          {PLAYBACK_SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setSpeed(value)}
              className={`rounded-md px-2 py-1 font-mono text-[11px] font-semibold transition ${
                speed === value
                  ? "bg-[#0A08AB] text-white"
                  : "text-[#9BA5A0] hover:text-white"
              }`}
              aria-pressed={speed === value}
            >
              {value}x
            </button>
          ))}
        </div>
      </div>}
      <SiteTip id="listener-speed">Speed controls work for Off-Air music (and Premieres; disabled during live broadcasts).</SiteTip>

      {error && <p className="mt-3 text-xs text-red-400">{error}</p>}
      <p className="mt-3 text-[11px] text-[#69726E]">
        Streaming continuously while the broadcaster is off-air.
      </p>
    </section>
  );
}
