"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Pause, Play, Sparkles, Volume2, VolumeX } from "lucide-react";
import { PRIMARY_BUTTON } from "@/lib/admin-constants";
import { formatClock } from "@/lib/listener-utils";

type Props = {
  streamUrl: string;
  title: string;
  startedAt?: number;
  loop?: boolean;
  allowDownload?: boolean;
  downloadUrl?: string | null;
  artist?: string;
  thumbnailUrl?: string | null;
  serverTimestamp?: number;
};

export default function PremiereSyncPlayer({
  streamUrl,
  title,
  startedAt,
  loop = false,
  allowDownload = false,
  downloadUrl,
  artist = "WebRadio",
  thumbnailUrl,
  serverTimestamp,
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [ended, setEnded] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const clockOffsetRef = useRef((serverTimestamp ?? Date.now()) - Date.now());

  useEffect(() => {
    clockOffsetRef.current = (serverTimestamp ?? Date.now()) - Date.now();
  }, [serverTimestamp]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({ title, artist, artwork: [{ src: thumbnailUrl || "/favicon.ico" }] });
    for (const action of ["seekbackward", "seekforward"] as const) {
      try { navigator.mediaSession.setActionHandler(action, null); } catch {}
    }
  }, [title, artist, thumbnailUrl]);

  useEffect(() => {
    if (audioRef.current) audioRef.current.loop = loop;
  }, [loop]);

  const syncToLiveOffset = () => {
    const audio = audioRef.current;
    if (!audio || !startedAt) return;
    audio.playbackRate = 1;
    let elapsedSec = Math.max(0, (Date.now() + clockOffsetRef.current - startedAt) / 1000);
    if (Number.isFinite(audio.duration) && audio.duration > 0) {
      if (loop) elapsedSec %= audio.duration;
      if (elapsedSec >= audio.duration) {
        setEnded(true);
        audio.pause();
        return;
      }
      audio.currentTime = elapsedSec;
    }
  };

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !streamUrl) return;
    audio.src = streamUrl;
    audio.load();
    return () => {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    };
  }, [streamUrl]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      syncToLiveOffset();
      try {
        await audio.play();
        setAutoplayBlocked(false);
      } catch {
        setAutoplayBlocked(true);
      }
    } else {
      audio.pause();
    }
  };

  return (
    <section
      onContextMenu={!allowDownload ? (e) => e.preventDefault() : undefined}
      className="select-none overflow-hidden rounded-2xl border border-[#2C3252] bg-gradient-to-b from-[#141722] via-[#11141A] to-[#0E1014] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#3B3BF5] bg-[#0A08AB] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
          <Sparkles className="h-3.5 w-3.5" /> PREMIERE
        </span>
        <span className="rounded-full border border-[#2C3252] bg-[#0A08AB]/25 px-2.5 py-1 text-[11px] text-[#C6C6FF]">
          Synced Premiere Playback
        </span>
      </div>

      <h2 className="mt-4 text-lg font-semibold text-white">{title}</h2>

      <audio
        ref={audioRef}
        preload="metadata"
        controlsList={allowDownload ? undefined : "nodownload noplaybackrate"}
        onContextMenu={!allowDownload ? (e) => e.preventDefault() : undefined}
        onLoadedMetadata={(e) => {
          setDuration(e.currentTarget.duration || 0);
          syncToLiveOffset();
          void e.currentTarget
            .play()
            .then(() => setAutoplayBlocked(false))
            .catch(() => setAutoplayBlocked(true));
        }}
        onTimeUpdate={(e) => {
          const audio = e.currentTarget;
          audio.playbackRate = 1;
          setCurrentTime(audio.currentTime || 0);
          if (startedAt && Number.isFinite(audio.duration) && audio.duration > 0) {
            let expected = Math.max(0, (Date.now() + clockOffsetRef.current - startedAt) / 1000);
            if (loop) expected %= audio.duration;
            if (Math.abs(audio.currentTime - expected) > 2) audio.currentTime = expected;
          }
        }}
        onPlay={() => {
          setPlaying(true);
          setEnded(false);
        }}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setEnded(true);
        }}
      />

      <div className="mt-4 space-y-2">
        <div className="h-2 w-full overflow-hidden rounded-full bg-[#0D0F0E]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#0A08AB] to-[#6E6EFF] transition-[width] duration-200"
            style={{
              width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%`,
            }}
          />
        </div>
        <div className="flex justify-between font-mono text-[11px] text-[#9BA5A0]">
          <span>{formatClock(currentTime)}</span>
          <span>{formatClock(duration)}</span>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void togglePlay()}
          disabled={ended}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0A08AB] px-6 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(10,8,171,0.45)] transition hover:bg-[#0000C4] disabled:opacity-60"
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {ended ? "Premiere Finished" : playing ? "Pause" : "Listen to Premiere"}
        </button>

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
            aria-label="Premiere volume"
            className="w-full accent-[#3B3BF5]"
          />
        </div>

        {allowDownload && downloadUrl && (
          <a href={downloadUrl} download className={PRIMARY_BUTTON}>
            <Download className="h-4 w-4" /> Download
          </a>
        )}
      </div>

      {autoplayBlocked && !playing && !ended && (
        <p className="mt-3 text-xs text-[#9BA5A0]">
          Tap <strong className="text-white">Listen to Premiere</strong> to start audio in sync.
        </p>
      )}
    </section>
  );
}
