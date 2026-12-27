"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Room, RoomEvent, RemoteAudioTrack, Track } from "livekit-client";
import {
  Loader2,
  Pause,
  Play,
  Radio,
  SlidersHorizontal,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  LABEL_CLASS,
  QUALITY_PRESETS,
  type Quality,
} from "@/lib/admin-constants";
import { QUALITY_PREF_KEY } from "@/lib/listener-utils";

type QualityPreference = "auto" | Quality;

const BAR_COUNT = 18;
const QUALITY_CUTOFF_HZ: Record<QualityPreference, number> = {
  auto: 20_000,
  low: 6_000,
  standard: 12_000,
  high: 20_000,
};

type Props = {
  code: string;
  roomName?: string;
  broadcastQuality: Quality;
  broadcastMode?: "live" | "premiere";
  thumbnailUrl?: string | null;
  title?: string;
  artist?: string;
};

export default function LiveAudioPlayer({
  code,
  roomName,
  broadcastQuality,
  broadcastMode = "live",
  thumbnailUrl,
  title = "Live WebRadio",
  artist = "WebRadio",
}: Props) {
  const [status, setStatus] = useState<"connecting" | "ready" | "error">(
    "connecting",
  );
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(false);
  const [volume, setVolume] = useState(0.9);
  const [qualityPref, setQualityPref] = useState<QualityPreference>("auto");
  const [bars, setBars] = useState<number[]>(() => new Array(BAR_COUNT).fill(0.08));

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const roomRef = useRef<Room | null>(null);
  const trackRef = useRef<RemoteAudioTrack | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const filterRef = useRef<BiquadFilterNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const volumeRef = useRef(volume);
  const qualityPrefRef = useRef(qualityPref);

  useEffect(() => {
    volumeRef.current = volume;
    if (audioRef.current) audioRef.current.volume = volume;
    trackRef.current?.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist,
      artwork: [{ src: thumbnailUrl || "/favicon.ico" }],
    });
    for (const action of ["seekbackward", "seekforward"] as const) {
      try { navigator.mediaSession.setActionHandler(action, null); } catch {}
    }
  }, [title, artist, thumbnailUrl]);

  useEffect(() => {
    qualityPrefRef.current = qualityPref;
    if (filterRef.current && ctxRef.current) {
      filterRef.current.frequency.setTargetAtTime(
        QUALITY_CUTOFF_HZ[qualityPref],
        ctxRef.current.currentTime,
        0.05,
      );
    }
  }, [qualityPref]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const saved = localStorage.getItem(QUALITY_PREF_KEY);
        if (saved === "auto" || saved === "low" || saved === "standard" || saved === "high") {
          setQualityPref(saved);
        }
      } catch {
        // localStorage may be unavailable.
      }
    });
  }, []);

  const ensureAudioGraph = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!ctxRef.current) {
      const ctx = new AudioContext();
      const source = ctx.createMediaElementSource(audio);
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = QUALITY_CUTOFF_HZ[qualityPrefRef.current];
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(filter);
      filter.connect(analyser);
      analyser.connect(ctx.destination);
      ctxRef.current = ctx;
      filterRef.current = filter;
      analyserRef.current = analyser;
    }
    if (ctxRef.current.state === "suspended") {
      await ctxRef.current.resume();
    }
  }, []);

  const stopVisualizer = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
  }, []);

  const startVisualizer = useCallback(() => {
    stopVisualizer();
    const tick = () => {
      const analyser = analyserRef.current;
      if (!analyser) return;
      const data = new Uint8Array(analyser.frequencyBinCount);
      analyser.getByteFrequencyData(data);
      const step = Math.max(1, Math.floor(data.length / BAR_COUNT));
      const next = Array.from({ length: BAR_COUNT }, (_, i) => {
        let sum = 0;
        for (let j = 0; j < step; j++) sum += data[i * step + j] ?? 0;
        return Math.max(0.08, sum / step / 255);
      });
      setBars(next);
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [stopVisualizer]);

  const togglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (!audio.paused) {
      audio.pause();
      stopVisualizer();
      return;
    }
    try {
      await ensureAudioGraph();
      if (audio.srcObject || audio.src) {
        await audio.play();
        setError("");
        startVisualizer();
      } else {
        setError("Waiting for the broadcaster's audio stream…");
      }
    } catch {
      setError("Browser blocked audio playback. Tap Play again to start listening.");
    }
  };

  useEffect(() => {
    let cancelled = false;
    const connect = async () => {
      try {
        const res = await fetch(
          `/api/livekit?room=${encodeURIComponent(roomName ?? code)}&role=listener`,
          { cache: "no-store" },
        );
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not get listener token");
        if (cancelled) return;

        const room = new Room();
        roomRef.current = room;

        room.on(
          RoomEvent.TrackSubscribed,
          (track) => {
            if (track.kind !== Track.Kind.Audio) return;
            const remoteAudio = track as RemoteAudioTrack;
            trackRef.current = remoteAudio;
            if (audioRef.current) {
              remoteAudio.attach(audioRef.current);
              audioRef.current.volume = volumeRef.current;
            }
            remoteAudio.setVolume(volumeRef.current);
            queueMicrotask(() => setStatus("ready"));
          },
        );

        room.on(RoomEvent.TrackUnsubscribed, (track) => {
          if (track.kind === Track.Kind.Audio) {
            track.detach();
            trackRef.current = null;
          }
        });

        room.on(RoomEvent.Disconnected, () => {
          if (!cancelled) {
            queueMicrotask(() => setError("Disconnected from the live stream."));
          }
        });

        await room.connect(data.url, data.token);
        if (cancelled) {
          await room.disconnect();
          return;
        }
        queueMicrotask(() => setStatus("ready"));
      } catch (err) {
        if (!cancelled) {
          queueMicrotask(() => {
            setStatus("error");
            setError((err as Error).message || "Could not connect to the live stream");
          });
        }
      }
    };

    void connect();
    return () => {
      cancelled = true;
      stopVisualizer();
      trackRef.current?.detach();
      trackRef.current = null;
      void roomRef.current?.disconnect().catch(() => undefined);
      roomRef.current = null;
      void ctxRef.current?.close().catch(() => undefined);
      ctxRef.current = null;
      analyserRef.current = null;
      filterRef.current = null;
    };
  }, [code, roomName, stopVisualizer]);

  const selectQuality = (next: QualityPreference) => {
    setQualityPref(next);
    try {
      localStorage.setItem(QUALITY_PREF_KEY, next);
    } catch {
      // Ignore storage failures.
    }
  };

  const preset = QUALITY_PRESETS[broadcastQuality];

  return (
    <section className="overflow-hidden rounded-2xl border border-[#2A302D] bg-gradient-to-b from-[#141722] via-[#11141A] to-[#0E1014] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {broadcastMode === "premiere" ? (
            <span className="inline-flex items-center gap-2 rounded-full border border-[#3B3BF5] bg-[#0A08AB] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white">
              <Sparkles className="h-3.5 w-3.5" /> PREMIERE
            </span>
          ) : (
            <span className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/15 px-3 py-1 text-xs font-bold uppercase tracking-wider text-red-300">
              <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> LIVE
            </span>
          )}
          {status === "connecting" && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#9BA5A0]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Connecting…
            </span>
          )}
        </div>
        <span className="rounded-full border border-[#2C3252] bg-[#0A08AB]/25 px-2.5 py-1 text-[11px] text-[#C6C6FF]">
          Broadcasting: {preset.label} · {preset.kbps} kbps
        </span>
      </div>

      {/* Visualizer */}
      <div className="relative mt-6 flex aspect-video items-end justify-center gap-1.5 overflow-hidden rounded-xl border border-[#242A44] bg-[#0D0F0E]/70 px-4 py-4">
        {thumbnailUrl && <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumbnailUrl} alt="" className="absolute inset-0 h-full w-full object-cover" />
          <div className="absolute inset-0 bg-black/35" />
        </>}
        {bars.map((level, index) => (
          <div
            key={index}
            className="w-full max-w-[14px] rounded-full bg-gradient-to-t from-[#0A08AB] via-[#0000C4] to-[#7A7AFF] transition-[height] duration-75"
            style={{ height: `${Math.max(8, level * 100)}%` }}
          />
        ))}
        <button type="button" onClick={() => void togglePlay()} disabled={status === "error"} aria-label={playing ? "Pause live audio" : "Play live audio"} className="absolute left-1/2 top-1/2 z-10 inline-flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-[#0A08AB]/95 text-white shadow-xl transition hover:scale-105 disabled:opacity-50">
          {playing ? <Pause className="h-6 w-6" /> : <Play className="h-6 w-6" />}
        </button>
      </div>

      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          startVisualizer();
        }}
        onPause={() => {
          setPlaying(false);
          stopVisualizer();
        }}
      />

      <div className="mt-5 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={() => void togglePlay()}
          className="inline-flex items-center justify-center gap-2 rounded-full bg-[#0A08AB] px-6 py-3 text-sm font-semibold text-white shadow-[0_0_24px_rgba(10,8,171,0.45)] transition hover:bg-[#0000C4] disabled:opacity-60"
          disabled={status === "error"}
        >
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
          {playing ? "Pause" : "Play Live"}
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
            aria-label="Live volume"
            className="w-full accent-[#3B3BF5]"
          />
          <span className="w-9 text-right font-mono text-xs text-[#9BA5A0]">
            {Math.round(volume * 100)}%
          </span>
        </div>
      </div>

      {/* YouTube-style listener quality preference */}
      <div className="mt-5 border-t border-[#242A27] pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={LABEL_CLASS + " mb-0 flex items-center gap-1.5"}>
            <SlidersHorizontal className="h-3.5 w-3.5" /> Stream Quality Preference
          </span>
          <span className="text-[11px] text-[#7F8B86]">
            {qualityPref === "auto"
              ? "Auto — follows broadcaster"
              : `${QUALITY_PRESETS[qualityPref].description}`}
          </span>
        </div>
        <div className="mt-2.5 grid grid-cols-4 gap-1.5">
          {(["auto", "low", "standard", "high"] as const).map((tier) => (
            <button
              key={tier}
              type="button"
              onClick={() => selectQuality(tier)}
              className={`rounded-lg border px-2 py-2 text-xs font-semibold capitalize transition ${
                qualityPref === tier
                  ? "border-[#3B3BF5] bg-[#0A08AB] text-white"
                  : "border-[#2A302D] bg-[#121514] text-[#9BA5A0] hover:border-[#3B3BF5]/60 hover:text-white"
              }`}
            >
              {tier}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <p className="mt-3 flex items-center gap-2 text-xs text-red-400">
          <Radio className="h-3.5 w-3.5 shrink-0" /> {error}
        </p>
      )}
      {status === "ready" && !playing && !error && (
        <p className="mt-3 text-xs text-[#9BA5A0]">
          Press <strong className="text-white">Play Live</strong> to start audio.
        </p>
      )}
    </section>
  );
}
