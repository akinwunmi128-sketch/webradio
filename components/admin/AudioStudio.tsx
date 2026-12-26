"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { useAuthToken } from "@convex-dev/auth/react";
import { useMutation } from "convex/react";
import { Room, Track } from "livekit-client";
import {
  CheckCircle2,
  Headphones,
  Loader2,
  Mic,
  MicOff,
  Music,
  Pause,
  Play,
  Power,
  Radio,
  Repeat,
  RotateCcw,
  Sliders,
  Upload,
  Volume2,
  X,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import {
  EQ_BANDS,
  INPUT_CLASS,
  LABEL_CLASS,
  PLAYBACK_SPEEDS,
  PRIMARY_BUTTON,
  QUALITY_PRESETS,
  SECONDARY_BUTTON,
  type Quality,
} from "@/lib/admin-constants";

type NoticeKind = "error" | "success" | "info";

type AudioSourceMode = "mic" | "premiere";
type InputSourceMode = "line" | "mic";

function formatClock(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds) || totalSeconds < 0) return "0:00";
  const whole = Math.floor(totalSeconds);
  const hours = Math.floor(whole / 3600);
  const minutes = Math.floor((whole % 3600) / 60);
  const seconds = whole % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

const INPUT_CONSTRAINTS: Record<InputSourceMode, MediaTrackConstraints> = {
  // Raw stereo feed for sound cards, USB interfaces, mixer line-outs, and AUX.
  line: {
    echoCancellation: false,
    noiseSuppression: false,
    autoGainControl: false,
    channelCount: 2,
  },
  // Voice processing for built-in laptop mics and vocal microphones.
  mic: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
};

type Props = {
  broadcast: Doc<"broadcasts">;
  onNotice: (message: string, kind?: NoticeKind) => void;
  onLiveChanged: (liveCode: string | null) => void;
};

export type AudioStudioHandle = {
  startLive: () => Promise<void>;
  stopLive: () => Promise<void>;
};

type Params = {
  micMuted: boolean;
  micGain: number;
  fileVolume: number;
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  speed: number;
  loop: boolean;
  monitor: boolean;
  noiseReduction: boolean;
  compression: boolean;
  limiting: boolean;
};

