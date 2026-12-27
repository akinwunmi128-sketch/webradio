"use client";

import { useState, type ChangeEvent } from "react";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowDown,
  ArrowUp,
  Disc3,
  Loader2,
  Shuffle,
  Trash2,
  Upload,
  Clock3,
  FolderPlus,
  Radio,
} from "lucide-react";
import { api } from "@/convex/_generated/api";
import type { Doc, Id } from "@/convex/_generated/dataModel";
import { SECONDARY_BUTTON } from "@/lib/admin-constants";

type NoticeKind = "error" | "success" | "info";

type Props = {
  broadcast: Doc<"broadcasts">;
  onNotice: (message: string, kind?: NoticeKind) => void;
};

const MAX_FILE_BYTES = 512 * 1024 * 1024;

function uploadWithProgress(
  uploadUrl: string,
  file: File,
  onProgress: (percent: number) => void,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadUrl);
    xhr.setRequestHeader("Content-Type", file.type || "audio/mpeg");
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    xhr.onload = () => {
      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(`Upload failed (${xhr.status})`));
        return;
      }
      try {
        const data = JSON.parse(xhr.responseText) as { storageId?: string };
        if (!data.storageId) throw new Error("Missing storage ID");
        resolve(data.storageId);
      } catch {
        reject(new Error("Invalid upload response"));
      }
    };
    xhr.onerror = () => reject(new Error("Network error during upload"));
    xhr.send(file);
  });
}

