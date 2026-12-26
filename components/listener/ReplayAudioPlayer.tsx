"use client";

import { useEffect, useRef, useState, type MouseEvent } from "react";
import { useMutation } from "convex/react";
import {
  Clock3,
  Download,
  Pause,
  Play,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  LABEL_CLASS,
  PLAYBACK_SPEEDS,
  PRIMARY_BUTTON,
} from "@/lib/admin-constants";
import { formatClock, formatDaysRemaining } from "@/lib/listener-utils";

type Props = {
  broadcastId: Id<"broadcasts">;
  recordingUrl?: string;
  expiresAt?: number;
  allowDownload?: boolean;
  loop?: boolean;
  onCurrentTimeChange?: (seconds: number) => void;
};

export default function ReplayAudioPlayer({
  broadcastId,
  recordingUrl,
  expiresAt,
  allowDownload = false,
  loop = false,
  onCurrentTimeChange,
}: Props) {
  const incrementReplayCount = useMutation(api.analytics.incrementReplayCount);
  const incrementDownloadCount = useMutation(api.analytics.incrementDownloadCount);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const countedReplayRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [speed, setSpeed] = useState<number>(1);
  const [volume, setVolume] = useState(0.9);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !recordingUrl) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        // Browser autoplay/playback error; user can retry.
      }
    } else {
      audio.pause();
    }
  };

  if (!recordingUrl) {
    return (
      <section className="rounded-2xl border border-[#242A27] bg-[#121514] p-6 text-center">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-[#0A08AB]/25 text-[#B8B8FF]">
          <Clock3 className="h-5 w-5" />
        </div>
        <h2 className="mt-4 text-lg font-semibold">Recording is being processed</h2>
        <p className="mt-1 text-sm text-[#9BA5A0]">
          The replay will appear here as soon as the broadcaster&apos;s recording is uploaded.
        </p>
      </section>
    );
  }

  const handleDownload = async (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    incrementDownloadCount({ broadcastId }).catch(() => undefined);
    try {
      const response = await fetch(recordingUrl);
      if (!response.ok) throw new Error("Download failed");
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = `webradio-replay-${broadcastId}.webm`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    } catch {
      window.location.assign(recordingUrl);
    }
  };

  return (
    <section
      onContextMenu={!allowDownload ? (e) => e.preventDefault() : undefined}
      className="select-none rounded-2xl border border-[#242A27] bg-[#121514] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7F8B86]">
            On-Demand Replay
          </p>
          <h2 className="mt-1 text-lg font-semibold text-white">Listen again</h2>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2A302D] bg-[#161A18] px-3 py-1 text-xs text-[#C2CBC7]">
          <Clock3 className="h-3.5 w-3.5 text-[#5B5BFF]" />
          {formatDaysRemaining((expiresAt ?? now) - now)}
        </span>
      </div>

      <audio
        ref={audioRef}
        src={recordingUrl}
        loop={loop}
        preload="metadata"
        controlsList={allowDownload ? undefined : "nodownload noplaybackrate"}
        onContextMenu={!allowDownload ? (e) => e.preventDefault() : undefined}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onTimeUpdate={(e) => {
          const next = e.currentTarget.currentTime;
          setCurrentTime(next);
          onCurrentTimeChange?.(next);
        }}
        onEnded={() => setPlaying(false)}
        onPlay={() => {
          setPlaying(true);
          if (!countedReplayRef.current) {
            countedReplayRef.current = true;
            incrementReplayCount({ broadcastId }).catch(() => undefined);
          }
        }}
        onPause={() => setPlaying(false)}
      />

      <div className="mt-5 flex items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlay()}
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#0A08AB] text-white transition hover:bg-[#0000C4]"
          aria-label={playing ? "Pause replay" : "Play replay"}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="w-10 font-mono text-xs text-[#9BA5A0]">
            {formatClock(currentTime)}
          </span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={(e) => {
              const next = Number(e.target.value);
              setCurrentTime(next);
              onCurrentTimeChange?.(next);
              if (audioRef.current) audioRef.current.currentTime = next;
            }}
            aria-label="Replay scrub bar"
            className="w-full accent-[#3B3BF5]"
          />
          <span className="w-10 text-right font-mono text-xs text-[#9BA5A0]">
            {formatClock(duration)}
          </span>
        </div>
      </div>

      <div className="mt-5 flex flex-wrap items-end gap-4 border-t border-[#242A27] pt-4">
        <div>
          <label className={LABEL_CLASS} htmlFor="replay-speed">
            Playback Speed
          </label>
          <select
            id="replay-speed"
            className="rounded-lg border border-[#2A302D] bg-[#121514] px-3 py-2 text-sm text-white outline-none focus:border-[#3B3BF5]"
            value={speed}
            onChange={(e) => {
              const next = Number(e.target.value);
              setSpeed(next);
              if (audioRef.current) audioRef.current.playbackRate = next;
            }}
          >
            {PLAYBACK_SPEEDS.map((value) => (
              <option key={value} value={value}>
                {value}x
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-[140px] flex-1">
          <span className={LABEL_CLASS}>Volume</span>
          <div className="flex items-center gap-2">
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
              onChange={(e) => {
                const next = Number(e.target.value);
                setVolume(next);
                if (audioRef.current) audioRef.current.volume = next;
              }}
              aria-label="Replay volume"
              className="w-full accent-[#3B3BF5]"
            />
          </div>
        </div>
        {allowDownload && (
          <a
            href={recordingUrl}
            download
            onClick={(event) => void handleDownload(event)}
            className={PRIMARY_BUTTON}
          >
            <Download className="h-4 w-4" /> Download Audio
          </a>
        )}
      </div>
    </section>
  );
}