const AudioStudio = forwardRef<AudioStudioHandle, Props>(function AudioStudio(
  { broadcast, onNotice, onLiveChanged },
  ref,
) {
  const authToken = useAuthToken();
  const updateSettings = useMutation(api.broadcasts.updateSettings);
  const updateStatus = useMutation(api.broadcasts.updateStatus);
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl);
  const saveRecording = useMutation(api.storage.saveRecording);

  const [isLive, setIsLive] = useState(false);
  const [starting, setStarting] = useState(false);
  const [sourceMode, setSourceMode] = useState<AudioSourceMode>("mic");
  const [micDevices, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMic, setSelectedMic] = useState("");
  const [inputMode, setInputMode] = useState<InputSourceMode>("line");
  const [micReady, setMicReady] = useState(false);
  const [micMuted, setMicMuted] = useState(false);
  const [micGain, setMicGain] = useState(1);
  const [fileVolume, setFileVolume] = useState(1);
  const [fileName, setFileName] = useState("");
  const [fileDuration, setFileDuration] = useState(0);
  const [fileCurrentTime, setFileCurrentTime] = useState(0);
  const [fileEnded, setFileEnded] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [loop, setLoop] = useState(broadcast.loop ?? false);
  const [speed, setSpeed] = useState(broadcast.playbackSpeed ?? 1);
  const [eqLow, setEqLow] = useState(broadcast.eqLow ?? 0);
  const [eqMid, setEqMid] = useState(broadcast.eqMid ?? 0);
  const [eqHigh, setEqHigh] = useState(broadcast.eqHigh ?? 0);
  const [vu, setVu] = useState(0);
  const [monitor, setMonitor] = useState(false);
  const [noiseReduction, setNoiseReduction] = useState(true);
  const [compression, setCompression] = useState(true);
  const [limiting, setLimiting] = useState(true);
  const [systemAudioEnabled, setSystemAudioEnabled] = useState(false);
  const [replayUpload, setReplayUpload] = useState<{
    status: "idle" | "uploading" | "ready" | "error";
    message: string;
  }>({ status: "idle", message: "" });

  // Refs for the Web Audio graph
  const ctxRef = useRef<AudioContext | null>(null);
  const mixerRef = useRef<GainNode | null>(null);
  const micGainRef = useRef<GainNode | null>(null);
  const highPassRef = useRef<BiquadFilterNode | null>(null);
  const compressorRef = useRef<DynamicsCompressorNode | null>(null);
  const limiterRef = useRef<DynamicsCompressorNode | null>(null);
  const fileGainRef = useRef<GainNode | null>(null);
  const lowRef = useRef<BiquadFilterNode | null>(null);
  const midRef = useRef<BiquadFilterNode | null>(null);
  const highRef = useRef<BiquadFilterNode | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const streamDestRef = useRef<MediaStreamAudioDestinationNode | null>(null);
  const monitorGainRef = useRef<GainNode | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const systemAudioStreamRef = useRef<MediaStream | null>(null);
  const systemAudioSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const micSourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const fileSourceRef = useRef<MediaElementAudioSourceNode | null>(null);
  const fileUrlRef = useRef<string | null>(null);

  // Refs for LiveKit, Wake Lock, and recording
  const roomRef = useRef<Room | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const wakeLockRef = useRef<WakeLockSentinel | null>(null);
  const rafRef = useRef<number | null>(null);
  const eqSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const broadcastRef = useRef(broadcast);
  const inputModeRef = useRef<InputSourceMode>(inputMode);
  const pendingReplayRef = useRef<{
    blob: Blob;
    broadcastId: Doc<"broadcasts">["_id"];
  } | null>(null);
  const isLiveRef = useRef(false);
  const paramsRef = useRef<Params>({
    micMuted,
    micGain,
    fileVolume,
    eqLow,
    eqMid,
    eqHigh,
    speed,
    loop,
    monitor,
    noiseReduction,
    compression,
    limiting,
  });

  useEffect(() => {
    broadcastRef.current = broadcast;
    isLiveRef.current = isLive;
    inputModeRef.current = inputMode;
    paramsRef.current = {
      micMuted,
      micGain,
      fileVolume,
      eqLow,
      eqMid,
      eqHigh,
      speed,
      loop,
      monitor,
      noiseReduction,
      compression,
      limiting,
    };
  }, [broadcast, isLive, inputMode, micMuted, micGain, fileVolume, eqLow, eqMid, eqHigh, speed, loop, monitor, noiseReduction, compression, limiting]);

  const ensureGraph = useCallback((): AudioContext => {
    if (ctxRef.current) return ctxRef.current;

    const p = paramsRef.current;
    const ctx = new AudioContext();

    const mixer = ctx.createGain();
    const micGain = ctx.createGain();
    micGain.gain.value = p.micMuted ? 0 : p.micGain;
    const highPass = ctx.createBiquadFilter();
    highPass.type = "highpass";
    highPass.frequency.value = p.noiseReduction ? 85 : 20;
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = p.compression ? -24 : 0;
    compressor.knee.value = 18;
    compressor.ratio.value = p.compression ? 4 : 1;
    compressor.attack.value = 0.012;
    compressor.release.value = 0.18;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = p.limiting ? -3 : 0;
    limiter.knee.value = 0;
    limiter.ratio.value = p.limiting ? 20 : 1;
    limiter.attack.value = 0.003;
    limiter.release.value = 0.08;
    const fileGain = ctx.createGain();
    fileGain.gain.value = p.fileVolume;

    // 3-band EQ in series on the mixed bus
    const low = ctx.createBiquadFilter();
    low.type = "lowshelf";
    low.frequency.value = 250;
    low.gain.value = p.eqLow;

    const mid = ctx.createBiquadFilter();
    mid.type = "peaking";
    mid.frequency.value = 1000;
    mid.Q.value = 1.0;
    mid.gain.value = p.eqMid;

    const high = ctx.createBiquadFilter();
    high.type = "highshelf";
    high.frequency.value = 4000;
    high.gain.value = p.eqHigh;

    const analyser = ctx.createAnalyser();
    analyser.fftSize = 1024;

    const streamDest = ctx.createMediaStreamDestination();
    const monitorGain = ctx.createGain();
    monitorGain.gain.value = p.monitor ? 1 : 0;

    highPass.connect(compressor);
    compressor.connect(limiter);
    limiter.connect(micGain);
    micGain.connect(mixer);
    fileGain.connect(mixer);
    mixer.connect(low);
    low.connect(mid);
    mid.connect(high);
    high.connect(analyser);
    analyser.connect(streamDest);
    analyser.connect(monitorGain);
    monitorGain.connect(ctx.destination);

    const audio = new Audio();
    audio.crossOrigin = "anonymous";
    audio.loop = p.loop;
    audio.playbackRate = p.speed;
    audio.addEventListener("play", () => {
      setIsPlaying(true);
      setFileEnded(false);
    });
    audio.addEventListener("pause", () => setIsPlaying(false));
    audio.addEventListener("ended", () => {
      setIsPlaying(false);
      setFileEnded(true);
    });
    audio.addEventListener("loadedmetadata", () => {
      setFileDuration(Number.isFinite(audio.duration) ? audio.duration : 0);
      setFileCurrentTime(0);
      setFileEnded(false);
    });
    audio.addEventListener("timeupdate", () => {
      setFileCurrentTime(audio.currentTime || 0);
    });
    const fileSource = ctx.createMediaElementSource(audio);
    fileSource.connect(fileGain);

    ctxRef.current = ctx;
    mixerRef.current = mixer;
    micGainRef.current = micGain;
    highPassRef.current = highPass;
    compressorRef.current = compressor;
    limiterRef.current = limiter;
    fileGainRef.current = fileGain;
    lowRef.current = low;
    midRef.current = mid;
    highRef.current = high;
    analyserRef.current = analyser;
    streamDestRef.current = streamDest;
    monitorGainRef.current = monitorGain;
    audioElRef.current = audio;
    fileSourceRef.current = fileSource;

    return ctx;
  }, []);

  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    if (highPassRef.current) highPassRef.current.frequency.setTargetAtTime(noiseReduction ? 85 : 20, ctx.currentTime, 0.03);
    if (compressorRef.current) {
      compressorRef.current.threshold.setTargetAtTime(compression ? -24 : 0, ctx.currentTime, 0.03);
      compressorRef.current.ratio.setTargetAtTime(compression ? 4 : 1, ctx.currentTime, 0.03);
    }
    if (limiterRef.current) {
      limiterRef.current.threshold.setTargetAtTime(limiting ? -3 : 0, ctx.currentTime, 0.01);
      limiterRef.current.ratio.setTargetAtTime(limiting ? 20 : 1, ctx.currentTime, 0.01);
    }
  }, [noiseReduction, compression, limiting]);

  // Apply live parameter tweaks without rebuilding the graph.
  useEffect(() => {
    const ctx = ctxRef.current;
    if (ctx && micGainRef.current) {
      micGainRef.current.gain.setTargetAtTime(
        micMuted ? 0 : micGain,
        ctx.currentTime,
        0.02,
      );
    }
  }, [micMuted, micGain]);

  useEffect(() => {
    if (ctxRef.current && fileGainRef.current) {
      fileGainRef.current.gain.setTargetAtTime(
        fileVolume,
        ctxRef.current.currentTime,
        0.02,
      );
    }
  }, [fileVolume]);

  useEffect(() => {
    const ctx = ctxRef.current;
    if (!ctx) return;
    lowRef.current?.gain.setTargetAtTime(eqLow, ctx.currentTime, 0.02);
    midRef.current?.gain.setTargetAtTime(eqMid, ctx.currentTime, 0.02);
    highRef.current?.gain.setTargetAtTime(eqHigh, ctx.currentTime, 0.02);
  }, [eqLow, eqMid, eqHigh]);

  useEffect(() => {
    if (audioElRef.current) audioElRef.current.playbackRate = speed;
  }, [speed]);

  useEffect(() => {
    if (audioElRef.current) audioElRef.current.loop = loop;
  }, [loop]);

  useEffect(() => {
    if (ctxRef.current && monitorGainRef.current) {
      monitorGainRef.current.gain.setTargetAtTime(
        monitor ? 1 : 0,
        ctxRef.current.currentTime,
        0.02,
      );
    }
  }, [monitor]);

  // Post-EQ VU meter
  useEffect(() => {
    const tick = () => {
      const analyser = analyserRef.current;
      if (analyser) {
        const data = new Float32Array(analyser.fftSize);
        analyser.getFloatTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
        const rms = Math.sqrt(sum / data.length);
        const db = 20 * Math.log10(Math.max(rms, 1e-6));
        setVu(Math.min(100, Math.max(0, ((db + 60) / 60) * 100)));
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    };
  }, []);

  const persistEq = useCallback(
    (values: { eqLow: number; eqMid: number; eqHigh: number }) => {
      if (eqSaveTimerRef.current) clearTimeout(eqSaveTimerRef.current);
      eqSaveTimerRef.current = setTimeout(() => {
        updateSettings({ code: broadcastRef.current.code, ...values }).catch(
          (error: Error) => onNotice(error.message, "error"),
        );
      }, 400);
    },
    [onNotice, updateSettings],
  );

  const handleEqChange = (
    key: "eqLow" | "eqMid" | "eqHigh",
    value: number,
  ) => {
    const next = { eqLow, eqMid, eqHigh, [key]: value };
    if (key === "eqLow") setEqLow(value);
    if (key === "eqMid") setEqMid(value);
    if (key === "eqHigh") setEqHigh(value);
    persistEq({ eqLow: next.eqLow, eqMid: next.eqMid, eqHigh: next.eqHigh });
  };

  const resetEq = () => {
    setEqLow(0);
    setEqMid(0);
    setEqHigh(0);
    persistEq({ eqLow: 0, eqMid: 0, eqHigh: 0 });
    onNotice("EQ reset to flat (0 dB)", "info");
  };

  const handleSpeedChange = (value: number) => {
    setSpeed(value);
    if (audioElRef.current) audioElRef.current.playbackRate = value;
    updateSettings({ code: broadcast.code, playbackSpeed: value }).catch(
      (error: Error) => onNotice(error.message, "error"),
    );
  };

  const handleQualityChange = async (quality: Quality) => {
    try {
      await updateSettings({ code: broadcast.code, quality });
      if (isLiveRef.current && roomRef.current) {
        await roomRef.current.localParticipant.republishAllTracks({
          audioPreset: { maxBitrate: QUALITY_PRESETS[quality].maxBitrate },
        });
      }
      onNotice(`Stream quality set to ${QUALITY_PRESETS[quality].label}`, "success");
    } catch (error) {
      onNotice((error as Error).message, "error");
    }
  };

  const refreshDevices = useCallback(() => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => setMicDevices(devices.filter((d) => d.kind === "audioinput")))
      .catch(() => undefined);
  }, []);

  // Notice USB sound cards, audio interfaces, and AUX adapters as soon as they are plugged in.
  useEffect(() => {
    refreshDevices();
    const mediaDevices = navigator.mediaDevices;
    if (!mediaDevices?.addEventListener) return;
    mediaDevices.addEventListener("devicechange", refreshDevices);
    return () => {
      mediaDevices.removeEventListener("devicechange", refreshDevices);
    };
  }, [refreshDevices]);

  const initMic = useCallback(
    async (deviceId?: string) => {
      if (!navigator.mediaDevices?.getUserMedia) {
        onNotice("Audio input capture is not supported in this browser", "error");
        return;
      }
      try {
        const ctx = ensureGraph();
        if (ctx.state === "suspended") await ctx.resume();

        const constraint: MediaTrackConstraints = {
          ...INPUT_CONSTRAINTS[inputModeRef.current],
          ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        };

        const stream = await navigator.mediaDevices.getUserMedia({ audio: constraint });
        // Swap the source in place: streamDest (LiveKit + MediaRecorder) stays intact.
        micSourceRef.current?.disconnect();
        micStreamRef.current?.getTracks().forEach((track) => track.stop());

        const source = ctx.createMediaStreamSource(stream);
        source.connect(highPassRef.current!);
        micStreamRef.current = stream;
        micSourceRef.current = source;
        setMicReady(true);

        const actualId = stream.getAudioTracks()[0]?.getSettings().deviceId;
        if (actualId) setSelectedMic(actualId);

        refreshDevices();
        const label =
          inputModeRef.current === "line"
            ? "Line-In / Sound Card / AUX connected (raw audio)"
            : "Voice microphone connected";
        onNotice(label, "success");
      } catch (error) {
        onNotice(`Audio input error: ${(error as Error).message}`, "error");
      }
    },
    [ensureGraph, onNotice, refreshDevices],
  );

  const handleInputModeChange = (next: InputSourceMode) => {
    if (isLive || starting || next === inputMode) return;
    inputModeRef.current = next;
    setInputMode(next);
    if (micReady) {
      // Re-acquire with the new constraints before going live; old track stays active until the new one succeeds.
      void initMic(selectedMic);
    }
  };

  const releaseMic = useCallback(() => {
    micSourceRef.current?.disconnect();
    micSourceRef.current = null;
    micStreamRef.current?.getTracks().forEach((track) => track.stop());
    micStreamRef.current = null;
    setMicReady(false);
  }, []);

  const stopSystemAudio = useCallback(() => {
    systemAudioSourceRef.current?.disconnect();
    systemAudioSourceRef.current = null;
    systemAudioStreamRef.current?.getTracks().forEach(track => track.stop());
    systemAudioStreamRef.current = null;
    setSystemAudioEnabled(false);
  }, []);

  const toggleSystemAudio = async () => {
    if (systemAudioEnabled) { stopSystemAudio(); return; }
    if (!navigator.mediaDevices?.getDisplayMedia) {
      onNotice("Tab or desktop audio capture is not supported in this browser", "error");
      return;
    }
    try {
      const ctx = ensureGraph();
      if (ctx.state === "suspended") await ctx.resume();
      const captured = await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });
      const audioTracks = captured.getAudioTracks();
      captured.getVideoTracks().forEach(track => track.stop());
      if (audioTracks.length === 0) {
        captured.getTracks().forEach(track => track.stop());
        throw new Error("Select a tab or desktop source with audio sharing enabled");
      }
      const audioOnly = new MediaStream(audioTracks);
      const source = ctx.createMediaStreamSource(audioOnly);
      source.connect(compressorRef.current!);
      systemAudioStreamRef.current = audioOnly;
      systemAudioSourceRef.current = source;
      audioTracks[0].onended = stopSystemAudio;
      setSystemAudioEnabled(true);
      onNotice("Tab / desktop audio is mixed into the processed LiveKit stream", "success");
    } catch (error) {
      onNotice(`System audio capture failed: ${(error as Error).message}`, "error");
    }
  };

  const clearFile = useCallback(() => {
    const audio = audioElRef.current;
    if (audio) {
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    if (fileUrlRef.current) {
      URL.revokeObjectURL(fileUrlRef.current);
      fileUrlRef.current = null;
    }
    setFileName("");
    setFileDuration(0);
    setFileCurrentTime(0);
    setFileEnded(false);
    setIsPlaying(false);
  }, []);

  const handleFileSelected = (file: File) => {
    if (
      !/\.(mp3|wav|m4a|ogg|aac)$/i.test(file.name) &&
      !file.type.startsWith("audio/")
    ) {
      onNotice("Please choose an audio file (.mp3, .wav, .m4a, .ogg, .aac)", "error");
      return;
    }
    const ctx = ensureGraph();
    if (ctx.state === "suspended") void ctx.resume();
    audioElRef.current?.pause();
    if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
    const url = URL.createObjectURL(file);
    fileUrlRef.current = url;
    if (audioElRef.current) {
      audioElRef.current.src = url;
      audioElRef.current.load();
    }
    setFileName(file.name);
    setFileDuration(0);
    setFileCurrentTime(0);
    setFileEnded(false);
    setIsPlaying(false);
    onNotice(`Loaded ${file.name}`, "info");
  };

  const handleSeek = (nextTime: number) => {
    const audio = audioElRef.current;
    if (!audio || !fileUrlRef.current) return;
    audio.currentTime = nextTime;
    setFileCurrentTime(nextTime);
    setFileEnded(false);
  };

  const togglePlay = async () => {
    const ctx = ensureGraph();
    if (ctx.state === "suspended") await ctx.resume();
    const audio = audioElRef.current;
    if (!audio || !fileUrlRef.current) {
      onNotice("Import an audio file first", "error");
      return;
    }
    if (audio.paused) {
      try {
        await audio.play();
      } catch (error) {
        onNotice(`Playback error: ${(error as Error).message}`, "error");
      }
    } else {
      audio.pause();
    }
  };

  const requestWakeLock = useCallback(async () => {
    if (!("wakeLock" in navigator)) return;
    try {
      wakeLockRef.current = await navigator.wakeLock.request("screen");
    } catch {
      // Wake Lock is best-effort (may be denied by battery saver).
    }
  }, []);

  const releaseWakeLock = useCallback(() => {
    wakeLockRef.current?.release().catch(() => undefined);
    wakeLockRef.current = null;
  }, []);

  useEffect(() => {
    if (!isLive) return;
    const onVisibility = () => {
      if (document.visibilityState === "visible") void requestWakeLock();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [isLive, requestWakeLock]);

  const uploadReplay = useCallback(
    async (blob: Blob, broadcastId: Doc<"broadcasts">["_id"]) => {
      pendingReplayRef.current = { blob, broadcastId };
      setReplayUpload({ status: "uploading", message: "" });
      try {
        const uploadUrl = await generateUploadUrl();
        const uploadRes = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": blob.type || "audio/webm" },
          body: blob,
        });
        if (!uploadRes.ok) {
          throw new Error(`Convex storage returned ${uploadRes.status}`);
        }
        const { storageId } = (await uploadRes.json()) as { storageId?: string };
        if (!storageId) throw new Error("Missing storage ID");

        await saveRecording({
          broadcastId,
          storageId: storageId as Id<"_storage">,
        });
        setReplayUpload({ status: "ready", message: "" });
        onNotice("Replay ready for 21 days", "success");
      } catch (error) {
        const message = (error as Error).message || "Unknown upload error";
        setReplayUpload({ status: "error", message });
        onNotice(
          `Replay upload failed: ${message}. Keep this tab open and click Retry.`,
          "error",
        );
      }
    },
    [generateUploadUrl, onNotice, saveRecording],
  );

  const stopRecorder = useCallback(async (): Promise<Blob | null> => {
    const recorder = recorderRef.current;
    if (!recorder || recorder.state === "inactive") return null;
    await new Promise<void>((resolve) => {
      recorder.addEventListener("stop", () => resolve(), { once: true });
      recorder.stop();
    });
    const blob = new Blob(chunksRef.current, {
      type: recorder.mimeType || "audio/webm",
    });
    chunksRef.current = [];
    recorderRef.current = null;
    if (blob.size === 0) return null;

    // Automatic local backup download.
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `webradio-${broadcastRef.current.code}-${Date.now()}.webm`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return blob;
  }, []);

  const goLive = async () => {
    if (starting || isLive) return;
    if (broadcastRef.current.status !== "scheduled" && broadcastRef.current.status !== "live") {
      onNotice("Only scheduled or newly live broadcasts can start streaming", "error");
      return;
    }
    setStarting(true);
    try {
      const ctx = ensureGraph();
      if (ctx.state === "suspended") await ctx.resume();
      if (!streamDestRef.current?.stream.getAudioTracks().length) {
        throw new Error("Audio mixer is not ready");
      }

      if (!authToken) {
        throw new Error("Your session expired. Please sign in again.");
      }

      const authRes = await fetch("/api/livekit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          room: broadcast.liveRoomName ?? broadcast.code,
          role: "admin",
          identity: `admin-${broadcast.liveRoomName ?? broadcast.code}`,
        }),
      });
      const authData = await authRes.json();
      if (!authRes.ok) throw new Error(authData.error || "Token request failed");

      const room = new Room();
      roomRef.current = room;
      await room.connect(authData.url, authData.token);

      const [mixedTrack] = streamDestRef.current.stream.getAudioTracks();
      await room.localParticipant.publishTrack(mixedTrack, {
        source: Track.Source.Microphone,
        name: "Broadcast Mix",
        audioPreset: {
          maxBitrate: QUALITY_PRESETS[broadcast.quality].maxBitrate,
        },
      });

      await updateStatus({ code: broadcast.code, status: "live" });
      await requestWakeLock();

      // 60-second chunked auto-recording of the post-EQ mixed stream
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "";
      const recorder = new MediaRecorder(
        streamDestRef.current.stream,
        mimeType ? { mimeType } : undefined,
      );
      chunksRef.current = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.start(60_000);
      recorderRef.current = recorder;

      setIsLive(true);
      onLiveChanged(broadcast.code);
      onNotice("You are LIVE — audio is streaming and recording", "success");
    } catch (error) {
      await roomRef.current?.disconnect().catch(() => undefined);
      roomRef.current = null;
      onNotice(`Go Live failed: ${(error as Error).message}`, "error");
    } finally {
      setStarting(false);
    }
  };

  const stopBroadcast = async () => {
    try {
      const blob = await stopRecorder();
      await roomRef.current?.disconnect().catch(() => undefined);
      roomRef.current = null;
      if (broadcastRef.current.status === "live") {
        await updateStatus({ code: broadcastRef.current.code, status: "ended" });
      }
      releaseWakeLock();
      releaseMic();
      stopSystemAudio();
      audioElRef.current?.pause();
      setIsLive(false);
      onLiveChanged(null);

      if (blob) {
        await uploadReplay(blob, broadcastRef.current._id);
        onNotice(
          "Broadcast stopped — local .webm backup downloaded and replay upload started",
          "success",
        );
      } else {
        onNotice("Broadcast stopped — no recording data to upload", "info");
      }
    } catch (error) {
      onNotice(`Stop failed: ${(error as Error).message}`, "error");
    }
  };

  // Tear down on unmount only (switching broadcasts is blocked while live).
  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (eqSaveTimerRef.current) clearTimeout(eqSaveTimerRef.current);
      if (recorderRef.current && recorderRef.current.state !== "inactive") {
        recorderRef.current.stop();
      }
      void roomRef.current?.disconnect().catch(() => undefined);
      wakeLockRef.current?.release().catch(() => undefined);
      micSourceRef.current?.disconnect();
      fileSourceRef.current?.disconnect();
      micStreamRef.current?.getTracks().forEach((track) => track.stop());
      systemAudioSourceRef.current?.disconnect();
      systemAudioStreamRef.current?.getTracks().forEach(track => track.stop());
      if (fileUrlRef.current) URL.revokeObjectURL(fileUrlRef.current);
      void ctxRef.current?.close().catch(() => undefined);
    };
  }, []);

  const canGoLive =
    (broadcast.status === "scheduled" || broadcast.status === "live") && !starting;

  const goLiveRef = useRef(goLive);
  const stopBroadcastRef = useRef(stopBroadcast);
  goLiveRef.current = goLive;
  stopBroadcastRef.current = stopBroadcast;

  useImperativeHandle(
    ref,
    () => ({
      startLive: () => goLiveRef.current(),
      stopLive: () => stopBroadcastRef.current(),
    }),
    [],
  );
  const uploadState =
    replayUpload.status === "uploading" || replayUpload.status === "error"
      ? replayUpload.status
      : broadcast.recordingUrl || replayUpload.status === "ready"
        ? "ready"
        : "idle";

  return (
    <div className="space-y-6 rounded-2xl border border-[#242A27] bg-[#121514] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7F8B86]">
            Live Audio Studio
          </p>
          <h2 className="mt-1 text-xl font-semibold text-white">Mixer &amp; Tweaking</h2>
        </div>
        {isLive ? (
          <span className="inline-flex items-center gap-2 rounded-full border border-red-500/40 bg-red-500/10 px-3 py-1 text-xs font-bold tracking-wider text-red-400">
            <span className="h-2 w-2 animate-pulse rounded-full bg-red-500" /> ON AIR
          </span>
        ) : (
          <span className="rounded-full border border-[#2A302D] bg-[#191D1B] px-3 py-1 text-xs font-medium text-[#9BA5A0]">
            STANDBY
          </span>
        )}
      </div>

      {/* Broadcast Source Mode Selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#242A27] bg-[#161A18] p-3.5">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9BA5A0]">
            Broadcast Source
          </p>
          <p className="text-[11px] text-[#7F8B86]">
            Stream from your microphone/mixer or premiere a local audio file live.
          </p>
        </div>
        <div className="flex rounded-lg border border-[#2A302D] bg-[#0D0F0E] p-1">
          {(
            [
              { id: "mic", label: "Live Mic", icon: Mic },
              { id: "premiere", label: "Premiere Audio File", icon: Music },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setSourceMode(id);
                if (id === "premiere") {
                  setMicMuted(true);
                } else {
                  setMicMuted(false);
                }
              }}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                sourceMode === id
                  ? "bg-[#0A08AB] text-white shadow-[0_0_16px_rgba(10,8,171,0.35)]"
                  : "text-[#9BA5A0] hover:text-white"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Source inputs */}
      <div className={`grid gap-5 ${sourceMode === "mic" ? "md:grid-cols-2" : ""}`}>
        {sourceMode === "mic" && (
          <div className="rounded-xl border border-[#242A27] bg-[#161A18] p-4">
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <Mic className="h-4 w-4 text-[#5B5BFF]" /> Audio Input
            <span className="text-xs font-normal text-[#7F8B86]">
              (sound card, USB interface, mixer, AUX)
            </span>
          </div>
          <div className="flex flex-wrap items-start gap-3">
            <div className="min-w-[150px] flex-1">
              <label className={LABEL_CLASS} htmlFor="mic-select">
                Input device
              </label>
              <select
                id="mic-select"
                className={INPUT_CLASS}
                value={selectedMic}
                onChange={(e) => {
                  setSelectedMic(e.target.value);
                  void initMic(e.target.value);
                }}
              >
                <option value="">Default audio input</option>
                {micDevices.map((device, index) => (
                  <option key={device.deviceId || index} value={device.deviceId}>
                    {device.label || `Audio input ${index + 1}`}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <span className={LABEL_CLASS}>Input Source Mode</span>
              <div className="flex rounded-lg border border-[#2A302D] bg-[#121514] p-0.5">
                {(["line", "mic"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={isLive || starting}
                    onClick={() => handleInputModeChange(mode)}
                    className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      inputMode === mode
                        ? "bg-[#0A08AB] text-white"
                        : "text-[#9BA5A0] hover:text-white"
                    }`}
                  >
                    {mode === "line" ? "Line-In / AUX" : "Mic / Voice"}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[#7F8B86]">
            {inputMode === "line"
              ? "Line-In / Sound Card / AUX: stereo, raw signal with echo cancellation, noise suppression, and auto-gain off so music and mixer feeds stay clean."
              : "Mic / Voice: echo cancellation, noise suppression, and auto-gain on for laptop or vocal mics."}
            {isLive && " Mode switching is locked while live so the stream never glitches mid-broadcast."}
          </p>
          <div className="mt-3 flex items-center gap-3">
            <button
              type="button"
              onClick={() => (micReady ? releaseMic() : void initMic(selectedMic))}
              className={SECONDARY_BUTTON}
            >
              {micReady ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
              {micReady ? "Release" : "Enable Input"}
            </button>
            <button
              type="button"
              onClick={() => setMicMuted((m) => !m)}
              disabled={!micReady}
              className={SECONDARY_BUTTON}
            >
              {micMuted ? "Unmute" : "Mute"}
            </button>
          </div>
          <div className="mt-4">
            <div className="flex justify-between text-xs text-[#9BA5A0]">
              <span>Input Gain</span>
              <span className="font-mono text-white">{micGain.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={0}
              max={2}
              step={0.05}
              value={micGain}
              onChange={(e) => setMicGain(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#3B3BF5]"
            />
          </div>
          <div data-tour="system-audio" className="mt-4 rounded-lg border border-[#2A302D] bg-[#121514] p-3">
            <button type="button" onClick={() => void toggleSystemAudio()} className={SECONDARY_BUTTON + " w-full justify-center"}>
              <Radio className="h-4 w-4" /> {systemAudioEnabled ? "Stop Tab / Desktop Audio" : "Share System / Tab Audio (Spotify, etc.)"}
            </button>
            <p className="mt-2 text-[11px] leading-relaxed text-[#7F8B86]">Choose a browser tab or desktop source and enable its audio checkbox. Only audio enters the processed LiveKit mix; captured video is discarded.</p>
          </div>
        </div>
        )}

        <div className="rounded-xl border border-[#242A27] bg-[#161A18] p-4">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Music className="h-4 w-4 text-[#5B5BFF]" />
              {sourceMode === "premiere" ? "Premiere Audio File" : "Imported Audio"}
            </div>
            {fileName && (
              <div className="flex items-center gap-2">
                {fileDuration > 0 && (
                  <span className="font-mono text-xs text-[#9BA5A0]">
                    {formatClock(fileDuration)}
                  </span>
                )}
                <button
                  type="button"
                  onClick={clearFile}
                  className="inline-flex items-center gap-1 rounded-md border border-[#2A302D] bg-[#121514] px-2 py-1 text-[11px] font-medium text-[#A6AFAB] transition hover:border-red-500/40 hover:text-red-300"
                >
                  <X className="h-3 w-3" /> Clear
                </button>
              </div>
            )}
          </div>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#333B37] bg-[#121514] px-3 py-3 text-sm text-[#B6C0BC] transition hover:border-[#3B3BF5] hover:text-white">
            <Upload className="h-4 w-4 shrink-0" />
            <span className="truncate">
              {fileName ? `Replace: ${fileName}` : "Choose audio file (.mp3, .wav, .m4a, .ogg, .aac)"}
            </span>
            <input
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleFileSelected(file);
                e.target.value = "";
              }}
            />
          </label>

          {/* Seek / progress scrubber */}
          {fileName && (
            <div className="mt-3 space-y-1.5">
              <input
                type="range"
                min={0}
                max={fileDuration > 0 ? fileDuration : 100}
                step={0.1}
                value={Math.min(fileCurrentTime, fileDuration || 0)}
                disabled={fileDuration <= 0}
                onChange={(e) => handleSeek(Number(e.target.value))}
                aria-label="Audio playback progress"
                className="w-full accent-[#3B3BF5] disabled:opacity-40"
              />
              <div className="flex justify-between font-mono text-[11px] text-[#7F8B86]">
                <span>{formatClock(fileCurrentTime)}</span>
                <span>{formatClock(fileDuration)}</span>
              </div>
            </div>
          )}

          {fileEnded && (
            <p className="mt-3 rounded-lg border border-[#0A08AB]/50 bg-[#0A08AB]/15 px-3 py-2 text-xs text-[#D6D6FF]">
              {isLive
                ? "Audio finished — click End Broadcast to save replay, or load another track."
                : "Audio finished — press Play to preview again or load another track."}
            </p>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void togglePlay()} className={SECONDARY_BUTTON}>
              {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
              {isPlaying ? "Pause" : "Play"}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !loop;
                setLoop(next);
                updateSettings({ code: broadcast.code, loop: next }).catch((error: Error) => onNotice(error.message, "error"));
              }}
              className={SECONDARY_BUTTON}
              aria-pressed={loop}
            >
              <Repeat className={`h-4 w-4 ${loop ? "text-[#6E6EFF]" : ""}`} />
              Loop {loop ? "On" : "Off"}
            </button>
            {!(isLive && (broadcast.broadcastMode ?? "live") === "live" && sourceMode === "mic") && (
              <label data-tour="playback-speed" className={LABEL_CLASS + " mb-0 ml-auto flex items-center gap-2"}>
                Speed
                <select
                  className="rounded-lg border border-[#2A302D] bg-[#121514] px-2 py-1.5 text-sm text-white outline-none focus:border-[#3B3BF5]"
                  value={speed}
                  onChange={(e) => handleSpeedChange(Number(e.target.value))}
                >
                  {PLAYBACK_SPEEDS.map((s) => (
                    <option key={s} value={s}>
                      {s}x
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <div className="mt-4">
            <div className="flex justify-between text-xs text-[#9BA5A0]">
              <span>File Volume</span>
              <span className="font-mono text-white">{Math.round(fileVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.05}
              value={fileVolume}
              onChange={(e) => setFileVolume(Number(e.target.value))}
              className="mt-1.5 w-full accent-[#3B3BF5]"
            />
          </div>
        </div>
      </div>

      {/* Post-EQ VU meter */}
      <div data-tour="audio-processing" className="rounded-xl border border-[#242A27] bg-[#161A18] p-4">
        <div className="mb-2 flex items-center justify-between text-xs text-[#9BA5A0]">
          <span className="flex items-center gap-2 font-medium uppercase tracking-wider">
            <Volume2 className="h-4 w-4 text-[#5B5BFF]" /> Post-EQ Output Level
          </span>
          <span className="font-mono text-white">{(vu * 0.6 - 60).toFixed(1)} dB</span>
        </div>
        <div role="meter" aria-label="Live audio level" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(vu)} className="h-4 w-full overflow-hidden rounded-full bg-[#0D0F0E]">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-yellow-400 to-red-500 transition-[width] duration-75"
            style={{ width: `${vu}%` }}
          />
        </div>
        <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-[#9BA5A0]">
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={noiseReduction} onChange={e => setNoiseReduction(e.target.checked)} className="accent-[#3B3BF5]" /> High-pass noise reduction</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={compression} onChange={e => setCompression(e.target.checked)} className="accent-[#3B3BF5]" /> Compressor</label>
          <label className="inline-flex items-center gap-1.5"><input type="checkbox" checked={limiting} onChange={e => setLimiting(e.target.checked)} className="accent-[#3B3BF5]" /> Limiter</label>
        </div>
        <label className="mt-3 flex items-center gap-2 text-xs text-[#9BA5A0]">
          <input
            type="checkbox"
            checked={monitor}
            onChange={(e) => setMonitor(e.target.checked)}
            className="accent-[#3B3BF5]"
          />
          <Headphones className="h-3.5 w-3.5" /> Monitor Audio (hear locally — headphones recommended)
        </label>
      </div>

      {/* 3-Band EQ */}
      <div
        data-tour="eq-controls"
        className="rounded-xl border border-[#242A27] bg-[#161A18] p-4"
      >
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Sliders className="h-4 w-4 text-[#5B5BFF]" /> 3-Band Equalizer
            <span className="text-xs font-normal text-[#7F8B86]">
              Live on stream &amp; recording
            </span>
          </div>
          <button type="button" onClick={resetEq} className={SECONDARY_BUTTON}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset EQ
          </button>
        </div>
        <div className="grid gap-5 sm:grid-cols-3">
          {EQ_BANDS.map((band) => {
            const value =
              band.key === "eqLow" ? eqLow : band.key === "eqMid" ? eqMid : eqHigh;
            return (
              <div key={band.key}>
                <div className="flex justify-between text-xs">
                  <span className="font-semibold text-white">{band.label}</span>
                  <span className="font-mono text-[#A6AFAB]">{band.frequency}</span>
                </div>
                <input
                  type="range"
                  min={-12}
                  max={12}
                  step={0.5}
                  value={value}
                  onChange={(e) => handleEqChange(band.key, Number(e.target.value))}
                  className="mt-2 w-full accent-[#3B3BF5]"
                  aria-label={`${band.label} EQ gain`}
                />
                <div className="text-right font-mono text-xs text-white">
                  {value > 0 ? `+${value}` : value} dB
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Stream quality */}
      <div className="rounded-xl border border-[#242A27] bg-[#161A18] p-4">
        <div className="mb-3 text-sm font-semibold text-white">Stream Quality</div>
        <div className="grid gap-2 sm:grid-cols-3">
          {(Object.keys(QUALITY_PRESETS) as Quality[]).map((q) => {
            const preset = QUALITY_PRESETS[q];
            const active = broadcast.quality === q;
            return (
              <button
                key={q}
                type="button"
                onClick={() => void handleQualityChange(q)}
                className={`rounded-lg border px-3 py-2.5 text-left transition ${
                  active
                    ? "border-[#3B3BF5] bg-[#0A08AB]/25 text-white"
                    : "border-[#2A302D] bg-[#121514] text-[#A6AFAB] hover:border-[#3B3BF5]/60"
                }`}
              >
                <div className="text-sm font-semibold">{preset.label}</div>
                <div className="text-xs">{preset.description}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Automatic replay upload status */}
      {uploadState !== "idle" && (
        <div
          className={`rounded-xl border p-4 text-sm ${
            uploadState === "ready"
              ? "border-[#0A08AB]/60 bg-[#0A08AB]/15 text-[#D6D6FF]"
              : uploadState === "uploading"
                ? "border-[#3B3BF5]/50 bg-[#0A08AB]/10 text-[#C6C6FF]"
                : "border-red-500/40 bg-red-500/10 text-red-300"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-semibold">
              {uploadState === "uploading" ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" /> Uploading replay…
                </>
              ) : uploadState === "ready" ? (
                <>
                  <CheckCircle2 className="h-4 w-4" /> Replay ready for 21 days
                </>
              ) : (
                <>
                  <Upload className="h-4 w-4" /> Replay upload failed
                </>
              )}
            </div>
            {uploadState === "error" && (
              <button
                type="button"
                onClick={() => {
                  const pending = pendingReplayRef.current;
                  if (pending) void uploadReplay(pending.blob, pending.broadcastId);
                }}
                className={SECONDARY_BUTTON}
              >
                <RotateCcw className="h-3.5 w-3.5" /> Retry upload
              </button>
            )}
          </div>
          {uploadState === "uploading" && (
            <p className="mt-1.5 text-xs text-[#C6C6FF]">
              <strong>Do not close this tab</strong> until &ldquo;Replay ready for 21 days&rdquo; appears.
            </p>
          )}
          {uploadState === "error" && (
            <p className="mt-1.5 text-xs">
              {replayUpload.message}. <strong>Keep this tab open</strong> and retry — the local
              .webm backup is already on your device.
            </p>
          )}
        </div>
      )}

      {/* Go Live / Stop */}
      <div className="flex flex-wrap items-center gap-3 border-t border-[#242A27] pt-5">
        {isLive ? (
          <button
            type="button"
            onClick={() => void stopBroadcast()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-500"
          >
            <Power className="h-4 w-4" /> End Broadcast
          </button>
        ) : (
          <button
            type="button"
            onClick={() => void goLive()}
            disabled={!canGoLive}
            className={PRIMARY_BUTTON + " px-5 py-3"}
          >
            {starting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Radio className="h-4 w-4" />
            )}
            {starting ? "Connecting…" : "Go Live"}
          </button>
        )}
        <p className="text-xs text-[#7F8B86]">
          {broadcast.status === "scheduled" || broadcast.status === "live"
            ? "Recording starts automatically in 60-second chunks. On stop, a local .webm backup downloads and the replay uploads to Convex storage — keep this tab open until “Replay ready for 21 days” appears."
            : "Use Go Live Now above, or select a scheduled broadcast to start streaming."}
        </p>
      </div>
    </div>
  );
});

export default AudioStudio;