export default function OffAirPlaylist({ broadcast, onNotice }: Props) {
  const uploadedPlaylists = useQuery(api.storage.listPlaylists, {});
  const createPlaylist = useMutation(api.storage.createPlaylist);
  const addPlaylistTrack = useMutation(api.storage.addPlaylistTrack);
  const updatePlaylistPlayback = useMutation(api.storage.updatePlaylistPlayback);
  const setOffAirFallback = useMutation(api.storage.setOffAirFallback);
  const playlist = useQuery(api.storage.getFallbackPlaylist, {
    code: broadcast.code,
  });
  const generateUploadUrl = useMutation(api.storage.generateUploadUrl);
  const addFallbackTrack = useMutation(api.storage.addFallbackTrack);
  const removeFallbackTrack = useMutation(api.storage.removeFallbackTrack);
  const reorderFallbackPlaylist = useMutation(api.storage.reorderFallbackPlaylist);
  const toggleFallbackAudio = useMutation(api.broadcasts.toggleFallbackAudio);
  const toggleFallbackShuffle = useMutation(api.broadcasts.toggleFallbackShuffle);

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [uploadTotal, setUploadTotal] = useState(0);
  const [uploadedCount, setUploadedCount] = useState(0);
  const [uploadLabel, setUploadLabel] = useState("");
  const [reordering, setReordering] = useState(false);
  const [playlistName, setPlaylistName] = useState("Overnight playlist");
  const [playlistId, setPlaylistId] = useState<Id<"playlists"> | null>(null);
  const [scheduledLocal, setScheduledLocal] = useState(() => new Date(Date.now() + 60 * 60_000).toISOString().slice(0, 16));
  const selectedPlaylist = uploadedPlaylists?.find(item => item._id === playlistId);

  const getDurationMs = (file: File) => new Promise<number>((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (duration: number) => {
      URL.revokeObjectURL(url);
      audio.removeAttribute("src");
      resolve(Number.isFinite(duration) ? Math.max(1000, Math.round(duration * 1000)) : 1000);
    };
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(1);
    audio.src = url;
  });

  const uploadPlaylistFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []).filter(file => file.type.startsWith("audio/") || /\.(mp3|wav|m4a|ogg|aac|flac)$/i.test(file.name));
    event.target.value = "";
    if (!files.length) return;
    setUploadTotal(files.length);
    setUploadedCount(0);
    setUploading(true);
    try {
      const id = playlistId ?? await createPlaylist({ code: broadcast.code, name: playlistName });
      setPlaylistId(id);
      let completed = 0;
      for (const file of files) {
        if (file.size > MAX_FILE_BYTES) { onNotice(`${file.name} exceeds the 512 MB per-track limit`, "error"); continue; }
        setUploadLabel(file.webkitRelativePath || file.name);
        setProgress(0);
        const uploadUrl = await generateUploadUrl();
        const storageId = await uploadWithProgress(uploadUrl, file, setProgress);
        await addPlaylistTrack({ playlistId: id, storageId: storageId as Id<"_storage">, name: file.webkitRelativePath || file.name.replace(/\.[^.]+$/, ""), durationMs: await getDurationMs(file) });
        completed += 1;
        setUploadedCount(completed);
      }
      onNotice(`${files.length} audio file${files.length === 1 ? "" : "s"} added to ${playlistName}`, "success");
    } catch (error) { onNotice(`Playlist upload failed: ${(error as Error).message}`, "error"); }
    finally { setUploading(false); setUploadLabel(""); setProgress(0); }
  };

  const setFallbackPlaylist = async (storageId?: string) => {
    if (!playlistId) return;
    try {
      await setOffAirFallback({ code: broadcast.code, playlistId: storageId ? undefined : playlistId, storageId: storageId as Id<"_storage"> | undefined });
      onNotice(storageId ? "Single track selected as Off-Air Fallback" : "Playlist selected as Off-Air Fallback", "success");
    } catch (error) { onNotice((error as Error).message, "error"); }
  };

  const startPlaylist = async (scheduled = false) => {
    if (!playlistId) return;
    try {
      await updatePlaylistPlayback({ playlistId, loop: selectedPlaylist?.loop ?? true, shuffle: selectedPlaylist?.shuffle ?? false, ...(scheduled ? { scheduledFor: new Date(scheduledLocal).getTime() } : { start: true }) });
      await setOffAirFallback({ code: broadcast.code, playlistId });
      onNotice(scheduled ? "Playlist scheduled" : "Playlist started; listeners sync to the server clock", "success");
    } catch (error) { onNotice((error as Error).message, "error"); }
  };

  const tracks = playlist?.tracks ?? [];
  const enabled = playlist?.enabled ?? false;
  const shuffle = playlist?.shuffle ?? false;

  const handleFiles = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) return;

    setUploadTotal(files.length);
    setUploadedCount(0);
    setUploading(true);
    let uploaded = 0;
    try {
      for (const file of files) {
        if (file.size > MAX_FILE_BYTES) {
          onNotice(`${file.name} exceeds the 50 MB per-track limit`, "error");
          continue;
        }
        setUploadLabel(file.name);
        setProgress(0);
        const uploadUrl = await generateUploadUrl();
        const storageId = await uploadWithProgress(uploadUrl, file, setProgress);
        await addFallbackTrack({
          code: broadcast.code,
          storageId: storageId as Id<"_storage">,
          name: file.name.replace(/\.[^.]+$/, ""),
        });
        uploaded += 1;
        setUploadedCount(uploaded);
      }
      if (uploaded > 0) {
        onNotice(`${uploaded} off-air track${uploaded > 1 ? "s" : ""} uploaded`, "success");
      }
    } catch (error) {
      onNotice(`Track upload failed: ${(error as Error).message}`, "error");
    } finally {
      setUploading(false);
      setUploadLabel("");
      setProgress(0);
    }
  };

  const moveTrack = async (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= tracks.length || reordering) return;
    const ids = tracks.map((t) => t.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setReordering(true);
    try {
      await reorderFallbackPlaylist({
        code: broadcast.code,
        orderedStorageIds: ids as Id<"_storage">[],
      });
    } catch (error) {
      onNotice((error as Error).message, "error");
    } finally {
      setReordering(false);
    }
  };

  const removeTrack = async (trackId: string) => {
    try {
      await removeFallbackTrack({
        code: broadcast.code,
        storageId: trackId as Id<"_storage">,
      });
      onNotice("Track removed", "info");
    } catch (error) {
      onNotice((error as Error).message, "error");
    }
  };

  return (
    <section
      data-tour="off-air-playlist"
      className="rounded-2xl border border-[#242A27] bg-[#121514] p-5 sm:p-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7F8B86]">
            Continuous Listener Radio
          </p>
          <h2 className="mt-1 flex items-center gap-2 text-xl font-semibold text-white">
            <Disc3 className="h-5 w-5 text-[#5B5BFF]" /> Off-Air Radio Playlist
          </h2>
          <p className="mt-1.5 text-xs text-[#9BA5A0]">
            Tracks play automatically in a continuous loop for listeners whenever you are not live.
          </p>
        </div>
        <span className="rounded-full border border-[#2A302D] bg-[#161A18] px-3 py-1 text-xs text-[#9BA5A0]">
          {tracks.length} track{tracks.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Master toggles */}
      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() =>
            toggleFallbackAudio({ code: broadcast.code, enabled: !enabled }).catch(
              (error: Error) => onNotice(error.message, "error"),
            )
          }
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
            enabled
              ? "border-[#3B3BF5] bg-[#0A08AB]/25 text-white"
              : "border-[#2A302D] bg-[#161A18] text-[#A6AFAB] hover:border-[#3B3BF5]/60"
          }`}
        >
          <span>
            <span className="block text-sm font-semibold">Enable Off-Air Radio</span>
            <span className="text-[11px] text-[#9BA5A0]">
              {enabled ? "Playing while off-air" : "Paused"}
            </span>
          </span>
          <span
            className={`relative h-5 w-9 shrink-0 rounded-full transition ${
              enabled ? "bg-[#0A08AB]" : "bg-[#2A302D]"
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                enabled ? "left-[18px]" : "left-0.5"
              }`}
            />
          </span>
        </button>

        <button
          type="button"
          onClick={() =>
            toggleFallbackShuffle({ code: broadcast.code, shuffle: !shuffle }).catch(
              (error: Error) => onNotice(error.message, "error"),
            )
          }
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-left transition ${
            shuffle
              ? "border-[#3B3BF5] bg-[#0A08AB]/25 text-white"
              : "border-[#2A302D] bg-[#161A18] text-[#A6AFAB] hover:border-[#3B3BF5]/60"
          }`}
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Shuffle className="h-4 w-4 text-[#6E6EFF]" /> Shuffle
          </span>
          <span
            className={`relative h-5 w-9 shrink-0 rounded-full transition ${
              shuffle ? "bg-[#0A08AB]" : "bg-[#2A302D]"
            }`}
          >
            <span
              className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-all ${
                shuffle ? "left-[18px]" : "left-0.5"
              }`}
            />
          </span>
        </button>
      </div>

      {/* Multi-file upload */}
      <label className="mt-4 flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-[#333B37] bg-[#0D0F0E] px-4 py-4 text-sm font-medium text-[#C2CBC7] transition hover:border-[#3B3BF5] hover:text-white">
        {uploading ? (
          <Loader2 className="h-4 w-4 animate-spin text-[#6E6EFF]" />
        ) : (
          <Upload className="h-4 w-4 text-[#6E6EFF]" />
        )}
        <span>
          {uploading
            ? `Uploading ${uploadLabel}… ${progress}%`
            : "Upload off-air tracks (multiple files allowed)"}
        </span>
        <input
          type="file"
          multiple
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac"
          disabled={uploading}
          className="hidden"
          onChange={(event) => void handleFiles(event)}
        />
      </label>
      {uploading && (
        <div className="mt-2 space-y-1.5"><p className="text-[11px] text-[#A6AFAB]">{uploadedCount} of {uploadTotal} uploaded • {Math.max(0, uploadTotal - uploadedCount)} remaining · {uploadLabel} · {progress}%</p><div className="h-1.5 w-full overflow-hidden rounded-full bg-[#1B201E]"><div className="h-full rounded-full bg-gradient-to-r from-[#0A08AB] to-[#6E6EFF] transition-[width] duration-150" style={{ width: `${uploadTotal ? ((uploadedCount + progress / 100) / uploadTotal) * 100 : 0}%` }} /></div></div>
      )}

      <section data-tour="overnight-playlists" className="mt-5 space-y-3 rounded-xl border border-[#3B3BF5]/40 bg-[#0A08AB]/[0.06] p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-white"><FolderPlus className="h-4 w-4 text-[#6E6EFF]" /> Named Playlists &amp; Overnight Playback</div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
          <input value={playlistName} onChange={e => setPlaylistName(e.target.value)} maxLength={80} aria-label="Playlist name" placeholder="Playlist / folder name" className="rounded-lg border border-[#2A302D] bg-[#0D0F0E] px-3 py-2 text-sm text-white outline-none focus:border-[#3B3BF5]" />
          <select aria-label="Select playlist" value={playlistId ?? ""} onChange={e => setPlaylistId((e.target.value || null) as Id<"playlists"> | null)} className="rounded-lg border border-[#2A302D] bg-[#0D0F0E] px-3 py-2 text-sm text-white">
            <option value="">New playlist</option>
            {uploadedPlaylists?.map(item => <option key={item._id} value={item._id}>{item.name} · {item.tracks.length} tracks</option>)}
          </select>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#333B37] bg-[#0D0F0E] px-3 py-2.5 text-xs font-medium text-[#C2CBC7] hover:border-[#3B3BF5]"><Upload className="h-3.5 w-3.5" /> Add audio files
            <input type="file" multiple accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac" disabled={uploading} className="hidden" onChange={e => void uploadPlaylistFiles(e)} />
          </label>
          <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#333B37] bg-[#0D0F0E] px-3 py-2.5 text-xs font-medium text-[#C2CBC7] hover:border-[#3B3BF5]"><FolderPlus className="h-3.5 w-3.5" /> Add an audio folder
            <input type="file" multiple accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac" disabled={uploading} className="hidden" ref={el => el?.setAttribute("webkitdirectory", "")} onChange={e => void uploadPlaylistFiles(e)} />
          </label>
        </div>
        {uploading && <p className="text-xs text-[#A6AFAB]">Uploading {uploadLabel} · {progress}%</p>}
        {selectedPlaylist && <>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void startPlaylist()} className={SECONDARY_BUTTON}><Radio className="h-3.5 w-3.5" /> Start now</button>
            {playlist?.fallbackPlaylistId === selectedPlaylist._id && <span className="rounded-full border border-[#3B3BF5]/60 bg-[#0A08AB]/25 px-2.5 py-1 text-[10px] font-semibold text-white">Set for Off-Air / Fallback</span>}
            <button type="button" disabled={selectedPlaylist.tracks.length === 0} onClick={() => void setFallbackPlaylist()} className={SECONDARY_BUTTON + " disabled:opacity-40"}>{playlist?.fallbackPlaylistId === selectedPlaylist._id ? "Off-Air Fallback Active" : "Use whole folder as Off-Air Fallback"}</button>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A302D] px-2.5 py-2 text-xs text-[#C2CBC7]"><input type="checkbox" checked={selectedPlaylist.loop} onChange={e => void updatePlaylistPlayback({ playlistId: selectedPlaylist._id, loop: e.target.checked })} className="accent-[#3B3BF5]" /> Loop</label>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-[#2A302D] px-2.5 py-2 text-xs text-[#C2CBC7]"><input type="checkbox" checked={selectedPlaylist.shuffle} onChange={e => void updatePlaylistPlayback({ playlistId: selectedPlaylist._id, shuffle: e.target.checked })} className="accent-[#3B3BF5]" /> Shuffle</label>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs text-[#9BA5A0]">Start overnight at
              <input type="datetime-local" value={scheduledLocal} onChange={e => setScheduledLocal(e.target.value)} className="mt-1 block rounded-lg border border-[#2A302D] bg-[#0D0F0E] px-2 py-1.5 text-xs text-white" />
            </label>
            <button type="button" onClick={() => void startPlaylist(true)} className={SECONDARY_BUTTON}><Clock3 className="h-3.5 w-3.5" /> Schedule start</button>
            <span className="text-[11px] text-[#7F8B86]">{Math.round(selectedPlaylist.totalDurationMs / 60000)} min · server-clock synced</span>
          </div>
          {selectedPlaylist.tracks.map(track => {
            const activeFallback = playlist?.fallbackStorageId === track.id;
            return <div key={track.id} className="flex flex-wrap items-center gap-2 border-t border-[#242A27] pt-2 text-xs text-[#C2CBC7]"><span className="min-w-0 flex-1 truncate">{track.name}</span>{activeFallback && <span className="rounded-full border border-[#3B3BF5]/60 bg-[#0A08AB]/25 px-2 py-1 text-[10px] font-semibold text-white">Set for Off-Air / Fallback</span>}<span className="font-mono text-[#7F8B86]">{Math.round(track.durationMs / 1000)}s</span><button type="button" onClick={() => void setFallbackPlaylist(track.id)} className="rounded-md border border-[#2A302D] px-2 py-1 text-[10px] hover:border-[#3B3BF5]">{activeFallback ? "Off-Air Fallback Active" : "Use track as fallback"}</button></div>;
          })}
        </>}
      </section>

      {/* Playlist */}
      <div className="mt-5 space-y-2">
        {playlist === undefined ? (
          <p className="text-sm text-[#7F8B86]">Loading playlist…</p>
        ) : tracks.length === 0 ? (
          <p className="rounded-xl border border-[#242A27] bg-[#161A18] px-4 py-5 text-center text-sm text-[#7F8B86]">
            No tracks yet. Upload audio files above to keep your listeners company off-air.
          </p>
        ) : (
          tracks.map((track, index) => (
            <div
              key={track.id}
              className="flex items-center gap-3 rounded-xl border border-[#242A27] bg-[#161A18] px-3.5 py-2.5"
            >
              <span className="w-5 shrink-0 font-mono text-xs text-[#7F8B86]">
                {index + 1}.
              </span>
              <span className="min-w-0 flex-1 truncate text-sm text-white" title={track.name}>
                {track.name}
              </span>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={index === 0 || reordering}
                  onClick={() => void moveTrack(index, -1)}
                  aria-label={`Move ${track.name} up`}
                  className="rounded-md border border-[#2A302D] bg-[#121514] p-1.5 text-[#9BA5A0] transition hover:text-white disabled:opacity-30"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={index === tracks.length - 1 || reordering}
                  onClick={() => void moveTrack(index, 1)}
                  aria-label={`Move ${track.name} down`}
                  className="rounded-md border border-[#2A302D] bg-[#121514] p-1.5 text-[#9BA5A0] transition hover:text-white disabled:opacity-30"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void removeTrack(track.id)}
                  aria-label={`Remove ${track.name}`}
                  className={SECONDARY_BUTTON + " px-2 py-1.5 text-red-400"}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
      <p className="mt-3 text-[11px] text-[#69726E]">
        Audio streams through an internal proxy with download deterrence; raw storage URLs are never
        exposed to listeners.
      </p>
    </section>
  );
}
