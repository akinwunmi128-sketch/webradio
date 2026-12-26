# Product Requirements Document (PRD)
**Project Name:** *(Working Title: EchoWave / WebRadio)*  
**Version:** 1.0 (MVP)  
**Target Budget:** $0 (100% Free-Tier Stack)  
**Platform:** Web (Responsive — Desktop & Mobile Browsers)

---

## 1. Product Overview & Vision
A lightweight, zero-cost, ad-free web-based live audio broadcasting platform designed for instant listening without account creation. It combines the simplicity of web radio (`radio.apostolicfaithweca.org`) with the real-time live chat experience of YouTube Live—focused purely on audio.

**Core Value Proposition:**
* **For Admins (Broadcasters):** Schedule a broadcast or go live immediately by generating a unique numeric code and shareable link (e.g., `yourapp.vercel.app/3486373`), attach event details and a thumbnail image, mix a microphone and/or imported audio file straight from the browser (no RTMP/OBS required), tweak the live sound in real time (playback speed, 3-band EQ, stream quality), control Public/Private visibility while live and after the stream ends, track shared live analytics, and automatically record every session for a 3-week replay and download window.
* **For Listeners:** Open a single shareable link—no sign-in, no app install, no time limit on listening. During the live broadcast, listeners can hear the audio, like the broadcast, leave public comments / live chat, share the link, and see live engagement counts. After the broadcast ends, that **exact same link** automatically transitions into a 3-week replay and download page (subject to the admin's post-stream privacy setting).

---

## 2. Goals & Non-Goals

### In-Scope (MVP v1.0)
* Web-only experience hosted on a free `.vercel.app` domain.
* Broadcast scheduling & event metadata (title, description, date/time).
* Unique numeric broadcast code generation mapped to a permanent shareable link (e.g., `yourapp.vercel.app/3486373`).
* Single live audio stream broadcast from the browser: microphone input and/or imported local audio file (`.mp3`/`.wav`/`.m4a`) mixed via Web Audio API.
* Selectable audio quality (Low / Standard / High bitrate).
* Unlimited broadcast duration and unlimited listening duration.
* Automatic fallback audio loop when a scheduled broadcast has not started yet or is temporarily offline.
* Real-time audience engagement: **likes**, **public comments / live chat**, and **share** the broadcast link (optional display name; no login).
* **Shared Live Analytics:** Both audience (`/[code]`) and admin (`/admin`) see live counts for **active listeners**, **likes**, **comments**, **shares**, and **downloads**; admin additionally sees **peak listeners** and **total unique listeners**.
* **Admin Privacy Controls:** `liveVisibility` (Public/Private while live) and `postStreamVisibility` (Public Replay/Private after the broadcast ends), adjustable even after creation.
* **Event Thumbnail:** Admin attaches a thumbnail image (via free Convex file storage upload or pasted URL) shown on the event/listener page and in share previews.
* **Admin Audio Tweaking:** Playback speed (`0.75x`–`2x`) for imported audio, functional 3-band EQ (`-12` to `+12 dB`, Low/Mid/High) applied to the mixed stream in real time, and stream quality selection (`32/64/128 kbps`) with listener quality preference (`Auto`/`Low`/`Standard`/`High`).
* Automatic chunked session recording during live broadcast.
* **3-Week Post-Broadcast Window:** Clicking the same link within **21 days (3 weeks)** after the broadcast ends allows listeners to **re-listen** and **download** the recorded audio (when `postStreamVisibility` is `"public"`). After 21 days, the recording expires automatically to stay within free-tier storage limits.
* Live and post-session listener analytics.

### Out-of-Scope (v1.0 — Deferred to Future Versions)
* Co-hosting / remote guest speaker invites (planned for **v2.0**).
* RTMP / OBS stream key ingestion.
* Custom branded channel pages, follower systems, search, or public live discovery feeds.
* Public playlists/collections or RSS podcast feeds.
* Permanent archival hosting beyond the 3-week replay window.
* User accounts/authentication for listeners.

---

## 3. Target Users & Roles

| Role | Access | Primary Actions |
| :--- | :--- | :--- |
| **Admin (Broadcaster)** | `/admin` (Passcode protected) | Schedule or create broadcasts with event details and thumbnail, generate unique codes/links, configure Public/Private visibility (live & post-stream), mix mic/imported audio with playback speed, 3-band EQ and stream quality, Go Live/Stop, manage auto-recording & fallback audio, view live analytics. |
| **Listener** | `/[code]` or `/` (No login) | Open broadcast link or enter numeric code, view event details, thumbnail & countdown (if scheduled), listen live + like, comment and share (when live), see shared live analytics and switch preferred quality tier, or replay & download the recording for up to 3 weeks after the broadcast ends (if replay is public). |

---

## 4. Broadcast Lifecycle ("One Link, Three States")

Every generated link (e.g., `yourapp.vercel.app/3486373`) automatically adapts based on the broadcast's status:

1. **Scheduled / Pre-Live (`status: "scheduled"`):**
   * Displays event details (title, description, scheduled date/time e.g., `21/01/27`) and a countdown timer.
   * Plays looping fallback audio until the admin goes live.
2. **Live (`status: "live"`):**
   * Streams real-time audio via LiveKit WebRTC with unlimited duration.
   * Unlocks **likes**, **public comments / live chat**, **sharing**, and **shared live analytics** (active listeners, likes, comments, shares, downloads).
   * Respects `liveVisibility` (`"public"` or `"private"`), adjustable by the admin while live.
   * Records automatically in the background.
3. **Replay & Download (`status: "ended"`, within 21 days):**
   * Automatically becomes an on-demand audio player with a **Download** button when `postStreamVisibility` is `"public"`; private replays show a private-notice instead.
   * Live chat is closed (read-only or hidden).
   * After **3 weeks (21 days)** from `endedAt`, `expiresAt` passes: the audio file is purged from storage (freeing quota) and the link displays a clean *"This broadcast replay has expired"* notice.

---

## 5. Functional Requirements

### 5.1 Admin Studio (`/admin`)
* **Access Control:** Passcode gate validated against an environment variable (`ADMIN_PASSCODE`).
* **Broadcast Creation & Scheduling:**
  * Add event details: **Title**, **Description**, **Scheduled Date & Time** (e.g., `21/01/27`), and an **Event Thumbnail** (upload to free Convex file storage or paste an image URL) for the event page and share previews.
  * **Privacy Controls:** choose `liveVisibility` (Public / Private while live) and `postStreamVisibility` (Public Replay / Private after the stream ends); editable anytime from the broadcasts list or settings.
  * One-click generation of a unique 7-digit numeric broadcast code (e.g., `3486373`) producing the shareable URL `yourapp.vercel.app/3486373` with a Copy Link button.
  * View list of upcoming scheduled broadcasts, active live broadcasts, and active 3-week replays.
* **Audio Input & Mixing:**
  * Dropdown selector for 1 browser microphone/line-in device (`navigator.mediaDevices.getUserMedia`), with mute and gain slider.
  * **Import Audio:** Pick a local `.mp3`/`.wav`/`.m4a` file with Play/Pause, Loop toggle, volume slider, and **Playback Speed** (`0.75x`, `1x`, `1.25x`, `1.5x`, `2x` via `audioElement.playbackRate`), mixed into the live stream via Web Audio API (`AudioContext`).
  * Mix mic + imported audio into a single unified stream with a live post-EQ VU level meter.
* **Admin Audio Tweaking & Stream Quality:**
  * **3-Band Equalizer:** functional Low (`lowshelf`, 200 Hz), Mid (`peaking`, 1000 Hz, Q 1.0), High (`highshelf`, 4000 Hz) `BiquadFilterNode`s in series on the mixed bus (`-12` to `+12 dB`, Reset EQ button), applied in real time to both the LiveKit stream and the auto-recording.
  * **Stream Quality Control (YouTube-style):** Low (`32 kbps` — voice optimized), Standard (`64 kbps` — balanced), High (`128 kbps` — music / rich audio), synced to Convex so listeners see what is broadcasting and can pick their preferred tier (`Auto` / `Low` / `Standard` / `High`).
* **Broadcast Controls:**
  * **Go Live:** Connects to LiveKit as publisher (`canPublish: true`), updates Convex status to `"live"`, enables Screen Wake Lock API so the device stays awake, and starts auto-recording.
  * **Stop Broadcast:** Disconnects publisher, flips status to `"ended"`, sets `endedAt = Date.now()` and `expiresAt = Date.now() + 21 days`, releases Wake Lock, finalizes analytics, and uploads/saves the recording for the 3-week replay window.
* **Automatic Recording:**
  * Uses `MediaRecorder` in **60-second chunks** (`start(60000)`) so multi-hour broadcasts do not crash browser memory.
  * Saves locally to the admin's device as a backup download **and** uploads the final audio file to free object storage (e.g., Cloudflare R2 / Supabase Storage) so listeners can replay and download via the shared link.
* **Fallback Audio:**
  * Configurable looping MP3 track (`/public/fallback.mp3` by default or uploaded URL) played when a room is scheduled or offline.
* **Shared Live Analytics Dashboard:**
  * Active listeners (presence heartbeat), **likes**, **comments**, **shares**, and **downloads** — also shown to the audience on `/[code]`.
  * Peak concurrent listeners (admin only).
  * Total unique listeners (admin only).
  * Replay count during the 3-week window.

### 5.2 Listener Experience (`/` and `/[code]`)
* **Landing Page (`/`):** Minimal input field to enter a numeric broadcast code (e.g., `3486373`) and jump straight to `/[code]`.
* **Unified Broadcast Page (`/[code]`):**
  * Zero sign-in required; unlimited listening time.
  * Displays event metadata (title, description, date/time), **event thumbnail**, and **share link** button.
  * **Shared Live Analytics Strip:** active listeners, likes, comments, shares, and downloads (updates in real time).
  * **When Scheduled:** Shows countdown timer + looping fallback audio player.
  * **When Live:** Shows ad-free live audio player (Play/Pause, volume slider, visualizer), `LIVE` badge, **Stream Quality preference** (`Auto` / `Low` / `Standard` / `High`), **Like** button, **public comments / live chat** (optional display name defaulting to `"Guest"`), and **Share** button. Honors `liveVisibility`.
  * **When Ended (Days 1–21):** If `postStreamVisibility` is `"public"`, shows replay audio player with scrub bar, expiry countdown (e.g., *"Available for 18 more days"*), and a **Download Audio** button; if `"private"`, shows a private replay notice.
  * **When Expired (After Day 21):** Shows a clean message that the 3-week replay period has ended.
* **Presence Tracking:**
  * Generates a one-time `listenerId` stored in `sessionStorage`.
  * Sends a heartbeat ping to Convex every 15 seconds while listening live.

---

## 6. Non-Functional Requirements & Constraints
* **Zero Cost:** Must operate exclusively on free-tier quotas (Vercel, Convex, LiveKit Cloud, Cloudflare R2 / Supabase Storage).
* **No Artificial Time Limits:** Neither broadcasting nor listening enforces session timeouts.
* **Automatic Storage Hygiene:** A scheduled Convex cron job runs daily to delete expired audio recordings (`Date.now() > expiresAt`) so free storage never fills up.
* **Resilience:** LiveKit handles automatic reconnection on brief network drops; Screen Wake Lock prevents device sleep during live broadcasts.
* **Browser Compatibility:** Modern desktop and mobile browsers supporting WebRTC, Web Audio API, and `MediaRecorder`.
* **Security:** Only the passcode-verified admin can obtain a LiveKit publish token (`canPublish: true`). Listener tokens are strictly subscribe-only (`canSubscribe: true, canPublish: false`). Admin visibility controls (`liveVisibility`, `postStreamVisibility`) govern whether a broadcast and its 3-week replay are publicly accessible.

---

## 7. Technical Architecture & Free-Tier Stack

| Layer | Technology | Role |
| :--- | :--- | :--- |
| **Frontend & Hosting** | Next.js (App Router) + Tailwind CSS on **Vercel** | UI, routing, `/api/livekit` token endpoint, free `.vercel.app` domain. |
| **Live Audio Transport** | **LiveKit Cloud** (WebRTC) | Low-latency browser-to-browser audio streaming without RTMP. |
| **Real-Time DB, Chat & Cron** | **Convex** | Broadcast schedules, numeric codes, status state machine, public live chat, likes/shares/downloads analytics, free thumbnail file storage, presence, and daily 21-day expiry cleanup cron. |
| **Replay Recording Storage** | **Cloudflare R2** (10 GB free/mo) or **Supabase Storage** (1 GB free) | Hosts finished recordings for 3-week listener replay and download. |
| **Audio Processing & Recording** | Web Audio API + `MediaRecorder` | Mic/file mixing, gain control, live VU meter, and chunked auto-recording. |

### Key Environment Variables
* `LIVEKIT_API_KEY`
* `LIVEKIT_API_SECRET`
* `NEXT_PUBLIC_LIVEKIT_URL`
* `CONVEX_DEPLOYMENT`
* `NEXT_PUBLIC_CONVEX_URL`
* `ADMIN_PASSCODE`
* Storage credentials (Cloudflare R2 or Supabase Storage keys for replay uploads)

---

## 8. Data Model Summary (Convex)
* **`broadcasts`:** `code` (e.g., `"3486373"`), `title`, `description`, `scheduledFor` (timestamp), `status` (`"scheduled"` | `"live"` | `"ended"` | `"expired"`), `quality` (`"low"` | `"standard"` | `"high"`), `thumbnailUrl` (Convex storage ID or external URL), `liveVisibility` (`"public"` | `"private"`), `postStreamVisibility` (`"public"` | `"private"`), `eqLow`, `eqMid`, `eqHigh` (`-12` to `+12 dB`), `playbackSpeed`, `fallbackUrl`, `recordingUrl`, `startedAt`, `endedAt`, `expiresAt` (`endedAt + 21 days`), `createdAt`
* **`analytics`:** `broadcastId`, `peakListeners`, `totalUniqueListeners`, `messageCount`, `likeCount`, `shareCount`, `replayCount`, `downloadCount`
* **`presence`:** `broadcastId`, `listenerId`, `lastSeen` (active if updated within last 30s)
* **`messages`:** `broadcastId`, `senderName`, `text`, `createdAt`

---

## 9. End-to-End User Flow
```text
Admin opens /admin → Enters passcode → Adds event details (Title, Description, Date e.g. 21/01/27) + thumbnail + Public/Private settings
   → Generates unique code & link (e.g., yourapp.vercel.app/3486373)
   → Picks mic and/or imports MP3/WAV + tweaks speed, 3-band EQ & stream quality → Hits "Go Live"
   ├── Audio streams live via LiveKit (WebRTC)
   ├── Broadcast status flips to "live"
   ├── Screen Wake Lock activates
   └── Chunked MediaRecorder starts recording automatically

Listener opens yourapp.vercel.app/3486373 (no sign-in)
   ├── If Scheduled → Sees event details + thumbnail + countdown + fallback audio
   ├── If Live → Listens live + sends 15s presence heartbeat + likes, comments & shares + views shared live analytics + picks quality
   ├── If Ended (≤ 3 weeks, Public Replay) → Re-listens to recording + downloads audio file
   ├── If Ended (Private) → Sees private replay notice
   └── If Expired (> 3 weeks) → Sees "Replay window expired" notice

Admin hits "Stop Broadcast"
   ├── Status flips to "ended" & expiresAt is set to +21 days
   ├── Recording uploads to storage (and backs up locally)
   └── Final listener & chat analytics are saved
```

---

## 10. Development Milestones
1. **Phase 1 — Core Infrastructure:** Scaffold Next.js + Convex project, define updated schema (`broadcasts`, `analytics`, `presence`, `messages`), set up LiveKit Cloud + `/api/livekit` token route, and configure free replay storage.
2. **Phase 2 — Admin Studio (`/admin`):** Build passcode gate, broadcast creator/scheduler with numeric code generation, thumbnail picker, Public/Private visibility controls, mic + file import mixer with playback speed and 3-band EQ, stream quality selector, Go Live/Stop controls, Wake Lock, chunked `MediaRecorder` with `.webm` backup download, and live analytics strip.
3. **Phase 3 — Unified Listener Page (`/[code]`):** Build `/` code-entry page and `/[code]` with all four states (Scheduled countdown + fallback, Live player + likes/comments/shares + shared analytics + quality preference, 3-week Replay + Download or Private notice, Expired notice).
4. **Phase 4 — Analytics, Cleanup Cron & Deploy:** Add live/post-session analytics in `/admin`, configure Convex daily cron job to purge recordings older than 21 days, test mobile responsiveness, and deploy to Vercel.

---

## 11. Future Roadmap (v2.0)
* **Guest / Co-Host Invites:** Allow the admin to invite a remote speaker into the live broadcast.
* **Chat Moderation:** Allow the admin to delete specific public chat messages or mute/clear chat.
* **Custom Replay Retention:** Let the admin extend or manually expire a specific broadcast's 3-week replay window.