import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { ChannelKey, IdeaChannel } from "@/db/schema";
import { CHANNEL_DEFAULTS } from "./defaults";

export async function getBrief(wsId: number, channel: ChannelKey) {
  const row = await db.query.channelBriefs.findFirst({
    where: and(eq(schema.channelBriefs.workspaceId, wsId), eq(schema.channelBriefs.channel, channel)),
  });
  if (row) return { ...row, saved: true as const };
  const d = CHANNEL_DEFAULTS[channel];
  return { channel, account: d.account || null, profileUrl: d.profileUrl || null, prompt: d.prompt, data: "", updatedAt: null, saved: false as const };
}

export async function listIdeas(wsId: number, channel?: IdeaChannel) {
  return db
    .select()
    .from(schema.ideas)
    .where(channel ? and(eq(schema.ideas.workspaceId, wsId), eq(schema.ideas.channel, channel)) : eq(schema.ideas.workspaceId, wsId))
    .orderBy(desc(schema.ideas.createdAt))
    .limit(300);
}
