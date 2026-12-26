import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Expire ended broadcasts after their 21-day replay window and delete stored recordings.
crons.daily(
  "Expire 21-day broadcast replays",
  { hourUTC: 3, minuteUTC: 0 },
  internal.broadcasts.expireOldBroadcasts,
);

export default crons;
