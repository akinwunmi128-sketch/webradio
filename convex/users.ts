import { getAuthUserId } from "@convex-dev/auth/server";
import { query } from "./_generated/server";

/** Return the currently authenticated broadcaster user record, or null if signed out. */
export const viewer = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx);
    if (!userId) return null;
    return await ctx.db.get(userId);
  },
});
