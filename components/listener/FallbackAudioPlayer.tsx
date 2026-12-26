"use client";

import { useEffect, useRef, useState } from "react";
import { Music2, Pause, Play, Radio, Volume2, VolumeX } from "lucide-react";

type Props = {
  src?: string;
  label?: string;
};

export default function FallbackAudioPlayer({
  src,
  label = "Off-Air Audio",
}: Props) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.8);

  useEffect(() => {
    if (audioRef.current) audioRef.current.volume = volume;
  }, [volume]);

  if (!src) {
    return (
      <div className="rounded-2xl border border-[#242A27] bg-[#121514] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Radio className="h-4 w-4 text-[#7F8B86]" />
            Off-Air — No tracks queued
          </div>
          <span className="rounded-full border border-[#2A302D] bg-[#161A18] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#9BA5A0]">
            OFF-AIR
          </span>
        </div>
        <p className="mt-2 text-xs text-[#7F8B86]">
          The broadcaster is currently off-air. Live audio will start here automatically as soon as they go live.
        </p>
      </div>
    );
  }

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      try {
        await audio.play();
      } catch {
        // Browser autoplay/playback block; user can tap Play again.
      }
    } else {
      audio.pause();
    }
  };

  return (
    <div
      onContextMenu={(e) => e.preventDefault()}
      className="select-none rounded-2xl border border-[#242A27] bg-[#121514] p-5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <Music2 className="h-4 w-4 text-[#5B5BFF]" />
          {label}
        </div>
        <span className="rounded-full border border-[#2A302D] bg-[#161A18] px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#9BA5A0]">
          OFF-AIR
        </span>
      </div>

      <audio
        ref={audioRef}
        src={src}
        loop
        preload="none"
        controlsList="nodownload noplaybackrate"
        onContextMenu={(e) => e.preventDefault()}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void togglePlay()}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0A08AB] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#0000C4]"
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {playing ? "Pause" : "Play"}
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
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              if (audioRef.current) audioRef.current.volume = next;
            }}
            aria-label="Off-air audio volume"
            className="w-full accent-[#3B3BF5]"
          />
        </div>
      </div>
    </div>
  );
}
